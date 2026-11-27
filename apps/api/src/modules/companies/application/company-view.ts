import type { CalendarDate } from '../../../shared/domain/calendar-date.js';
import { effectivePersonalPermissions } from '../../catalog/domain/catalog.js';
import type { CompanyLimits } from '../domain/company-config.js';
import type {
  CompanyProfile,
  CompanyStatus,
  CompanySummary,
  PlanSnapshot,
  SuspensionReason,
} from '../domain/company.js';
import { accentPalette, primaryPalette } from '../domain/palette.js';
import {
  daysRemaining,
  effectiveStatus,
  effectiveSuspensionReason,
  graceUntil,
  resolveLimits,
  subscriptionState,
  type SubscriptionState,
} from '../domain/subscription.js';
import type { Company } from '../domain/company.js';

export interface SubscriptionView {
  plan: PlanSnapshot | null;
  isTrial: boolean;
  validUntil: CalendarDate | null;
  graceDays: number;
  graceUntil: CalendarDate | null;
  /** Whole days until validUntil; negative once past it. */
  daysRemaining: number | null;
  state: SubscriptionState;
}

/**
 * A company as the back office API returns it. `status` is the effective one (an expired
 * subscription already counts as SUSPENDED) and `effectiveLimits` is what inventory enforces;
 * `config.limits` keeps only the admin's explicit overrides so the editor can save them back.
 */
export type CompanyView<T extends CompanySummary = CompanySummary> = Omit<
  T,
  'status' | 'suspendedReason'
> & {
  status: CompanyStatus;
  suspendedReason: SuspensionReason | null;
  effectiveLimits: CompanyLimits;
  subscription: SubscriptionView;
};

export function presentCompany<T extends CompanySummary>(
  company: T,
  today: CalendarDate,
): CompanyView<T> {
  return {
    ...company,
    status: effectiveStatus(company, today),
    suspendedReason: effectiveSuspensionReason(company, today),
    effectiveLimits: resolveLimits(company.config.limits, company.plan),
    subscription: {
      plan: company.plan,
      isTrial: company.isTrial,
      validUntil: company.validUntil,
      graceDays: company.graceDays,
      graceUntil: graceUntil(company),
      daysRemaining: daysRemaining(company, today),
      state: subscriptionState(company, today),
    },
  };
}

/** What inventory reads: permissions and limits resolved, images inlined. */
export function toProfile(company: Company, today: CalendarDate): CompanyProfile {
  const { config } = company;
  return {
    id: company.id,
    slug: company.slug,
    name: company.name,
    status: effectiveStatus(company, today),
    config: {
      branding: {
        appName: config.branding.appName,
        tagline: config.branding.tagline,
        primaryColor: config.branding.primaryColor,
        accentColor: config.branding.accentColor,
        logoUrl: company.logoDataUrl,
        faviconUrl: company.faviconDataUrl,
        palette: {
          primary: primaryPalette(config.branding.primaryColor),
          accent: accentPalette(config.branding.accentColor ?? config.branding.primaryColor),
        },
      },
      modules: config.modules,
      permissions: {
        PERSONAL: effectivePersonalPermissions(config.modules, config.permissions.PERSONAL),
      },
      limits: resolveLimits(config.limits, company.plan),
    },
    subscription: {
      planName: company.plan?.name ?? null,
      isTrial: company.isTrial,
      validUntil: company.validUntil,
      graceUntil: graceUntil(company),
    },
  };
}
