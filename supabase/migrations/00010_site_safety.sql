-- 00010: site info for legal pages, public content-removal requests, approve-before-posting switch.

-- One row of site-wide settings the owner edits from Platform Admin.
create table if not exists public.site_settings (
  id integer primary key default 1 check (id = 1),
  business_name text check (char_length(business_name) <= 120),
  business_state text check (char_length(business_state) <= 60),
  support_email text check (support_email is null or support_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  records_address text check (char_length(records_address) <= 300),
  require_post_review boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.site_settings (id) values (1) on conflict do nothing;
alter table public.site_settings enable row level security;
drop policy if exists site_settings_read on public.site_settings;
create policy site_settings_read on public.site_settings for select to anon, authenticated using (true);
drop policy if exists site_settings_update on public.site_settings;
create policy site_settings_update on public.site_settings for update to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- Anyone (even without an account) can ask for content to be removed.
create table if not exists public.removal_requests (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 200),
  content_url text not null check (char_length(content_url) between 3 and 500),
  reason text not null check (reason in ('me_without_consent','underage','illegal','copyright','other')),
  details text check (char_length(details) <= 2000),
  status text not null default 'open' check (status in ('open','resolved','dismissed')),
  resolved_by uuid references public.users(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.removal_requests enable row level security;
drop policy if exists removal_requests_insert on public.removal_requests;
create policy removal_requests_insert on public.removal_requests for insert to anon, authenticated
  with check (status = 'open' and resolved_by is null and resolved_at is null);
drop policy if exists removal_requests_staff on public.removal_requests;
create policy removal_requests_staff on public.removal_requests for select to authenticated using (public.is_staff());
drop policy if exists removal_requests_update on public.removal_requests;
create policy removal_requests_update on public.removal_requests for update to authenticated
  using (public.is_staff()) with check (public.is_staff());
grant insert on public.removal_requests to anon;

-- Light spam guard: at most 5 requests per email per hour.
create or replace function public.removal_request_limit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.removal_requests
       where lower(email) = lower(new.email) and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'Too many requests. Please wait an hour or email support.';
  end if;
  return new;
end $$;
drop trigger if exists removal_request_limit on public.removal_requests;
create trigger removal_request_limit before insert on public.removal_requests
  for each row execute function public.removal_request_limit();

-- Posts can wait for review.
do $$ declare c text;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.posts'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%draft%'
  loop execute format('alter table public.posts drop constraint %I', c); end loop;
end $$;
alter table public.posts add constraint posts_status_check
  check (status in ('draft','scheduled','published','archived','pending_review','rejected'));

create or replace function public.hold_post_for_review()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.is_staff() then return new; end if;
  if tg_op = 'UPDATE' and old.status in ('pending_review','rejected') and new.status is distinct from old.status
     and new.status <> 'archived' then
    raise exception 'This post is waiting for review';
  end if;
  if coalesce((select require_post_review from public.site_settings where id = 1), false)
     and new.status in ('published','scheduled')
     and (tg_op = 'INSERT' or old.status not in ('published','scheduled')) then
    new.status := 'pending_review';
  end if;
  return new;
end $$;
drop trigger if exists hold_post_for_review on public.posts;
create trigger hold_post_for_review before insert or update of status on public.posts
  for each row execute function public.hold_post_for_review();

create or replace function public.review_post(p_post uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'Only the owner or partner can review posts'; end if;
  update public.posts
     set status = case when not p_approve then 'rejected'
                       when publish_at is not null and publish_at > now() then 'scheduled'
                       else 'published' end
   where id = p_post and status = 'pending_review';
  if not found then raise exception 'Post not found or already reviewed'; end if;
end $$;
revoke all on function public.review_post(uuid, boolean) from public, anon;
grant execute on function public.review_post(uuid, boolean) to authenticated;
