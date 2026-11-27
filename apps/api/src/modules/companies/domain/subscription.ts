import {
  addDays,
  addMonths,
  daysBetween,
  maxDate,
  type CalendarDate,
} from '../../../shared/domain/calendar-date.js';
import type { CompanyLimits } from './company-config.js';
import type { CompanyStatus, PlanSnapshot, SuspensionReason } from './company.js';

/** A subscription with this many days or fewer left is shown as "expiring". */
export const EXPIRING_SOON_DAYS = 7;

export const SUBSCRIPTION_STATES = [
  'TRIAL',
  'ACTIVE',
  'EXPIRING',
  'GRACE',
  'EXPIRED',
  'SUSPENDED',
] as const;
export type SubscriptionState = (typeof SUBSCRIPTION_STATES)[number];

export interface SubscriptionTerms {
  isTrial: boolean;
  /** NULL = never expires. */
  validUntil: CalendarDate | null;
  graceDays: number;
}

interface Suspendable extends SubscriptionTerms {
  status: CompanyStatus;
  suspendedReason: SuspensionReason | null;
}

/** Last day the company can still use the app: `validUntil` plus the grace days. */
export function graceUntil(terms: SubscriptionTerms): CalendarDate | null {
  return terms.validUntil === null ? null : addDays(terms.validUntil, terms.graceDays);
}

/** True once the grace period is over (`validUntil + graceDays < today`). */
export function isPastGrace(terms: SubscriptionTerms, today: CalendarDate): boolean {
  const limit = graceUntil(terms);
  return limit !== null && limit < today;
}

/** Whole days left until `validUntil` (0 on the last paid day, negative once past it). */
export function daysRemaining(terms: SubscriptionTerms, today: CalendarDate): number | null {
  return terms.validUntil === null ? null : daysBetween(today, terms.validUntil);
}

/**
 * The status inventory must see: a company is suspended when the admin suspended it or when its
 * grace period is over, even if the periodic job has not persisted that yet.
 */
export function effectiveStatus(company: Suspendable, today: CalendarDate): CompanyStatus {
  return company.status === 'SUSPENDED' || isPastGrace(company, today) ? 'SUSPENDED' : 'ACTIVE';
}

export function effectiveSuspensionReason(
  company: Suspendable,
  today: CalendarDate,
): SuspensionReason | null {
  if (company.status === 'SUSPENDED') return company.suspendedReason;
  return isPastGrace(company, today) ? 'SUBSCRIPTION_EXPIRED' : null;
}

export function subscriptionState(company: Suspendable, today: CalendarDate): SubscriptionState {
  const pastGrace = isPastGrace(company, today);
  if (company.status === 'SUSPENDED') {
    return pastGrace && company.suspendedReason === 'SUBSCRIPTION_EXPIRED'
      ? 'EXPIRED'
      : 'SUSPENDED';
  }
  if (pastGrace) return 'EXPIRED';
  const left = daysRemaining(company, today);
  if (left !== null && left < 0) return 'GRACE';
  if (company.isTrial) return 'TRIAL';
  if (left !== null && left <= EXPIRING_SOON_DAYS) return 'EXPIRING';
  return 'ACTIVE';
}

/**
 * The new `validUntil` after a payment: the period starts on whichever is later, today or the
 * current `validUntil`, so paying early never loses days and paying late never backdates.
 * A subscription that never expired (NULL) starts counting from today.
 */
export function extendValidUntil(
  current: CalendarDate | null,
  today: CalendarDate,
  periodMonths: number,
): CalendarDate {
  return addMonths(current === null ? today : maxDate(today, current), periodMonths);
}

/**
 * The limits inventory enforces. An explicit non-null company limit set by the admin wins over the
 * plan; otherwise the plan's limit applies; with neither it is unlimited.
 */
export function resolveLimits(
  overrides: CompanyLimits,
  plan: Pick<PlanSnapshot, 'maxUsers' | 'maxProducts'> | null,
): CompanyLimits {
  return {
    maxUsers: overrides.maxUsers ?? plan?.maxUsers ?? null,
    maxProducts: overrides.maxProducts ?? plan?.maxProducts ?? null,
  };
}
