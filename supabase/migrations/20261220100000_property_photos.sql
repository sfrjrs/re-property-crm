create table public.property_photos (
  organization_id uuid not null,
  id uuid not null default gen_random_uuid(),
  property_id uuid not null,
  storage_path text not null,
  content_type text not null,
  sort_order smallint not null check (sort_order >= 0 and sort_order <= 4),
  created_at timestamptz not null default now(),
  primary key (organization_id, id),
  foreign key (organization_id, property_id)
    references public.properties (organization_id, id)
    on delete cascade,
  unique (organization_id, property_id, sort_order)
);

create index property_photos_property_idx
  on public.property_photos (organization_id, property_id);

alter table public.property_photos enable row level security;
alter table public.property_photos force row level security;

create policy property_photos_member_all
  on public.property_photos
  for all
  to authenticated
  using (
    exists (
      select 1
      from public.organization_members m
      where m.organization_id = property_photos.organization_id
        and m.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.organization_members m
      where m.organization_id = property_photos.organization_id
        and m.user_id = auth.uid()
    )
  );

create policy organization_documents_member_delete
  on storage.objects
  for delete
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