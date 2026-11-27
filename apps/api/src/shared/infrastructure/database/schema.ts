import { sql } from 'drizzle-orm';
import {
  boolean,
  date,
  datetime,
  decimal,
  index,
  int,
  json,
  longtext,
  mysqlTable,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/mysql-core';
import type { CompanyConfig } from '../../../modules/companies/domain/company-config.js';
import type { SuspensionReason } from '../../../modules/companies/domain/company.js';
import type { PaymentMethod } from '../../../modules/payments/domain/payment.js';

const createdAt = () =>
  datetime('created_at', { mode: 'date', fsp: 3 })
    .notNull()
    .default(sql`CURRENT_TIMESTAMP(3)`);

const updatedAt = () =>
  datetime('updated_at', { mode: 'date', fsp: 3 })
    .notNull()
    .default(sql`CURRENT_TIMESTAMP(3)`)
    .$onUpdate(() => new Date());

/** The only people allowed to sign in to this back office. */
export const superAdmins = mysqlTable(
  'super_admins',
  {
    id: int('id').autoincrement().primaryKey(),
    email: varchar('email', { length: 190 }).notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    passwordHash: varchar('password_hash', { length: 255 }).notNull(),
    isActive: boolean('is_active').notNull().default(true),
    lastLoginAt: datetime('last_login_at', { mode: 'date', fsp: 3 }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('super_admins_email_uq').on(t.email)],
);

/** A subscription plan sold to companies. A null limit means unlimited. */
export const plans = mysqlTable(
  'plans',
  {
    id: int('id').autoincrement().primaryKey(),
    name: varchar('name', { length: 80 }).notNull(),
    description: varchar('description', { length: 500 }),
    priceMonthlyPen: decimal('price_monthly_pen', { precision: 12, scale: 2, mode: 'number' })
      .notNull()
      .default(0),
    maxUsers: int('max_users'),
    maxProducts: int('max_products'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('plans_name_uq').on(t.name)],
);

/** A company that uses the inventory app. `id` is the `company_id` inventory stores on its rows. */
export const companies = mysqlTable(
  'companies',
  {
    id: int('id').autoincrement().primaryKey(),
    slug: varchar('slug', { length: 60 }).notNull(),
    name: varchar('name', { length: 160 }).notNull(),
    status: varchar('status', { length: 20 }).notNull().default('ACTIVE'),
    /** Why the company is SUSPENDED. Only SUBSCRIPTION_EXPIRED is lifted automatically (by a payment). */
    suspendedReason: varchar('suspended_reason', { length: 30 }).$type<SuspensionReason>(),
    planId: int('plan_id').references(() => plans.id, { onDelete: 'restrict' }),
    isTrial: boolean('is_trial').notNull().default(false),
    /** Last paid day (calendar date, no time zone). NULL means the subscription never expires. */
    validUntil: date('valid_until', { mode: 'string' }),
    /** Days after validUntil during which the company still works. */
    graceDays: int('grace_days').notNull().default(5),
    config: json('config').$type<CompanyConfig>().notNull(),
    logoDataUrl: longtext('logo_data_url'),
    faviconDataUrl: longtext('favicon_data_url'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('companies_slug_uq').on(t.slug)],
);

/** Money received from a company; each payment extends the company's validUntil. */
export const payments = mysqlTable(
  'payments',
  {
    id: int('id').autoincrement().primaryKey(),
    companyId: int('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'restrict' }),
    amountPen: decimal('amount_pen', { precision: 12, scale: 2, mode: 'number' }).notNull(),
    method: varchar('method', { length: 20 }).notNull().$type<PaymentMethod>(),
    reference: varchar('reference', { length: 120 }),
    paidAt: date('paid_at', { mode: 'string' }).notNull(),
    periodMonths: int('period_months').notNull(),
    note: varchar('note', { length: 500 }),
    createdBy: int('created_by')
      .notNull()
      .references(() => superAdmins.id, { onDelete: 'restrict' }),
    createdAt: createdAt(),
  },
  (t) => [index('payments_company_paid_idx').on(t.companyId, t.paidAt)],
);
