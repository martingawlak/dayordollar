-- Mail to smokespot@martingawlakcompany.com. Written by apps/smokespot-mail, read at /smokespot-mail (functions/smokespot-mail.ts).
CREATE TABLE IF NOT EXISTS mail (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  received_at TEXT NOT NULL,
  from_name TEXT NOT NULL DEFAULT '',
  from_address TEXT NOT NULL,
  to_address TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT '',
  text TEXT NOT NULL DEFAULT '',
  html TEXT NOT NULL DEFAULT '',
  is_read INTEGER NOT NULL DEFAULT 0,
  copy_error TEXT
);
CREATE TABLE IF NOT EXISTS mail_file (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  mail_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  size INTEGER NOT NULL,
  data BLOB
);
CREATE INDEX IF NOT EXISTS mail_file_mail ON mail_file (mail_id);
