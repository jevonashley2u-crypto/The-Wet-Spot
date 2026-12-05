-- 00008: Growth Pro — paid AI growth tools for creators (platform revenue, not creator earnings).

create table if not exists public.growth_pro (
  user_id uuid primary key references public.users(id) on delete cascade,
  status text not null default 'active' check (status in ('active','canceled','expired')),
  provider_subscription_id text,
  price_cents integer not null,
  current_period_end timestamptz not null,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.growth_pro enable row level security;
drop policy if exists growth_pro_select on public.growth_pro;
create policy growth_pro_select on public.growth_pro
  for select to authenticated using (user_id = auth.uid() or public.is_staff());

-- Money paid to the platform itself (never counted as creator earnings).
create table if not exists public.platform_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  kind text not null check (kind in ('growth_pro')),
  amount_cents integer not null check (amount_cents >= 0),
  status text not null default 'pending' check (status in ('pending','succeeded','refunded','failed')),
  provider text,
  provider_ref text,
  subscription_ref text,
  created_at timestamptz not null default now()
);
create index if not exists platform_payments_sub_idx on public.platform_payments(subscription_ref);
alter table public.platform_payments enable row level security;
drop policy if exists platform_payments_select on public.platform_payments;
create policy platform_payments_select on public.platform_payments
  for select to authenticated using (user_id = auth.uid() or public.is_staff());

create or replace function public.has_growth_pro(uid uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public as $$
  -- Paid members only (owners included), so the AI bill is always covered by Growth Pro payments.
  select exists (select 1 from public.growth_pro g
                  where g.user_id = uid and g.status in ('active','canceled') and g.current_period_end > now());
$$;

-- Daily AI request counter (keeps costs predictable).
create table if not exists public.ai_usage (
  user_id uuid not null references public.users(id) on delete cascade,
  day date not null default current_date,
  requests integer not null default 0,
  primary key (user_id, day)
);
alter table public.ai_usage enable row level security;
drop policy if exists ai_usage_select on public.ai_usage;
create policy ai_usage_select on public.ai_usage
  for select to authenticated using (user_id = auth.uid() or public.is_staff());

-- Called by the AI server (service role) before each request. Returns false when over the limit.
create or replace function public.use_ai_request(p_user uuid, p_limit integer)
returns boolean language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  insert into public.ai_usage (user_id, day, requests) values (p_user, current_date, 1)
  on conflict (user_id, day) do update set requests = public.ai_usage.requests + 1
  returning requests into n;
  return n <= p_limit;
end $$;
revoke all on function public.use_ai_request(uuid, integer) from public, anon, authenticated;

-- Real numbers the AI coach and pricing advisor use (only for yourself, or staff).
create or replace function public.creator_growth_stats(uid uuid default auth.uid())
returns jsonb language sql stable security definer set search_path = public as $$
  select case when uid = auth.uid() or public.is_staff() or auth.uid() is null then jsonb_build_object(
    'followers', (select count(*) from public.follows where creator_id = uid),
    'active_subscribers', (select count(*) from public.subscriptions where creator_id = uid
                            and status in ('active','past_due') and current_period_end > now()),
    'posts_30d', (select count(*) from public.posts where creator_id = uid and created_at > now() - interval '30 days'),
    'paid_posts', (select count(*) from public.posts where creator_id = uid and visibility = 'paid'),
    'sales_30d_cents', (select coalesce(sum(gross_cents),0) from public.payments where creator_id = uid
                         and status = 'succeeded' and created_at > now() - interval '30 days'),
    'sales_30d_by_kind', (select coalesce(jsonb_object_agg(kind, c), '{}'::jsonb) from (
        select kind, sum(gross_cents) c from public.payments where creator_id = uid
          and status = 'succeeded' and created_at > now() - interval '30 days' group by kind) k),
    'subscription_price_cents', (select subscription_price_cents from public.creator_settings where creator_id = uid),
    'chat_price_cents', (select chat_price_cents from public.creator_settings where creator_id = uid),
    'live_shows_30d', (select count(*) from public.live_sessions where creator_id = uid and created_at > now() - interval '30 days')
  ) end;
$$;

-- Admin totals now include Growth Pro revenue.
drop function if exists public.admin_money_summary();
create function public.admin_money_summary()
returns table (gross_cents bigint, platform_cents bigint, creator_cents bigint, open_payout_cents bigint,
               paid_out_cents bigint, growth_pro_cents bigint, growth_pro_members bigint)
language sql stable security definer set search_path = public as $$
  select
    (select coalesce(sum(gross_cents),0) from public.payments where status = 'succeeded'),
    (select coalesce(sum(platform_fee_cents),0) from public.payments where status = 'succeeded'),
    (select coalesce(sum(net_cents),0) from public.payments where status = 'succeeded'),
    (select coalesce(sum(amount_cents),0) from public.payouts where status in ('requested','processing')),
    (select coalesce(sum(amount_cents),0) from public.payouts where status = 'paid'),
    (select coalesce(sum(amount_cents),0) from public.platform_payments where status = 'succeeded' and kind = 'growth_pro'),
    (select count(*) from public.growth_pro where status in ('active','canceled') and current_period_end > now())
  where public.is_staff();
$$;

revoke all on function public.admin_money_summary() from public, anon;
revoke all on function public.creator_growth_stats(uuid) from public, anon;
grant execute on function public.admin_money_summary(), public.creator_growth_stats(uuid),
  public.has_growth_pro(uuid) to authenticated;
