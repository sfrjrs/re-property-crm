-- Follow-up to invite onboarding.
-- Hosted projects that already applied 20261222120000 and 20261222130000
-- need this migration. Do not edit those earlier files.
--
-- - Reissue a fresh initial invite after the latest invite expired or was revoked.
-- - Close expired email changes and transfers before uniqueness checks.
-- - Mark an email change confirmed only after the API has updated Auth.

create or replace function private.close_expired_email_changes(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.pending_email_changes
    set canceled_at = pg_catalog.now()
  where user_id = p_user_id
    and confirmed_at is null
    and canceled_at is null
    and expires_at <= pg_catalog.now();
end;
$$;

revoke all on function private.close_expired_email_changes(uuid) from public, anon, authenticated;

create or replace function private.close_expired_transfers(p_organization_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.organization_invites
    set revoked_at = pg_catalog.now()
  where organization_id = p_organization_id
    and kind = 'transfer'
    and accepted_at is null
    and revoked_at is null
    and expires_at <= pg_catalog.now();
end;
$$;

revoke all on function private.close_expired_transfers(uuid) from public, anon, authenticated;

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
          'email', coalesce(owner_user.email, open_initial.email, latest_initial.email),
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
        and i.expires_at > pg_catalog.now()
      order by i.created_at desc
      limit 1
    ) open_transfer on true
    left join lateral (
      select c.*
      from public.pending_email_changes c
      where c.user_id = owner_member.user_id
        and c.confirmed_at is null
        and c.canceled_at is null
        and c.expires_at > pg_catalog.now()
      order by c.created_at desc
      limit 1
    ) open_email_change on true
  ) listed;

  return v_result;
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
  v_new_invite_id uuid;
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

  -- A revoked invite cannot be revived. Issue a fresh invite for the same
  -- organization, email, and kind so the owner can be invited again.
  if v_invite.revoked_at is not null then
    if v_invite.kind = 'initial' and exists (
      select 1
      from public.organization_members m
      where m.organization_id = v_invite.organization_id
        and m.role = 'owner'
    ) then
      raise exception 'Organization already has an accepted owner';
    end if;

    if v_invite.kind = 'transfer' then
      perform private.close_expired_transfers(v_invite.organization_id);
      if exists (
        select 1
        from public.organization_invites i
        where i.organization_id = v_invite.organization_id
          and i.kind = 'transfer'
          and i.accepted_at is null
          and i.revoked_at is null
      ) then
        raise exception 'An owner transfer is already pending';
      end if;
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
      v_invite.organization_id,
      v_invite.email,
      v_invite.owner_name,
      v_invite.role,
      v_invite.kind,
      v_invite.previous_owner_disposition,
      v_invite.previous_owner_user_id,
      v_hash,
      p_expires_at,
      pg_catalog.now(),
      1,
      (select auth.uid())
    )
    returning id into v_new_invite_id;
  else
    update public.organization_invites
      set token_hash = v_hash,
          expires_at = p_expires_at,
          last_sent_at = pg_catalog.now(),
          send_count = send_count + 1
    where id = v_invite.id;
    v_new_invite_id := v_invite.id;
  end if;

  select o.name into v_org_name
  from public.organizations o
  where o.id = v_invite.organization_id;

  perform private.write_audit(
    v_invite.organization_id,
    'invite.resent',
    pg_catalog.jsonb_build_object('inviteId', v_invite.id),
    pg_catalog.jsonb_build_object('inviteId', v_new_invite_id, 'email', v_invite.email)
  );

  return pg_catalog.jsonb_build_object(
    'inviteId', v_new_invite_id,
    'email', v_invite.email,
    'organizationName', v_org_name,
    'kind', v_invite.kind
  );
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
    where id = (
      select i.id
      from public.organization_invites i
      where i.organization_id = p_organization_id
        and i.kind = 'initial'
      order by
        case when i.accepted_at is null and i.revoked_at is null then 0 else 1 end,
        i.created_at desc
      limit 1
    )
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
  v_invite_id uuid;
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

  if found then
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
    v_invite_id := v_invite.id;
  else
    select i.*
      into v_invite
    from public.organization_invites i
    where i.organization_id = p_organization_id
      and i.kind = 'initial'
    order by i.created_at desc
    limit 1;

    if not found then
      raise exception 'Pending invite not found';
    end if;

    if v_invite.email = v_email then
      raise exception 'New email must be different from the current invite email';
    end if;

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
      v_invite.owner_name,
      'owner',
      'initial',
      v_hash,
      p_expires_at,
      pg_catalog.now(),
      1,
      (select auth.uid())
    )
    returning id into v_invite_id;
  end if;

  select o.name into v_org_name
  from public.organizations o
  where o.id = p_organization_id;

  perform private.write_audit(
    p_organization_id,
    'invite.email_updated',
    pg_catalog.jsonb_build_object('email', v_invite.email, 'inviteId', v_invite.id),
    pg_catalog.jsonb_build_object('email', v_email, 'inviteId', v_invite_id)
  );

  return pg_catalog.jsonb_build_object(
    'inviteId', v_invite_id,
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

  perform private.close_expired_email_changes(v_owner_id);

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

    if found then
      if v_invite.email = v_email then
        raise exception 'New owner email must be different from the pending invite email';
      end if;

      update public.organization_invites
        set revoked_at = pg_catalog.now()
      where id = v_invite.id;
    else
      select i.*
        into v_invite
      from public.organization_invites i
      where i.organization_id = p_organization_id
        and i.kind = 'initial'
      order by i.created_at desc
      limit 1;
    end if;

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
      coalesce(v_name, v_invite.owner_name),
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
      pg_catalog.jsonb_build_object(
        'inviteId', v_invite.id,
        'email', v_invite.email
      ),
      pg_catalog.jsonb_build_object('inviteId', v_new_invite_id, 'email', v_email)
    );
  else
    if p_previous_owner is null or p_previous_owner not in ('keep_admin', 'remove') then
      raise exception 'previousOwner must be keep_admin or remove';
    end if;

    perform private.close_expired_transfers(p_organization_id);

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

