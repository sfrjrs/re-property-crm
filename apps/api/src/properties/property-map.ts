import type {
  ConditionRating,
  MaintenanceCategory,
  MaintenanceRecord,
  MaintenanceStatus,
  OccupancyStatus,
  Property,
  PropertyAppliance,
  PropertyType,
  Resident,
} from '@re-property-crm/shared';
import { computePropertyMetrics, toNumberOrNull } from './property-metrics.js';

export const PROPERTY_COLUMNS = [
  'id',
  'organization_id',
  'name',
  'address_line1',
  'city',
  'region',
  'postal_code',
  'latitude',
  'longitude',
  'property_type',
  'bedrooms',
  'bathrooms',
  'living_area_sqft',
  'lot_size_sqft',
  'year_built',
  'parking_garage',
  'purchase_price',
  'purchase_date',
  'estimated_market_value',
  'loan_balance',
  'lender_name',
  'loan_interest_rate',
  'loan_maturity_date',
  'monthly_mortgage_payment',
  'monthly_rent',
  'occupancy_status',
  'lease_start_date',
  'lease_end_date',
  'security_deposit',
  'current_resident_id',
  'annual_property_tax',
  'insurance_carrier',
  'annual_insurance_premium',
  'insurance_renewal_date',
  'hoa_name',
  'monthly_hoa_dues',
  'hoa_contact',
  'condition_rating',
  'roof_install_year',
  'hvac_install_year',
  'last_inspection_date',
  'appliances',
].join(', ');

export interface PropertyRow {
  id: string;
  organization_id: string;
  name: string;
  address_line1: string;
  city: string;
  region: string;
  postal_code: string;
  latitude: number | string | null;
  longitude: number | string | null;
  property_type: PropertyType | null;
  bedrooms: number | string | null;
  bathrooms: number | string | null;
  living_area_sqft: number | string | null;
  lot_size_sqft: number | string | null;
  year_built: number | string | null;
  parking_garage: string | null;
  purchase_price: number | string | null;
  purchase_date: string | null;
  estimated_market_value: number | string | null;
  loan_balance: number | string | null;
  lender_name: string | null;
  loan_interest_rate: number | string | null;
  loan_maturity_date: string | null;
  monthly_mortgage_payment: number | string | null;
  monthly_rent: number | string | null;
  occupancy_status: OccupancyStatus | null;
  lease_start_date: string | null;
  lease_end_date: string | null;
  security_deposit: number | string | null;
  current_resident_id: string | null;
  annual_property_tax: number | string | null;
  insurance_carrier: string | null;
  annual_insurance_premium: number | string | null;
  insurance_renewal_date: string | null;
  hoa_name: string | null;
  monthly_hoa_dues: number | string | null;
  hoa_contact: string | null;
  condition_rating: ConditionRating | null;
  roof_install_year: number | string | null;
  hvac_install_year: number | string | null;
  last_inspection_date: string | null;
  appliances: unknown;
}

export interface ResidentRow {
  id: string;
  organization_id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
}

export interface MaintenanceRow {
  id: string;
  organization_id: string;
  property_id: string;
  occurred_on: string;
  category: MaintenanceCategory;
  summary: string;
  vendor_name: string | null;
  cost: number | string | null;
  status: MaintenanceStatus;
  notes: string | null;
  created_at: string;
}

export function toResident(row: ResidentRow): Resident {
  return {
    id: row.id,
    organizationId: row.organization_id,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone,
  };
}

export function toMaintenanceRecord(row: MaintenanceRow): MaintenanceRecord {
  return {
    id: row.id,
    organizationId: row.organization_id,
    propertyId: row.property_id,
    occurredOn: row.occurred_on,
    category: row.category,
    summary: row.summary,
    vendorName: row.vendor_name,
    cost: toNumberOrNull(row.cost),
    status: row.status,
    notes: row.notes,
    createdAt: row.created_at,
  };
}

export function toAppliances(value: unknown): PropertyAppliance[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .map((item) => {
      if (!item || typeof item !== 'object') {
        return null;
      }
      const row = item as Record<string, unknown>;
      if (typeof row.id !== 'string' || typeof row.name !== 'string') {
        return null;
      }
      return {
        id: row.id,
        name: row.name,
        warrantyExpiresOn:
          typeof row.warrantyExpiresOn === 'string'
            ? row.warrantyExpiresOn
            : null,
      };
    })
    .filter((item): item is PropertyAppliance => item !== null);
}

export function toProperty(row: PropertyRow): Property {
  const estimatedMarketValue = toNumberOrNull(row.estimated_market_value);
  const purchasePrice = toNumberOrNull(row.purchase_price);
  const loanBalance = toNumberOrNull(row.loan_balance);
  const monthlyRent = toNumberOrNull(row.monthly_rent);
  const monthlyMortgagePayment = toNumberOrNull(row.monthly_mortgage_payment);
  const monthlyHoaDues = toNumberOrNull(row.monthly_hoa_dues);
  const annualPropertyTax = toNumberOrNull(row.annual_property_tax);
  const annualInsurancePremium = toNumberOrNull(row.annual_insurance_premium);

  return {
    id: row.id,
    organizationId: row.organization_id,
    name: row.name,
    addressLine1: row.address_line1,
    city: row.city,
    region: row.region,
    postalCode: row.postal_code,
    latitude: toNumberOrNull(row.latitude),
    longitude: toNumberOrNull(row.longitude),
    propertyType: row.property_type,
    bedrooms: toNumberOrNull(row.bedrooms),
    bathrooms: toNumberOrNull(row.bathrooms),
    livingAreaSqft: toNumberOrNull(row.living_area_sqft),
    lotSizeSqft: toNumberOrNull(row.lot_size_sqft),
    yearBuilt: toNumberOrNull(row.year_built),
    parkingGarage: row.parking_garage,
    purchasePrice,
    purchaseDate: row.purchase_date,
    estimatedMarketValue,
    loanBalance,
    lenderName: row.lender_name,
    loanInterestRate: toNumberOrNull(row.loan_interest_rate),
    loanMaturityDate: row.loan_maturity_date,
    monthlyMortgagePayment,
    monthlyRent,
    occupancyStatus: row.occupancy_status,
    leaseStartDate: row.lease_start_date,
    leaseEndDate: row.lease_end_date,
    securityDeposit: toNumberOrNull(row.security_deposit),
    currentResidentId: row.current_resident_id,
    annualPropertyTax,
    insuranceCarrier: row.insurance_carrier,
    annualInsurancePremium,
    insuranceRenewalDate: row.insurance_renewal_date,
    hoaName: row.hoa_name,
    monthlyHoaDues,
    hoaContact: row.hoa_contact,
    conditionRating: row.condition_rating,
    roofInstallYear: toNumberOrNull(row.roof_install_year),
    hvacInstallYear: toNumberOrNull(row.hvac_install_year),
    lastInspectionDate: row.last_inspection_date,
    appliances: toAppliances(row.appliances),
    computed: computePropertyMetrics({
      estimatedMarketValue,
      purchasePrice,
      loanBalance,
      monthlyRent,
      monthlyMortgagePayment,
      monthlyHoaDues,
      annualPropertyTax,
      annualInsurancePremium,
      leaseEndDate: row.lease_end_date,
    }),
  };
}
