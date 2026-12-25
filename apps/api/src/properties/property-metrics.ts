import type { PropertyComputedMetrics } from '@re-property-crm/shared';

export interface PropertyMetricInputs {
  estimatedMarketValue: number | string | null;
  purchasePrice: number | string | null;
  loanBalance: number | string | null;
  monthlyRent: number | string | null;
  monthlyMortgagePayment: number | string | null;
  monthlyHoaDues: number | string | null;
  annualPropertyTax: number | string | null;
  annualInsurancePremium: number | string | null;
  leaseEndDate: string | null;
}

export function toNumberOrNull(
  value: number | string | null | undefined,
): number | null {
  if (value == null || value === '') {
    return null;
  }
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function utcTodayDateOnly(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function calendarDaysBetween(fromDate: string, toDate: string): number {
  const from = Date.parse(`${fromDate}T00:00:00.000Z`);
  const to = Date.parse(`${toDate}T00:00:00.000Z`);
  return Math.round((to - from) / 86_400_000);
}

export function computePropertyMetrics(
  input: PropertyMetricInputs,
  today: string = utcTodayDateOnly(),
): PropertyComputedMetrics {
  const estimatedMarketValue = toNumberOrNull(input.estimatedMarketValue);
  const purchasePrice = toNumberOrNull(input.purchasePrice);
  const loanBalance = toNumberOrNull(input.loanBalance);
  const monthlyRent = toNumberOrNull(input.monthlyRent);
  const monthlyMortgagePayment = toNumberOrNull(input.monthlyMortgagePayment);
  const monthlyHoaDues = toNumberOrNull(input.monthlyHoaDues);
  const annualPropertyTax = toNumberOrNull(input.annualPropertyTax);
  const annualInsurancePremium = toNumberOrNull(input.annualInsurancePremium);

  const equity =
    estimatedMarketValue != null && loanBalance != null
      ? round2(estimatedMarketValue - loanBalance)
      : null;

  const ltv =
    estimatedMarketValue != null &&
    loanBalance != null &&
    estimatedMarketValue > 0
      ? round2((loanBalance / estimatedMarketValue) * 100)
      : null;

  const monthlyCashFlow =
    monthlyRent != null
      ? round2(
          monthlyRent -
            (monthlyMortgagePayment ?? 0) -
            (monthlyHoaDues ?? 0) -
            (annualPropertyTax ?? 0) / 12 -
            (annualInsurancePremium ?? 0) / 12,
        )
      : null;

  const baseValue = estimatedMarketValue ?? purchasePrice;
  const annualNoi =
    monthlyRent != null
      ? monthlyRent * 12 -
        (annualPropertyTax ?? 0) -
        (annualInsurancePremium ?? 0) -
        (monthlyHoaDues ?? 0) * 12
      : null;
  const capRate =
    monthlyRent != null &&
    annualNoi != null &&
    baseValue != null &&
    baseValue > 0
      ? round2((annualNoi / baseValue) * 100)
      : null;

  const daysUntilLeaseEnd = input.leaseEndDate
    ? calendarDaysBetween(today, input.leaseEndDate)
    : null;

  return {
    equity,
    ltv,
    monthlyCashFlow,
    capRate,
    daysUntilLeaseEnd,
  };
}
