-- Run after creating two Auth users in the Supabase dashboard.
-- Replace the emails below with those users.

with org_a as (
  insert into public.organizations (name, slug)
  values ('Northwind Property Group', 'northwind')
  returning id
),
org_b as (
  insert into public.organizations (name, slug)
  values ('Harbor & Pine Management', 'harbor-pine')
  returning id
),
user_a as (
  select id from auth.users where email = 'manager-a@example.com'
),
user_b as (
  select id from auth.users where email = 'manager-b@example.com'
)
insert into public.organization_members (organization_id, user_id, role)
select org_a.id, user_a.id, 'owner' from org_a, user_a
union all
select org_b.id, user_b.id, 'owner' from org_b, user_b;

insert into public.properties (organization_id, name, address_line1, city, region, postal_code)
select id, 'Maple Court', '100 Maple Ave', 'Austin', 'TX', '78701'
from public.organizations where slug = 'northwind';

insert into public.properties (organization_id, name, address_line1, city, region, postal_code)
select id, 'Harbor Lofts', '50 Dock St', 'Seattle', 'WA', '98101'
from public.organizations where slug = 'harbor-pine';
