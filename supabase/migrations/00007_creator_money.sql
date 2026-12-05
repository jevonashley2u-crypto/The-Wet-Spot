-- 00007: creator ID verification, payout setup, earnings + payout requests,
-- paid private chat, and CCBill-ready payment records.
-- Card networks require ID + age checks on every adult creator before they can sell.

-- ---------------------------------------------------------------------------
-- 1. Creator ID verification (private ID photos, staff review)
-- ---------------------------------------------------------------------------
create table if not exists public.creator_verifications (
  user_id uuid primary key references public.users(id) on delete cascade,
  legal_name text not null check (char_length(legal_name) between 2 and 120),
  date_of_birth date not null,
  id_front_path text not null,
  id_back_path text,
  selfie_path text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  review_note text check (char_length(review_note) <= 500),
  submitted_at timestamptz not null default now(),
  reviewed_by uuid references public.users(id) on delete set null,
  reviewed_at timestamptz
);
alter table public.creator_verifications enable row level security;
drop policy if exists creator_verifications_select on public.creator_verifications;
create policy creator_verifications_select on public.creator_verifications
  for select to authenticated using (user_id = auth.uid() or public.is_staff());
-- All writes go through the functions below.

create or replace function public.is_verified_creator(uid uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.users u where u.id = uid and u.role in ('owner','partner'))
      or exists (select 1 from public.creator_verifications v where v.user_id = uid and v.status = 'approved');
$$;

create or replace function public.submit_creator_verification(
  p_legal_name text, p_date_of_birth date, p_id_front text, p_id_back text, p_selfie text)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); cur text;
begin
  if uid is null then raise exception 'Not signed in'; end if;
  if not public.is_creator() then raise exception 'Only creators can verify for payouts'; end if;
  if p_date_of_birth is null or p_date_of_birth > current_date - interval '18 years' then
    raise exception 'Creators must be 18 or older';
  end if;
  -- Photos must be in the creator's own private folder.
  if split_part(coalesce(p_id_front,''), '/', 1) <> uid::text
     or split_part(coalesce(p_selfie,''), '/', 1) <> uid::text
     or (p_id_back is not null and split_part(p_id_back, '/', 1) <> uid::text) then
    raise exception 'Upload your ID photos first';
  end if;
  select status into cur from public.creator_verifications where user_id = uid;
  if cur = 'approved' then raise exception 'You are already verified'; end if;
  if cur = 'pending' then raise exception 'Your verification is already waiting for review'; end if;
  insert into public.creator_verifications (user_id, legal_name, date_of_birth, id_front_path, id_back_path, selfie_path)
  values (uid, trim(p_legal_name), p_date_of_birth, p_id_front, p_id_back, p_selfie)
  on conflict (user_id) do update set
    legal_name = excluded.legal_name, date_of_birth = excluded.date_of_birth,
    id_front_path = excluded.id_front_path, id_back_path = excluded.id_back_path,
    selfie_path = excluded.selfie_path, status = 'pending', review_note = null,
    submitted_at = now(), reviewed_by = null, reviewed_at = null;
end $$;

create or replace function public.review_creator_verification(p_user uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'Only the owner or partner can review verifications'; end if;
  update public.creator_verifications
     set status = case when p_approve then 'approved' else 'rejected' end,
         review_note = nullif(trim(coalesce(p_note,'')), ''),
         reviewed_by = auth.uid(), reviewed_at = now()
   where user_id = p_user and status = 'pending';
  if not found then raise exception 'No pending verification for this user'; end if;
end $$;

-- Private bucket for ID photos: each creator writes only to their own folder; staff can read.
insert into storage.buckets (id, name, public) values ('creator-ids', 'creator-ids', false)
on conflict (id) do update set public = false;
drop policy if exists creator_ids_insert on storage.objects;
create policy creator_ids_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'creator-ids' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists creator_ids_select on storage.objects;
create policy creator_ids_select on storage.objects for select to authenticated
  using (bucket_id = 'creator-ids' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_staff()));

