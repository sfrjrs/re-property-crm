-- Properties-only CRM: remove units and lease tables that reference them.

drop table if exists public.lease_residents;
drop table if exists public.leases;
drop table if exists public.units;