import { hashPassword } from "./auth";
import { toStoredRows } from "./sql";
import type { EmployeeRecord, LogRecord, Office, ParsedOffice, User } from "./types";

type SqlValue = string | number | null;

function chunk<T>(items: T[], size: number): T[][] {
  const groups: T[][] = [];
  for (let i = 0; i < items.length; i += size) groups.push(items.slice(i, i + size));
  return groups;
}

function mapUser(row: Record<string, unknown>): User {
  return {
    id: String(row.id),
    email: String(row.email),
    name: String(row.name),
    role: row.role === "admin" ? "admin" : "manager",
    houston: Number(row.houston) === 1,
    dallas: Number(row.dallas) === 1,
    disabled: Number(row.disabled) === 1,
  };
}

function numOrNull(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export async function tablesReady(db: D1Database): Promise<boolean> {
  try {
    await db.prepare("SELECT 1 FROM users LIMIT 1").first();
    return true;
  } catch {
    return false;
  }
}

export async function ensureAdmin(
  db: D1Database,
  env: { ADMIN_PASSWORD?: string; ADMIN_EMAIL?: string; ADMIN_NAME?: string },
): Promise<"ok" | "missing-password" | "short-password"> {
  const existing = await db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").first();
  if (existing) return "ok";
  const password = env.ADMIN_PASSWORD ?? "";
  if (!password) return "missing-password";
  if (password.length < 8) return "short-password";
  const email = (env.ADMIN_EMAIL || "javier@unique-cs.com").trim().toLowerCase();
  const name = (env.ADMIN_NAME || "Javier Ortega").trim() || "Javier Ortega";
  const hash = await hashPassword(password);
  try {
    await db
      .prepare(
        "INSERT INTO users (id, email, name, password_hash, role, houston, dallas, disabled, created_at) VALUES (?, ?, ?, ?, 'admin', 1, 1, 0, ?)",
      )
      .bind(crypto.randomUUID(), email, name, hash, new Date().toISOString())
      .run();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!/unique/i.test(message)) throw error;
  }
  const admin = await db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").first();
  if (!admin) throw new Error("Could not create the owner account because that email is already used.");
  return "ok";
}

export async function getUserById(db: D1Database, id: string): Promise<User | null> {
  const row = await db.prepare("SELECT * FROM users WHERE id = ?").bind(id).first<Record<string, unknown>>();
  return row ? mapUser(row) : null;
}

export async function getUserByEmail(db: D1Database, email: string): Promise<(User & { passwordHash: string }) | null> {
  const row = await db
    .prepare("SELECT * FROM users WHERE email = ?")
    .bind(email.trim().toLowerCase())
    .first<Record<string, unknown>>();
  if (!row) return null;
  return { ...mapUser(row), passwordHash: String(row.password_hash) };
}

export async function listEmployees(db: D1Database, office: Office): Promise<EmployeeRecord[]> {
  const result = await db
    .prepare(
      "SELECT id, office, slug, name, display_name, hire_date_display, year_basis, year_display, allowance, used, remaining FROM employees WHERE office = ? ORDER BY sort_key",
    )
    .bind(office)
    .all<Record<string, unknown>>();
  return result.results.map((row) => ({
    id: String(row.id),
    office,
    slug: String(row.slug),
    name: String(row.name),
    displayName: String(row.display_name),
    hireDateDisplay: String(row.hire_date_display),
    yearBasis: String(row.year_basis),
    yearDisplay: String(row.year_display),
    allowance: numOrNull(row.allowance),
    used: numOrNull(row.used),
    remaining: numOrNull(row.remaining),
  }));
}

export async function getEmployee(db: D1Database, office: Office, slug: string): Promise<EmployeeRecord | null> {
  const row = await db
    .prepare(
      "SELECT id, office, slug, name, display_name, hire_date_display, year_basis, year_display, allowance, used, remaining FROM employees WHERE office = ? AND slug = ?",
    )
    .bind(office, slug)
    .first<Record<string, unknown>>();
  if (!row) return null;
  return {
    id: String(row.id),
    office,
    slug: String(row.slug),
    name: String(row.name),
    displayName: String(row.display_name),
    hireDateDisplay: String(row.hire_date_display),
    yearBasis: String(row.year_basis),
    yearDisplay: String(row.year_display),
    allowance: numOrNull(row.allowance),
    used: numOrNull(row.used),
    remaining: numOrNull(row.remaining),
  };
}

export async function listLogs(db: D1Database, employeeId: string): Promise<LogRecord[]> {
  const result = await db
    .prepare(
      "SELECT date_missed_display, pay_date_display, counts_in_current, sort_key FROM log_entries WHERE employee_id = ? ORDER BY sort_key",
    )
    .bind(employeeId)
    .all<Record<string, unknown>>();
  return result.results.map((row) => ({
    dateMissedDisplay: String(row.date_missed_display),
    payDateDisplay: String(row.pay_date_display),
    countsInCurrent: Number(row.counts_in_current),
    sortKey: String(row.sort_key),
  }));
}

