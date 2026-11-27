import {
  MODULE_DESCRIPTIONS,
  MODULE_LABELS,
  PAYMENT_METHOD_LABELS,
  permissionLabel,
} from './labels';

describe('labels', () => {
  it('names the new modules', () => {
    expect(MODULE_LABELS['warehouses']).toBe('Almacenes');
    expect(MODULE_LABELS['audit']).toBe('Auditoría');
  });

  it('describes every labelled module', () => {
    for (const key of Object.keys(MODULE_LABELS)) {
      expect(MODULE_DESCRIPTIONS[key], key).toBeTruthy();
    }
  });

  it('names the transfer permission', () => {
    expect(permissionLabel('movements.transfer')).toBe('Transferir stock entre almacenes');
  });

  it('keeps view and manage labels', () => {
    expect(permissionLabel('warehouses.view')).toBe('Ver');
    expect(permissionLabel('warehouses.manage')).toBe('Crear, editar y eliminar');
  });

  it('names every payment method', () => {
    expect(Object.keys(PAYMENT_METHOD_LABELS).sort()).toEqual(
      ['CARD', 'CASH', 'OTHER', 'PLIN', 'TRANSFER', 'YAPE'].sort(),
    );
  });
});
