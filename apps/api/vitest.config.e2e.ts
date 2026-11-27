import { defineConfig } from 'vitest/config';
import { TEST_DATABASE_URL } from './test/test-env.js';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    globalSetup: ['./test/global-setup.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: TEST_DATABASE_URL,
      JWT_ACCESS_SECRET: 'test-access-secret-test-access-secret',
      JWT_REFRESH_SECRET: 'test-refresh-secret-test-refresh-secret',
      SERVICE_API_KEY: 'test-service-api-key-test-service-key',
      INVENTORY_URL: 'http://localhost:9',
      INVENTORY_INTERNAL_KEY: 'test-internal-key-test-internal-key',
      SUPER_ADMIN_EMAIL: 'admin@test.local',
      SUPER_ADMIN_PASSWORD: 'Passw0rd!test',
    },
  },
});
