import { describe, expect, it } from 'vitest';
import {
  daysRemaining,
  effectiveStatus,
  effectiveSuspensionReason,
  extendValidUntil,
  graceUntil,
  isPastGrace,
  resolveLimits,
  subscriptionState,
} from '../../src/modules/companies/domain/subscription.js';
import type {
  CompanyStatus,
  SuspensionReason,
} from '../../src/modules/companies/domain/company.js';

const company = (
  over: {
    status?: CompanyStatus;
    suspendedReason?: SuspensionReason | null;
    isTrial?: boolean;
    validUntil?: string | null;
    graceDays?: number;
  } = {},
) => ({
  status: 'ACTIVE' as CompanyStatus,
  suspendedReason: null as SuspensionReason | null,
  isTrial: false,
  validUntil: '2026-06-10' as string | null,
  graceDays: 5,
  ...over,
});

describe('grace period', () => {
  it('graceUntil is validUntil plus graceDays, null when it never expires', () => {
    expect(graceUntil(company())).toBe('2026-06-15');
    expect(graceUntil(company({ graceDays: 0 }))).toBe('2026-06-10');
    expect(graceUntil(company({ validUntil: null }))).toBeNull();
    expect(graceUntil(company({ validUntil: '2026-12-30', graceDays: 5 }))).toBe('2027-01-04');
  });

  it('is not past grace up to and including graceUntil', () => {
    expect(isPastGrace(company(), '2026-06-09')).toBe(false);
    expect(isPastGrace(company(), '2026-06-10')).toBe(false); // exactly validUntil
    expect(isPastGrace(company(), '2026-06-11')).toBe(false); // inside the grace days
    expect(isPastGrace(company(), '2026-06-15')).toBe(false); // exactly graceUntil
  });

  it('is past grace the day after graceUntil', () => {
    expect(isPastGrace(company(), '2026-06-16')).toBe(true);
    expect(isPastGrace(company({ graceDays: 0 }), '2026-06-11')).toBe(true);
    expect(isPastGrace(company({ graceDays: 0 }), '2026-06-10')).toBe(false);
  });

  it('never expires with a null validUntil', () => {
    expect(isPastGrace(company({ validUntil: null }), '2099-01-01')).toBe(false);
    expect(effectiveStatus(company({ validUntil: null }), '2099-01-01')).toBe('ACTIVE');
  });
});

describe('effective status and reason', () => {
  it('serves ACTIVE through graceUntil and SUSPENDED/SUBSCRIPTION_EXPIRED after it', () => {
    expect(effectiveStatus(company(), '2026-06-15')).toBe('ACTIVE');
    expect(effectiveStatus(company(), '2026-06-16')).toBe('SUSPENDED');
    expect(effectiveSuspensionReason(company(), '2026-06-15')).toBeNull();
    expect(effectiveSuspensionReason(company(), '2026-06-16')).toBe('SUBSCRIPTION_EXPIRED');
  });

  it('keeps a stored suspension and its reason', () => {
    const manual = company({ status: 'SUSPENDED', suspendedReason: 'MANUAL' });
    expect(effectiveStatus(manual, '2026-01-01')).toBe('SUSPENDED');
    expect(effectiveSuspensionReason(manual, '2026-01-01')).toBe('MANUAL');
    // Manual stays manual even when it is also expired.
    expect(effectiveSuspensionReason(manual, '2026-07-01')).toBe('MANUAL');
  });
});

