import { GRANTABLE_PERMISSIONS, MODULE_KEYS } from '../../catalog/domain/catalog.js';

export interface CompanyBranding {
  appName: string;
  tagline: string | null;
  primaryColor: string;
  accentColor: string | null;
}

/** `null` means unlimited. */
export interface CompanyLimits {
  maxUsers: number | null;
  maxProducts: number | null;
}

/** What this back office decides for a company; inventory only reads it. */
export interface CompanyConfig {
  branding: CompanyBranding;
  modules: string[];
  permissions: { PERSONAL: string[] };
  /**
   * Explicit per-company limits set by the admin. A non-null value here wins over the plan; null
   * defers to the plan (and to "unlimited" when the company has no plan). See `resolveLimits`.
   */
  limits: CompanyLimits;
}

const HIDDEN_BY_DEFAULT = new Set(['products.costs.view', 'products.prices.view']);

const limitOrNull = (value: unknown): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null;

export function normalizeConfig(stored: unknown, name: string): CompanyConfig {
  const base = defaultConfig(name);
  const raw = (stored ?? {}) as Partial<{
    branding: Partial<CompanyBranding>;
    modules: unknown;
    permissions: { PERSONAL?: unknown };
    limits: { maxUsers?: unknown; maxProducts?: unknown };
  }>;
  const strings = (value: unknown, fallback: string[]): string[] =>
    Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : fallback;
  return {
    branding: {
      appName: raw.branding?.appName ?? base.branding.appName,
      tagline: raw.branding?.tagline ?? null,
      primaryColor: raw.branding?.primaryColor ?? base.branding.primaryColor,
      accentColor: raw.branding?.accentColor ?? base.branding.accentColor,
    },
    modules: strings(raw.modules, base.modules),
    permissions: { PERSONAL: strings(raw.permissions?.PERSONAL, base.permissions.PERSONAL) },
    limits: {
      maxUsers: limitOrNull(raw.limits?.maxUsers),
      maxProducts: limitOrNull(raw.limits?.maxProducts),
    },
  };
}

/**
 * A new company starts with every module (including warehouses and audit), read-only access for
 * staff and no limits of its own.
 */
export function defaultConfig(name: string): CompanyConfig {
  return {
    branding: {
      appName: name,
      tagline: null,
      primaryColor: '#273f85',
      accentColor: '#01abce',
    },
    modules: [...MODULE_KEYS],
    permissions: {
      PERSONAL: GRANTABLE_PERMISSIONS.filter(
        (code) => code.endsWith('.view') && !HIDDEN_BY_DEFAULT.has(code),
      ),
    },
    limits: { maxUsers: null, maxProducts: null },
  };
}
