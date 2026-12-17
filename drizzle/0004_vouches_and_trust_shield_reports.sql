CREATE TABLE vouches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  voucher_user_id INTEGER NOT NULL REFERENCES users(id),
  vouchee_user_id INTEGER NOT NULL REFERENCES users(id),
  skill TEXT NOT NULL,
  reason TEXT NOT NULL,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reference_id TEXT NOT NULL UNIQUE,
  reporter_user_id INTEGER NOT NULL REFERENCES users(id),
  target_type TEXT NOT NULL,
  target_id INTEGER NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'received',
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
