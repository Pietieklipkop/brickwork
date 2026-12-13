import { expect, test } from '@playwright/test';
import { blockExternalTurnstile, createMinimalPngBuffer, generateTotpCode } from './helpers/auth';

test.describe('Authentication & Session Handling (AC-10, AC-11)', () => {
	test('unauthenticated access to protected routes redirects to /login', async ({ page }) => {
		await page.goto('/dashboard');
		await expect(page).toHaveURL(/.*\/login/);

		await page.goto('/expenses');
		await expect(page).toHaveURL(/.*\/login/);

		await page.goto('/capture');
		await expect(page).toHaveURL(/.*\/login/);

		await page.goto('/settings');
		await expect(page).toHaveURL(/.*\/login/);
	});

	test('login page has email and password inputs with proper validation attributes', async ({
		page
	}) => {
		await page.goto('/login');

		const emailInput = page.locator('#email');
		await expect(emailInput).toBeVisible();
		await expect(emailInput).toHaveAttribute('type', 'email');
		await expect(emailInput).toHaveAttribute('required', '');

		const passwordInput = page.locator('#password');
		await expect(passwordInput).toBeVisible();
		await expect(passwordInput).toHaveAttribute('type', 'password');
		await expect(passwordInput).toHaveAttribute('required', '');

		// Links to register and forgot password
		await expect(page.locator('a[href="/register"]')).toBeVisible();
		await expect(page.locator('a[href="/forgot-password"]')).toBeVisible();
	});

	test('register page has cycle start day input bounded 1 to 28 (AC-06, AC-11)', async ({
		page
	}) => {
		await page.goto('/register');

		const cycleSelect = page.locator('#monthStartDay');
		await expect(cycleSelect).toBeVisible();
		const options = cycleSelect.locator('option');
		await expect(options).toHaveCount(28);
	});

	test('register page input placeholders are fully anonymized', async ({ page }) => {
		await page.goto('/register');

		const nameInput = page.locator('#name');
		await expect(nameInput).toBeVisible();
		await expect(nameInput).toHaveAttribute('placeholder', 'John Doe');

		const emailInput = page.locator('#email');
		await expect(emailInput).toBeVisible();
		await expect(emailInput).toHaveAttribute('placeholder', 'john.doe@example.com');
	});

	test('forgot password page accepts email and submits request', async ({ page }) => {
		await blockExternalTurnstile(page);
		await page.goto('/forgot-password');

		const emailInput = page.locator('#email');
		await emailInput.fill('user@example.com');

		const submitBtn = page.locator('button[type="submit"]');
		await submitBtn.click();

		await expect(page.getByText(/If an account exists|reset link/i)).toBeVisible();
	});
});

test.describe('Authenticated Registration, Mandatory 2FA Gate & Challenge (TEST-US-001, TEST-US-002, TEST-US-003)', () => {
	test('enforces /2fa/setup gate, rejects invalid TOTP, unlocks dashboard on valid TOTP, and challenges on re-login', async ({
		page
	}) => {
		const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
		const email = `auth-e2e-${suffix}@example.com`;
		const password = 'SecurePassword123!';

		await blockExternalTurnstile(page);
		await page.goto('/register');

		await page.locator('#name').fill('Auth E2E User');
		await page.locator('#email').fill(email);
		await page.locator('#password').fill(password);
		await page.locator('#monthStartDay').selectOption('25');
		await page.getByRole('button', { name: 'Create Account' }).click();

		await expect(page).toHaveURL(/\/2fa\/setup/);

		// Navigating to /dashboard before 2FA enrollment redirects back to /2fa/setup
		await page.goto('/dashboard');
		await expect(page).toHaveURL(/\/2fa\/setup/);

		// API endpoint returns 403 TWO_FACTOR_SETUP_REQUIRED before 2FA enrollment
		const apiRes = await page.request.post('/api/extract', {
			headers: { origin: new URL(page.url()).origin },
			multipart: {
				image: {
					name: 'receipt.png',
					mimeType: 'image/png',
					buffer: createMinimalPngBuffer()
				}
			}
		});
		expect(apiRes.status()).toBe(403);
		const apiBody = await apiRes.json();
		expect(apiBody.error).toBe('TWO_FACTOR_SETUP_REQUIRED');

		// Begin TOTP enrollment
		await page.locator('#password').fill(password);
		await page.getByRole('button', { name: /Generate Authenticator QR/i }).click();

		const secretEl = page.locator('code');
		await expect(secretEl).toBeVisible();
		const totpSecret = (await secretEl.innerText()).trim();
		const firstBackupCode = (
			await page.locator('.grid.grid-cols-2 > div').first().innerText()
		).trim();
		expect(firstBackupCode.length).toBeGreaterThan(4);

		// Invalid TOTP code is rejected and keeps user on /2fa/setup
		const validCode = generateTotpCode(totpSecret);
		const invalidCode = String((Number(validCode) + 1) % 1_000_000).padStart(6, '0');
		await page.locator('#code').fill(invalidCode);
		await page.getByRole('button', { name: /Verify & Activate 2FA/i }).click();
		await expect(page.locator('[role="alert"]')).toBeVisible();
		await expect(page).toHaveURL(/\/2fa\/setup/);

		// Valid TOTP code unlocks (app) routes
		await page.locator('#code').fill(generateTotpCode(totpSecret));
		await page.getByRole('button', { name: /Verify & Activate 2FA/i }).click();
		await expect(page).toHaveURL(/\/dashboard/);

		// Sign out and sign back in -> must pass /2fa/verify challenge
		await page.getByRole('button', { name: 'Sign out' }).click();
		await expect(page).toHaveURL(/\/login/);

		await page.locator('#email').fill(email);
		await page.locator('#password').fill(password);
		await page.getByRole('button', { name: 'Sign In' }).click();
		await expect(page).toHaveURL(/\/2fa\/verify/);

		// Verify backup code login works on /2fa/verify (TEST-US-003)
		await page.getByRole('button', { name: /Use a backup code instead/i }).click();
		await page.locator('#code').fill(firstBackupCode);
		await page.getByRole('button', { name: /Verify & Sign In/i }).click();
		await expect(page).toHaveURL(/\/dashboard/);
	});
});
