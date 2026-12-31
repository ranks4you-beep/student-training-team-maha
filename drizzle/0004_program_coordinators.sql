CREATE TABLE IF NOT EXISTS program_coordinators (
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 program_id INTEGER NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
 PRIMARY KEY(user_id,program_id)
);
CREATE INDEX IF NOT EXISTS program_coordinators_program ON program_coordinators(program_id);
