import { expect, test } from '@playwright/test';
import { createMinimalPngBuffer, registerAndEnroll2FA } from './helpers/auth';

test.describe('Capture, Mocked AI OCR, Dashboard, Ledger & Entity Switcher (TEST-US-008..019, 025..027)', () => {
	test('captures receipt with mocked AI extraction, verifies dashboard, edits/deletes in ledger, checks R2 proxy, and switches entity', async ({
		page,
		context
	}) => {
		await registerAndEnroll2FA(page);

		// Compute today's SAST date (UTC+2) so it always falls inside the active cycle
		const sastToday = new Intl.DateTimeFormat('en-CA', {
			timeZone: 'Africa/Johannesburg',
			year: 'numeric',
			month: '2-digit',
			day: '2-digit'
		}).format(new Date());

		// 1. Mock POST /api/extract with deterministic AI extraction payload
		await page.route('**/api/extract', async (route) => {
			await route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({
					success: true,
					data: {
						vendorName: 'Woolworths Food E2E',
						amountCents: 24590,
						transactionDate: sastToday,
						confidence: 0.94
					}
				})
			});
		});

		await page.goto('/capture?mode=upload');
		await page.locator('input[type="file"]').setInputFiles({
			name: 'receipt.png',
			mimeType: 'image/png',
			buffer: createMinimalPngBuffer()
		});

		// PreSaveBottomSheet opens with mocked OCR values
		await expect(page.locator('#review-sheet-title')).toBeVisible();
		await expect(page.locator('#review-vendor')).toHaveValue('Woolworths Food E2E');
		await expect(page.locator('#review-amount')).toHaveValue('245.90');

		await page.getByRole('button', { name: 'Save Expense' }).click();
		await expect(page).toHaveURL(/\/dashboard/);

		// 2. Dashboard reflects the non-zero spend
		await expect(page.getByText(/245\.90/).first()).toBeVisible();

		// 3. Test AI extraction fallback ({ success: false, fallback: true })
		await page.unroute('**/api/extract');
		await page.route('**/api/extract', async (route) => {
			await route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({
					success: false,
					fallback: true,
					data: {
						vendorName: '',
						amountCents: 0,
						transactionDate: sastToday,
						confidence: 0
					}
				})
			});
		});

		await page.goto('/capture?mode=upload');
		await page.locator('input[type="file"]').setInputFiles({
			name: 'fallback-receipt.png',
			mimeType: 'image/png',
			buffer: createMinimalPngBuffer()
		});
		await expect(page.locator('#review-sheet-title')).toBeVisible();
		await expect(page.locator('#review-vendor')).toHaveValue('');
		await page.getByRole('button', { name: 'Close review' }).click();

		// 3b. Reject unsupported MIME type and keep upload dropzone active (TEST-US-025)
		await page.locator('input[type="file"]').setInputFiles({
			name: 'malicious.svg',
			mimeType: 'image/svg+xml',
			buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')
		});
		await expect(page.getByRole('alert')).toBeVisible();
		await expect(page.locator('input[type="file"]')).toBeAttached();

		// 4. Navigate to /expenses, filter, inspect private R2 receipt, edit & delete
		await page.goto('/expenses');
		await expect(page.getByText('Woolworths Food E2E')).toBeVisible();

		await page.locator('#filter-vendor').fill('Woolworths');
		await page.getByRole('button', { name: 'Apply Filters' }).click();
		await expect(page).toHaveURL(/vendor=Woolworths/);
		await expect(page.getByText('Woolworths Food E2E')).toBeVisible();

		// Inspect private R2 receipt image via modal and verify 200 + nosniff
		const receiptBtn = page.getByRole('button', {
			name: /View receipt image for Woolworths Food E2E/i
		});
		await expect(receiptBtn).toBeVisible();
		const receiptResponsePromise = page.waitForResponse((res) =>
			res.url().includes('/api/receipts/')
		);
		await receiptBtn.click();
		const receiptResponse = await receiptResponsePromise;
		expect(receiptResponse.status()).toBe(200);
		expect(receiptResponse.headers()['x-content-type-options']).toBe('nosniff');
		const receiptUrlPath = new URL(receiptResponse.url()).pathname;

		await expect(page.getByRole('dialog', { name: /Receipt preview/i })).toBeVisible();
		await page.getByRole('button', { name: 'Close receipt preview' }).click();

		// Edit expense vendor name
		await page.getByRole('button', { name: 'Edit Woolworths Food E2E' }).click();
		await expect(page.locator('#edit-expense-title')).toBeVisible();
		await page.locator('#edit-vendor').fill('Woolworths Updated E2E');
		await page.getByRole('button', { name: 'Save Changes' }).click();
		await expect(page.getByText('Woolworths Updated E2E')).toBeVisible();

		// Delete expense and verify atomic R2 purge (receipt URL returns 404)
		await page.getByRole('button', { name: 'Delete Woolworths Updated E2E' }).click();
		await expect(page.locator('#delete-expense-title')).toBeVisible();
		await page.getByRole('button', { name: 'Delete Expense' }).click();
		await expect(page.getByText('Woolworths Updated E2E')).not.toBeVisible();

		const deletedReceiptRes = await page.request.get(receiptUrlPath);
		expect(deletedReceiptRes.status()).toBe(404);

		// 5. Entity Switcher (TEST-US-018): create a Business entity & switch via CompanyDropdown
		await page.goto('/settings');
		await page.locator('#new-company-name').fill('E2E Holdings Pty Ltd');
		await page.getByRole('button', { name: 'Create' }).click();
		await expect(page.getByRole('button', { name: 'Delete E2E Holdings Pty Ltd' })).toBeVisible();

		await page.goto('/dashboard');
		await page.locator('button[aria-haspopup="true"]').click();
		await page.getByRole('button', { name: /^E2E Holdings Pty Ltd/i }).click();
		await expect(page.locator('button[aria-haspopup="true"]')).toContainText(
			'E2E Holdings Pty Ltd'
		);

		const cookies = await context.cookies();
		const activeCompanyCookie = cookies.find((c) => c.name === 'brickwork_active_company');
		expect(activeCompanyCookie).toBeDefined();
		expect(activeCompanyCookie?.httpOnly).toBe(true);

		// Tampered brickwork_active_company cookie falls back safely to an authorized profile
		const originUrl = new URL(page.url());
		await context.addCookies([
			{
				name: 'brickwork_active_company',
				value: 'unauthorized-company-id-999',
				domain: originUrl.hostname,
				path: '/',
				httpOnly: true,
				sameSite: 'Lax'
			}
		]);
		await page.goto('/dashboard');
		await expect(page).toHaveURL(/\/dashboard/);
		await expect(page.locator('button[aria-haspopup="true"]')).toContainText('Personal');
	});
});
