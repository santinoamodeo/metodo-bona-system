-- Public signup stays closed even if the Auth dashboard toggle is on.
-- Trainer account creation uses create_client_account, which does not insert as supabase_auth_admin.

create or replace function private.block_public_signup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if session_user = 'supabase_auth_admin' then
    raise exception 'El registro publico esta deshabilitado'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function private.block_public_signup() from public;

drop trigger if exists block_public_signup on auth.users;
create trigger block_public_signup
before insert on auth.users
for each row execute function private.block_public_signup();

create or replace function public.create_client_account(
  p_username text,
  p_display_name text,
  p_password text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id uuid := gen_random_uuid();
  email text;
begin
  if p_username is null or p_username !~ '^[a-z0-9._-]{3,40}$' then
    raise exception 'Usuario invalido';
  end if;
  if p_display_name is null or length(btrim(p_display_name)) < 1 then
    raise exception 'Falta el nombre';
  end if;
  if p_password is null or length(p_password) < 6 then
    raise exception 'La contrasena tiene que tener al menos 6 caracteres';
  end if;

  email := lower(p_username) || '@users.metodobona.app';

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) values (
    '00000000-0000-0000-0000-000000000000',
    new_id,
    'authenticated',
    'authenticated',
    email,
    extensions.crypt(p_password, extensions.gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('display_name', btrim(p_display_name)),
    now(), now(), '', '', '', ''
  );

  insert into auth.identities (
    id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at
  ) values (
    gen_random_uuid(),
    new_id,
    jsonb_build_object('sub', new_id::text, 'email', email, 'email_verified', true),
    'email',
    new_id::text,
    now(), now(), now()
  );

  insert into public.profiles (id, username, display_name, role)
  values (new_id, lower(p_username), btrim(p_display_name), 'client');

  return new_id;
end;
$$;

revoke all on function public.create_client_account(text, text, text) from public, anon, authenticated;
grant execute on function public.create_client_account(text, text, text) to service_role;

create or replace function public.reset_client_password(
  p_client_id uuid,
  p_password text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_password is null or length(p_password) < 6 then
    raise exception 'La contrasena tiene que tener al menos 6 caracteres';
  end if;
  if not exists (
    select 1 from public.profiles where id = p_client_id and role = 'client'
  ) then
    raise exception 'Cliente no encontrado';
  end if;

  update auth.users
  set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')),
      updated_at = now()
  where id = p_client_id;
end;
$$;

revoke all on function public.reset_client_password(uuid, text) from public, anon, authenticated;
grant execute on function public.reset_client_password(uuid, text) to service_role;
