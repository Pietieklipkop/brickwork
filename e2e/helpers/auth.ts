import { createHmac } from 'node:crypto';
import { expect, type Page } from '@playwright/test';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/**
 * Decodes a Base32-encoded TOTP secret into a raw Buffer.
 */
function base32ToBuffer(secret: string): Buffer {
	const cleaned = secret.toUpperCase().replace(/[\s=]/g, '');
	let bits = 0;
	let value = 0;
	const bytes: number[] = [];

	for (const char of cleaned) {
		const idx = BASE32_ALPHABET.indexOf(char);
		if (idx === -1) {
			throw new Error(`Invalid Base32 character in TOTP secret: ${char}`);
		}
		value = (value << 5) | idx;
		bits += 5;
		if (bits >= 8) {
			bytes.push((value >>> (bits - 8)) & 0xff);
			bits -= 8;
		}
	}

	return Buffer.from(bytes);
}

/**
 * Generates a 6-digit RFC 6238 TOTP code for a Base32 secret.
 */
export function generateTotpCode(base32Secret: string, timeStepOffset = 0): string {
	const key = base32ToBuffer(base32Secret);
	const counter = Math.floor(Date.now() / 1000 / 30) + timeStepOffset;
	const counterBuf = Buffer.alloc(8);
	counterBuf.writeBigUInt64BE(BigInt(counter));

	const hmac = createHmac('sha1', key).update(counterBuf).digest();
	const offset = hmac[hmac.length - 1] & 0x0f;
	const binary =
		((hmac[offset] & 0x7f) << 24) |
		((hmac[offset + 1] & 0xff) << 16) |
		((hmac[offset + 2] & 0xff) << 8) |
		(hmac[offset + 3] & 0xff);

	return String(binary % 1_000_000).padStart(6, '0');
}

/**
 * Aborts external Cloudflare Turnstile script requests so TurnstileWidget
 * deterministically emits the localhost dummy token without network flakiness.
 */
export async function blockExternalTurnstile(page: Page): Promise<void> {
	await page.route('https://challenges.cloudflare.com/**', (route) => route.abort());
}

export interface EnrolledUser {
	name: string;
	email: string;
	password: string;
	totpSecret: string;
}

/**
 * Registers a fresh user via `/register`, enrolls mandatory TOTP 2FA on `/2fa/setup`,
 * and waits until the user lands on `/dashboard`.
 */
export async function registerAndEnroll2FA(
	page: Page,
	options: {
		name?: string;
		email?: string;
		password?: string;
		monthStartDay?: number;
	} = {}
): Promise<EnrolledUser> {
	const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
	const name = options.name ?? `Test User ${suffix}`;
	const email = options.email ?? `e2e-${suffix}@example.com`;
	const password = options.password ?? 'SecurePass123!';
	const monthStartDay = options.monthStartDay ?? 25;

	await blockExternalTurnstile(page);
	await page.goto('/register');

	await page.locator('#name').fill(name);
	await page.locator('#email').fill(email);
	await page.locator('#password').fill(password);
	await page.locator('#monthStartDay').selectOption(String(monthStartDay));

	await page.getByRole('button', { name: 'Create Account' }).click();
	await expect(page).toHaveURL(/\/2fa\/setup/);

	await page.locator('#password').fill(password);
	await page.getByRole('button', { name: /Generate Authenticator QR/i }).click();

	const secretEl = page.locator('code');
	await expect(secretEl).toBeVisible();
	const totpSecret = (await secretEl.innerText()).trim();
	expect(totpSecret.length).toBeGreaterThan(8);

	const code = generateTotpCode(totpSecret);
	await page.locator('#code').fill(code);
	await page.getByRole('button', { name: /Verify & Activate 2FA/i }).click();
	await expect(page).toHaveURL(/\/dashboard/);

	return { name, email, password, totpSecret };
}

/**
 * Signs in an existing 2FA-enrolled user via `/login` -> `/2fa/verify`.
 */
export async function loginWith2FA(
	page: Page,
	email: string,
	password: string,
	totpSecret: string
): Promise<void> {
	await blockExternalTurnstile(page);
	await page.goto('/login');

	await page.locator('#email').fill(email);
	await page.locator('#password').fill(password);
	await page.getByRole('button', { name: 'Sign In' }).click();

	await expect(page).toHaveURL(/\/2fa\/verify/);
	const code = generateTotpCode(totpSecret);
	await page.locator('#code').fill(code);
	await page.getByRole('button', { name: /Verify & Sign In/i }).click();
	await expect(page).toHaveURL(/\/dashboard/);
}

/**
 * Returns a valid 1x1 transparent PNG buffer for receipt file-upload tests.
 */
export function createMinimalPngBuffer(): Buffer {
	return Buffer.from(
		'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
		'base64'
	);
}
