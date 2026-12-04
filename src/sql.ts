import type { Office, ParsedOffice } from "./types";

export type StoredEmployee = {
  id: string;
  office: Office;
  slug: string;
  name: string;
  displayName: string;
  sortLast: string;
  sortFirst: string;
  sortKey: string;
  hireDateDisplay: string;
  yearBasis: string;
  yearDisplay: string;
  allowance: number | null;
  used: number | null;
  remaining: number | null;
};

export type StoredLog = {
  id: string;
  office: Office;
  employeeId: string;
  dateMissedDisplay: string;
  payDateDisplay: string;
  countsInCurrent: number;
  sortKey: string;
};

export function toStoredRows(office: Office, parsed: ParsedOffice, ids = () => crypto.randomUUID()): {
  employees: StoredEmployee[];
  logs: StoredLog[];
} {
  const employees: StoredEmployee[] = parsed.employees.map((employee) => ({
    id: ids(),
    office,
    slug: employee.slug,
    name: employee.name,
    displayName: employee.displayName,
    sortLast: employee.sortLast,
    sortFirst: employee.sortFirst,
    sortKey: employee.sortKey,
    hireDateDisplay: employee.hireDateDisplay,
    yearBasis: employee.yearBasis,
    yearDisplay: employee.yearDisplay,
    allowance: employee.allowance,
    used: employee.used,
    remaining: employee.remaining,
  }));
  const byName = new Map(employees.map((employee) => [employee.name.toLowerCase(), employee.id]));
  const logs: StoredLog[] = [];
  for (const log of parsed.logs) {
    const employeeId = byName.get(log.employeeName.toLowerCase());
    if (!employeeId) continue;
    logs.push({
      id: ids(),
      office,
      employeeId,
      dateMissedDisplay: log.dateMissedDisplay,
      payDateDisplay: log.payDateDisplay,
      countsInCurrent: log.countsInCurrent ? 1 : 0,
      sortKey: log.sortKey,
    });
  }
  return { employees, logs };
}

export function sqlLiteral(value: string | number | null): string {
  if (value === null) return "NULL";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "NULL";
    return String(Math.trunc(value));
  }
  return `'${value.replace(/'/g, "''")}'`;
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export function seedSql(updates: { office: Office; parsed: ParsedOffice }[], updatedAt: string): string {
  const lines: string[] = [];
  for (const update of updates) {
    const { employees, logs } = toStoredRows(update.office, update.parsed);
    lines.push(`DELETE FROM log_entries WHERE office = ${sqlLiteral(update.office)};`);
    lines.push(`DELETE FROM employees WHERE office = ${sqlLiteral(update.office)};`);
    for (const group of chunk(employees, 20)) {
      const values = group
        .map((row) =>
          `(${[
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
          ]
            .map((value) => sqlLiteral(value))
            .join(", ")})`,
        )
        .join(",\n");
      lines.push(
        `INSERT INTO employees (id, office, slug, name, display_name, sort_last, sort_first, sort_key, hire_date_display, year_basis, year_display, allowance, used, remaining) VALUES\n${values};`,
      );
    }
    for (const group of chunk(logs, 30)) {
      const values = group
        .map((row) =>
          `(${[
            row.id,
            row.office,
            row.employeeId,
            row.dateMissedDisplay,
            row.payDateDisplay,
            row.countsInCurrent,
            row.sortKey,
          ]
            .map((value) => sqlLiteral(value))
            .join(", ")})`,
        )
        .join(",\n");
      lines.push(
        `INSERT INTO log_entries (id, office, employee_id, date_missed_display, pay_date_display, counts_in_current, sort_key) VALUES\n${values};`,
      );
    }
    lines.push(
      `INSERT INTO office_meta (office, updated_at, employee_count, source) VALUES (${sqlLiteral(update.office)}, ${sqlLiteral(updatedAt)}, ${employees.length}, 'seed') ON CONFLICT(office) DO UPDATE SET updated_at = excluded.updated_at, employee_count = excluded.employee_count, source = excluded.source;`,
    );
  }
  return `${lines.join("\n")}\n`;
}
