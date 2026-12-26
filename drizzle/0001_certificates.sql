CREATE TABLE IF NOT EXISTS certificate_templates (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, image TEXT NOT NULL, positions TEXT NOT NULL, created_at TEXT NOT NULL, actor_id TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS certificate_batches (
 id TEXT PRIMARY KEY, event_id TEXT REFERENCES events(id) ON DELETE SET NULL, course_key TEXT NOT NULL,
 title TEXT NOT NULL, course_date TEXT NOT NULL, hours REAL NOT NULL, threshold REAL NOT NULL,
 template_id TEXT NOT NULL REFERENCES certificate_templates(id), naming TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'draft',
 created_at TEXT NOT NULL, actor_id TEXT NOT NULL, approved_at TEXT, approved_by TEXT
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS certificate_rows (
 id TEXT PRIMARY KEY, batch_id TEXT NOT NULL REFERENCES certificate_batches(id), row_no INTEGER NOT NULL,
 name TEXT NOT NULL, email TEXT NOT NULL, attendance REAL, eligible INTEGER NOT NULL, issues TEXT NOT NULL,
 reference TEXT UNIQUE, filename TEXT, version INTEGER NOT NULL DEFAULT 1, status TEXT NOT NULL DEFAULT 'pending',
 name_key TEXT, email_key TEXT, course_key TEXT NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS certificate_name_once ON certificate_rows(course_key,name_key) WHERE eligible=1;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS certificate_email_once ON certificate_rows(course_key,email_key) WHERE eligible=1 AND email_key IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS certificate_batch_rows ON certificate_rows(batch_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS certificate_files (
 row_id TEXT NOT NULL REFERENCES certificate_rows(id), version INTEGER NOT NULL, filename TEXT NOT NULL,
 data TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY(row_id,version)
);
