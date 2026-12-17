ALTER TABLE `users` ADD COLUMN `is_deleted` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `profiles` ADD COLUMN `deleted_at` integer;
