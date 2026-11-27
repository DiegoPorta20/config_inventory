import { z } from 'zod';

/** Soles with at most two decimals, as stored in DECIMAL(12,2). */
export const penAmount = z
  .number()
  .min(0)
  .max(9_999_999_999.99)
  .refine(
    (value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6,
    'Use at most 2 decimals',
  );
