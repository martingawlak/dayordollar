-- Signups from the "Get Limited Updates" form on /fort-pierce-cigar-lounge/ (D1 "cigar-lounge-updates").
CREATE TABLE IF NOT EXISTS signups (
  id INTEGER PRIMARY KEY,
  first_name TEXT NOT NULL DEFAULT '',
  last_name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  consent TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (email, phone)
);
