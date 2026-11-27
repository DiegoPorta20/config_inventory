import type { CalendarDate } from '../../../shared/domain/calendar-date.js';
import type { CompanyConfig, CompanyLimits } from './company-config.js';
import type { Palette } from './palette.js';

export const COMPANY_STATUSES = ['ACTIVE', 'SUSPENDED'] as const;
export type CompanyStatus = (typeof COMPANY_STATUSES)[number];

/**
 * Why a company is SUSPENDED. A payment lifts only SUBSCRIPTION_EXPIRED; MANUAL suspensions (and
 * legacy rows with no reason) stay until the super administrator reactivates the company.
 */
export const SUSPENSION_REASONS = ['MANUAL', 'SUBSCRIPTION_EXPIRED'] as const;
export type SuspensionReason = (typeof SUSPENSION_REASONS)[number];

/** Days a company keeps working after its subscription date, unless set otherwise. */
export const DEFAULT_GRACE_DAYS = 5;

/** The plan fields a company needs; `null` limits mean unlimited. */
export interface PlanSnapshot {
  id: number;
  name: string;
  maxUsers: number | null;
  maxProducts: number | null;
}

/** A company as stored. `status` is the stored status; see `effectiveStatus` for what is served. */
export interface CompanySummary {
  id: number;
  slug: string;
  name: string;
  status: CompanyStatus;
  suspendedReason: SuspensionReason | null;
  /** Only the limits the admin set explicitly; the plan fills the rest (see `resolveLimits`). */
  config: CompanyConfig;
  plan: PlanSnapshot | null;
  isTrial: boolean;
  /** NULL = never expires. */
  validUntil: CalendarDate | null;
  graceDays: number;
  hasLogo: boolean;
  hasFavicon: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface Company extends CompanySummary {
  logoDataUrl: string | null;
  faviconDataUrl: string | null;
}

/** Top-level web routes that a company slug must never shadow. */
export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  'api',
  'admin',
  'login',
  'logout',
  'assets',
  'public',
  'static',
  'health',
  'dashboard',
  'products',
  'categories',
  'cost-centers',
  'warehouses',
  'movements',
  'history',
  'counts',
  'reorder',
  'imports',
  'suppliers',
  'equipment',
  'users',
  'audit',
  'settings',
  'account',
  'more',
]);

export const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,58})[a-z0-9]$/;

export const normalizeSlug = (slug: string): string => slug.trim().toLowerCase();

/** The shape inventory consumes: permissions and limits already resolved, images inlined. */
export interface CompanyProfile {
  id: number;
  slug: string;
  name: string;
  /** Already reflects an expired subscription. */
  status: CompanyStatus;
  config: {
    branding: CompanyConfig['branding'] & {
      logoUrl: string | null;
      faviconUrl: string | null;
      /** Ready-made color scales so every client paints exactly the same shades. */
      palette: { primary: Palette; accent: Palette };
    };
    modules: string[];
    permissions: { PERSONAL: string[] };
    limits: CompanyLimits;
  };
  subscription: {
    planName: string | null;
    isTrial: boolean;
    /** `YYYY-MM-DD`, or null when the subscription never expires. */
    validUntil: CalendarDate | null;
    /** `validUntil` plus the grace days, as `YYYY-MM-DD`. */
    graceUntil: CalendarDate | null;
  };
}
