import { Component, input } from '@angular/core';
import type { Property } from '@re-property-crm/shared';
import {
  formatCashFlow,
  formatMoneyKpi,
  formatPercent,
  missingCashFlowCosts,
} from './property-format';

@Component({
  selector: 'app-property-kpi-strip',
  templateUrl: './property-kpi-strip.html',
})
export class PropertyKpiStrip {
  readonly property = input<Property | null>(null);
  readonly loading = input(false);

  protected formatMoneyKpi = formatMoneyKpi;
  protected formatPercent = formatPercent;
  protected formatCashFlow = formatCashFlow;
  protected missingCashFlowCosts = missingCashFlowCosts;

  protected ltvHint(): string {
    const property = this.property();
    if (
      property &&
      property.estimatedMarketValue === 0 &&
      property.loanBalance != null
    ) {
      return 'Value must be > $0';
    }
    return 'Add value & loan';
  }

  protected leaseValue(days: number | null): string | null {
    if (days == null) {
      return null;
    }
    if (days === 0) {
      return 'Ends today';
    }
    if (days < 0) {
      const ago = Math.abs(days);
      return `Ended ${ago} day${ago === 1 ? '' : 's'} ago`;
    }
    return `${days} day${days === 1 ? '' : 's'}`;
  }

  protected leaseClass(days: number | null): string {
    if (days == null) {
      return 'kpi-tile__value kpi-tile__value--empty';
    }
    if (days < 0) {
      return 'kpi-tile__value kpi-tile__value--danger';
    }
    if (days <= 60) {
      return 'kpi-tile__value kpi-tile__value--warning';
    }
    return 'kpi-tile__value';
  }
}
