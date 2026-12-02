CREATE TABLE `audit_log` (
	`id` text PRIMARY KEY NOT NULL,
	`actor_user_id` text NOT NULL,
	`company_id` text,
	`action` text NOT NULL,
	`target_type` text NOT NULL,
	`target_id` text NOT NULL,
	`metadata_json` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`actor_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`company_id`) REFERENCES `company`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_audit_log_company_time` ON `audit_log` (`company_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_audit_log_actor_time` ON `audit_log` (`actor_user_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `two_factor` (
	`id` text PRIMARY KEY NOT NULL,
	`secret` text NOT NULL,
	`backup_codes` text NOT NULL,
	`user_id` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `two_factor_userId_idx` ON `two_factor` (`user_id`);--> statement-breakpoint
DROP INDEX `idx_expense_reimbursable`;--> statement-breakpoint
ALTER TABLE `expense` ADD `receipt_sha256` text;--> statement-breakpoint
ALTER TABLE `expense` ADD `ocr_sha256` text;--> statement-breakpoint
ALTER TABLE `expense` ADD `reimbursement_status` text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE `expense` ADD `reimbursement_reviewed_by` text REFERENCES user(id) ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE `expense` ADD `reimbursement_reviewed_at` integer;--> statement-breakpoint
ALTER TABLE `expense` ADD `reimbursement_notes` text;--> statement-breakpoint
CREATE INDEX `idx_expense_account_id` ON `expense` (`account_id`);--> statement-breakpoint
CREATE INDEX `idx_expense_reimbursable_company` ON `expense` (`reimbursable_company_id`,`reimbursement_status`);--> statement-breakpoint
CREATE INDEX `idx_expense_reviewed_by` ON `expense` (`reimbursement_reviewed_by`);--> statement-breakpoint
DROP INDEX `idx_password_reset_token_hash`;--> statement-breakpoint
CREATE INDEX `idx_password_reset_user` ON `password_reset_token` (`user_id`);--> statement-breakpoint
ALTER TABLE `user` ADD `two_factor_enabled` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX `idx_ocr_accuracy_expense` ON `ocr_accuracy_log` (`expense_id`);--> statement-breakpoint
CREATE INDEX `idx_ocr_accuracy_user` ON `ocr_accuracy_log` (`user_id`);