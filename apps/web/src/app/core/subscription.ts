import type { SubscriptionState, SuspensionReason } from './models';

export type BadgeTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export interface StateBadge {
  label: string;
  /** Suffix of the `badge-*` class. */
  tone: BadgeTone;
}

const STATE_BADGES: Record<SubscriptionState, StateBadge> = {
  TRIAL: { label: 'Prueba', tone: 'info' },
  ACTIVE: { label: 'Activa', tone: 'success' },
  EXPIRING: { label: 'Por vencer', tone: 'warning' },
  GRACE: { label: 'En gracia', tone: 'warning' },
  EXPIRED: { label: 'Vencida', tone: 'danger' },
  SUSPENDED: { label: 'Suspendida', tone: 'warning' },
};

/** Label and tone of a subscription state; a manual suspension is told apart from an expired one. */
export function subscriptionBadge(
  state: SubscriptionState,
  suspendedReason: SuspensionReason | null = null,
): StateBadge {
  if (state === 'SUSPENDED' && suspendedReason === 'MANUAL') {
    return { label: 'Suspendida (manual)', tone: 'warning' };
  }
  return STATE_BADGES[state];
}

const plural = (count: number): string => (count === 1 ? 'día' : 'días');

/** "Vence en 12 días", "Vence hoy", "Venció hace 3 días", or "Sin vencimiento" when there is no date. */
export function daysRemainingText(days: number | null): string {
  if (days === null) return 'Sin vencimiento';
  if (days === 0) return 'Vence hoy';
  if (days === 1) return 'Vence mañana';
  if (days > 1) return `Vence en ${days} ${plural(days)}`;
  if (days === -1) return 'Venció ayer';
  return `Venció hace ${-days} ${plural(-days)}`;
}

export type SubscriptionFilter = 'all' | 'attention' | 'trial' | 'suspended';

export const SUBSCRIPTION_FILTERS: { value: SubscriptionFilter; label: string }[] = [
  { value: 'all', label: 'Todas' },
  { value: 'attention', label: 'Por vencer o vencidas' },
  { value: 'trial', label: 'En prueba' },
  { value: 'suspended', label: 'Suspendidas' },
];

export function matchesSubscriptionFilter(
  state: SubscriptionState,
  filter: SubscriptionFilter,
): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'attention':
      return state === 'EXPIRING' || state === 'GRACE' || state === 'EXPIRED';
    case 'trial':
      return state === 'TRIAL';
    case 'suspended':
      return state === 'SUSPENDED' || state === 'EXPIRED';
  }
}

/** Plan price times the months paid, rounded to cents; null when there is no usable price. */
export function defaultPaymentAmount(
  priceMonthlyPen: number | null | undefined,
  periodMonths: number,
): number | null {
  if (priceMonthlyPen == null || !Number.isInteger(periodMonths) || periodMonths < 1) return null;
  const amount = Math.round(priceMonthlyPen * periodMonths * 100) / 100;
  return amount > 0 ? amount : null;
}

/** The limit a company ends up with: its own override, else the plan's, else unlimited (null). */
export function effectiveLimit(override: number | null, planLimit: number | null): number | null {
  return override ?? planLimit;
}

/** "Ilimitado" for null, otherwise the number with thousands separators. */
export function limitText(limit: number | null): string {
  return limit === null ? 'Ilimitado' : limit.toLocaleString('en-US');
}

export function formatMoney(amount: number): string {
  return `S/ ${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** `YYYY-MM-DD` to `DD/MM/YYYY`, without going through Date so no time zone can shift the day. */
export function formatDate(date: string | null): string {
  if (!date) return '—';
  const [year, month, day] = date.split('-');
  return year && month && day ? `${day}/${month}/${year}` : date;
}

/** Today as `YYYY-MM-DD` in Peru, the business time zone the API uses for subscription dates. */
export function todayInLima(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const part = (type: string): string => parts.find((p) => p.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}
