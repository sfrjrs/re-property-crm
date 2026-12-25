export interface NumericInspection {
  blank: boolean;
  invalid: boolean;
  value: number | null;
}

export function inspectNumericInput(value: string): NumericInspection {
  const trimmed = value.trim();
  if (!trimmed) {
    return { blank: true, invalid: false, value: null };
  }

  const cleaned = trimmed.replace(/[$,%\s]/g, '').replace(/,/g, '');
  if (!cleaned || !/^\d+(\.\d+)?$/.test(cleaned)) {
    return { blank: false, invalid: true, value: null };
  }

  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) {
    return { blank: false, invalid: true, value: null };
  }

  return { blank: false, invalid: false, value: parsed };
}

export function numericFieldError(
  value: string,
  label: string,
  options: { integer?: boolean } = {},
): string | null {
  const inspected = inspectNumericInput(value);
  if (inspected.blank) {
    return null;
  }
  if (inspected.invalid || inspected.value == null) {
    return `${label} must be a number`;
  }
  if (options.integer && !Number.isInteger(inspected.value)) {
    return `${label} must be a whole number`;
  }
  return null;
}

export function readOptionalNumeric(value: string): number | null {
  return inspectNumericInput(value).value;
}
