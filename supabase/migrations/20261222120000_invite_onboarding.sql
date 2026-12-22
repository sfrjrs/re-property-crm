-- Invite-only organization onboarding.
-- Platform admin is platform_admins + is_platform_admin(), not JWT claims.
-- Invite and email-change tokens are stored only as SHA-256 hashes.
-- organizations and organization_members stay without INSERT policies;
-- writes go through security definer functions that check the caller.

create extension if not exists pgcrypto;

create schema if not exists private;

revoke all on schema private from public;
revoke all on schema private from anon, authenticated;

do $body$
declare
  v_digest_schema text;
begin
  select n.nspname
    into v_digest_schema
  from pg_catalog.pg_proc p
  join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  where p.proname = 'digest'
    and p.pronargs = 2
  order by case n.nspname
    when 'extensions' then 0
    when 'public' then 1
    else 2
  end
  limit 1;

  if v_digest_schema is null then
    raise exception 'pgcrypto digest() is not available';
  end if;

  execute pg_catalog.format(
    $fn$
      create or replace function private.hash_token(p_token text)
      returns text
      language sql
      immutable
      parallel safe
      set search_path = ''
      as $hash$
        select pg_catalog.encode(
          %I.digest(pg_catalog.convert_to(p_token, 'utf8'), 'sha256'),
          'hex'
        );
      $hash$;
    $fn$,
    v_digest_schema
  );
end;
$body$;

revoke all on function private.hash_token(text) from public, anon, authenticated;

create or replace function private.mask_email(p_email text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_email text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_email, '')));
  v_at integer;
  v_local text;
  v_domain text;
begin
  v_at := pg_catalog.strpos(v_email, '@');
  if v_at < 2 then
    return '***';
  end if;
  v_local := pg_catalog.substr(v_email, 1, v_at - 1);
  v_domain := pg_catalog.substr(v_email, v_at + 1);
  return pg_catalog.substr(v_local, 1, 1) || '***@' || v_domain;
end;
$$;

revoke all on function private.mask_email(text) from public, anon, authenticated;

create or replace function private.normalize_email(p_email text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_email text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_email, '')));
begin
  if v_email = '' or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'A valid email is required';
  end if;
  return v_email;
end;
$$;

revoke all on function private.normalize_email(text) from public, anon, authenticated;

create or replace function private.require_token_hash(p_token_hash text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_hash text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_token_hash, '')));
begin
  if v_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'A valid token hash is required';
  end if;
  return v_hash;
end;
$$;

revoke all on function private.require_token_hash(text) from public, anon, authenticated;

create table public.platform_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id)
);

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  created_at timestamptz not null default now()
);

create table public.organization_invites (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  email text not null,
  owner_name text,
  role text not null default 'owner' check (role in ('owner')),
  kind text not null default 'initial' check (kind in ('initial', 'transfer')),
  previous_owner_disposition text check (previous_owner_disposition in ('keep_admin', 'remove')),
  previous_owner_user_id uuid references auth.users (id),
  token_hash text not null unique,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  accepted_by uuid references auth.users (id),
  revoked_at timestamptz,
  last_sent_at timestamptz,
  send_count int not null default 0,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  constraint organization_invites_email_lowercase check (email = lower(email))
);

create table public.pending_email_changes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  new_email text not null,
  token_hash text not null unique,
  expires_at timestamptz not null,
  confirmed_at timestamptz,
  canceled_at timestamptz,
  requested_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  constraint pending_email_changes_email_lowercase check (new_email = lower(new_email))
);

create table public.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid not null references auth.users (id),
  organization_id uuid references public.organizations (id) on delete set null,
  action text not null,
  old_values jsonb not null default '{}'::jsonb,
  new_values jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create unique index organization_invites_open_org_email_uidx
  on public.organization_invites (organization_id, email)
  where accepted_at is null and revoked_at is null;

create unique index organization_invites_open_transfer_uidx
  on public.organization_invites (organization_id)
  where kind = 'transfer' and accepted_at is null and revoked_at is null;

create index organization_invites_organization_id_idx
  on public.organization_invites (organization_id);

create unique index pending_email_changes_open_user_uidx
  on public.pending_email_changes (user_id)
  where confirmed_at is null and canceled_at is null;

create index admin_audit_log_organization_created_idx
  on public.admin_audit_log (organization_id, created_at desc);

create unique index organization_members_one_owner_uidx
  on public.organization_members (organization_id)
  where role = 'owner';

alter table public.platform_admins enable row level security;
alter table public.platform_admins force row level security;
alter table public.profiles enable row level security;
alter table public.profiles force row level security;
alter table public.organization_invites enable row level security;
alter table public.organization_invites force row level security;
alter table public.pending_email_changes enable row level security;
alter table public.pending_email_changes force row level security;
alter table public.admin_audit_log enable row level security;
alter table public.admin_audit_log force row level security;