describe('subscription state', () => {
  it('walks through ACTIVE, EXPIRING, GRACE and EXPIRED', () => {
    expect(subscriptionState(company(), '2026-05-01')).toBe('ACTIVE');
    expect(subscriptionState(company(), '2026-06-02')).toBe('ACTIVE'); // 8 days left
    expect(subscriptionState(company(), '2026-06-03')).toBe('EXPIRING'); // 7 days left
    expect(subscriptionState(company(), '2026-06-10')).toBe('EXPIRING'); // last paid day
    expect(subscriptionState(company(), '2026-06-11')).toBe('GRACE');
    expect(subscriptionState(company(), '2026-06-15')).toBe('GRACE');
    expect(subscriptionState(company(), '2026-06-16')).toBe('EXPIRED');
  });

  it('reports TRIAL until the trial runs out, then GRACE/EXPIRED', () => {
    expect(subscriptionState(company({ isTrial: true }), '2026-06-01')).toBe('TRIAL');
    expect(subscriptionState(company({ isTrial: true }), '2026-06-10')).toBe('TRIAL');
    expect(subscriptionState(company({ isTrial: true }), '2026-06-11')).toBe('GRACE');
    expect(subscriptionState(company({ isTrial: true }), '2026-06-16')).toBe('EXPIRED');
  });

  it('is ACTIVE without an expiry', () => {
    expect(subscriptionState(company({ validUntil: null }), '2090-01-01')).toBe('ACTIVE');
  });

  it('separates a manual suspension from an expiry suspension', () => {
    const manual = company({ status: 'SUSPENDED', suspendedReason: 'MANUAL' });
    expect(subscriptionState(manual, '2026-06-20')).toBe('SUSPENDED');
    const expired = company({ status: 'SUSPENDED', suspendedReason: 'SUBSCRIPTION_EXPIRED' });
    expect(subscriptionState(expired, '2026-06-20')).toBe('EXPIRED');
  });

  it('counts remaining days, negative once past validUntil', () => {
    expect(daysRemaining(company(), '2026-06-10')).toBe(0);
    expect(daysRemaining(company(), '2026-06-08')).toBe(2);
    expect(daysRemaining(company(), '2026-06-12')).toBe(-2);
    expect(daysRemaining(company({ validUntil: null }), '2026-06-12')).toBeNull();
  });
});

describe('extendValidUntil', () => {
  it('starts from today when validUntil is in the past', () => {
    expect(extendValidUntil('2026-01-10', '2026-06-01', 1)).toBe('2026-07-01');
  });

  it('starts from validUntil when it is in the future (paying early loses nothing)', () => {
    expect(extendValidUntil('2026-06-20', '2026-06-01', 1)).toBe('2026-07-20');
    expect(extendValidUntil('2026-06-20', '2026-06-01', 12)).toBe('2027-06-20');
  });

  it('starts from today when validUntil is null', () => {
    expect(extendValidUntil(null, '2026-06-01', 3)).toBe('2026-09-01');
  });

  it('treats today === validUntil as the same start', () => {
    expect(extendValidUntil('2026-06-01', '2026-06-01', 1)).toBe('2026-07-01');
  });

  it('clamps to the last day of shorter months', () => {
    expect(extendValidUntil(null, '2026-01-31', 1)).toBe('2026-02-28');
  });
});

describe('resolveLimits', () => {
  const plan = { maxUsers: 10, maxProducts: 500 };

  it('uses the plan limits when the company has no explicit ones', () => {
    expect(resolveLimits({ maxUsers: null, maxProducts: null }, plan)).toEqual({
      maxUsers: 10,
      maxProducts: 500,
    });
  });

  it('lets an explicit non-null company limit win, per limit', () => {
    expect(resolveLimits({ maxUsers: 3, maxProducts: null }, plan)).toEqual({
      maxUsers: 3,
      maxProducts: 500,
    });
    expect(resolveLimits({ maxUsers: 50, maxProducts: 20 }, plan)).toEqual({
      maxUsers: 50,
      maxProducts: 20,
    });
  });

  it('is unlimited with neither, or when the plan is unlimited', () => {
    expect(resolveLimits({ maxUsers: null, maxProducts: null }, null)).toEqual({
      maxUsers: null,
      maxProducts: null,
    });
    expect(
      resolveLimits({ maxUsers: null, maxProducts: null }, { maxUsers: null, maxProducts: 5 }),
    ).toEqual({ maxUsers: null, maxProducts: 5 });
  });
});
