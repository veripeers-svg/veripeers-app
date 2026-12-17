ALTER TABLE `conversations` ADD COLUMN `status` text DEFAULT 'accepted' NOT NULL;
--> statement-breakpoint
ALTER TABLE `conversations` ADD COLUMN `requested_by_user_id` integer;
--> statement-breakpoint
ALTER TABLE `conversations` ADD COLUMN `is_paused` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `communities` ADD COLUMN `slow_mode` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `community_posts` ADD COLUMN `is_removed` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `reports` ADD COLUMN `target_user_id` integer;
--> statement-breakpoint
ALTER TABLE `reports` ADD COLUMN `resolution` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `reports` ADD COLUMN `is_auto` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `reports` ADD COLUMN `sample_text` text DEFAULT '' NOT NULL;
--> statement-breakpoint
CREATE TABLE `user_safety` (
  `user_id` integer PRIMARY KEY NOT NULL,
  `strikes` integer DEFAULT 0 NOT NULL,
  `restricted_until` integer,
  `is_suspended` integer DEFAULT 0 NOT NULL,
  `pledge_messages` integer DEFAULT 0 NOT NULL,
  `pledge_posts` integer DEFAULT 0 NOT NULL,
  `spam_hold_until` integer,
  FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `blocks` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `blocker_user_id` integer NOT NULL,
  `blocked_user_id` integer NOT NULL,
  `created_at` integer DEFAULT (cast((julianday('now') - 2440587.5)*86400000 as integer)) NOT NULL,
  FOREIGN KEY (`blocker_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
  FOREIGN KEY (`blocked_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `moderation_logs` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `actor_user_id` integer,
  `target_user_id` integer,
  `kind` text DEFAULT 'filter_block' NOT NULL,
  `category` text DEFAULT '' NOT NULL,
  `sample_text` text DEFAULT '' NOT NULL,
  `detail` text DEFAULT '' NOT NULL,
  `is_demo` integer DEFAULT 0 NOT NULL,
  `created_at` integer DEFAULT (cast((julianday('now') - 2440587.5)*86400000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `community_moderation_logs` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `community_id` integer NOT NULL,
  `actor_user_id` integer NOT NULL,
  `action` text DEFAULT '' NOT NULL,
  `target_user_id` integer,
  `target_post_id` integer,
  `detail` text DEFAULT '' NOT NULL,
  `created_at` integer DEFAULT (cast((julianday('now') - 2440587.5)*86400000 as integer)) NOT NULL,
  FOREIGN KEY (`community_id`) REFERENCES `communities`(`id`) ON UPDATE no action ON DELETE no action,
  FOREIGN KEY (`actor_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
