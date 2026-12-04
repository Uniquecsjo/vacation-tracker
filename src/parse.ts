import { dateSortKey, displayHireDate, displayPayDate, displayYear, displayFullDate } from "./dates";
import { slugify, splitName } from "./names";
import { readWorkbook, sheetByName } from "./xlsx";
import type { ParsedEmployee, ParsedLog, ParsedOffice, YearBasis } from "./types";
import { WorkbookError } from "./types";

const MAX_EMPLOYEES = 2000;
const MAX_LOGS = 20000;

function cell(row: string[], index: number | undefined): string {
  if (index == null || index < 0) return "";
  return (row[index] ?? "").trim();
}

function headerMap(row: string[]): Map<string, number> {
  const map = new Map<string, number>();
  row.forEach((value, index) => {
    const key = value.trim().toLowerCase();
    if (key && !map.has(key)) map.set(key, index);
  });
  return map;
}

function findHeader(rows: string[][], required: string[]): { index: number; map: Map<string, number> } {
  const limit = Math.min(rows.length, 30);
  for (let i = 0; i < limit; i++) {
    const map = headerMap(rows[i] ?? []);
    if (required.every((key) => map.has(key))) return { index: i, map };
  }
  throw new WorkbookError(
    "The workbook does not have the expected column headings. Existing records were not changed.",
  );
}

function column(map: Map<string, number>, ...names: string[]): number | undefined {
  for (const name of names) {
    const index = map.get(name);
    if (index != null) return index;
  }
  return undefined;
}

function parseCount(value: string, employee: string, label: string): number | null {
  if (!value.trim()) return null;
  const match = value.trim().match(/-?\d+/);
  if (!match) {
    throw new WorkbookError(
      `The ${label} value for ${employee} is not a number. Existing records were not changed.`,
    );
  }
  return Number(match[0]);
}

function yearBasis(value: string, employee: string): YearBasis {
  const text = value.trim().toLowerCase();
  if (text === "anniversary" || text === "anniv" || text === "anniv.") return "Anniversary";
  if (text === "calendar") return "Calendar";
  throw new WorkbookError(
    `${employee || "An employee"} is missing a year basis of Anniversary or Calendar. Existing records were not changed.`,
  );
}

