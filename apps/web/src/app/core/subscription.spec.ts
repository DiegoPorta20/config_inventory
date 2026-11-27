import type { SubscriptionState } from './models';
import {
  daysRemainingText,
  defaultPaymentAmount,
  effectiveLimit,
  formatDate,
  formatMoney,
  limitText,
  matchesSubscriptionFilter,
  subscriptionBadge,
  todayInLima,
} from './subscription';

describe('subscriptionBadge', () => {
  const cases: [SubscriptionState, string, string][] = [
    ['TRIAL', 'Prueba', 'info'],
    ['ACTIVE', 'Activa', 'success'],
    ['EXPIRING', 'Por vencer', 'warning'],
    ['GRACE', 'En gracia', 'warning'],
    ['EXPIRED', 'Vencida', 'danger'],
    ['SUSPENDED', 'Suspendida', 'warning'],
  ];

  it.each(cases)('maps %s to label "%s" and tone "%s"', (state, label, tone) => {
    expect(subscriptionBadge(state)).toEqual({ label, tone });
  });

  it('tells a manual suspension apart', () => {
    expect(subscriptionBadge('SUSPENDED', 'MANUAL').label).toBe('Suspendida (manual)');
  });

  it('keeps the plain label for other suspension reasons', () => {
    expect(subscriptionBadge('SUSPENDED', 'SUBSCRIPTION_EXPIRED').label).toBe('Suspendida');
    expect(subscriptionBadge('SUSPENDED', null).label).toBe('Suspendida');
  });

  it('ignores the reason for states other than SUSPENDED', () => {
    expect(subscriptionBadge('ACTIVE', 'MANUAL').label).toBe('Activa');
  });
});

describe('daysRemainingText', () => {
  it.each([
    [null, 'Sin vencimiento'],
    [30, 'Vence en 30 días'],
    [2, 'Vence en 2 días'],
    [1, 'Vence mañana'],
    [0, 'Vence hoy'],
    [-1, 'Venció ayer'],
    [-2, 'Venció hace 2 días'],
    [-15, 'Venció hace 15 días'],
  ])('%s -> %s', (days, text) => {
    expect(daysRemainingText(days)).toBe(text);
  });
});

describe('matchesSubscriptionFilter', () => {
  it('shows everything with "all"', () => {
    expect(matchesSubscriptionFilter('ACTIVE', 'all')).toBe(true);
  });

  it('groups expiring, grace and expired as needing attention', () => {
    expect(matchesSubscriptionFilter('EXPIRING', 'attention')).toBe(true);
    expect(matchesSubscriptionFilter('GRACE', 'attention')).toBe(true);
    expect(matchesSubscriptionFilter('EXPIRED', 'attention')).toBe(true);
    expect(matchesSubscriptionFilter('ACTIVE', 'attention')).toBe(false);
    expect(matchesSubscriptionFilter('TRIAL', 'attention')).toBe(false);
  });

  it('filters trials and suspended or expired companies', () => {
    expect(matchesSubscriptionFilter('TRIAL', 'trial')).toBe(true);
    expect(matchesSubscriptionFilter('ACTIVE', 'trial')).toBe(false);
    expect(matchesSubscriptionFilter('SUSPENDED', 'suspended')).toBe(true);
    expect(matchesSubscriptionFilter('EXPIRED', 'suspended')).toBe(true);
    expect(matchesSubscriptionFilter('GRACE', 'suspended')).toBe(false);
  });
});

describe('defaultPaymentAmount', () => {
  it('multiplies the monthly price by the months', () => {
    expect(defaultPaymentAmount(89.9, 3)).toBe(269.7);
    expect(defaultPaymentAmount(50, 12)).toBe(600);
  });

  it('rounds to cents without float noise', () => {
    expect(defaultPaymentAmount(0.1, 3)).toBe(0.3);
    expect(defaultPaymentAmount(19.99, 7)).toBe(139.93);
  });

  it('returns null without a usable price or period', () => {
    expect(defaultPaymentAmount(null, 1)).toBeNull();
    expect(defaultPaymentAmount(undefined, 1)).toBeNull();
    expect(defaultPaymentAmount(0, 1)).toBeNull();
    expect(defaultPaymentAmount(50, 0)).toBeNull();
    expect(defaultPaymentAmount(50, 1.5)).toBeNull();
    expect(defaultPaymentAmount(50, Number.NaN)).toBeNull();
  });
});

describe('limits', () => {
  it('prefers the company override over the plan', () => {
    expect(effectiveLimit(5, 20)).toBe(5);
    expect(effectiveLimit(null, 20)).toBe(20);
    expect(effectiveLimit(null, null)).toBeNull();
  });

  it('writes null as ilimitado', () => {
    expect(limitText(null)).toBe('Ilimitado');
    expect(limitText(1500)).toBe('1,500');
  });
});

describe('formatting', () => {
  it('formats soles with two decimals', () => {
    expect(formatMoney(89.9)).toBe('S/ 89.90');
    expect(formatMoney(1234.5)).toBe('S/ 1,234.50');
  });

  it('formats a calendar date without shifting the day', () => {
    expect(formatDate('2025-03-01')).toBe('01/03/2025');
    expect(formatDate(null)).toBe('—');
  });

  it('computes today in Lima (UTC-5), not in UTC', () => {
    expect(todayInLima(new Date('2025-03-01T03:30:00Z'))).toBe('2025-02-28');
    expect(todayInLima(new Date('2025-03-01T05:00:00Z'))).toBe('2025-03-01');
  });
});
