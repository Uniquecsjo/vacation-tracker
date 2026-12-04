import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as XLSXNS from "xlsx";

const XLSX = "readFile" in XLSXNS ? XLSXNS : (XLSXNS as unknown as { default: typeof XLSXNS }).default;
import { hashPassword, officesFor, tokenMatches, verifyPassword } from "../src/auth";
import { displayHireDate, displayPayDate, serialToMDY } from "../src/dates";
import { splitName } from "../src/names";
import { daysForDetail, parseWorkbook } from "../src/parse";
import { sqlLiteral } from "../src/sql";
import { WorkbookError, type User } from "../src/types";

const houstonBytes = new Uint8Array(readFileSync("data/vacation_record.xlsx"));
const dallasBytes = new Uint8Array(readFileSync("data/vacation_record_dallas.xlsx"));

function find(parsed: ReturnType<typeof parseWorkbook>, name: string) {
  const employee = parsed.employees.find((item) => item.name === name);
  assert.ok(employee, `missing ${name}`);
  return employee;
}

test("excel serial dates match real calendar dates", () => {
  assert.equal(serialToMDY(25569), "1/1/1970");
  assert.equal(serialToMDY(46360), "12/4/2026");
});

test("names sort by last name and keep suffixes", () => {
  assert.equal(splitName("Christian Acfalle").displayName, "Acfalle, Christian");
  assert.equal(splitName("Julio Donis Jr.").displayName, "Donis, Julio Jr.");
  assert.equal(splitName("Diego (Cesar) Lopez").displayName, "Lopez, Diego (Cesar)");
  assert.equal(splitName("Kelli Timpín").displayName, "Timpín, Kelli");
  assert.equal(splitName("Brayan Baca Tejeda").sortLast, "Tejeda");
});

test("hire dates and pay dates stay readable", () => {
  assert.equal(
    displayHireDate("May 2022 (day not on form; 1st of month used for the anniversary window)", "May"),
    "May 2022",
  );
  assert.equal(displayHireDate("11/9/2026", "November"), "Nov 9, 2026");
  assert.equal(displayPayDate("10/30/26"), "Oct 30, 2026");
  assert.equal(displayPayDate("PD 11/26"), "PD 11/26");
  assert.equal(displayPayDate(""), "Not written");
});

test("Houston seed keeps active employees and drops former ones", () => {
  const parsed = parseWorkbook(houstonBytes);
  assert.equal(parsed.employees.length, 68);
  assert.equal(parsed.employees.some((employee) => employee.name === "Jonathan Perdomo"), false);
  assert.equal(parsed.employees.some((employee) => employee.name === "Andy Benavides"), false);
  assert.deepEqual(
    parsed.employees.slice(0, 3).map((employee) => employee.displayName),
    ["Acfalle, Christian", "Acfalle, Florence", "Acfalle, Jeston R"],
  );

  const alexa = find(parsed, "Alexa Araujo");
  assert.equal(alexa.remaining, 0);
  assert.equal(alexa.used, 10);
  assert.equal(alexa.allowance, 10);
  assert.equal(alexa.yearBasis, "Anniversary");
  assert.equal(alexa.yearDisplay, "Jan 1, 2026 – Dec 31, 2026");

  const marta = find(parsed, "Marta Colocho");
  assert.equal(marta.remaining, 1);
  assert.equal(marta.hireDateDisplay, "September 2023");

  const santos = find(parsed, "Santos Guzman");
  assert.equal(santos.yearBasis, "Calendar");
  assert.equal(santos.yearDisplay, "Jan 1, 2026 – Dec 31, 2026");

  const christian = find(parsed, "Christian Acfalle");
  assert.equal(christian.hireDateDisplay, "Nov 9, 2026");
  assert.equal(christian.yearDisplay, "Nov 9, 2026 – Nov 8, 2027");

  assert.equal(parsed.employees.filter((employee) => employee.name.startsWith("Julio Donis")).length, 2);

  const alexaDays = daysForDetail(
    parsed.logs
      .filter((log) => log.employeeName === "Alexa Araujo")
      .map((log) => ({ ...log, countsInCurrent: log.countsInCurrent ? 1 : 0 })),
  );
  assert.equal(alexaDays.current.length, 10);

  const gisselle = daysForDetail(
    parsed.logs
      .filter((log) => log.employeeName === "Gisselle Celestino")
      .map((log) => ({ ...log, countsInCurrent: log.countsInCurrent ? 1 : 0 })),
  );
  assert.equal(gisselle.current.length, 1);
  assert.equal(gisselle.earlierCount, 1);
});

test("Dallas seed stays separate and drops crossed-out employees", () => {
  const parsed = parseWorkbook(dallasBytes);
  assert.equal(parsed.employees.length, 7);
  assert.equal(parsed.employees.some((employee) => employee.name === "Kevin Gonzalez"), false);
  assert.equal(parsed.employees.some((employee) => employee.name === "Eliany Marrero"), false);
  const omar = find(parsed, "Omar Vasquez");
  assert.equal(omar.yearBasis, "Calendar");
  assert.equal(omar.remaining, 9);
  const roman = find(parsed, "Reveriano Roman");
  assert.equal(roman.remaining, 0);
  const andrea = daysForDetail(
    parsed.logs
      .filter((log) => log.employeeName === "Andrea Aguinada")
      .map((log) => ({ ...log, countsInCurrent: log.countsInCurrent ? 1 : 0 })),
  );
  assert.equal(andrea.current.length, 0);
  assert.equal(andrea.earlierCount, 3);
});

