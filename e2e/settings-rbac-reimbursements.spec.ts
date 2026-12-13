import { expect, test } from '@playwright/test';
import { createMinimalPngBuffer, registerAndEnroll2FA } from './helpers/auth';

test.describe('Settings CRUD, RBAC Negative Checks & Reimbursement State Machine (TEST-US-005, 006, 016, 017, 020, 021)', () => {
	test('enforces multi-entity settings, collaborator RBAC, 409 category delete guard, and full reimbursement lifecycle', async ({
		browser
	}) => {
		const contextA = await browser.newContext();
		const contextB = await browser.newContext();
		const pageA = await contextA.newPage();
		const pageB = await contextB.newPage();

		try {
			const userA = await registerAndEnroll2FA(pageA, { name: 'Owner User A' });
			const userB = await registerAndEnroll2FA(pageB, { name: 'Member User B' });

			// 1. User A configures cycle day, creates Business entity, category, and 4-digit card
			await pageA.goto('/settings');
			await pageA.locator('#settings-cycle-day').fill('15');
			await pageA.getByRole('button', { name: 'Save Cycle Day' }).click();
			await expect(pageA.getByText(/Billing cycle start day updated/i)).toBeVisible();

			// Personal entity cannot be deleted
			await expect(pageA.getByRole('button', { name: 'Delete Personal' })).toHaveCount(0);

			await pageA.locator('#new-company-name').fill('Acme Corp E2E');
			await pageA.getByRole('button', { name: 'Create' }).click();
			await expect(pageA.getByRole('button', { name: 'Delete Acme Corp E2E' })).toBeVisible();

			// Switch User A's active company to Acme Corp E2E
			await pageA.locator('button[aria-haspopup="true"]').click();
			await pageA.getByRole('button', { name: /^Acme Corp E2E/i }).click();
			await expect(pageA.locator('button[aria-haspopup="true"]')).toContainText('Acme Corp E2E');

			// Add Category & Payment Account on Acme Corp E2E
			await pageA.locator('#new-category-name').fill('Equipment E2E');
			await pageA.locator('#new-category-target').fill('5000');
			await pageA.getByRole('button', { name: 'Add Category' }).click();
			await expect(pageA.getByText('Equipment E2E')).toBeVisible();

			await pageA.locator('#new-category-name').fill('Temp Unreferenced E2E');
			await pageA.locator('#new-category-target').fill('500');
			await pageA.getByRole('button', { name: 'Add Category' }).click();
			await expect(pageA.getByText('Temp Unreferenced E2E')).toBeVisible();

			await pageA.locator('#new-account-name').fill('Corp Visa');
			await pageA.locator('#new-account-last4').fill('4242');
			await pageA.getByRole('button', { name: 'Add Account' }).click();
			await expect(pageA.getByText('Corp Visa')).toBeVisible();

			// Delete unreferenced category succeeds
			await pageA.getByRole('button', { name: 'Delete Temp Unreferenced E2E' }).click();
			await expect(pageA.getByText('Temp Unreferenced E2E')).not.toBeVisible();

			// 2. Invite Collaborator: unregistered email fails, registered User B succeeds
			await pageA.locator('#invite-member-email').fill('nonexistent-e2e@example.com');
			await pageA.getByRole('button', { name: 'Invite Member' }).click();
			await expect(
				pageA.getByText(/No registered Brickwork account found with that email/i)
			).toBeVisible();

			await pageA.locator('#invite-member-email').fill(userB.email);
			await pageA.getByRole('button', { name: 'Invite Member' }).click();
			await expect(pageA.getByText(userB.name)).toBeVisible();

			// 3. RBAC negative check: User B (canManageCategories = false) cannot mutate Acme Corp E2E
			await pageB.goto('/settings');
			await pageB.locator('button[aria-haspopup="true"]').click();
			await pageB.getByRole('button', { name: /^Acme Corp E2E/i }).click();
			await expect(pageB.locator('button[aria-haspopup="true"]')).toContainText('Acme Corp E2E');
			await expect(pageB.getByRole('button', { name: 'Add Category' })).toHaveCount(0);

			const acmeCookie = (await contextB.cookies()).find(
				(c) => c.name === 'brickwork_active_company'
			);
			expect(acmeCookie?.value).toBeTruthy();

			const forbiddenCatRes = await pageB.request.post('/settings?/createCategory', {
				headers: { origin: new URL(pageB.url()).origin, accept: 'application/json' },
				form: {
					companyId: acmeCookie!.value,
					name: 'Unauthorized Cat',
					monthlyTargetCents: '100000',
					colorHex: '#10b981'
				}
			});
			const forbiddenBody = await forbiddenCatRes.json();
			expect(forbiddenBody.type).toBe('failure');
			expect(forbiddenBody.status).toBe(403);

			// 4. Category 409 delete guard (User A saves expense in Equipment E2E, then tries to delete it)
			const sastToday = new Intl.DateTimeFormat('en-CA', {
				timeZone: 'Africa/Johannesburg',
				year: 'numeric',
				month: '2-digit',
				day: '2-digit'
			}).format(new Date());

			await pageA.goto('/capture');
			await pageA.getByRole('button', { name: '+ Enter Manually' }).click();
			await pageA.locator('#review-vendor').fill('Referenced Gear Store');
			await pageA.locator('#review-amount').fill('150.00');
			await pageA.locator('#review-date').fill(sastToday);
			await pageA.locator('#review-category').selectOption({ label: 'Equipment E2E' });
			await pageA.getByRole('button', { name: 'Save Expense' }).click();
			await expect(pageA).toHaveURL(/\/dashboard/);

			await pageA.goto('/settings');
			await pageA.getByRole('button', { name: 'Delete Equipment E2E' }).click();
			await expect(pageA.getByText(/Cannot delete|referenced/i)).toBeVisible();

			// 5. Reimbursement state machine: pending -> approved -> settled
			await pageB.goto('/dashboard');
			await pageB.locator('button[aria-haspopup="true"]').click();
			await pageB.getByRole('button', { name: /^Personal/i }).click();
			await expect(pageB.locator('button[aria-haspopup="true"]')).toContainText('Personal');

			await pageB.route('**/api/extract', async (route) => {
				await route.fulfill({
					status: 200,
					contentType: 'application/json',
					body: JSON.stringify({
						success: true,
						data: {
							vendorName: 'Travel Claim E2E',
							amountCents: 32000,
							transactionDate: sastToday,
							confidence: 0.9
						}
					})
				});
			});

			await pageB.goto('/capture?mode=upload');
			await pageB.locator('input[type="file"]').setInputFiles({
				name: 'claim.png',
				mimeType: 'image/png',
				buffer: createMinimalPngBuffer()
			});
			await expect(pageB.locator('#review-sheet-title')).toBeVisible();
			await pageB.locator('#review-reimbursable').check();
			await pageB.locator('#review-reimbursable-company').selectOption({ label: 'Acme Corp E2E' });
			await pageB.getByRole('button', { name: 'Save Expense' }).click();
			await expect(pageB).toHaveURL(/\/dashboard/);

			// User A approves and settles Travel Claim E2E, and verifies private R2 receipt RBAC
			await pageA.goto('/expenses');
			await expect(pageA.getByText('Travel Claim E2E')).toBeVisible();

			const claimReceiptBtn = pageA.getByRole('button', {
				name: /View receipt image for Travel Claim E2E/i
			});
			const claimReceiptResPromise = pageA.waitForResponse((res) =>
				res.url().includes('/api/receipts/')
			);
			await claimReceiptBtn.click();
			const claimReceiptRes = await claimReceiptResPromise;
			expect(claimReceiptRes.status()).toBe(200);
			const claimReceiptPath = new URL(claimReceiptRes.url()).pathname;
			await pageA.getByRole('button', { name: 'Close receipt preview' }).click();

			// Unauthenticated client cannot access private receipt URL (401)
			const unauthContext = await browser.newContext();
			try {
				const unauthReceiptRes = await unauthContext.request.get(claimReceiptPath);
				expect(unauthReceiptRes.status()).toBe(401);
			} finally {
				await unauthContext.close();
			}

			await pageA.getByRole('button', { name: 'Approve' }).first().click();
			await expect(pageA.getByRole('button', { name: 'Mark Settled' }).first()).toBeVisible();

			await pageA.getByRole('button', { name: 'Mark Settled' }).first().click();
			await expect(pageA.getByRole('button', { name: 'Mark Settled' })).toHaveCount(0);

			// 6. Rejection -> Resubmit flow: pending -> rejected -> pending
			await pageB.goto('/capture');
			await pageB.getByRole('button', { name: '+ Enter Manually' }).click();
			await pageB.locator('#review-vendor').fill('Rejected Claim E2E');
			await pageB.locator('#review-amount').fill('99.00');
			await pageB.locator('#review-date').fill(sastToday);
			await pageB.locator('#review-reimbursable').check();
			await pageB.locator('#review-reimbursable-company').selectOption({ label: 'Acme Corp E2E' });
			await pageB.getByRole('button', { name: 'Save Expense' }).click();
			await expect(pageB).toHaveURL(/\/dashboard/);

			await pageA.goto('/expenses');
			await expect(pageA.getByText('Rejected Claim E2E')).toBeVisible();
			await pageA.getByRole('button', { name: 'Reject' }).first().click();
			await expect(pageA.locator('#reject-claim-title')).toBeVisible();
			await pageA.locator('#rejection-notes').fill('Missing VAT invoice');
			await pageA.getByRole('button', { name: 'Confirm Reject' }).click();
			await expect(pageA.getByText('Rejection note: Missing VAT invoice')).toBeVisible();

			await pageB.goto('/expenses');
			await expect(pageB.getByText('Rejection note: Missing VAT invoice')).toBeVisible();
			await pageB.getByRole('button', { name: 'Edit Rejected Claim E2E' }).click();
			await pageB.getByRole('button', { name: 'Resubmit Claim' }).click();
			await expect(pageB.locator('#edit-expense-title')).toHaveCount(0);
			await expect(pageB.getByText('Rejection note: Missing VAT invoice')).toHaveCount(0);

			// Ensure unused userA property doesn't trigger unused-var lint
			expect(userA.email).toContain('@example.com');

			// 7. User A deletes Business entity Acme Corp E2E
			await pageA.goto('/settings');
			await pageA.getByRole('button', { name: 'Delete Acme Corp E2E' }).click();
			await expect(pageA.locator('#delete-company-title')).toBeVisible();
			await pageA.getByRole('button', { name: 'Confirm Delete' }).click();
			await expect(pageA.getByRole('button', { name: 'Delete Acme Corp E2E' })).toHaveCount(0);
		} finally {
			await contextA.close();
			await contextB.close();
		}
	});
});
