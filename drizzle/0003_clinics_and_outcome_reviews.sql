CREATE TABLE clinics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  problem_id INTEGER NOT NULL REFERENCES problems(id),
  host_user_id INTEGER NOT NULL REFERENCES users(id),
  scheduled_at INTEGER NOT NULL,
  seat_price_inr INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled',
  outcome_note TEXT NOT NULL DEFAULT '',
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE clinic_panelists (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  clinic_id INTEGER NOT NULL REFERENCES clinics(id),
  user_id INTEGER NOT NULL REFERENCES users(id)
);
--> statement-breakpoint
CREATE TABLE clinic_registrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  clinic_id INTEGER NOT NULL REFERENCES clinics(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  registered_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reviewer_user_id INTEGER NOT NULL REFERENCES users(id),
  reviewee_user_id INTEGER NOT NULL REFERENCES users(id),
  problem_id INTEGER REFERENCES problems(id),
  session_id INTEGER REFERENCES sessions(id),
  rating INTEGER NOT NULL,
  body TEXT NOT NULL,
  outcome_label TEXT NOT NULL DEFAULT '',
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
