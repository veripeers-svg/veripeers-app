ALTER TABLE `communities` ADD COLUMN `track` text DEFAULT 'community' NOT NULL;
--> statement-breakpoint
ALTER TABLE `communities` ADD COLUMN `sponsor_opt_in` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `communities` ADD COLUMN `founded_year` integer;
--> statement-breakpoint
ALTER TABLE `community_members` ADD COLUMN `chapter_id` integer;
--> statement-breakpoint
ALTER TABLE `community_join_requests` ADD COLUMN `chapter_id` integer;
--> statement-breakpoint
ALTER TABLE `community_posts` ADD COLUMN `chapter_id` integer;
--> statement-breakpoint
ALTER TABLE `clinics` ADD COLUMN `community_id` integer;
--> statement-breakpoint
ALTER TABLE `clinics` ADD COLUMN `community_share_pct` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
CREATE TABLE `community_chapters` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `community_id` integer NOT NULL REFERENCES `communities`(`id`),
  `name` text NOT NULL,
  `city` text DEFAULT '' NOT NULL,
  `lead_user_id` integer REFERENCES `users`(`id`),
  `is_demo` integer DEFAULT 0 NOT NULL,
  `created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `community_roles` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `community_id` integer NOT NULL REFERENCES `communities`(`id`),
  `user_id` integer NOT NULL REFERENCES `users`(`id`),
  `role` text NOT NULL,
  `chapter_id` integer REFERENCES `community_chapters`(`id`),
  `created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sponsorship_proposals` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `community_id` integer NOT NULL REFERENCES `communities`(`id`),
  `sponsor_user_id` integer NOT NULL REFERENCES `users`(`id`),
  `company_name` text DEFAULT '' NOT NULL,
  `amount_inr` integer NOT NULL,
  `deliverables` text DEFAULT '' NOT NULL,
  `dates_text` text DEFAULT '' NOT NULL,
  `status` text DEFAULT 'proposed' NOT NULL,
  `counter_amount_inr` integer,
  `agreed_amount_inr` integer,
  `paid_at` integer,
  `director_confirmed` integer DEFAULT 0 NOT NULL,
  `sponsor_confirmed` integer DEFAULT 0 NOT NULL,
  `is_demo` integer DEFAULT 0 NOT NULL,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `community_fund_withdrawals` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `community_id` integer NOT NULL REFERENCES `communities`(`id`),
  `director_user_id` integer NOT NULL REFERENCES `users`(`id`),
  `amount_inr` integer NOT NULL,
  `note` text DEFAULT '' NOT NULL,
  `created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `corporate_client_requests` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `community_id` integer NOT NULL REFERENCES `communities`(`id`),
  `author_user_id` integer NOT NULL REFERENCES `users`(`id`),
  `title` text NOT NULL,
  `description` text DEFAULT '' NOT NULL,
  `status` text DEFAULT 'open' NOT NULL,
  `confirmed_with_user_id` integer REFERENCES `users`(`id`),
  `outcome_note` text DEFAULT '' NOT NULL,
  `is_demo` integer DEFAULT 0 NOT NULL,
  `created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `corporate_client_interests` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `request_id` integer NOT NULL REFERENCES `corporate_client_requests`(`id`),
  `user_id` integer NOT NULL REFERENCES `users`(`id`),
  `created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `talent_requests` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `community_id` integer NOT NULL REFERENCES `communities`(`id`),
  `requester_user_id` integer NOT NULL REFERENCES `users`(`id`),
  `target_user_id` integer NOT NULL REFERENCES `users`(`id`),
  `purpose` text DEFAULT '' NOT NULL,
  `status` text DEFAULT 'pending' NOT NULL,
  `is_demo` integer DEFAULT 0 NOT NULL,
  `created_at` integer NOT NULL,
  `decided_at` integer
);
