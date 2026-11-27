import { z } from 'zod';
import { penAmount } from '../../../shared/presentation/money.js';

const planFields = {
  name: z.string().trim().min(1).max(80),
  description: z
    .string()
    .trim()
    .max(500)
    .transform((value) => (value === '' ? null : value))
    .nullable(),
  priceMonthlyPen: penAmount,
  maxUsers: z.number().int().min(1).max(100_000).nullable(),
  maxProducts: z.number().int().min(1).max(10_000_000).nullable(),
  isActive: z.boolean(),
};

export const createPlanSchema = z.strictObject({
  name: planFields.name,
  description: planFields.description.default(null),
  priceMonthlyPen: planFields.priceMonthlyPen,
  maxUsers: planFields.maxUsers.default(null),
  maxProducts: planFields.maxProducts.default(null),
  isActive: planFields.isActive.default(true),
});

export const updatePlanSchema = z.strictObject({
  name: planFields.name.optional(),
  description: planFields.description.optional(),
  priceMonthlyPen: planFields.priceMonthlyPen.optional(),
  maxUsers: planFields.maxUsers.optional(),
  maxProducts: planFields.maxProducts.optional(),
  isActive: planFields.isActive.optional(),
});

export type CreatePlanBody = z.infer<typeof createPlanSchema>;
export type UpdatePlanBody = z.infer<typeof updatePlanSchema>;
