import type {
  ConditionRating,
  OccupancyStatus,
  Property,
  PropertyType,
} from '@re-property-crm/shared';

export const PROPERTY_TYPE_LABELS: Record<PropertyType, string> = {
  single_family: 'Single-family',
  condo: 'Condo',
  townhome: 'Townhome',
  multifamily: 'Multi-family',
  commercial: 'Commercial',
  land: 'Land',
  other: 'Other',
};

export const OCCUPANCY_LABELS: Record<OccupancyStatus, string> = {
  occupied: 'Occupied',
  vacant: 'Vacant',
  under_maintenance: 'Under maintenance',
};

export const CONDITION_LABELS: Record<ConditionRating, string> = {
  excellent: 'Excellent',
  good: 'Good',
  fair: 'Fair',
  poor: 'Poor',
  needs_rehab: 'Needs rehab',
};

export function occupancyBadgeClass(
  status: OccupancyStatus | null,
): string | null {
  if (status === 'occupied') {
    return 'badge badge--success';
  }
  if (status === 'vacant') {
    return 'badge badge--warning';
  }
  if (status === 'under_maintenance') {
    return 'badge badge--info';
  }
  return null;
}

export function physicalSummary(property: Pick<
  Property,
  'propertyType' | 'bedrooms' | 'bathrooms' | 'livingAreaSqft'
>): string | null {
  const parts: string[] = [];
  if (property.propertyType) {
    parts.push(PROPERTY_TYPE_LABELS[property.propertyType]);
  }
  if (property.bedrooms != null) {
    parts.push(`${property.bedrooms} bd`);
  }
  if (property.bathrooms != null) {
    parts.push(`${formatBaths(property.bathrooms)} ba`);
  }
  if (property.livingAreaSqft != null) {
    parts.push(`${formatInteger(property.livingAreaSqft)} sf`);
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

export function locationLine(property: Pick<
  Property,
  'city' | 'region' | 'postalCode'
>): string {
  return `${property.city}, ${property.region} ${property.postalCode}`.trim();
}

export function fullAddress(property: Pick<
  Property,
  'addressLine1' | 'city' | 'region' | 'postalCode'
>): string {
  return `${property.addressLine1}, ${property.city}, ${property.region} ${property.postalCode}`;
}

export function formatInteger(value: number): string {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(
    value,
  );
}

export function formatBaths(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export function formatMoney(
  value: number | null,
  options: { cents?: boolean } = {},
): string | null {
  if (value == null) {
    return null;
  }
  const hasCents = Math.round(value * 100) % 100 !== 0;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: options.cents || hasCents ? 2 : 0,
    maximumFractionDigits: options.cents || hasCents ? 2 : 0,
  }).format(value);
}

export function formatMoneyKpi(value: number | null): string | null {
  if (value == null) {
    return null;
  }
  const formatted = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Math.abs(value));
  if (value < 0) {
    return `−${formatted}`;
  }
  return formatted;
}

export function formatCashFlow(value: number | null): string | null {
  if (value == null) {
    return null;
  }
  const formatted = formatMoneyKpi(Math.abs(value));
  if (value > 0) {
    return `+${formatted}/mo`;
  }
  if (value < 0) {
    return `−${formatted}/mo`;
  }
  return `${formatted}/mo`;
}

export function formatPercent(value: number | null): string | null {
  if (value == null) {
    return null;
  }
  return `${value.toFixed(1)}%`;
}

export function formatRent(value: number | null): string | null {
  const money = formatMoney(value);
  return money ? `${money}/mo` : null;
}

export function formatDisplayDate(value: string | null): string | null {
  if (!value) {
    return null;
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function daysUntil(dateValue: string | null, today = utcToday()): number | null {
  if (!dateValue) {
    return null;
  }
  const from = Date.parse(`${today}T00:00:00.000Z`);
  const to = Date.parse(`${dateValue}T00:00:00.000Z`);
  return Math.round((to - from) / 86_400_000);
}

export function utcToday(): string {
  return new Date().toISOString().slice(0, 10);
}

export function monthlyEquivalent(annual: number | null): string | null {
  if (annual == null) {
    return null;
  }
  return formatMoney(annual / 12, { cents: true });
}

export function parseNumericInput(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const cleaned = trimmed.replace(/[$,%\s]/g, '').replace(/,/g, '');
  if (!cleaned || !/^\d+(\.\d+)?$/.test(cleaned)) {
    return null;
  }
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

export function formatNumericInput(
  value: number | null,
  fractionDigits = 0,
): string {
  if (value == null) {
    return '';
  }
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: Math.max(fractionDigits, 2),
  }).format(value);
}

export function residentInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return '?';
  }
  if (parts.length === 1) {
    return parts[0]!.slice(0, 2).toUpperCase();
  }
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

export function missingCashFlowCosts(property: Property): boolean {
  return (
    property.monthlyRent != null &&
    (property.monthlyMortgagePayment == null ||
      property.monthlyHoaDues == null ||
      property.annualPropertyTax == null ||
      property.annualInsurancePremium == null)
  );
}
