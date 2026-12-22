-- Follow-up display status for platform admin organization list.
-- A revoked latest invite must report revoked, not expired.
-- Do not edit earlier applied migrations. Apply this after
-- 20261222140000_invite_reissue_and_confirm.sql.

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
          when latest_initial.revoked_at is not null then 'revoked'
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

revoke execute on function public.admin_list_organizations() from public, anon, authenticated;
grant execute on function public.admin_list_organizations() to authenticated;
