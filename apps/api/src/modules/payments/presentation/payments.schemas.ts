import { z } from 'zod';
import { isCalendarDate } from '../../../shared/domain/calendar-date.js';
import { penAmount } from '../../../shared/presentation/money.js';
import { PAYMENT_METHODS } from '../domain/payment.js';

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .default(null);

export const registerPaymentSchema = z.strictObject({
  amountPen: penAmount.refine((value) => value > 0, 'The amount must be greater than zero'),
  method: z.enum(PAYMENT_METHODS),
  reference: optionalText(120),
  /** Defaults to today in the business time zone. */
  paidAt: z
    .string()
    .refine(isCalendarDate, 'Use a valid date as YYYY-MM-DD')
    .nullable()
    .default(null),
  periodMonths: z.number().int().min(1).max(36),
  note: optionalText(500),
});

export type RegisterPaymentBody = z.infer<typeof registerPaymentSchema>;
