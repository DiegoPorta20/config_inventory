import type { AbstractControl, ValidationErrors } from '@angular/forms';

/** Soles with at most two decimals, like the API accepts. Empty values are left to `required`. */
export function twoDecimals(control: AbstractControl): ValidationErrors | null {
  const value = control.value as number | null;
  if (value === null || value === undefined) return null;
  return Math.abs(value * 100 - Math.round(value * 100)) < 1e-6 ? null : { decimals: true };
}

/** A `YYYY-MM-DD` control value that is not after `max` (also `YYYY-MM-DD`). Empty is valid. */
export function notAfter(max: () => string) {
  return (control: AbstractControl): ValidationErrors | null => {
    const value = control.value as string | null;
    return value && value > max() ? { future: true } : null;
  };
}
