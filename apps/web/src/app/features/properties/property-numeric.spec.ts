import {
  inspectNumericInput,
  numericFieldError,
  readOptionalNumeric,
} from './property-numeric';

describe('property numeric input', () => {
  it('treats blank input as null and rejects non-numeric strings', () => {
    expect(inspectNumericInput('')).toEqual({
      blank: true,
      invalid: false,
      value: null,
    });
    expect(inspectNumericInput('   ')).toEqual({
      blank: true,
      invalid: false,
      value: null,
    });
    expect(readOptionalNumeric('1,850')).toBe(1850);
    expect(numericFieldError('12abc', 'Monthly rent')).toBe(
      'Monthly rent must be a number',
    );
    expect(numericFieldError('', 'Monthly rent')).toBeNull();
  });
});
