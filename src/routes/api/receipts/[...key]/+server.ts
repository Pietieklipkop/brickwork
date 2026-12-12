import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { eq, or } from 'drizzle-orm';
import { getDb, expense } from '$lib/server/db';
import { hasCompanyAccess, isCompanyOwner } from '$lib/server/authz';

const UUID_PART = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const RECEIPT_KEY_RE = new RegExp(
	`^receipts\\/(${UUID_PART})\\/\\d{4}\\/\\d{2}\\/${UUID_PART}(-ocr)?\\.(webp|jpg|jpeg|png)$`,
	'i'
);

export const GET: RequestHandler = async ({ params, locals, platform, request }) => {
	if (!locals.user) {
		throw error(401, 'Unauthorized');
	}
	if (locals.user.twoFactorEnabled !== true) {
		throw error(403, 'Two-factor authentication setup is required.');
	}

	const key = params.key;
	if (!key) {
		throw error(400, 'Receipt key is required');
	}

	const match = RECEIPT_KEY_RE.exec(key);
	if (!match) {
		throw error(400, 'Invalid receipt key');
	}
	const companyId = match[1];

	if (!platform?.env?.RECEIPTS_BUCKET) {
		throw error(503, 'Receipt storage service is unavailable');
	}
	if (!platform?.env?.DB) {
		throw error(503, 'Database service is unavailable');
	}

	const db = getDb(platform.env.DB);
	let authorized = await hasCompanyAccess(db, locals.user.id, companyId);

	if (!authorized) {
		const matchedExpense = await db.query.expense.findFirst({
			where: or(eq(expense.receiptImageKey, key), eq(expense.ocrImageKey, key)),
			columns: {
				userId: true,
				isReimbursable: true,
				reimbursableCompanyId: true
			}
		});

		if (matchedExpense) {
			if (matchedExpense.userId === locals.user.id) {
				authorized = true;
			} else if (matchedExpense.isReimbursable && matchedExpense.reimbursableCompanyId) {
				authorized = await isCompanyOwner(db, locals.user.id, matchedExpense.reimbursableCompanyId);
			}
		}
	}

	if (!authorized) {
		throw error(403, 'Forbidden: You do not have access to this receipt.');
	}

	const object = await platform.env.RECEIPTS_BUCKET.get(key);
	if (!object) {
		throw error(404, 'Receipt image not found');
	}

	const headers = new Headers();
	object.writeHttpMetadata(headers);
	headers.set('ETag', object.httpEtag);
	headers.set('Cache-Control', 'private, max-age=31536000, immutable');
	headers.set('X-Content-Type-Options', 'nosniff');
	headers.set('Content-Security-Policy', "default-src 'none'; sandbox");
	headers.set('Content-Disposition', 'inline');

	const ifNoneMatch = request.headers.get('If-None-Match');
	if (ifNoneMatch && object.httpEtag && ifNoneMatch === object.httpEtag) {
		await object.body?.cancel?.();
		return new Response(null, { status: 304, headers });
	}

	return new Response(object.body, { headers });
};