export async function officeUpdatedAt(db: D1Database, office: Office): Promise<string | null> {
  const row = await db
    .prepare("SELECT updated_at FROM office_meta WHERE office = ?")
    .bind(office)
    .first<{ updated_at: string }>();
  return row?.updated_at ?? null;
}

export async function replaceOffices(
  db: D1Database,
  updates: { office: Office; parsed: ParsedOffice; source: string }[],
): Promise<{ office: Office; employees: number }[]> {
  const statements: D1PreparedStatement[] = [];
  const now = new Date().toISOString();
  const summary: { office: Office; employees: number }[] = [];
  for (const update of updates) {
    const stored = toStoredRows(update.office, update.parsed);
    statements.push(db.prepare("DELETE FROM log_entries WHERE office = ?").bind(update.office));
    statements.push(db.prepare("DELETE FROM employees WHERE office = ?").bind(update.office));
    for (const group of chunk(stored.employees, 6)) {
      const placeholders = group.map(() => "(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").join(", ");
      const args: SqlValue[] = group.flatMap((row) => [
        row.id,
        row.office,
        row.slug,
        row.name,
        row.displayName,
        row.sortLast,
        row.sortFirst,
        row.sortKey,
        row.hireDateDisplay,
        row.yearBasis,
        row.yearDisplay,
        row.allowance,
        row.used,
        row.remaining,
      ]);
      statements.push(
        db
          .prepare(
            `INSERT INTO employees (id, office, slug, name, display_name, sort_last, sort_first, sort_key, hire_date_display, year_basis, year_display, allowance, used, remaining) VALUES ${placeholders}`,
          )
          .bind(...args),
      );
    }
    for (const group of chunk(stored.logs, 12)) {
      const placeholders = group.map(() => "(?, ?, ?, ?, ?, ?, ?)").join(", ");
      const args: SqlValue[] = group.flatMap((row) => [
        row.id,
        row.office,
        row.employeeId,
        row.dateMissedDisplay,
        row.payDateDisplay,
        row.countsInCurrent,
        row.sortKey,
      ]);
      statements.push(
        db
          .prepare(
            `INSERT INTO log_entries (id, office, employee_id, date_missed_display, pay_date_display, counts_in_current, sort_key) VALUES ${placeholders}`,
          )
          .bind(...args),
      );
    }
    statements.push(
      db
        .prepare(
          `INSERT INTO office_meta (office, updated_at, employee_count, source) VALUES (?, ?, ?, ?)
           ON CONFLICT(office) DO UPDATE SET updated_at = excluded.updated_at, employee_count = excluded.employee_count, source = excluded.source`,
        )
        .bind(update.office, now, stored.employees.length, update.source),
    );
    summary.push({ office: update.office, employees: stored.employees.length });
  }
  if (statements.length > 0) await db.batch(statements);
  return summary;
}

export async function listManagers(db: D1Database): Promise<
  { id: string; name: string; email: string; houston: boolean; dallas: boolean; disabled: boolean }[]
> {
  const result = await db
    .prepare(
      "SELECT id, name, email, houston, dallas, disabled FROM users WHERE role = 'manager' ORDER BY name COLLATE NOCASE",
    )
    .all<Record<string, unknown>>();
  return result.results.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    email: String(row.email),
    houston: Number(row.houston) === 1,
    dallas: Number(row.dallas) === 1,
    disabled: Number(row.disabled) === 1,
  }));
}

export async function createManager(
  db: D1Database,
  input: { name: string; email: string; passwordHash: string; houston: boolean; dallas: boolean },
): Promise<void> {
  await db
    .prepare(
      "INSERT INTO users (id, email, name, password_hash, role, houston, dallas, disabled, created_at) VALUES (?, ?, ?, ?, 'manager', ?, ?, 0, ?)",
    )
    .bind(
      crypto.randomUUID(),
      input.email,
      input.name,
      input.passwordHash,
      input.houston ? 1 : 0,
      input.dallas ? 1 : 0,
      new Date().toISOString(),
    )
    .run();
}

export async function setManagerDisabled(db: D1Database, id: string, disabled: boolean): Promise<boolean> {
  const result = await db
    .prepare("UPDATE users SET disabled = ? WHERE id = ? AND role = 'manager'")
    .bind(disabled ? 1 : 0, id)
    .run();
  return (result.meta.changes ?? 0) > 0;
}

export async function setUserPassword(db: D1Database, id: string, passwordHash: string, managerOnly: boolean): Promise<boolean> {
  const sql = managerOnly
    ? "UPDATE users SET password_hash = ? WHERE id = ? AND role = 'manager'"
    : "UPDATE users SET password_hash = ? WHERE id = ?";
  const result = await db.prepare(sql).bind(passwordHash, id).run();
  return (result.meta.changes ?? 0) > 0;
}
