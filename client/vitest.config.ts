import process from 'node:process';
import {playwright} from '@vitest/browser-playwright';
import {defineConfig, mergeConfig} from 'vitest/config';
import viteConfig from './vite.config.ts';

export default mergeConfig(
  viteConfig,
  defineConfig({
    optimizeDeps: {
      include: [
        'lit',
        'lit/decorators.js',
        'lit/directives/class-map.js',
        'lit/directives/keyed.js',
        'lit/directives/repeat.js',
        'lit/directives/style-map.js',
        'd3',
      ],
    },
    test: {
      globals: true,
      include: ['src/**/*.test.ts', 'src/**/*.spec.ts'],
      browser: {
        enabled: true,
        headless: true,
        screenshotFailures: false,
        viewport: {width: 800, height: 600},
        provider: playwright({
          launchOptions: {
            args: process.env.CI ? ['--no-sandbox', '--disable-setuid-sandbox'] : [],
          },
        }),
        instances: [{browser: 'chromium'}],
      },
      // Remove repeating warning message in component tests:
      // Lit is in dev mode. Not recommended for production!
      onConsoleLog(log) {
        if (log.includes('Lit is in dev mode')) {
          return false;
        }
        return undefined;
      },
      coverage: {
        enabled: true,
        provider: 'v8',
        reportsDirectory: 'coverage',
        reporter: ['lcov', 'text-summary'],
        include: ['src/**/*.ts'],
        exclude: [
          'src/**/*.test.ts',
          'src/**/*.spec.ts',
          'src/test-utils.ts',
          'src/gql_types.ts',
        ],
        thresholds: {
          statements: 60,
          branches: 30,
          functions: 60,
          lines: 60,
        },
      },
    },
  })
);
