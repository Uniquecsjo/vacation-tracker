CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'manager')),
  houston INTEGER NOT NULL DEFAULT 0,
  dallas INTEGER NOT NULL DEFAULT 0,
  disabled INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS employees (
  id TEXT PRIMARY KEY,
  office TEXT NOT NULL CHECK (office IN ('houston', 'dallas')),
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  display_name TEXT NOT NULL,
  sort_last TEXT NOT NULL,
  sort_first TEXT NOT NULL,
  sort_key TEXT NOT NULL,
  hire_date_display TEXT NOT NULL,
  year_basis TEXT NOT NULL,
  year_display TEXT NOT NULL,
  allowance INTEGER,
  used INTEGER,
  remaining INTEGER,
  UNIQUE (office, slug)
);

CREATE INDEX IF NOT EXISTS idx_employees_office_sort ON employees (office, sort_key);

CREATE TABLE IF NOT EXISTS log_entries (
  id TEXT PRIMARY KEY,
  office TEXT NOT NULL CHECK (office IN ('houston', 'dallas')),
  employee_id TEXT NOT NULL,
  date_missed_display TEXT NOT NULL,
  pay_date_display TEXT NOT NULL,
  counts_in_current INTEGER NOT NULL,
  sort_key TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_log_employee ON log_entries (employee_id, sort_key);
CREATE INDEX IF NOT EXISTS idx_log_office ON log_entries (office);

CREATE TABLE IF NOT EXISTS office_meta (
  office TEXT PRIMARY KEY,
  updated_at TEXT NOT NULL,
  employee_count INTEGER NOT NULL,
  source TEXT NOT NULL
);
