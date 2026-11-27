/** Database the e2e suite drops and recreates; its name must end in `_test`. */
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'mysql://root:root@localhost:3306/config_inventory_test';
