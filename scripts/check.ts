import { readFileSync } from "node:fs";
import * as XLSXNS from "xlsx";
import { parseWorkbook } from "../src/parse";

const XLSX = "read" in XLSXNS ? XLSXNS : (XLSXNS as unknown as { default: typeof XLSXNS }).default;
const base = process.env.BASE_URL ?? "http://127.0.0.1:8787";
const adminEmail = process.env.ADMIN_EMAIL ?? "javier@unique-cs.com";
const adminPassword = process.env.ADMIN_PASSWORD ?? "TestAdmin123";
const syncToken = process.env.SYNC_TOKEN ?? "local-sync-token-at-least-32-chars";

class Jar {
  private cookies = new Map<string, string>();

  store(response: Response): void {
    const list = response.headers.getSetCookie?.() ?? [];
    for (const item of list) {
      const pair = item.split(";")[0] ?? "";
      const eq = pair.indexOf("=");
      if (eq < 0) continue;
      const name = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1).trim();
      if (!value || /max-age=0/i.test(item)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }

  header(): string {
    return [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; ");
  }
}

async function send(jar: Jar, path: string, init: RequestInit = {}): Promise<Response> {
  let url = path.startsWith("http") ? path : `${base}${path}`;
  let method = init.method ?? "GET";
  let body = init.body;
  const headers = new Headers(init.headers);
  for (let hop = 0; hop < 6; hop++) {
    headers.set("cookie", jar.header());
    const response = await fetch(url, { method, body, headers, redirect: "manual" });
    jar.store(response);
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) return response;
      url = new URL(location, url).toString();
      method = "GET";
      body = undefined;
      headers.delete("content-type");
      continue;
    }
    return response;
  }
  throw new Error(`Too many redirects for ${path}`);
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function personBlock(html: string, name: string): string {
  const at = html.indexOf(name);
  assert(at >= 0, `Could not find ${name}`);
  return html.slice(at, at + 700);
}

async function main(): Promise<void> {
  const admin = new Jar();
  const home = await send(admin, "/login", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ email: adminEmail, password: adminPassword }),
  });
  const homeHtml = await home.text();
  assert(home.status === 200, `Admin login failed (${home.status})`);
  assert(homeHtml.includes("Houston vacation days"), "Admin did not land on Houston");
  assert(homeHtml.includes('aria-current="page"'), "Office switch is missing");
  assert(homeHtml.includes(">Dallas</a>"), "Admin should see both offices");
  assert(personBlock(homeHtml, "Araujo, Alexa").includes("0 left"), "Alexa should start at 0 left");
  assert(personBlock(homeHtml, "Colocho, Marta").includes("1 left"), "Marta should start at 1 left");
  assert(!homeHtml.includes("Jonathan Perdomo"), "Former Houston employee is visible");
  assert(homeHtml.includes("How vacation days work"), "Policy note is missing");
  assert(homeHtml.includes("Last updated"), "Last updated is missing");

  const dallas = await send(admin, "/dallas");
  const dallasHtml = await dallas.text();
  assert(dallas.status === 200, "Dallas page failed");
  assert(dallasHtml.includes("Roman, Reveriano"), "Dallas list is missing Reveriano Roman");
  assert(personBlock(dallasHtml, "Roman, Reveriano").includes("0 left"), "Reveriano should have 0 left");
  assert(!dallasHtml.includes("Araujo, Alexa"), "Houston employee leaked into Dallas");
  assert(!dallasHtml.includes("Kevin Gonzalez"), "Former Dallas employee is visible");

  const detail = await send(admin, "/houston/alexa-araujo");
  const detailHtml = await detail.text();
  assert(detail.status === 200, "Alexa detail failed");
  assert(detailHtml.includes("Days missed this vacation year"), "Detail heading missing");
  assert(detailHtml.includes("Jun 15, 2026"), "Alexa's first missed day is missing");
  assert(!detailHtml.includes("Roman, Reveriano"), "Dallas data leaked into a Houston detail page");

  const created = await send(admin, "/admin/managers", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      name: "Houston Manager",
      email: "houston.manager@example.com",
      password: "ManagerPass1",
      houston: "1",
    }),
  });
  const createdHtml = await created.text();
  assert(created.status === 200, "Create manager failed");
  assert(createdHtml.includes("The manager account is ready"), "Create confirmation missing");
  assert(createdHtml.includes("houston.manager@example.com"), "Manager was not listed");

  const manager = new Jar();
  const managerHome = await send(manager, "/login", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ email: "houston.manager@example.com", password: "ManagerPass1" }),
  });
  const managerHtml = await managerHome.text();
  assert(managerHtml.includes("Houston vacation days"), "Houston manager did not land on Houston");
  assert(!managerHtml.includes(">Dallas</a>"), "Houston manager can switch to Dallas");
  assert(!managerHtml.includes("Managers"), "Houston manager sees the owner page link");
  const denied = await send(manager, "/dallas");
  const deniedHtml = await denied.text();
  assert(denied.status === 403, `Dallas should be forbidden, got ${denied.status}`);
  assert(!deniedHtml.includes("Galvez"), "Dallas names leaked to a Houston-only manager");
  assert(!deniedHtml.includes("Vasquez"), "Dallas names leaked to a Houston-only manager");
  const adminDenied = await send(manager, "/admin");
  assert(adminDenied.status === 403, "Manager opened the owner page");

  const idMatch = createdHtml.match(/\/admin\/managers\/([0-9a-f-]{36})\/disable/);
  assert(idMatch, "Could not find the manager id");
  const turnedOff = await send(admin, `/admin/managers/${idMatch[1]}/disable`, { method: "POST" });
  assert((await turnedOff.text()).includes("Access is turned off"), "Disable confirmation missing");
  const blocked = await send(manager, "/houston");
  assert(blocked.status === 200 && blocked.url.includes("error=off"), `Disabled manager was not signed out (${blocked.status} ${blocked.url})`);
  const enabled = await send(admin, `/admin/managers/${idMatch[1]}/enable`, { method: "POST" });
  assert((await enabled.text()).includes("Access is turned back on"), "Enable confirmation missing");

  const original = new Uint8Array(readFileSync("data/vacation_record.xlsx"));
  const workbook = XLSX.read(Buffer.from(original), { type: "buffer" });
  const sheet = workbook.Sheets.Summary;
  const range = XLSX.utils.decode_range(sheet["!ref"] ?? "A1");
  let headerRow = -1;
  let remainingCol = -1;
  let alexaRow = -1;
  for (let row = range.s.r; row <= range.e.r; row++) {
    const first = String(sheet[XLSX.utils.encode_cell({ r: row, c: 0 })]?.v ?? "");
    if (headerRow < 0 && first === "Employee") {
      headerRow = row;
      for (let col = range.s.c; col <= range.e.c; col++) {
        if (String(sheet[XLSX.utils.encode_cell({ r: row, c: col })]?.v ?? "") === "Remaining") remainingCol = col;
      }
    }
    if (first === "Alexa Araujo") alexaRow = row;
  }
  assert(headerRow >= 0 && remainingCol >= 0 && alexaRow >= 0, "Could not find Alexa's remaining cell");
  const address = XLSX.utils.encode_cell({ r: alexaRow, c: remainingCol });
  sheet[address] = { t: "n", v: 3 };
  const modified = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
  const modifiedParsed = parseWorkbook(new Uint8Array(modified));
  assert(
    modifiedParsed.employees.find((employee) => employee.name === "Alexa Araujo")?.remaining === 3,
    "The edited workbook did not change Alexa's remaining days",
  );

  const synced = await fetch(`${base}/api/sync`, {
    method: "POST",
    headers: { authorization: `Bearer ${syncToken}` },
    body: fileForm("houston", modified, "vacation_record.xlsx"),
  });
  const syncedJson = await synced.json();
  assert(synced.status === 200 && syncedJson.ok === true, `Sync failed: ${synced.status} ${JSON.stringify(syncedJson)}`);
  const after = await (await send(admin, "/houston")).text();
  assert(personBlock(after, "Araujo, Alexa").includes("3 left"), "Sync did not update Alexa to 3 left");
  assert(after.includes("Colocho, Marta"), "Other Houston employees disappeared");
  const dallasStill = await (await send(admin, "/dallas")).text();
  assert(dallasStill.includes("Roman, Reveriano"), "Houston sync wiped Dallas");

  const bad = await fetch(`${base}/api/sync`, {
    method: "POST",
    headers: { authorization: `Bearer ${syncToken}` },
    body: fileForm("houston", Buffer.from("this is not an excel file"), "notes.txt"),
  });
  const badJson = await bad.json();
  assert(bad.status === 400 && badJson.ok === false, `Bad file was not rejected: ${bad.status}`);
  const kept = await (await send(admin, "/houston")).text();
  assert(personBlock(kept, "Araujo, Alexa").includes("3 left"), "A bad file wiped or changed Houston");

  const unauthorized = await fetch(`${base}/api/sync`, {
    method: "POST",
    headers: { authorization: "Bearer wrong-token-value" },
    body: fileForm("dallas", Buffer.from(readFileSync("data/vacation_record_dallas.xlsx")), "vacation_record_dallas.xlsx"),
  });
  assert(unauthorized.status === 401, "Wrong token was accepted");

  const restored = await fetch(`${base}/api/sync`, {
    method: "POST",
    headers: { authorization: `Bearer ${syncToken}` },
    body: fileForm("houston", Buffer.from(original), "vacation_record.xlsx"),
  });
  assert(restored.status === 200, "Could not restore Houston");
  const finalHtml = await (await send(admin, "/houston")).text();
  assert(personBlock(finalHtml, "Araujo, Alexa").includes("0 left"), "Houston was not restored");
  console.log("All checks passed.");
}

function fileForm(field: string, bytes: Buffer, filename: string): FormData {
  const form = new FormData();
  form.set(field, new File([bytes], filename), filename);
  return form;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
