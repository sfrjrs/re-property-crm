import { BadRequestException } from '@nestjs/common';
import type {
  ConditionRating,
  MaintenanceCategory,
  MaintenanceStatus,
  OccupancyStatus,
  PropertyAppliance,
  PropertyType,
  UpdatePropertyInput,
  UpsertMaintenanceRecordInput,
  UpsertPropertyInput,
  UpsertResidentInput,
} from '@re-property-crm/shared';
import { randomUUID } from 'node:crypto';

export const PROPERTY_TYPES: readonly PropertyType[] = [
  'single_family',
  'condo',
  'townhome',
  'multifamily',
  'commercial',
  'land',
  'other',
];

export const OCCUPANCY_STATUSES: readonly OccupancyStatus[] = [
  'occupied',
  'vacant',
  'under_maintenance',
];

export const CONDITION_RATINGS: readonly ConditionRating[] = [
  'excellent',
  'good',
  'fair',
  'poor',
  'needs_rehab',
];

export const MAINTENANCE_CATEGORIES: readonly MaintenanceCategory[] = [
  'general',
  'plumbing',
  'electrical',
  'hvac',
  'roofing',
  'appliance',
  'exterior',
  'inspection',
  'other',
];

export const MAINTENANCE_STATUSES: readonly MaintenanceStatus[] = [
  'scheduled',
  'in_progress',
  'completed',
];

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function emptyToNull(value: unknown): string | null {
  if (value == null) {
    return null;
  }
  if (typeof value !== 'string') {
    throw new BadRequestException('Expected a text value');
  }
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

export function requiredText(value: unknown, field: string): string {
  const normalized = emptyToNull(value);
  if (!normalized) {
    throw new BadRequestException(`${field} is required`);
  }
  return normalized;
}

export function optionalUuid(value: unknown, field: string): string | null {
  if (value != null && typeof value !== 'string') {
    throw new BadRequestException(`${field} must be a valid id`);
  }
  const normalized = emptyToNull(value ?? null);
  if (normalized == null) {
    return null;
  }
  if (!UUID_PATTERN.test(normalized)) {
    throw new BadRequestException(`${field} must be a valid id`);
  }
  return normalized;
}

export function optionalDate(value: unknown, field: string): string | null {
  if (value == null || value === '') {
    return null;
  }
  if (typeof value !== 'string') {
    throw new BadRequestException(`${field} must be a date`);
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  if (!DATE_PATTERN.test(trimmed) || !isRealCalendarDate(trimmed)) {
    throw new BadRequestException(`${field} must be a valid date`);
  }
  return trimmed;
}

export function requireRouteUuid(value: string, field: string): string {
  if (!UUID_PATTERN.test(value)) {
    throw new BadRequestException(`${field} must be a valid id`);
  }
  return value;
}

function isRealCalendarDate(value: string): boolean {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function optionalNumber(
  value: unknown,
  field: string,
  options: {
    min?: number;
    max?: number;
    integer?: boolean;
  } = {},
): number | null {
  if (value == null || value === '') {
    return null;
  }
  if (typeof value === 'string' && value.trim() === '') {
    return null;
  }
  const parsed =
    typeof value === 'number'
      ? value
      : typeof value === 'string'
        ? Number(value.trim().replace(/,/g, ''))
        : Number.NaN;
  if (!Number.isFinite(parsed)) {
    throw new BadRequestException(`${field} must be a number`);
  }
  if (options.integer && !Number.isInteger(parsed)) {
    throw new BadRequestException(`${field} must be a whole number`);
  }
  if (options.min != null && parsed < options.min) {
    throw new BadRequestException(`${field} is out of range`);
  }
  if (options.max != null && parsed > options.max) {
    throw new BadRequestException(`${field} is out of range`);
  }
  return parsed;
}

export function optionalEnum<T extends string>(
  value: unknown,
  field: string,
  allowed: readonly T[],
): T | null {
  if (value != null && typeof value !== 'string') {
    throw new BadRequestException(`${field} is invalid`);
  }
  const normalized = emptyToNull(value ?? null);
  if (normalized == null) {
    return null;
  }
  if (!allowed.includes(normalized as T)) {
    throw new BadRequestException(`${field} is invalid`);
  }
  return normalized as T;
}

export function normalizeAppliances(value: unknown): PropertyAppliance[] {
  if (value == null) {
    return [];
  }
  if (!Array.isArray(value)) {
    throw new BadRequestException('Appliances must be a list');
  }

  return value.map((item, index) => {
    if (!item || typeof item !== 'object') {
      throw new BadRequestException(`Appliance ${index + 1} is invalid`);
    }
    const row = item as Record<string, unknown>;
    const name = requiredText(row.name, 'Appliance name');
    const id =
      optionalUuid(row.id ?? null, 'Appliance id') ?? randomUUID();
    const warrantyExpiresOn = optionalDate(
      row.warrantyExpiresOn ?? null,
      'Warranty expiry',
    );
    return { id, name, warrantyExpiresOn };
  });
}

export interface NormalizedPropertyWrite {
  name?: string;
  addressLine1?: string;
  city?: string;
  region?: string;
  postalCode?: string;
  latitude?: number | null;
  longitude?: number | null;
  propertyType?: PropertyType | null;
  bedrooms?: number | null;
  bathrooms?: number | null;
  livingAreaSqft?: number | null;
  lotSizeSqft?: number | null;
  yearBuilt?: number | null;
  parkingGarage?: string | null;
  purchasePrice?: number | null;
  purchaseDate?: string | null;
  estimatedMarketValue?: number | null;
  loanBalance?: number | null;
  lenderName?: string | null;
  loanInterestRate?: number | null;
  loanMaturityDate?: string | null;
  monthlyMortgagePayment?: number | null;
  monthlyRent?: number | null;
  occupancyStatus?: OccupancyStatus | null;
  leaseStartDate?: string | null;
  leaseEndDate?: string | null;
  securityDeposit?: number | null;
  currentResidentId?: string | null;
  annualPropertyTax?: number | null;
  insuranceCarrier?: string | null;
  annualInsurancePremium?: number | null;
  insuranceRenewalDate?: string | null;
  hoaName?: string | null;
  monthlyHoaDues?: number | null;
  hoaContact?: string | null;
  conditionRating?: ConditionRating | null;
  roofInstallYear?: number | null;
  hvacInstallYear?: number | null;
  lastInspectionDate?: string | null;
  appliances?: PropertyAppliance[];
}

const OPTIONAL_KEYS = [
  'latitude',
  'longitude',
  'propertyType',
  'bedrooms',
  'bathrooms',
  'livingAreaSqft',
  'lotSizeSqft',
  'yearBuilt',
  'parkingGarage',
  'purchasePrice',
  'purchaseDate',
  'estimatedMarketValue',
  'loanBalance',
  'lenderName',
  'loanInterestRate',
  'loanMaturityDate',
  'monthlyMortgagePayment',
  'monthlyRent',
  'occupancyStatus',
  'leaseStartDate',
  'leaseEndDate',
  'securityDeposit',
  'currentResidentId',
  'annualPropertyTax',
  'insuranceCarrier',
  'annualInsurancePremium',
  'insuranceRenewalDate',
  'hoaName',
  'monthlyHoaDues',
  'hoaContact',
  'conditionRating',
  'roofInstallYear',
  'hvacInstallYear',
  'lastInspectionDate',
  'appliances',
] as const;

export function normalizePropertyCreate(
  input: UpsertPropertyInput,
): Required<
  Pick<
    NormalizedPropertyWrite,
    'name' | 'addressLine1' | 'city' | 'region' | 'postalCode'
  >
> &
  NormalizedPropertyWrite {
  const normalized = normalizePropertyPatch(input, { requireCore: true });
  return {
    ...normalized,
    name: normalized.name!,
    addressLine1: normalized.addressLine1!,
    city: normalized.city!,
    region: normalized.region!,
    postalCode: normalized.postalCode!,
  };
}

export function normalizePropertyPatch(
  input: UpdatePropertyInput,
  options: { requireCore?: boolean } = {},
): NormalizedPropertyWrite {
  const result: NormalizedPropertyWrite = {};

  if (options.requireCore || input.name !== undefined) {
    result.name = requiredText(input.name, 'Name');
  }
  if (options.requireCore || input.addressLine1 !== undefined) {
    result.addressLine1 = requiredText(input.addressLine1, 'Address line 1');
  }
  if (options.requireCore || input.city !== undefined) {
    result.city = requiredText(input.city, 'City');
  }
  if (options.requireCore || input.region !== undefined) {
    result.region = requiredText(input.region, 'State / region');
  }
  if (options.requireCore || input.postalCode !== undefined) {
    result.postalCode = requiredText(input.postalCode, 'Postal code');
  }

  if (hasOwn(input, 'latitude')) {
    result.latitude = optionalNumber(input.latitude, 'Latitude', {
      min: -90,
      max: 90,
    });
  }
  if (hasOwn(input, 'longitude')) {
    result.longitude = optionalNumber(input.longitude, 'Longitude', {
      min: -180,
      max: 180,
    });
  }
  if (hasOwn(input, 'propertyType')) {
    result.propertyType = optionalEnum(
      input.propertyType,
      'Property type',
      PROPERTY_TYPES,
    );
  }
  if (hasOwn(input, 'bedrooms')) {
    result.bedrooms = optionalNumber(input.bedrooms, 'Beds', {
      min: 0,
      max: 32767,
      integer: true,
    });
  }
  if (hasOwn(input, 'bathrooms')) {
    result.bathrooms = optionalNumber(input.bathrooms, 'Baths', {
      min: 0,
      max: 999.9,
    });
  }
  if (hasOwn(input, 'livingAreaSqft')) {
    result.livingAreaSqft = optionalNumber(
      input.livingAreaSqft,
      'Living area',
      { min: 0, max: 2147483647, integer: true },
    );
  }
  if (hasOwn(input, 'lotSizeSqft')) {
    result.lotSizeSqft = optionalNumber(input.lotSizeSqft, 'Lot size', {
      min: 0,
      max: 2147483647,
      integer: true,
    });
  }
  if (hasOwn(input, 'yearBuilt')) {
    result.yearBuilt = optionalNumber(input.yearBuilt, 'Year built', {
      min: 1600,
      max: 2100,
      integer: true,
    });
  }
  if (hasOwn(input, 'parkingGarage')) {
    result.parkingGarage = emptyToNull(input.parkingGarage ?? null);
  }
  if (hasOwn(input, 'purchasePrice')) {
    result.purchasePrice = optionalNumber(input.purchasePrice, 'Purchase price', {
      min: 0,
      max: 9_999_999_999.99,
    });
  }
  if (hasOwn(input, 'purchaseDate')) {
    result.purchaseDate = optionalDate(input.purchaseDate, 'Purchase date');
  }
  if (hasOwn(input, 'estimatedMarketValue')) {
    result.estimatedMarketValue = optionalNumber(
      input.estimatedMarketValue,
      'Estimated market value',
      { min: 0, max: 9_999_999_999.99 },
    );
  }
  if (hasOwn(input, 'loanBalance')) {
    result.loanBalance = optionalNumber(input.loanBalance, 'Loan balance', {
      min: 0,
      max: 9_999_999_999.99,
    });
  }
  if (hasOwn(input, 'lenderName')) {
    result.lenderName = emptyToNull(input.lenderName ?? null);
  }
  if (hasOwn(input, 'loanInterestRate')) {
    result.loanInterestRate = optionalNumber(
      input.loanInterestRate,
      'Interest rate',
      { min: 0, max: 100 },
    );
  }
  if (hasOwn(input, 'loanMaturityDate')) {
    result.loanMaturityDate = optionalDate(
      input.loanMaturityDate,
      'Loan maturity date',
    );
  }
  if (hasOwn(input, 'monthlyMortgagePayment')) {
    result.monthlyMortgagePayment = optionalNumber(
      input.monthlyMortgagePayment,
      'Monthly mortgage payment',
      { min: 0, max: 99_999_999.99 },
    );
  }
  if (hasOwn(input, 'monthlyRent')) {
    result.monthlyRent = optionalNumber(input.monthlyRent, 'Monthly rent', {
      min: 0,
      max: 99_999_999.99,
    });
  }
  if (hasOwn(input, 'occupancyStatus')) {
    result.occupancyStatus = optionalEnum(
      input.occupancyStatus,
      'Occupancy status',
      OCCUPANCY_STATUSES,
    );
  }
  if (hasOwn(input, 'leaseStartDate')) {
    result.leaseStartDate = optionalDate(input.leaseStartDate, 'Lease start date');
  }
  if (hasOwn(input, 'leaseEndDate')) {
    result.leaseEndDate = optionalDate(input.leaseEndDate, 'Lease end date');
  }
  if (hasOwn(input, 'securityDeposit')) {
    result.securityDeposit = optionalNumber(
      input.securityDeposit,
      'Security deposit',
      { min: 0, max: 99_999_999.99 },
    );
  }
  if (hasOwn(input, 'currentResidentId')) {
    result.currentResidentId = optionalUuid(
      input.currentResidentId,
      'Current resident',
    );
  }
  if (hasOwn(input, 'annualPropertyTax')) {
    result.annualPropertyTax = optionalNumber(
      input.annualPropertyTax,
      'Annual property tax',
      { min: 0, max: 99_999_999.99 },
    );
  }
  if (hasOwn(input, 'insuranceCarrier')) {
    result.insuranceCarrier = emptyToNull(input.insuranceCarrier ?? null);
  }
  if (hasOwn(input, 'annualInsurancePremium')) {
    result.annualInsurancePremium = optionalNumber(
      input.annualInsurancePremium,
      'Annual insurance premium',
      { min: 0, max: 99_999_999.99 },
    );
  }
  if (hasOwn(input, 'insuranceRenewalDate')) {
    result.insuranceRenewalDate = optionalDate(
      input.insuranceRenewalDate,
      'Insurance renewal date',
    );
  }
  if (hasOwn(input, 'hoaName')) {
    result.hoaName = emptyToNull(input.hoaName ?? null);
  }
  if (hasOwn(input, 'monthlyHoaDues')) {
    result.monthlyHoaDues = optionalNumber(input.monthlyHoaDues, 'HOA dues', {
      min: 0,
      max: 99_999_999.99,
    });
  }
  if (hasOwn(input, 'hoaContact')) {
    result.hoaContact = emptyToNull(input.hoaContact ?? null);
  }
  if (hasOwn(input, 'conditionRating')) {
    result.conditionRating = optionalEnum(
      input.conditionRating,
      'Condition rating',
      CONDITION_RATINGS,
    );
  }
  if (hasOwn(input, 'roofInstallYear')) {
    result.roofInstallYear = optionalNumber(
      input.roofInstallYear,
      'Roof install year',
      { min: 1900, max: 2100, integer: true },
    );
  }
  if (hasOwn(input, 'hvacInstallYear')) {
    result.hvacInstallYear = optionalNumber(
      input.hvacInstallYear,
      'HVAC install year',
      { min: 1900, max: 2100, integer: true },
    );
  }
  if (hasOwn(input, 'lastInspectionDate')) {
    result.lastInspectionDate = optionalDate(
      input.lastInspectionDate,
      'Last inspection date',
    );
  }
  if (hasOwn(input, 'appliances')) {
    result.appliances = normalizeAppliances(input.appliances);
  }

  return result;
}

export function assertLeaseDates(
  leaseStartDate: string | null | undefined,
  leaseEndDate: string | null | undefined,
): void {
  if (leaseStartDate && leaseEndDate && leaseEndDate < leaseStartDate) {
    throw new BadRequestException(
      'Lease end date must be on or after the lease start date',
    );
  }
}

export function toPropertyRowPatch(
  fields: NormalizedPropertyWrite,
): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  if (fields.name !== undefined) row.name = fields.name;
  if (fields.addressLine1 !== undefined) row.address_line1 = fields.addressLine1;
  if (fields.city !== undefined) row.city = fields.city;
  if (fields.region !== undefined) row.region = fields.region;
  if (fields.postalCode !== undefined) row.postal_code = fields.postalCode;
  if (fields.latitude !== undefined) row.latitude = fields.latitude;
  if (fields.longitude !== undefined) row.longitude = fields.longitude;
  if (fields.propertyType !== undefined) row.property_type = fields.propertyType;
  if (fields.bedrooms !== undefined) row.bedrooms = fields.bedrooms;
  if (fields.bathrooms !== undefined) row.bathrooms = fields.bathrooms;
  if (fields.livingAreaSqft !== undefined) {
    row.living_area_sqft = fields.livingAreaSqft;
  }
  if (fields.lotSizeSqft !== undefined) row.lot_size_sqft = fields.lotSizeSqft;
  if (fields.yearBuilt !== undefined) row.year_built = fields.yearBuilt;
  if (fields.parkingGarage !== undefined) {
    row.parking_garage = fields.parkingGarage;
  }
  if (fields.purchasePrice !== undefined) row.purchase_price = fields.purchasePrice;
  if (fields.purchaseDate !== undefined) row.purchase_date = fields.purchaseDate;
  if (fields.estimatedMarketValue !== undefined) {
    row.estimated_market_value = fields.estimatedMarketValue;
  }
  if (fields.loanBalance !== undefined) row.loan_balance = fields.loanBalance;
  if (fields.lenderName !== undefined) row.lender_name = fields.lenderName;
  if (fields.loanInterestRate !== undefined) {
    row.loan_interest_rate = fields.loanInterestRate;
  }
  if (fields.loanMaturityDate !== undefined) {
    row.loan_maturity_date = fields.loanMaturityDate;
  }
  if (fields.monthlyMortgagePayment !== undefined) {
    row.monthly_mortgage_payment = fields.monthlyMortgagePayment;
  }
  if (fields.monthlyRent !== undefined) row.monthly_rent = fields.monthlyRent;
  if (fields.occupancyStatus !== undefined) {
    row.occupancy_status = fields.occupancyStatus;
  }
  if (fields.leaseStartDate !== undefined) {
    row.lease_start_date = fields.leaseStartDate;
  }
  if (fields.leaseEndDate !== undefined) row.lease_end_date = fields.leaseEndDate;
  if (fields.securityDeposit !== undefined) {
    row.security_deposit = fields.securityDeposit;
  }
  if (fields.currentResidentId !== undefined) {
    row.current_resident_id = fields.currentResidentId;
  }
  if (fields.annualPropertyTax !== undefined) {
    row.annual_property_tax = fields.annualPropertyTax;
  }
  if (fields.insuranceCarrier !== undefined) {
    row.insurance_carrier = fields.insuranceCarrier;
  }
  if (fields.annualInsurancePremium !== undefined) {
    row.annual_insurance_premium = fields.annualInsurancePremium;
  }
  if (fields.insuranceRenewalDate !== undefined) {
    row.insurance_renewal_date = fields.insuranceRenewalDate;
  }
  if (fields.hoaName !== undefined) row.hoa_name = fields.hoaName;
  if (fields.monthlyHoaDues !== undefined) {
    row.monthly_hoa_dues = fields.monthlyHoaDues;
  }
  if (fields.hoaContact !== undefined) row.hoa_contact = fields.hoaContact;
  if (fields.conditionRating !== undefined) {
    row.condition_rating = fields.conditionRating;
  }
  if (fields.roofInstallYear !== undefined) {
    row.roof_install_year = fields.roofInstallYear;
  }
  if (fields.hvacInstallYear !== undefined) {
    row.hvac_install_year = fields.hvacInstallYear;
  }
  if (fields.lastInspectionDate !== undefined) {
    row.last_inspection_date = fields.lastInspectionDate;
  }
  if (fields.appliances !== undefined) row.appliances = fields.appliances;
  return row;
}

export function normalizeResidentInput(
  input: UpsertResidentInput,
  options: { partial?: boolean } = {},
): { fullName?: string; email?: string | null; phone?: string | null } {
  const result: {
    fullName?: string;
    email?: string | null;
    phone?: string | null;
  } = {};

  if (!options.partial || input.fullName !== undefined) {
    result.fullName = requiredText(input.fullName, 'Full name');
  }
  if (!options.partial || input.email !== undefined) {
    result.email = emptyToNull(input.email ?? null);
  }
  if (!options.partial || input.phone !== undefined) {
    result.phone = emptyToNull(input.phone ?? null);
  }
  return result;
}

export function normalizeMaintenanceInput(
  input: UpsertMaintenanceRecordInput,
  options: { partial?: boolean } = {},
): {
  occurredOn?: string;
  category?: MaintenanceCategory;
  summary?: string;
  vendorName?: string | null;
  cost?: number | null;
  status?: MaintenanceStatus;
  notes?: string | null;
} {
  const result: {
    occurredOn?: string;
    category?: MaintenanceCategory;
    summary?: string;
    vendorName?: string | null;
    cost?: number | null;
    status?: MaintenanceStatus;
    notes?: string | null;
  } = {};

  if (!options.partial || input.occurredOn !== undefined) {
    const occurredOn = optionalDate(input.occurredOn, 'Date');
    if (!occurredOn) {
      throw new BadRequestException('Date is required');
    }
    result.occurredOn = occurredOn;
  }
  if (!options.partial || input.summary !== undefined) {
    result.summary = requiredText(input.summary, 'Summary');
  }
  if (!options.partial || input.category !== undefined) {
    result.category =
      optionalEnum(input.category ?? 'general', 'Category', MAINTENANCE_CATEGORIES) ??
      'general';
  }
  if (!options.partial || input.status !== undefined) {
    result.status =
      optionalEnum(input.status ?? 'completed', 'Status', MAINTENANCE_STATUSES) ??
      'completed';
  }
  if (!options.partial || input.vendorName !== undefined) {
    result.vendorName = emptyToNull(input.vendorName ?? null);
  }
  if (!options.partial || input.cost !== undefined) {
    result.cost = optionalNumber(input.cost, 'Cost', {
      min: 0,
      max: 99_999_999.99,
    });
  }
  if (!options.partial || input.notes !== undefined) {
    result.notes = emptyToNull(input.notes ?? null);
  }
  return result;
}

function hasOwn(input: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(input, key);
}

export function hasOptionalPropertyField(input: UpdatePropertyInput): boolean {
  return OPTIONAL_KEYS.some((key) => hasOwn(input, key));
}
