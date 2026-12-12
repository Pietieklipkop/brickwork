import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { getDb } from '$lib/server/db';
import { hasCompanyAccess } from '$lib/server/authz';
import { isLocalOrigin } from '$lib/server/turnstile';
import { SwitchCompanySchema } from '$lib/validation/schemas';

export const POST: RequestHandler = async ({ locals, platform, request, cookies, url }) => {
	if (!locals.user) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}
	if (locals.user.twoFactorEnabled !== true) {
		return json({ error: 'TWO_FACTOR_SETUP_REQUIRED' }, { status: 403 });
	}
	if (!platform?.env?.DB) {
		return json({ error: 'Service temporarily unavailable' }, { status: 503 });
	}

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return json({ error: 'Invalid JSON payload' }, { status: 400 });
	}

	const parsed = v.safeParse(SwitchCompanySchema, body);
	if (!parsed.success) {
		return json(
			{ error: parsed.issues[0]?.message || 'Invalid company identifier' },
			{ status: 400 }
		);
	}

	const db = getDb(platform.env.DB);
	const allowed = await hasCompanyAccess(db, locals.user.id, parsed.output.companyId);
	if (!allowed) {
		return json({ error: 'Forbidden' }, { status: 403 });
	}

	cookies.set('brickwork_active_company', parsed.output.companyId, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: !isLocalOrigin(url.origin),
		maxAge: 60 * 60 * 24 * 365
	});

	return json({ success: true, companyId: parsed.output.companyId });
};
