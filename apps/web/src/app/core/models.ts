export interface Admin {
  id: number;
  email: string;
  name: string;
}

export type CompanyStatus = 'ACTIVE' | 'SUSPENDED';

export interface CompanyBranding {
  appName: string;
  tagline: string | null;
  primaryColor: string;
  accentColor: string | null;
}

/** `null` = not set on the company: the plan's limit applies (or no limit without a plan). */
export interface CompanyLimits {
  maxUsers: number | null;
  maxProducts: number | null;
}

export interface CompanyConfig {
  branding: CompanyBranding;
  modules: string[];
  permissions: { PERSONAL: string[] };
  limits: CompanyLimits;
}

export type SuspensionReason = 'SUBSCRIPTION_EXPIRED' | 'MANUAL';

export type SubscriptionState = 'TRIAL' | 'ACTIVE' | 'EXPIRING' | 'GRACE' | 'EXPIRED' | 'SUSPENDED';

export interface PlanSnapshot {
  id: number;
  name: string;
  maxUsers: number | null;
  maxProducts: number | null;
}

export interface Subscription {
  plan: PlanSnapshot | null;
  isTrial: boolean;
  /** `YYYY-MM-DD`; null = never expires. */
  validUntil: string | null;
  graceDays: number;
  graceUntil: string | null;
  daysRemaining: number | null;
  state: SubscriptionState;
}

export interface CompanySummary {
  id: number;
  slug: string;
  name: string;
  /** Effective status: an expired subscription already counts as suspended. */
  status: CompanyStatus;
  suspendedReason: SuspensionReason | null;
  config: CompanyConfig;
  effectiveLimits: CompanyLimits;
  plan: PlanSnapshot | null;
  isTrial: boolean;
  validUntil: string | null;
  graceDays: number;
  subscription: Subscription;
  hasLogo: boolean;
  hasFavicon: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Company extends CompanySummary {
  logoDataUrl: string | null;
  faviconDataUrl: string | null;
}

export interface CatalogModule {
  key: string;
  adminOnly: boolean;
  permissions: string[];
}

export interface Plan {
  id: number;
  name: string;
  description: string | null;
  priceMonthlyPen: number;
  /** null = ilimitado. */
  maxUsers: number | null;
  maxProducts: number | null;
  isActive: boolean;
  companyCount: number;
  createdAt: string;
  updatedAt: string;
}

export type PaymentMethod = 'YAPE' | 'PLIN' | 'TRANSFER' | 'CASH' | 'CARD' | 'OTHER';

export interface Payment {
  id: number;
  companyId: number;
  amountPen: number;
  method: PaymentMethod;
  reference: string | null;
  paidAt: string;
  periodMonths: number;
  note: string | null;
  createdBy: number;
  createdAt: string;
}

export interface ProvisionedAdmin {
  id: number;
  email: string;
  name: string;
}
