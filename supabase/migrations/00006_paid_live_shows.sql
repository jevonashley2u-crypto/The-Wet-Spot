-- Paid live shows: creators can sell a ticket per show; only ticket holders (plus the
-- creator and staff) can watch. The 18+ age check in can_watch_live is unchanged.
-- Applied to the live project 2026-12-04.

alter table public.live_sessions drop constraint if exists live_sessions_access_check;
alter table public.live_sessions add constraint live_sessions_access_check
  check (access in ('public','followers','subscribers','paid'));
alter table public.live_sessions add column if not exists ticket_price_cents integer;
alter table public.live_sessions drop constraint if exists live_sessions_ticket_price_check;
alter table public.live_sessions add constraint live_sessions_ticket_price_check
  check (case when access = 'paid' then coalesce(ticket_price_cents between 100 and 100000, false) else ticket_price_cents is null end);

alter table public.payments drop constraint if exists payments_kind_check;
alter table public.payments add constraint payments_kind_check
  check (kind in ('subscription','unlock','tip','live_ticket'));

create table if not exists public.live_tickets (
  session_id uuid not null references public.live_sessions(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  payment_id uuid references public.payments(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (session_id, user_id)
);
alter table public.live_tickets enable row level security;
drop policy if exists live_tickets_select on public.live_tickets;
create policy live_tickets_select on public.live_tickets for select to authenticated
  using (user_id = auth.uid() or public.is_staff()
         or exists (select 1 from public.live_sessions s where s.id = session_id and s.creator_id = auth.uid()));
-- No insert/update policy: tickets are written only by the payment webhook (service role)
-- or by staff through grant_live_ticket().

create or replace function public.can_watch_live(s public.live_sessions)
returns boolean language sql stable security definer set search_path = public as $$
  select s.creator_id = auth.uid() or public.is_staff() or (
    public.is_adult() and not public.is_blocked_between(auth.uid(), s.creator_id) and (
      s.access = 'public'
      or (s.access = 'followers' and exists (select 1 from public.follows f where f.creator_id = s.creator_id and f.follower_id = auth.uid()))
      or (s.access = 'subscribers' and public.has_active_subscription(auth.uid(), s.creator_id))
      or (s.access = 'paid' and exists (select 1 from public.live_tickets t where t.session_id = s.id and t.user_id = auth.uid()))
    )
  )
$$;

-- What the app and the video token endpoint ask: may the current user join this show now?
create or replace function public.live_join_status(p_session uuid)
returns text language sql stable security definer set search_path = public as $$
  select case
    when s.id is null then 'not_found'
    when s.status <> 'live' then 'not_live'
    when s.creator_id = auth.uid() then 'host'
    when public.can_watch_live(s) then 'ok'
    when not public.is_adult() then 'age_unverified'
    when s.access = 'paid' then 'needs_ticket'
    when s.access = 'followers' then 'needs_follow'
    when s.access = 'subscribers' then 'needs_subscription'
    else 'blocked'
  end
  from (select 1) one left join public.live_sessions s on s.id = p_session
$$;
grant execute on function public.live_join_status(uuid) to authenticated;

-- Staff can comp a ticket (e.g. before Stripe is connected).
create or replace function public.grant_live_ticket(p_session uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'Only the owner or partner can grant tickets'; end if;
  insert into public.live_tickets(session_id, user_id) values (p_session, p_user) on conflict do nothing;
end $$;
grant execute on function public.grant_live_ticket(uuid, uuid) to authenticated;
