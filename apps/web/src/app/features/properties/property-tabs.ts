export const PROPERTY_TABS: ReadonlyArray<{
  id: 'details' | 'financials' | 'leasing' | 'costs' | 'maintenance';
  label: string;
  description?: string;
}> = [
  { id: 'details', label: 'Details' },
  { id: 'financials', label: 'Financials' },
  { id: 'leasing', label: 'Leasing & Resident' },
  { id: 'costs', label: 'Costs', description: 'Costs: tax, insurance and HOA' },
  { id: 'maintenance', label: 'Maintenance' },
];

export type PropertyTabId = (typeof PROPERTY_TABS)[number]['id'];

export function parsePropertyTab(value: string | null): PropertyTabId {
  return PROPERTY_TABS.some((tab) => tab.id === value)
    ? (value as PropertyTabId)
    : 'details';
}
