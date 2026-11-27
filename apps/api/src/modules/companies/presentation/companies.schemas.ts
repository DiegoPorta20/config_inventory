import { z } from 'zod';
import { isCalendarDate } from '../../../shared/domain/calendar-date.js';
import { GRANTABLE_PERMISSIONS, MODULE_KEYS } from '../../catalog/domain/catalog.js';
import { COMPANY_STATUSES, RESERVED_SLUGS, SLUG_PATTERN } from '../domain/company.js';
import { checkImageDataUrl, MAX_IMAGE_BASE64_CHARS } from '../domain/image-data-url.js';

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Expected a #RRGGBB color');

const unique = (values: string[]) => new Set(values).size === values.length;

const maxUsers = z.number().int().min(1).max(100_000).nullable();
const maxProducts = z.number().int().min(1).max(10_000_000).nullable();

export const createCompanySchema = z.strictObject({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(SLUG_PATTERN, 'Use 3-60 lowercase letters, digits or hyphens')
    .refine((value) => !RESERVED_SLUGS.has(value), 'This slug is reserved'),
  name: z.string().trim().min(1).max(160),
  planId: z.number().int().positive().nullable().default(null),
  isTrial: z.boolean().default(false),
  /** `YYYY-MM-DD`; null (the default) means the subscription never expires. */
  validUntil: z
    .string()
    .refine(isCalendarDate, 'Use a valid date as YYYY-MM-DD')
    .nullable()
    .default(null),
  graceDays: z.number().int().min(0).max(365).default(5),
});

export const updateCompanySchema = z.strictObject({
  name: z.string().trim().min(1).max(160).optional(),
  status: z.enum(COMPANY_STATUSES).optional(),
  planId: z.number().int().positive().nullable().optional(),
  isTrial: z.boolean().optional(),
  validUntil: z
    .string()
    .refine(isCalendarDate, 'Use a valid date as YYYY-MM-DD')
    .nullable()
    .optional(),
  graceDays: z.number().int().min(0).max(365).optional(),
  /** Explicit limits; null defers to the plan. Only the keys sent are changed. */
  limits: z
    .strictObject({ maxUsers: maxUsers.optional(), maxProducts: maxProducts.optional() })
    .optional(),
});

export const companyConfigSchema = z.strictObject({
  branding: z.strictObject({
    appName: z.string().trim().min(1).max(60),
    tagline: z
      .string()
      .trim()
      .max(120)
      .transform((value) => (value === '' ? null : value))
      .nullable(),
    primaryColor: color,
    accentColor: color.nullable(),
  }),
  modules: z
    .array(z.enum(MODULE_KEYS as [string, ...string[]]))
    .refine(unique, 'Duplicated modules'),
  permissions: z.strictObject({
    PERSONAL: z
      .array(z.enum(GRANTABLE_PERMISSIONS as [string, ...string[]]))
      .refine(unique, 'Duplicated permissions'),
  }),
  limits: z.strictObject({ maxUsers, maxProducts: maxProducts.default(null) }),
});

export const setImageSchema = z.strictObject({
  dataUrl: z
    .string()
    .max(MAX_IMAGE_BASE64_CHARS + 128, 'The image is too large (512 KB maximum)')
    .superRefine((value, ctx) => {
      const check = checkImageDataUrl(value);
      if (!check.ok) ctx.addIssue({ code: 'custom', message: check.reason });
    })
    .nullable(),
});

export const provisionAdminSchema = z.strictObject({
  email: z.string().trim().email().max(190),
  name: z.string().trim().min(1).max(120),
  password: z.string().min(8).max(128),
});

export type CreateCompanyBody = z.infer<typeof createCompanySchema>;
export type UpdateCompanyBody = z.infer<typeof updateCompanySchema>;
export type CompanyConfigBody = z.infer<typeof companyConfigSchema>;
export type SetImageBody = z.infer<typeof setImageSchema>;
export type ProvisionAdminBody = z.infer<typeof provisionAdminSchema>;