test("parser matches SheetJS on the Summary columns we show", () => {
  for (const file of ["data/vacation_record.xlsx", "data/vacation_record_dallas.xlsx"]) {
    const parsed = parseWorkbook(new Uint8Array(readFileSync(file)));
    const workbook = XLSX.readFile(file);
    const rows = XLSX.utils.sheet_to_json<(string | number)[]>(workbook.Sheets.Summary, {
      header: 1,
      raw: false,
      defval: "",
    });
    const header = rows.findIndex((row) => String(row[0]).trim() === "Employee" && row.includes("Remaining"));
    assert.ok(header >= 0, file);
    const labels = rows[header].map((cell) => String(cell).trim());
    const index = (name: string) => labels.indexOf(name);
    const active = rows.slice(header + 1).filter((row) => String(row[index("Row status")]).trim() === "active" && String(row[0]).trim());
    assert.equal(active.length, parsed.employees.length, file);
    for (const row of active) {
      const employee = parsed.employees.find((item) => item.name === String(row[0]).trim());
      assert.ok(employee, String(row[0]));
      assert.equal(employee.yearBasis, String(row[index("Year basis")]).trim());
      assert.equal(employee.allowance, Number(row[index("Policy allowance")]));
      assert.equal(employee.used, Number(row[index("Used in current vacation year")]));
      assert.equal(employee.remaining, Number(row[index("Remaining")]));
    }
  }
});

test("a generated workbook with a real Excel date is accepted", () => {
  const workbook = XLSX.utils.book_new();
  const summary = XLSX.utils.aoa_to_sheet([
    ["Employee", "Row status", "Hire month", "Hire date", "Year basis", "Current vacation year start", "Current vacation year end", "Policy allowance", "Used in current vacation year", "Remaining"],
    ["Ada Lovelace", "active", "December", new Date(Date.UTC(2026, 11, 4)), "Calendar", "1/1/2026", "12/31/2026", 10, 1, 9],
  ]);
  const log = XLSX.utils.aoa_to_sheet([
    ["Employee", "Row status", "Date missed", "Pay date (as written)", "Counts in current vacation year"],
    ["Ada Lovelace", "active", "12/4/2026", "12/18/26", "Yes"],
  ]);
  XLSX.utils.book_append_sheet(workbook, summary, "Summary");
  XLSX.utils.book_append_sheet(workbook, log, "Log");
  const bytes = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
  const parsed = parseWorkbook(new Uint8Array(bytes));
  assert.equal(parsed.employees[0]?.hireDateDisplay, "Dec 4, 2026");
  assert.equal(parsed.employees[0]?.yearBasis, "Calendar");
  assert.equal(parsed.employees[0]?.remaining, 9);
  assert.equal(parsed.logs[0]?.payDateDisplay, "Dec 18, 2026");
});

test("bad files are rejected before any data is replaced", () => {
  assert.throws(() => parseWorkbook(new Uint8Array([1, 2, 3, 4])), WorkbookError);
  assert.throws(() => parseWorkbook(new TextEncoder().encode("not an excel file")), WorkbookError);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([["Hello"]]), "Notes");
  const bad = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
  assert.throws(() => parseWorkbook(new Uint8Array(bad)), /Summary sheet/);
});

test("quotes in names are escaped for SQL", () => {
  assert.equal(sqlLiteral("O'Brien"), "'O''Brien'");
  assert.equal(sqlLiteral(null), "NULL");
  assert.equal(sqlLiteral(5), "5");
});

test("office access follows the manager's checkboxes", () => {
  const houston: User = {
    id: "1",
    email: "a@example.com",
    name: "A",
    role: "manager",
    houston: true,
    dallas: false,
    disabled: false,
  };
  assert.deepEqual(officesFor(houston), ["houston"]);
  const both = { ...houston, dallas: true };
  assert.deepEqual(officesFor(both), ["houston", "dallas"]);
  const admin = { ...houston, role: "admin" as const, houston: false, dallas: false };
  assert.deepEqual(officesFor(admin), ["houston", "dallas"]);
  assert.deepEqual(officesFor({ ...houston, disabled: true }), []);
});

test("passwords hash and the sync token compare does not accept a short secret", async () => {
  const hash = await hashPassword("ManagerPass1");
  assert.equal(await verifyPassword("ManagerPass1", hash), true);
  assert.equal(await verifyPassword("wrong-password", hash), false);
  assert.equal(await tokenMatches("a-long-enough-token", "short"), false);
  assert.equal(await tokenMatches("exactly-the-right-token", "exactly-the-right-token"), true);
  assert.equal(await tokenMatches("exactly-the-right-token", "exactly-the-wrong-token"), false);
});

test("reading both workbooks stays fast enough for a short request", () => {
  const started = performance.now();
  parseWorkbook(houstonBytes);
  parseWorkbook(dallasBytes);
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 80, `parse took ${elapsed.toFixed(1)}ms`);
});