export function parseWorkbook(data: Uint8Array): ParsedOffice {
  const sheets = readWorkbook(data, ["Summary", "Log"]);
  const summary = sheetByName(sheets, "Summary");
  const log = sheetByName(sheets, "Log");
  if (!summary) {
    throw new WorkbookError("The workbook is missing the Summary sheet. Existing records were not changed.");
  }
  if (!log) {
    throw new WorkbookError("The workbook is missing the Log sheet. Existing records were not changed.");
  }

  const summaryHeader = findHeader(summary, [
    "employee",
    "year basis",
    "policy allowance",
    "used in current vacation year",
    "remaining",
    "current vacation year start",
    "current vacation year end",
  ]);
  const statusCol = column(summaryHeader.map, "row status");
  const hireMonthCol = column(summaryHeader.map, "hire month");
  const hireDateCol = column(summaryHeader.map, "hire date");
  const basisCol = column(summaryHeader.map, "year basis") as number;
  const startCol = column(summaryHeader.map, "current vacation year start") as number;
  const endCol = column(summaryHeader.map, "current vacation year end") as number;
  const allowanceCol = column(summaryHeader.map, "policy allowance") as number;
  const usedCol = column(summaryHeader.map, "used in current vacation year") as number;
  const remainingCol = column(summaryHeader.map, "remaining") as number;
  const nameCol = column(summaryHeader.map, "employee") as number;

  const employees: ParsedEmployee[] = [];
  const seen = new Set<string>();
  for (const row of summary.slice(summaryHeader.index + 1)) {
    const name = cell(row, nameCol);
    if (!name || name.toLowerCase() === "employee") continue;
    if (statusCol != null && cell(row, statusCol).toLowerCase() !== "active") continue;
    const key = name.toLowerCase();
    if (seen.has(key)) {
      throw new WorkbookError(
        `Two employees have the same name (${name}). Existing records were not changed.`,
      );
    }
    seen.add(key);
    const parts = splitName(name);
    employees.push({
      name,
      displayName: parts.displayName,
      sortLast: parts.sortLast,
      sortFirst: parts.sortFirst,
      sortKey: parts.sortKey,
      slug: "",
      hireDateDisplay: displayHireDate(cell(row, hireDateCol), cell(row, hireMonthCol)),
      yearBasis: yearBasis(cell(row, basisCol), name),
      yearDisplay: displayYear(cell(row, startCol), cell(row, endCol)),
      allowance: parseCount(cell(row, allowanceCol), name, "allowance"),
      used: parseCount(cell(row, usedCol), name, "used"),
      remaining: parseCount(cell(row, remainingCol), name, "days left"),
    });
  }

  if (employees.length === 0) {
    throw new WorkbookError("No active employees were found. Existing records were not changed.");
  }
  if (employees.length > MAX_EMPLOYEES) {
    throw new WorkbookError("This workbook has too many employees. Existing records were not changed.");
  }

  employees.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
  const slugs = new Set<string>();
  for (const employee of employees) {
    let slug = slugify(employee.name);
    if (slugs.has(slug)) {
      let n = 2;
      while (slugs.has(`${slug}-${n}`)) n += 1;
      slug = `${slug}-${n}`;
    }
    slugs.add(slug);
    employee.slug = slug;
  }

  const logHeader = findHeader(log, ["employee", "date missed", "counts in current vacation year"]);
  const payCol = column(logHeader.map, "pay date (as written)", "pay date");
  if (payCol == null) {
    throw new WorkbookError(
      "The Log sheet is missing the pay date column. Existing records were not changed.",
    );
  }
  const logNameCol = column(logHeader.map, "employee") as number;
  const missedCol = column(logHeader.map, "date missed") as number;
  const countsCol = column(logHeader.map, "counts in current vacation year") as number;
  const logStatusCol = column(logHeader.map, "row status");
  const activeNames = new Set(employees.map((employee) => employee.name.toLowerCase()));

  const logs: ParsedLog[] = [];
  for (const row of log.slice(logHeader.index + 1)) {
    const name = cell(row, logNameCol);
    if (!name || !activeNames.has(name.toLowerCase())) continue;
    if (logStatusCol != null && cell(row, logStatusCol).toLowerCase() !== "active") continue;
    const missed = cell(row, missedCol);
    if (!missed) continue;
    logs.push({
      employeeName: name,
      dateMissedDisplay: displayFullDate(missed),
      payDateDisplay: displayPayDate(cell(row, payCol)),
      countsInCurrent: cell(row, countsCol).toLowerCase() === "yes",
      sortKey: dateSortKey(missed),
    });
    if (logs.length > MAX_LOGS) {
      throw new WorkbookError("This workbook has too many log rows. Existing records were not changed.");
    }
  }

  return { employees, logs };
}

export function daysForDetail(
  logs: { dateMissedDisplay: string; payDateDisplay: string; countsInCurrent: number; sortKey: string }[],
): { current: { dateMissed: string; payDate: string; sortKey: string }[]; earlierCount: number } {
  const current = new Map<string, { dateMissed: string; payDate: string; sortKey: string }>();
  const earlier = new Set<string>();
  for (const log of logs) {
    if (!log.dateMissedDisplay) continue;
    if (log.countsInCurrent) {
      const existing = current.get(log.dateMissedDisplay);
      if (!existing) {
        current.set(log.dateMissedDisplay, {
          dateMissed: log.dateMissedDisplay,
          payDate: log.payDateDisplay,
          sortKey: log.sortKey,
        });
      } else if (existing.payDate === "Not written" && log.payDateDisplay !== "Not written") {
        existing.payDate = log.payDateDisplay;
      }
    } else {
      earlier.add(log.dateMissedDisplay);
    }
  }
  return {
    current: [...current.values()].sort((a, b) => a.sortKey.localeCompare(b.sortKey)),
    earlierCount: earlier.size,
  };
}
