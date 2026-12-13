import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { blockExternalTurnstile, generateTotpCode } from './helpers/auth';

test.describe('Accessibility Audits & WCAG 2.1 AA Compliance (AC-14)', () => {
	test('login page must have zero detectable WCAG 2.1 AA violations', async ({ page }) => {
		await page.goto('/login');

		// Verify key interactive targets exist
		await expect(page.locator('h1')).toBeVisible();
		const submitButton = page.locator('button[type="submit"]');
		await expect(submitButton).toBeVisible();

		// Run automated axe accessibility audit
		const results = await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
			.analyze();

		expect(results.violations).toEqual([]);
	});

	test('register page must have zero detectable WCAG 2.1 AA violations', async ({ page }) => {
		await page.goto('/register');

		await expect(page.locator('h1')).toBeVisible();
		const results = await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
			.analyze();

		expect(results.violations).toEqual([]);
	});

	test('forgot password page must have zero detectable WCAG 2.1 AA violations', async ({
		page
	}) => {
		await page.goto('/forgot-password');

		await expect(page.locator('h1')).toBeVisible();
		const results = await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
			.analyze();

		expect(results.violations).toEqual([]);
	});

	test('touch targets should have minimum height for mobile usability (AC-13)', async ({
		page
	}) => {
		await page.goto('/login');

		const submitBtn = page.locator('button[type="submit"]');
		const box = await submitBtn.boundingBox();
		expect(box).not.toBeNull();
		if (box) {
			// At least 44-48px height for thumb tap targets
			expect(box.height).toBeGreaterThanOrEqual(48);
		}
	});
});

test.describe('Authenticated WCAG 2.1 AA Audits & Mobile Ergonomics (TEST-US-028)', () => {
	test('2fa/setup, dashboard, expenses, capture, and settings have zero WCAG 2.1 AA violations', async ({
		page
	}) => {
		const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
		const email = `a11y-e2e-${suffix}@example.com`;
		const password = 'SecurePassword123!';

		await blockExternalTurnstile(page);
		await page.goto('/register');
		await page.locator('#name').fill('A11y E2E User');
		await page.locator('#email').fill(email);
		await page.locator('#password').fill(password);
		await page.locator('#monthStartDay').selectOption('25');
		await page.getByRole('button', { name: 'Create Account' }).click();
		await expect(page).toHaveURL(/\/2fa\/setup/);

		// Audit /2fa/setup
		const setupAxe = await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
			.analyze();
		expect(setupAxe.violations).toEqual([]);

		// Complete 2FA enrollment
		await page.locator('#password').fill(password);
		await page.getByRole('button', { name: /Generate Authenticator QR/i }).click();
		await expect(page.locator('code')).toBeVisible();
		const totpSecret = (await page.locator('code').innerText()).trim();
		await page.locator('#code').fill(generateTotpCode(totpSecret));
		await page.getByRole('button', { name: /Verify & Activate 2FA/i }).click();
		await expect(page).toHaveURL(/\/dashboard/);

		// Audit /dashboard and verify BottomTabBar touch target >= 48px
		const dashboardAxe = await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
			.analyze();
		expect(dashboardAxe.violations).toEqual([]);

		const captureTab = page.getByRole('link', { name: /Capture Receipt at Point of Purchase/i });
		const captureBox = await captureTab.boundingBox();
		expect(captureBox).not.toBeNull();
		if (captureBox) {
			expect(captureBox.height).toBeGreaterThanOrEqual(48);
			expect(captureBox.width).toBeGreaterThanOrEqual(48);
		}

		// Audit /expenses
		await page.goto('/expenses');
		const expensesAxe = await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
			.analyze();
		expect(expensesAxe.violations).toEqual([]);

		// Audit /capture (upload mode) and verify aria-live="polite"
		await page.goto('/capture?mode=upload');
		await expect(page.locator('[aria-live="polite"]').first()).toBeAttached();
		const captureAxe = await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
			.analyze();
		expect(captureAxe.violations).toEqual([]);

		// Audit /settings
		await page.goto('/settings');
		const settingsAxe = await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
			.analyze();
		expect(settingsAxe.violations).toEqual([]);
	});
});