create policy platform_admins_self_select
  on public.platform_admins
  for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy profiles_self_select
  on public.profiles
  for select
  to authenticated
  using (user_id = (select auth.uid()));

revoke all on table public.platform_admins from public, anon, authenticated;
grant select on table public.platform_admins to authenticated;
grant all on table public.platform_admins to service_role;

revoke all on table public.profiles from public, anon, authenticated;
grant select on table public.profiles to authenticated;
grant all on table public.profiles to service_role;

revoke all on table public.organization_invites from public, anon, authenticated;
grant all on table public.organization_invites to service_role;

revoke all on table public.pending_email_changes from public, anon, authenticated;
grant all on table public.pending_email_changes to service_role;

revoke all on table public.admin_audit_log from public, anon, authenticated;
grant all on table public.admin_audit_log to service_role;

create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.platform_admins pa
    where pa.user_id = (select auth.uid())
  );
$$;

create or replace function private.assert_platform_admin()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Platform admin access required';
  end if;
end;
$$;

revoke all on function private.assert_platform_admin() from public, anon, authenticated;

create or replace function private.write_audit(
  p_organization_id uuid,
  p_action text,
  p_old_values jsonb,
  p_new_values jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.admin_audit_log (
    actor_user_id,
    organization_id,
    action,
    old_values,
    new_values
  )
  values (
    (select auth.uid()),
    p_organization_id,
    p_action,
    coalesce(p_old_values, '{}'::jsonb),
    coalesce(p_new_values, '{}'::jsonb)
  );
end;
$$;

revoke all on function private.write_audit(uuid, text, jsonb, jsonb) from public, anon, authenticated;

create or replace function private.unique_org_slug(p_name text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_base text;
  v_slug text;
  v_n integer := 2;
begin
  v_base := pg_catalog.lower(pg_catalog.btrim(coalesce(p_name, '')));
  v_base := pg_catalog.regexp_replace(v_base, '[^a-z0-9]+', '-', 'g');
  v_base := pg_catalog.btrim(v_base, '-');
  if v_base = '' then
    v_base := 'organization';
  end if;

  v_slug := v_base;
  while exists (
    select 1 from public.organizations o where o.slug = v_slug
  ) loop
    v_slug := v_base || '-' || v_n::text;
    v_n := v_n + 1;
  end loop;

  return v_slug;
end;
$$;

revoke all on function private.unique_org_slug(text) from public, anon, authenticated;

create or replace function private.auth_user_id_by_email(p_email text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select u.id
  from auth.users u
  where pg_catalog.lower(u.email) = pg_catalog.lower(p_email)
  limit 1;
$$;

revoke all on function private.auth_user_id_by_email(text) from public, anon, authenticated;

create or replace function private.owner_org_count(p_user_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select pg_catalog.count(*)::integer
  from public.organization_members m
  where m.user_id = p_user_id;
$$;

revoke all on function private.owner_org_count(uuid) from public, anon, authenticated;

create or replace function public.lookup_invite(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_invite public.organization_invites%rowtype;
  v_org_name text;
  v_status text;
begin
  if p_token is null or pg_catalog.btrim(p_token) = '' then
    return pg_catalog.jsonb_build_object('status', 'not_found');
  end if;

  select i.*
    into v_invite
  from public.organization_invites i
  where i.token_hash = private.hash_token(p_token);

  if not found then
    return pg_catalog.jsonb_build_object('status', 'not_found');
  end if;

  select o.name
    into v_org_name
  from public.organizations o
  where o.id = v_invite.organization_id;

  if v_invite.revoked_at is not null then
    v_status := 'revoked';
  elsif v_invite.accepted_at is not null then
    v_status := 'accepted';
  elsif v_invite.expires_at <= pg_catalog.now() then
    v_status := 'expired';
  else
    v_status := 'pending';
  end if;

  return pg_catalog.jsonb_build_object(
    'status', v_status,
    'organizationName', v_org_name,
    'maskedEmail', private.mask_email(v_invite.email)
  );
end;
$$;

create or replace function public.accept_invite(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_invite public.organization_invites%rowtype;
  v_email text;
  v_confirmed timestamptz;
  v_owner_id uuid;
  v_owner_count integer;
  v_org_name text;
begin
  if v_uid is null then
    raise exception 'Sign in to accept this invite';
  end if;

  if p_token is null or pg_catalog.btrim(p_token) = '' then
    raise exception 'Invite not found';
  end if;

  select i.*
    into v_invite
  from public.organization_invites i
  where i.token_hash = private.hash_token(p_token)
  for update;

  if not found then
    raise exception 'Invite not found';
  end if;

  if v_invite.accepted_at is not null and v_invite.accepted_by = v_uid then
    select o.name into v_org_name
    from public.organizations o
    where o.id = v_invite.organization_id;

    return pg_catalog.jsonb_build_object(
      'status', 'accepted',
      'organizationId', v_invite.organization_id,
      'organizationName', v_org_name,
      'role', v_invite.role
    );
  end if;

  if v_invite.revoked_at is not null then
    raise exception 'Invite has been revoked';
  end if;

  if v_invite.accepted_at is not null then
    raise exception 'Invite has already been accepted';
  end if;

  if v_invite.expires_at <= pg_catalog.now() then
    raise exception 'Invite has expired';
  end if;

  select pg_catalog.lower(u.email), u.email_confirmed_at
    into v_email, v_confirmed
  from auth.users u
  where u.id = v_uid;

  if v_confirmed is null then
    raise exception 'Confirm your email before accepting this invite';
  end if;

  if v_email is distinct from v_invite.email then
    raise exception 'Invite email does not match the signed-in user';
  end if;

  perform 1
  from public.organizations o
  where o.id = v_invite.organization_id
  for update;

  select m.user_id
    into v_owner_id
  from public.organization_members m
  where m.organization_id = v_invite.organization_id
    and m.role = 'owner'
  for update;

  if v_invite.kind = 'initial' then
    if v_owner_id is not null and v_owner_id <> v_uid then
      raise exception 'Organization already has an owner';
    end if;

    insert into public.organization_members (organization_id, user_id, role)
    values (v_invite.organization_id, v_uid, v_invite.role)
    on conflict (organization_id, user_id) do update
      set role = excluded.role;
  elsif v_invite.kind = 'transfer' then
    if v_owner_id is distinct from v_invite.previous_owner_user_id then
      raise exception 'Organization owner has changed';
    end if;

    if v_owner_id = v_uid then
      raise exception 'The current owner cannot accept a transfer invite';
    end if;

    -- Demote or remove the previous owner before promoting the invitee so the
    -- one-owner unique index is never violated.
    if v_invite.previous_owner_disposition = 'keep_admin' then
      update public.organization_members
        set role = 'admin'
      where organization_id = v_invite.organization_id
        and user_id = v_invite.previous_owner_user_id
        and role = 'owner';
    elsif v_invite.previous_owner_disposition = 'remove' then
      delete from public.organization_members
      where organization_id = v_invite.organization_id
        and user_id = v_invite.previous_owner_user_id
        and role = 'owner';
    else
      raise exception 'Transfer invite is missing a previous owner disposition';
    end if;

    insert into public.organization_members (organization_id, user_id, role)
    values (v_invite.organization_id, v_uid, 'owner')
    on conflict (organization_id, user_id) do update
      set role = 'owner';
  else
    raise exception 'Invite kind is invalid';
  end if;

  insert into public.profiles (user_id, full_name)
  values (
    v_uid,
    nullif(pg_catalog.btrim(coalesce(v_invite.owner_name, '')), '')
  )
  on conflict (user_id) do update
    set full_name = excluded.full_name
    where public.profiles.full_name is null
       or pg_catalog.btrim(public.profiles.full_name) = '';

  update public.organization_invites
    set accepted_at = pg_catalog.now(),
        accepted_by = v_uid
  where id = v_invite.id;

  select pg_catalog.count(*)::integer
    into v_owner_count
  from public.organization_members m
  where m.organization_id = v_invite.organization_id
    and m.role = 'owner';

  if v_owner_count <> 1 then
    raise exception 'Organization must have exactly one owner';
  end if;

  select o.name into v_org_name
  from public.organizations o
  where o.id = v_invite.organization_id;

  return pg_catalog.jsonb_build_object(
    'status', 'accepted',
    'organizationId', v_invite.organization_id,
    'organizationName', v_org_name,
    'role', 'owner'
  );
end;
$$;

create or replace function public.lookup_email_change(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_change public.pending_email_changes%rowtype;
  v_status text;
begin
  if p_token is null or pg_catalog.btrim(p_token) = '' then
    return pg_catalog.jsonb_build_object('status', 'not_found');
  end if;

  select c.*
    into v_change
  from public.pending_email_changes c
  where c.token_hash = private.hash_token(p_token);

  if not found then
    return pg_catalog.jsonb_build_object('status', 'not_found');
  end if;

  if v_change.canceled_at is not null then
    v_status := 'canceled';
  elsif v_change.confirmed_at is not null then
    v_status := 'confirmed';
  elsif v_change.expires_at <= pg_catalog.now() then
    v_status := 'expired';
  else
    v_status := 'pending';
  end if;

  return pg_catalog.jsonb_build_object(
    'status', v_status,
    'maskedEmail', private.mask_email(v_change.new_email)
  );
end;
$$;

create or replace function public.consume_email_change(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_change public.pending_email_changes%rowtype;
  v_old_email text;
begin
  if p_token is null or pg_catalog.btrim(p_token) = '' then
    raise exception 'Email change not found';
  end if;

  select c.*
    into v_change
  from public.pending_email_changes c
  where c.token_hash = private.hash_token(p_token)
  for update;

  if not found then
    raise exception 'Email change not found';
  end if;

  if v_change.canceled_at is not null then
    raise exception 'Email change has been canceled';
  end if;

  select u.email
    into v_old_email
  from auth.users u
  where u.id = v_change.user_id;

  -- Idempotent: a retry can finish the Auth email update if the first
  -- confirm marked the row and then failed to update auth.users.
  if v_change.confirmed_at is not null then
    return pg_catalog.jsonb_build_object(
      'userId', v_change.user_id,
      'oldEmail', v_old_email,
      'newEmail', v_change.new_email,
      'alreadyConfirmed', true
    );
  end if;

  if v_change.expires_at <= pg_catalog.now() then
    raise exception 'Email change has expired';
  end if;

  if private.auth_user_id_by_email(v_change.new_email) is not null
     and private.auth_user_id_by_email(v_change.new_email) <> v_change.user_id then
    raise exception 'Email is already in use';
  end if;

  update public.pending_email_changes
    set confirmed_at = pg_catalog.now()
  where id = v_change.id;

  return pg_catalog.jsonb_build_object(
    'userId', v_change.user_id,
    'oldEmail', v_old_email,
    'newEmail', v_change.new_email,
    'alreadyConfirmed', false
  );
end;
$$;

create or replace function public.admin_list_organizations()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  perform private.assert_platform_admin();

  select coalesce(pg_catalog.jsonb_agg(row_data order by created_at desc), '[]'::jsonb)
    into v_result
  from (
    select
      o.created_at,
      pg_catalog.jsonb_build_object(
        'id', o.id,
        'name', o.name,
        'slug', o.slug,
        'createdAt', o.created_at,
        'owner', pg_catalog.jsonb_build_object(
          'userId', owner_member.user_id,
          'email', coalesce(owner_user.email, open_initial.email),
          'name', coalesce(
            nullif(pg_catalog.btrim(coalesce(owner_profile.full_name, '')), ''),
            open_initial.owner_name,
            latest_initial.owner_name
          )
        ),
        'inviteStatus', case
          when owner_member.user_id is not null then 'accepted'
          when open_initial.id is not null and open_initial.expires_at > pg_catalog.now() then 'pending'
          else 'expired'
        end,
        'inviteId', coalesce(open_initial.id, latest_initial.id),
        'inviteExpiresAt', coalesce(open_initial.expires_at, latest_initial.expires_at),
        'pendingEmailChange', case
          when open_email_change.id is null then null
          else pg_catalog.jsonb_build_object(
            'id', open_email_change.id,
            'newEmail', open_email_change.new_email,
            'expiresAt', open_email_change.expires_at
          )
        end,
        'pendingTransfer', case
          when open_transfer.id is null then null
          else pg_catalog.jsonb_build_object(
            'inviteId', open_transfer.id,
            'email', open_transfer.email,
            'name', open_transfer.owner_name,
            'expiresAt', open_transfer.expires_at,
            'previousOwnerDisposition', open_transfer.previous_owner_disposition
          )
        end,
        'memberCount', (
          select pg_catalog.count(*)::integer
          from public.organization_members mc
          where mc.organization_id = o.id
        ),
        'ownerBelongsToMultipleOrganizations', case
          when owner_member.user_id is null then false
          else private.owner_org_count(owner_member.user_id) > 1
        end
      ) as row_data
    from public.organizations o
    left join public.organization_members owner_member
      on owner_member.organization_id = o.id
     and owner_member.role = 'owner'
    left join auth.users owner_user
      on owner_user.id = owner_member.user_id
    left join public.profiles owner_profile
      on owner_profile.user_id = owner_member.user_id
    left join lateral (
      select i.*
      from public.organization_invites i
      where i.organization_id = o.id
        and i.kind = 'initial'
        and i.accepted_at is null
        and i.revoked_at is null
      order by i.created_at desc
      limit 1
    ) open_initial on true
    left join lateral (
      select i.*
      from public.organization_invites i
      where i.organization_id = o.id
        and i.kind = 'initial'
      order by i.created_at desc
      limit 1
    ) latest_initial on true
    left join lateral (
      select i.*
      from public.organization_invites i
      where i.organization_id = o.id
        and i.kind = 'transfer'
        and i.accepted_at is null
        and i.revoked_at is null
      order by i.created_at desc
      limit 1
    ) open_transfer on true
    left join lateral (
      select c.*
      from public.pending_email_changes c
      where c.user_id = owner_member.user_id
        and c.confirmed_at is null
        and c.canceled_at is null
      order by c.created_at desc
      limit 1
    ) open_email_change on true
  ) listed;

  return v_result;
end;
$$;

create or replace function public.admin_create_organization(
  p_name text,
  p_owner_email text,
  p_owner_name text,
  p_token_hash text,
  p_expires_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := pg_catalog.btrim(coalesce(p_name, ''));
  v_email text;
  v_owner_name text := nullif(pg_catalog.btrim(coalesce(p_owner_name, '')), '');
  v_hash text;
  v_org_id uuid;
  v_invite_id uuid;
  v_slug text;
  v_owner_user_id uuid;
begin
  perform private.assert_platform_admin();

  if v_name = '' then
    raise exception 'Organization name is required';
  end if;
  if p_expires_at is null or p_expires_at <= pg_catalog.now() then
    raise exception 'Invite expiry must be in the future';
  end if;

  v_email := private.normalize_email(p_owner_email);
  v_hash := private.require_token_hash(p_token_hash);
  v_slug := private.unique_org_slug(v_name);
  v_owner_user_id := private.auth_user_id_by_email(v_email);

  insert into public.organizations (name, slug)
  values (v_name, v_slug)
  returning id into v_org_id;

  insert into public.organization_invites (
    organization_id,
    email,
    owner_name,
    role,
    kind,
    token_hash,
    expires_at,
    last_sent_at,
    send_count,
    created_by
  )
  values (
    v_org_id,
    v_email,
    v_owner_name,
    'owner',
    'initial',
    v_hash,
    p_expires_at,
    pg_catalog.now(),
    1,
    (select auth.uid())
  )
  returning id into v_invite_id;

  perform private.write_audit(
    v_org_id,
    'organization.created',
    '{}'::jsonb,
    pg_catalog.jsonb_build_object(
      'name', v_name,
      'slug', v_slug,
      'ownerEmail', v_email,
      'inviteId', v_invite_id
    )
  );

  return pg_catalog.jsonb_build_object(
    'organizationId', v_org_id,
    'inviteId', v_invite_id,
    'email', v_email,
    'organizationName', v_name,
    'ownerBelongsToMultipleOrganizations',
      v_owner_user_id is not null and private.owner_org_count(v_owner_user_id) > 0
  );
end;
$$;

create or replace function public.admin_resend_invite(
  p_invite_id uuid,
  p_token_hash text,
  p_expires_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invite public.organization_invites%rowtype;
  v_hash text;
  v_org_name text;
begin
  perform private.assert_platform_admin();

  if p_expires_at is null or p_expires_at <= pg_catalog.now() then
    raise exception 'Invite expiry must be in the future';
  end if;

  v_hash := private.require_token_hash(p_token_hash);

  select i.*
    into v_invite
  from public.organization_invites i
  where i.id = p_invite_id
  for update;

  if not found then
    raise exception 'Invite not found';
  end if;

  if v_invite.accepted_at is not null then
    raise exception 'Invite has already been accepted';
  end if;

  if v_invite.revoked_at is not null then
    raise exception 'Invite has been revoked';
  end if;

  update public.organization_invites
    set token_hash = v_hash,
        expires_at = p_expires_at,
        last_sent_at = pg_catalog.now(),
        send_count = send_count + 1
  where id = v_invite.id;

  select o.name into v_org_name
  from public.organizations o
  where o.id = v_invite.organization_id;

  perform private.write_audit(
    v_invite.organization_id,
    'invite.resent',
    pg_catalog.jsonb_build_object('inviteId', v_invite.id),
    pg_catalog.jsonb_build_object('inviteId', v_invite.id, 'email', v_invite.email)
  );

  return pg_catalog.jsonb_build_object(
    'inviteId', v_invite.id,
    'email', v_invite.email,
    'organizationName', v_org_name,
    'kind', v_invite.kind
  );
end;
$$;

create or replace function public.admin_revoke_invite(p_invite_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invite public.organization_invites%rowtype;
begin
  perform private.assert_platform_admin();

  select i.*
    into v_invite
  from public.organization_invites i
  where i.id = p_invite_id
  for update;

  if not found then
    raise exception 'Invite not found';
  end if;

  if v_invite.accepted_at is not null then
    raise exception 'Invite has already been accepted';
  end if;

  if v_invite.revoked_at is null then
    update public.organization_invites
      set revoked_at = pg_catalog.now()
    where id = v_invite.id;
  end if;

  perform private.write_audit(
    v_invite.organization_id,
    'invite.revoked',
    pg_catalog.jsonb_build_object('inviteId', v_invite.id, 'email', v_invite.email),
    pg_catalog.jsonb_build_object('inviteId', v_invite.id, 'revoked', true)
  );

  return pg_catalog.jsonb_build_object('inviteId', v_invite.id, 'revoked', true);
end;
$$;

create or replace function public.admin_update_owner_name(
  p_organization_id uuid,
  p_name text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := nullif(pg_catalog.btrim(coalesce(p_name, '')), '');
  v_owner_id uuid;
  v_invite_id uuid;
begin
  perform private.assert_platform_admin();

  if not exists (
    select 1 from public.organizations o where o.id = p_organization_id
  ) then
    raise exception 'Organization not found';
  end if;

  select m.user_id
    into v_owner_id
  from public.organization_members m
  where m.organization_id = p_organization_id
    and m.role = 'owner';

  if v_owner_id is not null then
    insert into public.profiles (user_id, full_name)
    values (v_owner_id, v_name)
    on conflict (user_id) do update
      set full_name = excluded.full_name;
  else
    update public.organization_invites
      set owner_name = v_name
    where organization_id = p_organization_id
      and kind = 'initial'
      and accepted_at is null
      and revoked_at is null
    returning id into v_invite_id;

    if v_invite_id is null then
      raise exception 'No owner or pending invite found';
    end if;
  end if;

  perform private.write_audit(
    p_organization_id,
    'owner.name_updated',
    '{}'::jsonb,
    pg_catalog.jsonb_build_object('name', v_name)
  );

  return pg_catalog.jsonb_build_object(
    'organizationId', p_organization_id,
    'name', v_name
  );
end;
$$;

create or replace function public.admin_update_pending_invite_email(
  p_organization_id uuid,
  p_new_email text,
  p_token_hash text,
  p_expires_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
  v_hash text;
  v_invite public.organization_invites%rowtype;
  v_org_name text;
begin
  perform private.assert_platform_admin();

  if p_expires_at is null or p_expires_at <= pg_catalog.now() then
    raise exception 'Invite expiry must be in the future';
  end if;

  v_email := private.normalize_email(p_new_email);
  v_hash := private.require_token_hash(p_token_hash);

  if exists (
    select 1
    from public.organization_members m
    where m.organization_id = p_organization_id
      and m.role = 'owner'
  ) then
    raise exception 'Organization already has an accepted owner';
  end if;

  select i.*
    into v_invite
  from public.organization_invites i
  where i.organization_id = p_organization_id
    and i.kind = 'initial'
    and i.accepted_at is null
    and i.revoked_at is null
  for update;

  if not found then
    raise exception 'Pending invite not found';
  end if;

  if v_invite.email = v_email then
    raise exception 'New email must be different from the current invite email';
  end if;

  update public.organization_invites
    set email = v_email,
        token_hash = v_hash,
        expires_at = p_expires_at,
        last_sent_at = pg_catalog.now(),
        send_count = send_count + 1
  where id = v_invite.id;

  select o.name into v_org_name
  from public.organizations o
  where o.id = p_organization_id;

  perform private.write_audit(
    p_organization_id,
    'invite.email_updated',
    pg_catalog.jsonb_build_object('email', v_invite.email, 'inviteId', v_invite.id),
    pg_catalog.jsonb_build_object('email', v_email, 'inviteId', v_invite.id)
  );

  return pg_catalog.jsonb_build_object(
    'inviteId', v_invite.id,
    'email', v_email,
    'previousEmail', v_invite.email,
    'organizationName', v_org_name
  );
end;
$$;

create or replace function public.admin_start_owner_email_change(
  p_organization_id uuid,
  p_new_email text,
  p_token_hash text,
  p_expires_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
  v_hash text;
  v_owner_id uuid;
  v_old_email text;
  v_change_id uuid;
  v_org_name text;
  v_existing_user uuid;
begin
  perform private.assert_platform_admin();

  if p_expires_at is null or p_expires_at <= pg_catalog.now() then
    raise exception 'Email change expiry must be in the future';
  end if;

  v_email := private.normalize_email(p_new_email);
  v_hash := private.require_token_hash(p_token_hash);

  select m.user_id
    into v_owner_id
  from public.organization_members m
  where m.organization_id = p_organization_id
    and m.role = 'owner';

  if v_owner_id is null then
    raise exception 'Organization does not have an accepted owner';
  end if;

  select pg_catalog.lower(u.email)
    into v_old_email
  from auth.users u
  where u.id = v_owner_id;

  if v_old_email = v_email then
    raise exception 'New email must be different from the current owner email';
  end if;

  v_existing_user := private.auth_user_id_by_email(v_email);
  if v_existing_user is not null and v_existing_user <> v_owner_id then
    raise exception 'Email is already in use';
  end if;

  if exists (
    select 1
    from public.pending_email_changes c
    where c.user_id = v_owner_id
      and c.confirmed_at is null
      and c.canceled_at is null
  ) then
    raise exception 'An email change is already pending';
  end if;

  insert into public.pending_email_changes (
    user_id,
    new_email,
    token_hash,
    expires_at,
    requested_by
  )
  values (
    v_owner_id,
    v_email,
    v_hash,
    p_expires_at,
    (select auth.uid())
  )
  returning id into v_change_id;

  update public.organization_invites
    set email = v_email
  where email = v_old_email
    and accepted_at is null
    and revoked_at is null;

  select o.name into v_org_name
  from public.organizations o
  where o.id = p_organization_id;

  perform private.write_audit(
    p_organization_id,
    'owner.email_change_started',
    pg_catalog.jsonb_build_object('email', v_old_email),
    pg_catalog.jsonb_build_object('email', v_email, 'changeId', v_change_id)
  );

  return pg_catalog.jsonb_build_object(
    'changeId', v_change_id,
    'userId', v_owner_id,
    'oldEmail', v_old_email,
    'newEmail', v_email,
    'organizationName', v_org_name,
    'ownerBelongsToMultipleOrganizations', private.owner_org_count(v_owner_id) > 1
  );
end;
$$;

create or replace function public.admin_resend_email_change(
  p_change_id uuid,
  p_token_hash text,
  p_expires_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_change public.pending_email_changes%rowtype;
  v_hash text;
  v_org_id uuid;
  v_org_name text;
begin
  perform private.assert_platform_admin();

  if p_expires_at is null or p_expires_at <= pg_catalog.now() then
    raise exception 'Email change expiry must be in the future';
  end if;

  v_hash := private.require_token_hash(p_token_hash);

  select c.*
    into v_change
  from public.pending_email_changes c
  where c.id = p_change_id
  for update;

  if not found then
    raise exception 'Email change not found';
  end if;

  if v_change.canceled_at is not null then
    raise exception 'Email change has been canceled';
  end if;

  if v_change.confirmed_at is not null then
    raise exception 'Email change has already been confirmed';
  end if;

  update public.pending_email_changes
    set token_hash = v_hash,
        expires_at = p_expires_at
  where id = v_change.id;

  select m.organization_id
    into v_org_id
  from public.organization_members m
  where m.user_id = v_change.user_id
    and m.role = 'owner'
  limit 1;

  select o.name into v_org_name
  from public.organizations o
  where o.id = v_org_id;

  perform private.write_audit(
    v_org_id,
    'owner.email_change_resent',
    pg_catalog.jsonb_build_object('changeId', v_change.id),
    pg_catalog.jsonb_build_object('changeId', v_change.id, 'newEmail', v_change.new_email)
  );

  return pg_catalog.jsonb_build_object(
    'changeId', v_change.id,
    'newEmail', v_change.new_email,
    'organizationName', v_org_name
  );
end;
$$;

create or replace function public.admin_cancel_email_change(p_change_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_change public.pending_email_changes%rowtype;
  v_org_id uuid;
begin
  perform private.assert_platform_admin();

  select c.*
    into v_change
  from public.pending_email_changes c
  where c.id = p_change_id
  for update;

  if not found then
    raise exception 'Email change not found';
  end if;

  if v_change.confirmed_at is not null then
    raise exception 'Email change has already been confirmed';
  end if;

  if v_change.canceled_at is null then
    update public.pending_email_changes
      set canceled_at = pg_catalog.now()
    where id = v_change.id;
  end if;

  select m.organization_id
    into v_org_id
  from public.organization_members m
  where m.user_id = v_change.user_id
    and m.role = 'owner'
  limit 1;

  perform private.write_audit(
    v_org_id,
    'owner.email_change_canceled',
    pg_catalog.jsonb_build_object('changeId', v_change.id, 'newEmail', v_change.new_email),
    pg_catalog.jsonb_build_object('changeId', v_change.id, 'canceled', true)
  );

  return pg_catalog.jsonb_build_object('changeId', v_change.id, 'canceled', true);
end;
$$;

create or replace function public.admin_start_owner_transfer(
  p_organization_id uuid,
  p_email text,
  p_name text,
  p_previous_owner text,
  p_token_hash text,
  p_expires_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
  v_name text := nullif(pg_catalog.btrim(coalesce(p_name, '')), '');
  v_hash text;
  v_owner_id uuid;
  v_owner_email text;
  v_invite public.organization_invites%rowtype;
  v_new_invite_id uuid;
  v_org_name text;
  v_kind text;
begin
  perform private.assert_platform_admin();

  if p_expires_at is null or p_expires_at <= pg_catalog.now() then
    raise exception 'Invite expiry must be in the future';
  end if;

  if not exists (
    select 1 from public.organizations o where o.id = p_organization_id
  ) then
    raise exception 'Organization not found';
  end if;

  v_email := private.normalize_email(p_email);
  v_hash := private.require_token_hash(p_token_hash);

  perform 1
  from public.organizations o
  where o.id = p_organization_id
  for update;

  select m.user_id
    into v_owner_id
  from public.organization_members m
  where m.organization_id = p_organization_id
    and m.role = 'owner';

  select o.name into v_org_name
  from public.organizations o
  where o.id = p_organization_id;

  if v_owner_id is null then
    select i.*
      into v_invite
    from public.organization_invites i
    where i.organization_id = p_organization_id
      and i.kind = 'initial'
      and i.accepted_at is null
      and i.revoked_at is null
    for update;

    if not found then
      raise exception 'No owner or pending invite found';
    end if;

    if v_invite.email = v_email then
      raise exception 'New owner email must be different from the pending invite email';
    end if;

    update public.organization_invites
      set revoked_at = pg_catalog.now()
    where id = v_invite.id;

    insert into public.organization_invites (
      organization_id,
      email,
      owner_name,
      role,
      kind,
      token_hash,
      expires_at,
      last_sent_at,
      send_count,
      created_by
    )
    values (
      p_organization_id,
      v_email,
      v_name,
      'owner',
      'initial',
      v_hash,
      p_expires_at,
      pg_catalog.now(),
      1,
      (select auth.uid())
    )
    returning id into v_new_invite_id;

    v_kind := 'initial';

    perform private.write_audit(
      p_organization_id,
      'owner.pending_invite_replaced',
      pg_catalog.jsonb_build_object('inviteId', v_invite.id, 'email', v_invite.email),
      pg_catalog.jsonb_build_object('inviteId', v_new_invite_id, 'email', v_email)
    );
  else
    if p_previous_owner is null or p_previous_owner not in ('keep_admin', 'remove') then
      raise exception 'previousOwner must be keep_admin or remove';
    end if;

    select pg_catalog.lower(u.email)
      into v_owner_email
    from auth.users u
    where u.id = v_owner_id;

    if v_owner_email = v_email then
      raise exception 'New owner email must be different from the current owner email';
    end if;

    if exists (
      select 1
      from public.organization_invites i
      where i.organization_id = p_organization_id
        and i.kind = 'transfer'
        and i.accepted_at is null
        and i.revoked_at is null
    ) then
      raise exception 'An owner transfer is already pending';
    end if;

    insert into public.organization_invites (
      organization_id,
      email,
      owner_name,
      role,
      kind,
      previous_owner_disposition,
      previous_owner_user_id,
      token_hash,
      expires_at,
      last_sent_at,
      send_count,
      created_by
    )
    values (
      p_organization_id,
      v_email,
      v_name,
      'owner',
      'transfer',
      p_previous_owner,
      v_owner_id,
      v_hash,
      p_expires_at,
      pg_catalog.now(),
      1,
      (select auth.uid())
    )
    returning id into v_new_invite_id;

    v_kind := 'transfer';

    perform private.write_audit(
      p_organization_id,
      'owner.transfer_started',
      pg_catalog.jsonb_build_object('ownerUserId', v_owner_id, 'email', v_owner_email),
      pg_catalog.jsonb_build_object(
        'inviteId', v_new_invite_id,
        'email', v_email,
        'previousOwnerDisposition', p_previous_owner
      )
    );
  end if;

  return pg_catalog.jsonb_build_object(
    'inviteId', v_new_invite_id,
    'email', v_email,
    'organizationName', v_org_name,
    'kind', v_kind,
    'ownerBelongsToMultipleOrganizations',
      v_owner_id is not null and private.owner_org_count(v_owner_id) > 1
  );
end;
$$;

revoke execute on function public.is_platform_admin() from public, anon, authenticated;
grant execute on function public.is_platform_admin() to authenticated;

revoke execute on function public.lookup_invite(text) from public, anon, authenticated;
grant execute on function public.lookup_invite(text) to anon, authenticated;

revoke execute on function public.accept_invite(text) from public, anon, authenticated;
grant execute on function public.accept_invite(text) to authenticated;

revoke execute on function public.lookup_email_change(text) from public, anon, authenticated;
grant execute on function public.lookup_email_change(text) to anon, authenticated;

revoke execute on function public.consume_email_change(text) from public, anon, authenticated;
grant execute on function public.consume_email_change(text) to service_role;

revoke execute on function public.admin_list_organizations() from public, anon, authenticated;
grant execute on function public.admin_list_organizations() to authenticated;

revoke execute on function public.admin_create_organization(text, text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.admin_create_organization(text, text, text, text, timestamptz) to authenticated;

revoke execute on function public.admin_resend_invite(uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function public.admin_resend_invite(uuid, text, timestamptz) to authenticated;

revoke execute on function public.admin_revoke_invite(uuid) from public, anon, authenticated;
grant execute on function public.admin_revoke_invite(uuid) to authenticated;

revoke execute on function public.admin_update_owner_name(uuid, text) from public, anon, authenticated;
grant execute on function public.admin_update_owner_name(uuid, text) to authenticated;

revoke execute on function public.admin_update_pending_invite_email(uuid, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.admin_update_pending_invite_email(uuid, text, text, timestamptz) to authenticated;

revoke execute on function public.admin_start_owner_email_change(uuid, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.admin_start_owner_email_change(uuid, text, text, timestamptz) to authenticated;

revoke execute on function public.admin_resend_email_change(uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function public.admin_resend_email_change(uuid, text, timestamptz) to authenticated;

revoke execute on function public.admin_cancel_email_change(uuid) from public, anon, authenticated;
grant execute on function public.admin_cancel_email_change(uuid) to authenticated;

revoke execute on function public.admin_start_owner_transfer(uuid, text, text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.admin_start_owner_transfer(uuid, text, text, text, text, timestamptz) to authenticated;
