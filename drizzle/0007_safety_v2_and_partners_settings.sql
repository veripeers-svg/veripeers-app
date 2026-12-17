ALTER TABLE `users` ADD COLUMN `last_sign_in_at` integer;
--> statement-breakpoint
ALTER TABLE `users` ADD COLUMN `session_version` integer DEFAULT 1 NOT NULL;
--> statement-breakpoint
ALTER TABLE `profiles` ADD COLUMN `msg_privacy` text DEFAULT 'verified' NOT NULL;
--> statement-breakpoint
ALTER TABLE `profiles` ADD COLUMN `visibility` text DEFAULT 'public' NOT NULL;
--> statement-breakpoint
ALTER TABLE `profiles` ADD COLUMN `is_young` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `profiles` ADD COLUMN `under_review` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `direct_messages` ADD COLUMN `payment_warning` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `community_posts` ADD COLUMN `payment_warning` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
CREATE TABLE `login_attempts` (
  `email` text PRIMARY KEY NOT NULL,
  `fails` integer DEFAULT 0 NOT NULL,
  `locked_until` integer,
  `updated_at` integer NOT NULL
);
--> statement-breakpoint
UPDATE `profiles` SET `visibility` = 'members' WHERE `user_id` IN (SELECT `id` FROM `users` WHERE `role` = 'Mentee');
