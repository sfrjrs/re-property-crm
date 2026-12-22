-- SaaS customer is an organization. A renter is a resident.
-- Every tenant-owned table carries organization_id and RLS.

create extension if not exists "pgcrypto";

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  created_at timestamptz not null default now()
);

create table public.organization_members (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'manager', 'staff')),
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);

create table public.properties (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  name text not null,
  address_line1 text not null,
  city text not null,
  region text not null,
  postal_code text not null,
  created_at timestamptz not null default now(),
  primary key (organization_id, id),
  unique (organization_id, id)
);

create table public.units (
  organization_id uuid not null,
  id uuid not null default gen_random_uuid(),
  property_id uuid not null,
  unit_number text not null,
  status text not null default 'vacant' check (status in ('vacant', 'occupied', 'maintenance', 'reserved')),
  created_at timestamptz not null default now(),
  primary key (organization_id, id),
  unique (organization_id, property_id, unit_number),
  foreign key (organization_id, property_id)
    references public.properties (organization_id, id)
    on delete cascade
);

create table public.residents (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  full_name text not null,
  email text,
  phone text,
  created_at timestamptz not null default now(),
  primary key (organization_id, id)
);

create table public.leases (
  organization_id uuid not null,
  id uuid not null default gen_random_uuid(),
  unit_id uuid not null,
  status text not null default 'draft' check (status in ('draft', 'pending', 'active', 'expired', 'terminated')),
  starts_on date not null,
  ends_on date,
  created_at timestamptz not null default now(),
  primary key (organization_id, id),
  foreign key (organization_id, unit_id)
    references public.units (organization_id, id)
    on delete restrict
);

create table public.lease_residents (
  organization_id uuid not null,
  lease_id uuid not null,
  resident_id uuid not null,
  role text not null default 'resident' check (role in ('resident', 'guarantor')),
  primary key (organization_id, lease_id, resident_id),
  foreign key (organization_id, lease_id)
    references public.leases (organization_id, id)
    on delete cascade,
  foreign key (organization_id, resident_id)
    references public.residents (organization_id, id)
    on delete cascade
);

create index organization_members_user_id_idx on public.organization_members (user_id);
create index properties_organization_id_idx on public.properties (organization_id);
create index units_organization_id_idx on public.units (organization_id);
create index residents_organization_id_idx on public.residents (organization_id);
create index leases_organization_id_idx on public.leases (organization_id);

alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.properties enable row level security;
alter table public.units enable row level security;
alter table public.residents enable row level security;
alter table public.leases enable row level security;
alter table public.lease_residents enable row level security;

alter table public.organizations force row level security;
alter table public.organization_members force row level security;
alter table public.properties force row level security;
alter table public.units force row level security;
alter table public.residents force row level security;
alter table public.leases force row level security;
alter table public.lease_residents force row level security;

create policy organizations_member_select
  on public.organizations
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.organization_members m
      where m.organization_id = organizations.id
        and m.user_id = auth.uid()
    )
  );

create policy organization_members_self_select
  on public.organization_members
  for select
  to authenticated
  using (user_id = auth.uid());

create policy properties_member_all
  on public.properties
  for all
  to authenticated
  using (
    exists (
      select 1
      from public.organization_members m
      where m.organization_id = properties.organization_id
        and m.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.organization_members m
      where m.organization_id = properties.organization_id
        and m.user_id = auth.uid()
    )
  );

create policy units_member_all
  on public.units
  for all
  to authenticated
  using (
    exists (
      select 1
      from public.organization_members m
      where m.organization_id = units.organization_id
        and m.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.organization_members m
      where m.organization_id = units.organization_id
        and m.user_id = auth.uid()
    )
  );

create policy residents_member_all
  on public.residents
  for all
  to authenticated
  using (
    exists (
      select 1
      from public.organization_members m
      where m.organization_id = residents.organization_id
        and m.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.organization_members m
      where m.organization_id = residents.organization_id
        and m.user_id = auth.uid()
    )
  );

create policy leases_member_all
  on public.leases
  for all
  to authenticated
  using (
    exists (
      select 1
      from public.organization_members m
      where m.organization_id = leases.organization_id
        and m.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.organization_members m
      where m.organization_id = leases.organization_id
        and m.user_id = auth.uid()
    )
  );

create policy lease_residents_member_all
  on public.lease_residents
  for all
  to authenticated
  using (
    exists (
      select 1
      from public.organization_members m
      where m.organization_id = lease_residents.organization_id
        and m.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.organization_members m
      where m.organization_id = lease_residents.organization_id
        and m.user_id = auth.uid()
    )
  );

insert into storage.buckets (id, name, public)
values ('organization-documents', 'organization-documents', false)
on conflict (id) do nothing;

create policy organization_documents_member_read
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'organization-documents'
    and exists (
      select 1
      from public.organization_members m
      where m.organization_id::text = (storage.foldername(name))[1]
        and m.user_id = auth.uid()
    )
  );

create policy organization_documents_member_write
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'organization-documents'
    and exists (
      select 1
      from public.organization_members m
      where m.organization_id::text = (storage.foldername(name))[1]
        and m.user_id = auth.uid()
    )
  );
