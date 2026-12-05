-- 00009: creators bring their own AI account. Their key is stored encrypted in Supabase Vault,
-- never sent back to any browser, and only the AI server (service role) can read it.
-- The platform holds no AI billing; it only charges the Growth Pro access fee.

create table if not exists public.creator_ai_keys (
  user_id uuid primary key references public.users(id) on delete cascade,
  provider text not null check (provider in ('anthropic','openai','gemini')),
  model text not null check (char_length(model) <= 100),
  key_hint text not null check (char_length(key_hint) <= 8),
  secret_id uuid not null,
  updated_at timestamptz not null default now()
);
alter table public.creator_ai_keys enable row level security;
drop policy if exists creator_ai_keys_select on public.creator_ai_keys;
create policy creator_ai_keys_select on public.creator_ai_keys
  for select to authenticated using (user_id = auth.uid());
-- (secret_id alone is useless without service-role access to the vault)

-- Save or replace a creator's key. Service role only (the AI server checks the key works first).
create or replace function public.save_creator_ai_key(p_user uuid, p_provider text, p_model text, p_key text)
returns void language plpgsql security definer set search_path = public, vault as $$
declare old_id uuid; new_id uuid;
begin
  select secret_id into old_id from public.creator_ai_keys where user_id = p_user;
  new_id := vault.create_secret(p_key, 'creator-ai-key-' || p_user::text || '-' || gen_random_uuid()::text,
                                'Growth Pro AI key for one creator');
  insert into public.creator_ai_keys (user_id, provider, model, key_hint, secret_id, updated_at)
  values (p_user, p_provider, p_model, right(p_key, 4), new_id, now())
  on conflict (user_id) do update set provider = excluded.provider, model = excluded.model,
    key_hint = excluded.key_hint, secret_id = excluded.secret_id, updated_at = now();
  if old_id is not null then delete from vault.secrets where id = old_id; end if;
end $$;

create or replace function public.read_creator_ai_key(p_user uuid)
returns table (provider text, model text, api_key text)
language sql stable security definer set search_path = public, vault as $$
  select k.provider, k.model, d.decrypted_secret
    from public.creator_ai_keys k join vault.decrypted_secrets d on d.id = k.secret_id
   where k.user_id = p_user;
$$;

-- Creators can remove their own key.
create or replace function public.remove_my_ai_key()
returns void language plpgsql security definer set search_path = public, vault as $$
declare old_id uuid;
begin
  delete from public.creator_ai_keys where user_id = auth.uid() returning secret_id into old_id;
  if old_id is not null then delete from vault.secrets where id = old_id; end if;
end $$;

revoke all on function public.save_creator_ai_key(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.read_creator_ai_key(uuid) from public, anon, authenticated;
grant execute on function public.save_creator_ai_key(uuid, text, text, text), public.read_creator_ai_key(uuid) to service_role;
revoke all on function public.remove_my_ai_key() from public, anon;
grant execute on function public.remove_my_ai_key() to authenticated;