-- ---------------------------------------------------------------------------
-- 2. Payout setup (no full bank numbers stored here)
-- ---------------------------------------------------------------------------
create table if not exists public.payout_profiles (
  user_id uuid primary key references public.users(id) on delete cascade,
  legal_name text not null check (char_length(legal_name) between 2 and 120),
  country text not null check (country ~ '^[A-Z]{2}$'),
  method text not null check (method in ('ach','wire','paxum')),
  paxum_email text check (paxum_email is null or paxum_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  bank_last4 text check (bank_last4 is null or bank_last4 ~ '^[0-9]{4}$'),
  tax_form text not null check (tax_form in ('w9','w8ben')),
  tax_certified_at timestamptz not null,
  updated_at timestamptz not null default now(),
  check (method <> 'paxum' or paxum_email is not null)
);
alter table public.payout_profiles enable row level security;
drop policy if exists payout_profiles_select on public.payout_profiles;
create policy payout_profiles_select on public.payout_profiles
  for select to authenticated using (user_id = auth.uid() or public.is_staff());
drop policy if exists payout_profiles_insert on public.payout_profiles;
create policy payout_profiles_insert on public.payout_profiles
  for insert to authenticated with check (user_id = auth.uid() and public.is_creator());
drop policy if exists payout_profiles_update on public.payout_profiles;
create policy payout_profiles_update on public.payout_profiles
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- 3. Earnings + payout requests
-- ---------------------------------------------------------------------------
create table if not exists public.payouts (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.users(id) on delete cascade,
  amount_cents integer not null check (amount_cents > 0),
  method text not null,
  status text not null default 'requested' check (status in ('requested','processing','paid','rejected')),
  reference text check (char_length(reference) <= 200),
  note text check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  paid_at timestamptz
);
create index if not exists payouts_creator_idx on public.payouts(creator_id, created_at desc);
create unique index if not exists payouts_one_open on public.payouts(creator_id) where status in ('requested','processing');
alter table public.payouts enable row level security;
drop policy if exists payouts_select on public.payouts;
create policy payouts_select on public.payouts
  for select to authenticated using (creator_id = auth.uid() or public.is_staff());

create or replace function public.creator_balance(uid uuid default auth.uid())
returns table (pending_cents bigint, available_cents bigint, paid_out_cents bigint, lifetime_cents bigint)
language sql stable security definer set search_path = public as $$
  with e as (
    select coalesce(sum(net_cents) filter (where available_at > now()), 0) as pend,
           coalesce(sum(net_cents) filter (where available_at <= now() or available_at is null), 0) as avail,
           coalesce(sum(net_cents), 0) as life
      from public.payments where creator_id = uid and status = 'succeeded'
  ), p as (
    select coalesce(sum(amount_cents) filter (where status in ('requested','processing','paid')), 0) as used,
           coalesce(sum(amount_cents) filter (where status = 'paid'), 0) as paid
      from public.payouts where creator_id = uid
  )
  select e.pend, greatest(e.avail - p.used, 0), p.paid, e.life from e, p
  where uid = auth.uid() or public.is_staff();
$$;

create or replace function public.request_payout(p_amount_cents integer)
returns uuid language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); avail bigint; prof public.payout_profiles; new_id uuid;
begin
  if uid is null then raise exception 'Not signed in'; end if;
  if not public.is_verified_creator(uid) then raise exception 'Verify your ID before requesting a payout'; end if;
  select * into prof from public.payout_profiles where user_id = uid;
  if prof.user_id is null then raise exception 'Set up your payout details first'; end if;
  if p_amount_cents is null or p_amount_cents < 2000 then raise exception 'The minimum payout is $20'; end if;
  perform pg_advisory_xact_lock(hashtext('payout:' || uid::text));
  select available_cents into avail from public.creator_balance(uid);
  if p_amount_cents > avail then raise exception 'That is more than your available balance'; end if;
  insert into public.payouts (creator_id, amount_cents, method) values (uid, p_amount_cents, prof.method)
  returning id into new_id;
  return new_id;
exception when unique_violation then
  raise exception 'You already have a payout in progress';
end $$;

