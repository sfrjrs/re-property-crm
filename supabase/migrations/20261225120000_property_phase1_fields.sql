-- Phase 1 property fields, resident link, and maintenance history.
-- All new property columns are nullable so existing rows stay valid.

alter table public.properties
  add column if not exists latitude numeric(9,6),
  add column if not exists longitude numeric(9,6),
  add column if not exists property_type text,
  add column if not exists bedrooms smallint,
  add column if not exists bathrooms numeric(4,1),
  add column if not exists living_area_sqft integer,
  add column if not exists lot_size_sqft integer,
  add column if not exists year_built smallint,
  add column if not exists parking_garage text,
  add column if not exists purchase_price numeric(12,2),
  add column if not exists purchase_date date,
  add column if not exists estimated_market_value numeric(12,2),
  add column if not exists loan_balance numeric(12,2),
  add column if not exists lender_name text,
  add column if not exists loan_interest_rate numeric(5,3),
  add column if not exists loan_maturity_date date,
  add column if not exists monthly_mortgage_payment numeric(10,2),
  add column if not exists monthly_rent numeric(10,2),
  add column if not exists occupancy_status text,
  add column if not exists lease_start_date date,
  add column if not exists lease_end_date date,
  add column if not exists security_deposit numeric(10,2),
  add column if not exists current_resident_id uuid,
  add column if not exists annual_property_tax numeric(10,2),
  add column if not exists insurance_carrier text,
  add column if not exists annual_insurance_premium numeric(10,2),
  add column if not exists insurance_renewal_date date,
  add column if not exists hoa_name text,
  add column if not exists monthly_hoa_dues numeric(10,2),
  add column if not exists hoa_contact text,
  add column if not exists condition_rating text,
  add column if not exists roof_install_year smallint,
  add column if not exists hvac_install_year smallint,
  add column if not exists last_inspection_date date,
  add column if not exists appliances jsonb;

alter table public.properties
  add constraint properties_latitude_range
    check (latitude is null or (latitude >= -90 and latitude <= 90)),
  add constraint properties_longitude_range
    check (longitude is null or (longitude >= -180 and longitude <= 180)),
  add constraint properties_property_type_check
    check (
      property_type is null
      or property_type in (
        'single_family',
        'condo',
        'townhome',
        'multifamily',
        'commercial',
        'land',
        'other'
      )
    ),
  add constraint properties_bedrooms_nonnegative
    check (bedrooms is null or bedrooms >= 0),
  add constraint properties_bathrooms_nonnegative
    check (bathrooms is null or bathrooms >= 0),
  add constraint properties_living_area_sqft_nonnegative
    check (living_area_sqft is null or living_area_sqft >= 0),
  add constraint properties_lot_size_sqft_nonnegative
    check (lot_size_sqft is null or lot_size_sqft >= 0),
  add constraint properties_year_built_range
    check (year_built is null or (year_built >= 1600 and year_built <= 2100)),
  add constraint properties_purchase_price_nonnegative
    check (purchase_price is null or purchase_price >= 0),
  add constraint properties_estimated_market_value_nonnegative
    check (estimated_market_value is null or estimated_market_value >= 0),
  add constraint properties_loan_balance_nonnegative
    check (loan_balance is null or loan_balance >= 0),
  add constraint properties_loan_interest_rate_range
    check (
      loan_interest_rate is null
      or (loan_interest_rate >= 0 and loan_interest_rate <= 100)
    ),
  add constraint properties_monthly_mortgage_payment_nonnegative
    check (monthly_mortgage_payment is null or monthly_mortgage_payment >= 0),
  add constraint properties_monthly_rent_nonnegative
    check (monthly_rent is null or monthly_rent >= 0),
  add constraint properties_occupancy_status_check
    check (
      occupancy_status is null
      or occupancy_status in ('occupied', 'vacant', 'under_maintenance')
    ),
  add constraint properties_security_deposit_nonnegative
    check (security_deposit is null or security_deposit >= 0),
  add constraint properties_annual_property_tax_nonnegative
    check (annual_property_tax is null or annual_property_tax >= 0),
  add constraint properties_annual_insurance_premium_nonnegative
    check (annual_insurance_premium is null or annual_insurance_premium >= 0),
  add constraint properties_monthly_hoa_dues_nonnegative
    check (monthly_hoa_dues is null or monthly_hoa_dues >= 0),
  add constraint properties_condition_rating_check
    check (
      condition_rating is null
      or condition_rating in (
        'excellent',
        'good',
        'fair',
        'poor',
        'needs_rehab'
      )
    ),
  add constraint properties_roof_install_year_range
    check (
      roof_install_year is null
      or (roof_install_year >= 1900 and roof_install_year <= 2100)
    ),
  add constraint properties_hvac_install_year_range
    check (
      hvac_install_year is null
      or (hvac_install_year >= 1900 and hvac_install_year <= 2100)
    ),
  add constraint properties_appliances_array
    check (appliances is null or jsonb_typeof(appliances) = 'array'),
  add constraint properties_lease_dates_valid
    check (
      lease_start_date is null
      or lease_end_date is null
      or lease_end_date >= lease_start_date
    );

-- residents already has primary key (organization_id, id).
alter table public.properties
  add constraint properties_current_resident_fk
  foreign key (organization_id, current_resident_id)
  references public.residents (organization_id, id)
  on delete set null (current_resident_id);

create index properties_current_resident_idx
  on public.properties (organization_id, current_resident_id)
  where current_resident_id is not null;

create table public.property_maintenance_records (
  organization_id uuid not null,
  id uuid not null default gen_random_uuid(),
  property_id uuid not null,
  occurred_on date not null,
  category text not null default 'general'
    check (
      category in (
        'general',
        'plumbing',
        'electrical',
        'hvac',
        'roofing',
        'appliance',
        'exterior',
        'inspection',
        'other'
      )
    ),
  summary text not null,
  vendor_name text,
  cost numeric(10,2) check (cost is null or cost >= 0),
  status text not null default 'completed'
    check (status in ('scheduled', 'in_progress', 'completed')),
  notes text,
  created_at timestamptz not null default now(),
  primary key (organization_id, id),
  foreign key (organization_id, property_id)
    references public.properties (organization_id, id)
    on delete cascade
);

create index property_maintenance_records_property_occurred_idx
  on public.property_maintenance_records (organization_id, property_id, occurred_on desc);

alter table public.property_maintenance_records enable row level security;
alter table public.property_maintenance_records force row level security;

create policy property_maintenance_records_member_all
  on public.property_maintenance_records
  for all
  to authenticated
  using (
    exists (
      select 1
      from public.organization_members m
      where m.organization_id = property_maintenance_records.organization_id
        and m.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.organization_members m
      where m.organization_id = property_maintenance_records.organization_id
        and m.user_id = (select auth.uid())
    )
  );