-- Prepare locks and validates the change without marking it confirmed.
-- The API updates Auth, then calls finalize_email_change.
create or replace function public.prepare_email_change(p_token text)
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

  return pg_catalog.jsonb_build_object(
    'userId', v_change.user_id,
    'oldEmail', v_old_email,
    'newEmail', v_change.new_email,
    'alreadyConfirmed', false
  );
end;
$$;

create or replace function public.finalize_email_change(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_change public.pending_email_changes%rowtype;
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

  if v_change.confirmed_at is null then
    update public.pending_email_changes
      set confirmed_at = pg_catalog.now()
    where id = v_change.id;
  end if;

  return pg_catalog.jsonb_build_object(
    'userId', v_change.user_id,
    'newEmail', v_change.new_email,
    'confirmed', true
  );
end;
$$;

-- Keep consume_email_change from marking confirmed before Auth is updated.
-- New API code uses prepare_email_change + finalize_email_change.
create or replace function public.consume_email_change(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  return public.prepare_email_change(p_token);
end;
$$;

revoke execute on function public.admin_list_organizations() from public, anon, authenticated;
grant execute on function public.admin_list_organizations() to authenticated;

revoke execute on function public.admin_resend_invite(uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function public.admin_resend_invite(uuid, text, timestamptz) to authenticated;

revoke execute on function public.admin_update_owner_name(uuid, text) from public, anon, authenticated;
grant execute on function public.admin_update_owner_name(uuid, text) to authenticated;

revoke execute on function public.admin_update_pending_invite_email(uuid, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.admin_update_pending_invite_email(uuid, text, text, timestamptz) to authenticated;

revoke execute on function public.admin_start_owner_email_change(uuid, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.admin_start_owner_email_change(uuid, text, text, timestamptz) to authenticated;

revoke execute on function public.admin_start_owner_transfer(uuid, text, text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.admin_start_owner_transfer(uuid, text, text, text, text, timestamptz) to authenticated;

revoke execute on function public.prepare_email_change(text) from public, anon, authenticated;
grant execute on function public.prepare_email_change(text) to service_role;

revoke execute on function public.finalize_email_change(text) from public, anon, authenticated;
grant execute on function public.finalize_email_change(text) to service_role;

revoke execute on function public.consume_email_change(text) from public, anon, authenticated;
grant execute on function public.consume_email_change(text) to service_role;