create or replace function public.update_payout(p_id uuid, p_status text, p_reference text default null, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'Only the owner or partner can update payouts'; end if;
  if p_status not in ('processing','paid','rejected') then raise exception 'Bad status'; end if;
  update public.payouts set status = p_status,
         reference = coalesce(nullif(trim(coalesce(p_reference,'')),''), reference),
         note = coalesce(nullif(trim(coalesce(p_note,'')),''), note),
         paid_at = case when p_status = 'paid' then now() else paid_at end,
         updated_at = now()
   where id = p_id and status in ('requested','processing');
  if not found then raise exception 'Payout not found or already closed'; end if;
end $$;

-- ---------------------------------------------------------------------------
-- 4. Paid private chat (creator sets a 30-day chat pass price)
-- ---------------------------------------------------------------------------
alter table public.creator_settings add column if not exists chat_price_cents integer;
alter table public.creator_settings drop constraint if exists creator_settings_chat_price_check;
alter table public.creator_settings add constraint creator_settings_chat_price_check
  check (chat_price_cents is null or chat_price_cents between 100 and 50000);

create table if not exists public.chat_passes (
  fan_id uuid not null references public.users(id) on delete cascade,
  creator_id uuid not null references public.users(id) on delete cascade,
  expires_at timestamptz not null,
  payment_id uuid references public.payments(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (fan_id, creator_id)
);
alter table public.chat_passes enable row level security;
drop policy if exists chat_passes_select on public.chat_passes;
create policy chat_passes_select on public.chat_passes
  for select to authenticated using (fan_id = auth.uid() or creator_id = auth.uid() or public.is_staff());

create or replace function public.is_staff_user(uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('owner','partner') from public.users where id = uid), false);
$$;

-- Can the signed-in user send a message to p_receiver?
create or replace function public.can_message(p_receiver uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select
    public.is_staff()
    or public.is_staff_user(p_receiver)
    or coalesce((select cs.chat_price_cents from public.creator_settings cs
                  join public.users u on u.id = cs.creator_id and u.role = 'creator'
                 where cs.creator_id = p_receiver), 0) = 0
    -- creators can always message their own fans; fans need a pass when the creator charges
    or exists (select 1 from public.chat_passes cp
                where cp.fan_id = auth.uid() and cp.creator_id = p_receiver and cp.expires_at > now())
    or (public.is_creator() and exists (select 1 from public.chat_passes cp
                where cp.fan_id = p_receiver and cp.creator_id = auth.uid()));
$$;

drop policy if exists dm_insert on public.direct_messages;
create policy dm_insert on public.direct_messages for insert to authenticated
  with check (sender_id = auth.uid() and read_at is null and public.is_active_user()
              and not public.is_blocked_between(sender_id, receiver_id)
              and public.can_message(receiver_id));

-- ---------------------------------------------------------------------------
-- 5. Selling requires a verified creator
-- ---------------------------------------------------------------------------
create or replace function public.guard_paid_content()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'posts' then
    if tg_op = 'INSERT' or old.visibility is distinct from new.visibility or old.price_cents is distinct from new.price_cents then
      if new.visibility = 'paid' then
        if new.price_cents is null or new.price_cents not between 100 and 100000 then
          raise exception 'Set a price between $1 and $1,000';
        end if;
      else
        new.price_cents := null;
      end if;
    end if;
    if new.visibility in ('paid','subscribers') and not public.is_verified_creator(new.creator_id)
       and (tg_op = 'INSERT' or old.visibility is distinct from new.visibility or old.price_cents is distinct from new.price_cents) then
      raise exception 'Verify your ID in Earnings & Payouts before selling content';
    end if;
  elsif tg_table_name = 'live_sessions' then
    if new.access = 'paid' and tg_op = 'INSERT' and not public.is_verified_creator(new.creator_id) then
      raise exception 'Verify your ID in Earnings & Payouts before running paid shows';
    end if;
  elsif tg_table_name = 'creator_settings' then
    if (coalesce(new.chat_price_cents,0) > 0 or coalesce(new.subscription_price_cents,0) > 0)
       and (tg_op = 'INSERT' or new.chat_price_cents is distinct from old.chat_price_cents
            or new.subscription_price_cents is distinct from old.subscription_price_cents)
       and not public.is_verified_creator(new.creator_id) then
      raise exception 'Verify your ID in Earnings & Payouts before charging fans';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists guard_paid_posts on public.posts;
create trigger guard_paid_posts before insert or update on public.posts
  for each row execute function public.guard_paid_content();
drop trigger if exists guard_paid_live on public.live_sessions;
create trigger guard_paid_live before insert on public.live_sessions
  for each row execute function public.guard_paid_content();
drop trigger if exists guard_paid_settings on public.creator_settings;
create trigger guard_paid_settings before insert or update on public.creator_settings
  for each row execute function public.guard_paid_content();

-- ---------------------------------------------------------------------------
-- 6. Payment records ready for CCBill
-- ---------------------------------------------------------------------------
alter table public.payments drop constraint if exists payments_kind_check;
alter table public.payments add constraint payments_kind_check
  check (kind in ('subscription','unlock','tip','live_ticket','chat_pass'));
alter table public.payments add column if not exists target_id uuid;
alter table public.payments add column if not exists provider text;
alter table public.payments add column if not exists subscription_ref text;
create index if not exists payments_creator_idx on public.payments(creator_id, created_at desc);
create index if not exists payments_subscription_ref_idx on public.payments(subscription_ref);

alter table public.subscriptions drop constraint if exists subscriptions_provider_check;
alter table public.subscriptions add constraint subscriptions_provider_check
  check (provider in ('stripe','ccbill','complimentary'));

-- Staff overview of money owed to creators.
create or replace function public.admin_money_summary()
returns table (gross_cents bigint, platform_cents bigint, creator_cents bigint, open_payout_cents bigint, paid_out_cents bigint)
language sql stable security definer set search_path = public as $$
  select
    (select coalesce(sum(gross_cents),0) from public.payments where status = 'succeeded'),
    (select coalesce(sum(platform_fee_cents),0) from public.payments where status = 'succeeded'),
    (select coalesce(sum(net_cents),0) from public.payments where status = 'succeeded'),
    (select coalesce(sum(amount_cents),0) from public.payouts where status in ('requested','processing')),
    (select coalesce(sum(amount_cents),0) from public.payouts where status = 'paid')
  where public.is_staff();
$$;

revoke all on function public.submit_creator_verification(text, date, text, text, text) from public, anon;
revoke all on function public.review_creator_verification(uuid, boolean, text) from public, anon;
revoke all on function public.request_payout(integer) from public, anon;
revoke all on function public.update_payout(uuid, text, text, text) from public, anon;
revoke all on function public.creator_balance(uuid) from public, anon;
revoke all on function public.admin_money_summary() from public, anon;
revoke all on function public.can_message(uuid) from public, anon;
grant execute on function public.submit_creator_verification(text, date, text, text, text),
  public.review_creator_verification(uuid, boolean, text), public.request_payout(integer),
  public.update_payout(uuid, text, text, text), public.creator_balance(uuid),
  public.admin_money_summary(), public.can_message(uuid), public.is_verified_creator(uuid),
  public.is_staff_user(uuid) to authenticated;
