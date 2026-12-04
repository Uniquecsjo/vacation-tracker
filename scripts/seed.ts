import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { parseWorkbook } from "../src/parse";
import { seedSql } from "../src/sql";

const remote = process.argv.includes("--remote");
const houston = parseWorkbook(new Uint8Array(readFileSync("data/vacation_record.xlsx")));
const dallas = parseWorkbook(new Uint8Array(readFileSync("data/vacation_record_dallas.xlsx")));
const sql = seedSql(
  [
    { office: "houston", parsed: houston },
    { office: "dallas", parsed: dallas },
  ],
  new Date().toISOString(),
);

mkdirSync(".seed", { recursive: true });
writeFileSync(".seed/seed.sql", sql);

const args = ["wrangler", "d1", "execute", "unique-vacation", remote ? "--remote" : "--local", "--yes", "--file=.seed/seed.sql"];
const result = spawnSync("npx", args, { stdio: "inherit" });
if (result.status !== 0) {
  process.exit(result.status ?? 1);
}
console.log(`Loaded ${houston.employees.length} Houston employees and ${dallas.employees.length} Dallas employees.`);
