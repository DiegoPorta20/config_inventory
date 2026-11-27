import { describe, expect, it } from 'vitest';
import {
  effectivePersonalPermissions,
  GRANTABLE_PERMISSIONS,
  MODULE_KEYS,
  MODULES,
} from '../../src/modules/catalog/domain/catalog.js';
import {
  defaultConfig,
  normalizeConfig,
} from '../../src/modules/companies/domain/company-config.js';

describe('permission catalog', () => {
  const byKey = (key: string) => MODULES.find((m) => m.key === key);

  it('has the warehouses module with view and manage', () => {
    expect(byKey('warehouses')).toEqual({
      key: 'warehouses',
      adminOnly: false,
      permissions: ['warehouses.view', 'warehouses.manage'],
    });
  });

  it('grants movements.transfer inside movements', () => {
    expect(byKey('movements')?.permissions).toEqual([
      'movements.view',
      'movements.create',
      'movements.transfer',
    ]);
    expect(GRANTABLE_PERMISSIONS).toContain('movements.transfer');
  });

  it('has audit as an admin-only module with no grantable permissions', () => {
    expect(byKey('audit')).toEqual({ key: 'audit', adminOnly: true, permissions: [] });
    expect(GRANTABLE_PERMISSIONS.some((code) => code.startsWith('audit.'))).toBe(false);
  });

  it('keeps the first permission of every grantable module as its view', () => {
    for (const module of MODULES.filter((m) => !m.adminOnly)) {
      expect(module.permissions[0]).toBe(`${module.key}.view`);
    }
  });

  it('implies the view permission of a module when one of its actions is granted', () => {
    expect(effectivePersonalPermissions(['movements'], ['movements.transfer'])).toEqual([
      'movements.transfer',
      'movements.view',
    ]);
    expect(effectivePersonalPermissions(['products'], ['movements.transfer'])).toEqual([]);
  });
});

describe('company config', () => {
  it('enables every module, including warehouses and audit, for new companies', () => {
    const config = defaultConfig('Acme');
    expect(config.modules).toEqual([...MODULE_KEYS]);
    expect(config.modules).toEqual(expect.arrayContaining(['warehouses', 'audit']));
    expect(config.limits).toEqual({ maxUsers: null, maxProducts: null });
  });

  it('tolerates configs stored before limits.maxProducts and the new modules existed', () => {
    const old = {
      branding: { appName: 'Old', primaryColor: '#111111' },
      modules: ['dashboard', 'products'],
      permissions: { PERSONAL: ['products.view'] },
      limits: { maxUsers: 4 },
    };
    const config = normalizeConfig(old, 'Old');
    expect(config.limits).toEqual({ maxUsers: 4, maxProducts: null });
    expect(config.modules).toEqual(['dashboard', 'products']);
    expect(config.branding).toMatchObject({
      appName: 'Old',
      tagline: null,
      accentColor: '#01abce',
    });
  });

  it('falls back to defaults for empty or garbage stored values', () => {
    expect(normalizeConfig(null, 'X').modules).toEqual([...MODULE_KEYS]);
    expect(normalizeConfig({}, 'X').modules).toEqual([...MODULE_KEYS]);
    const garbage = normalizeConfig(
      { modules: 'nope', limits: { maxUsers: -1, maxProducts: 'x' } },
      'X',
    );
    expect(garbage.modules).toEqual([...MODULE_KEYS]);
    expect(garbage.limits).toEqual({ maxUsers: null, maxProducts: null });
  });
});
