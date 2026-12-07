import type { AppDatabase } from './index';
import { auditLog } from './schema';

export type AuditAction =
	| 'TOTP_ENROLLED'
	| 'PASSWORD_RESET'
	| 'COMPANY_CREATED'
	| 'COMPANY_RENAMED'
	| 'COMPANY_DELETED'
	| 'MEMBER_ADDED'
	| 'MEMBER_UPDATED'
	| 'MEMBER_REMOVED'
	| 'CATEGORY_CREATED'
	| 'CATEGORY_UPDATED'
	| 'CATEGORY_DELETED'
	| 'EXPENSE_CREATED'
	| 'EXPENSE_UPDATED'
	| 'EXPENSE_DELETED'
	| 'REIMBURSEMENT_APPROVED'
	| 'REIMBURSEMENT_REJECTED'
	| 'REIMBURSEMENT_SETTLED'
	| 'REIMBURSEMENT_CANCELLED'
	| 'REIMBURSEMENT_RESUBMITTED';

export type AuditTargetType =
	'user' | 'company' | 'company_member' | 'category' | 'payment_account' | 'expense';

export interface AuditLogInput {
	actorUserId: string;
	companyId?: string | null;
	action: AuditAction;
	targetType: AuditTargetType;
	targetId: string;
	metadata?: Record<string, unknown>;
}

/**
 * Builds an append-only ISMS audit_log insert query for atomic inclusion inside db.batch([...]).
 * Callers MUST NOT include passwords, TOTP secrets, backup codes, reset tokens, or card numbers in metadata.
 */
export function buildAuditLogInsert(db: AppDatabase, input: AuditLogInput) {
	return db.insert(auditLog).values({
		id: crypto.randomUUID(),
		actorUserId: input.actorUserId,
		companyId: input.companyId ?? null,
		action: input.action,
		targetType: input.targetType,
		targetId: input.targetId,
		metadataJson: input.metadata ? JSON.stringify(input.metadata) : null
	});
}
