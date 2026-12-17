ALTER TABLE `communities` ADD COLUMN `is_partner` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `communities` ADD COLUMN `is_founding_partner` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `communities` ADD COLUMN `about_text` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `communities` ADD COLUMN `partner_city` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `communities` ADD COLUMN `invite_code` text;
--> statement-breakpoint
ALTER TABLE `communities` ADD COLUMN `intake_open` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `communities` ADD COLUMN `pinned_post_id` integer;
--> statement-breakpoint
ALTER TABLE `community_members` ADD COLUMN `via_invite` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `community_posts` ADD COLUMN `is_announcement` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
CREATE TABLE `community_join_requests` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `community_id` integer NOT NULL REFERENCES `communities`(`id`),
  `user_id` integer NOT NULL REFERENCES `users`(`id`),
  `status` text DEFAULT 'pending' NOT NULL,
  `via_invite` integer DEFAULT 0 NOT NULL,
  `created_at` integer NOT NULL,
  `decided_at` integer
);
