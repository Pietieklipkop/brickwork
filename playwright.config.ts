import { defineConfig } from '@playwright/test';

export default defineConfig({
	use: {
		baseURL: 'http://127.0.0.1:4173'
	},
	webServer: {
		command: process.env.CI ? 'pnpm preview' : 'pnpm build && pnpm preview',
		url: 'http://127.0.0.1:4173',
		timeout: 120_000,
		reuseExistingServer: !process.env.CI
	},
	testMatch: ['**/*.e2e.{ts,js}', 'e2e/**/*.spec.{ts,js}']
});
