import { Hono, type Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { canSeeOffice, hashPassword, officesFor, readSession, signSession, tokenMatches, verifyPassword } from "./auth";
import {
  createManager,
  ensureAdmin,
  getEmployee,
  getUserByEmail,
  getUserById,
  listEmployees,
  listLogs,
  listManagers,
  officeUpdatedAt,
  replaceOffices,
  setManagerDisabled,
  setUserPassword,
  tablesReady,
} from "./db";
import { parseWorkbook } from "./parse";
import { adminPage, detailPage, faviconSvg, loginPage, messagePage, officePage, setupPage } from "./pages";
import { OFFICE_LABEL, OFFICES, WorkbookError, type Office, type User } from "./types";

type Env = {
  Bindings: {
    DB: D1Database;
    ADMIN_PASSWORD?: string;
    ADMIN_EMAIL?: string;
    ADMIN_NAME?: string;
    SYNC_TOKEN?: string;
    SESSION_SECRET?: string;
  };
};

const app = new Hono<Env>();
const COOKIE = "ucs_session";
type AppContext = Context<Env>;

app.use("*", async (c, next) => {
  await next();
  c.header("X-Content-Type-Options", "nosniff");
  c.header("Referrer-Policy", "same-origin");
  c.header("X-Frame-Options", "DENY");
  c.header("Cache-Control", "no-store");
});

app.get("/favicon.svg", (c) => c.body(faviconSvg(), 200, { "content-type": "image/svg+xml" }));
app.get("/robots.txt", (c) => c.text("User-agent: *\nDisallow: /\n"));

app.get("/login", async (c) => {
  const blocked = await gate(c);
  if (blocked) return blocked;
  const user = await sessionUser(c);
  if (user) return c.redirect(homeFor(user), 303);
  return html(loginPage(c.req.query("error") ?? null));
});

app.post("/login", async (c) => {
  const blocked = await gate(c);
  if (blocked) return blocked;
  const body = await c.req.parseBody();
  const user = await getUserByEmail(c.env.DB, String(body.email ?? ""));
  const password = String(body.password ?? "");
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    return c.redirect("/login?error=credentials", 303);
  }
  if (user.disabled) return c.redirect("/login?error=off", 303);
  if (officesFor(user).length === 0) return c.redirect("/login?error=none", 303);
  setCookie(c, COOKIE, await signSession(user.id, c.env.SESSION_SECRET ?? ""), cookieOptions(c.req.url));
  return c.redirect(homeFor(user), 303);
});

app.post("/logout", (c) => {
  clearSession(c);
  return c.redirect("/login", 303);
});

app.get("/", async (c) => {
  const user = await requireUser(c);
  if (user instanceof Response) return user;
  return c.redirect(homeFor(user), 303);
});

app.get("/houston", (c) => renderOffice(c, "houston"));
app.get("/dallas", (c) => renderOffice(c, "dallas"));
app.get("/houston/:slug", (c) => renderDetail(c, "houston"));
app.get("/dallas/:slug", (c) => renderDetail(c, "dallas"));

app.get("/admin", async (c) => {
  const user = await requireAdmin(c);
  if (user instanceof Response) return user;
  const noticeCode = c.req.query("notice");
  const detail = c.req.query("detail") ?? "";
  let notice = noticeText(noticeCode);
  if (noticeCode === "uploaded" && /^(Houston|Dallas|Houston and Dallas)$/.test(detail)) {
    notice = `${detail} records are updated.`;
  }
  return html(
    adminPage({
      user,
      managers: await listManagers(c.env.DB),
      notice,
      problem: c.req.query("problem") ?? null,
    }),
  );
});

app.post("/admin/managers", async (c) => {
  const user = await requireAdmin(c);
  if (user instanceof Response) return user;
  const body = await c.req.parseBody();
  const name = String(body.name ?? "").trim();
  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  const houston = body.houston === "1";
  const dallas = body.dallas === "1";
  if (!name) return goAdmin(c, { problem: "Type the manager's name." });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return goAdmin(c, { problem: "Type a real email address." });
  if (password.length < 8) return goAdmin(c, { problem: "Use at least 8 characters for the password." });
  if (!houston && !dallas) return goAdmin(c, { problem: "Choose Houston, Dallas, or both." });
  try {
    await createManager(c.env.DB, {
      name,
      email,
      passwordHash: await hashPassword(password),
      houston,
      dallas,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/unique/i.test(message)) return goAdmin(c, { problem: "That email is already used." });
    throw error;
  }
  return goAdmin(c, { notice: "created" });
});

app.post("/admin/managers/:id/disable", async (c) => {
  const user = await requireAdmin(c);
  if (user instanceof Response) return user;
  const ok = await setManagerDisabled(c.env.DB, c.req.param("id") ?? "", true);
  return goAdmin(c, ok ? { notice: "disabled" } : { problem: "That manager was not found." });
});

app.post("/admin/managers/:id/enable", async (c) => {
  const user = await requireAdmin(c);
  if (user instanceof Response) return user;
  const ok = await setManagerDisabled(c.env.DB, c.req.param("id") ?? "", false);
  return goAdmin(c, ok ? { notice: "enabled" } : { problem: "That manager was not found." });
});

app.post("/admin/managers/:id/password", async (c) => {
  const user = await requireAdmin(c);
  if (user instanceof Response) return user;
  const password = String((await c.req.parseBody()).password ?? "");
  if (password.length < 8) return goAdmin(c, { problem: "Use at least 8 characters for the password." });
  const ok = await setUserPassword(c.env.DB, c.req.param("id") ?? "", await hashPassword(password), true);
  return goAdmin(c, ok ? { notice: "password" } : { problem: "That manager was not found." });
});

app.post("/admin/password", async (c) => {
  const user = await requireAdmin(c);
  if (user instanceof Response) return user;
  const body = await c.req.parseBody();
  const next = String(body.next ?? "");
  if (next.length < 8) return goAdmin(c, { problem: "Use at least 8 characters for the new password." });
  const full = await getUserByEmail(c.env.DB, user.email);
  if (!full || !(await verifyPassword(String(body.current ?? ""), full.passwordHash))) {
    return goAdmin(c, { problem: "The current password is not right." });
  }
  await setUserPassword(c.env.DB, user.id, await hashPassword(next), false);
  return goAdmin(c, { notice: "self" });
});

app.post("/admin/upload", async (c) => {
  const user = await requireAdmin(c);
  if (user instanceof Response) return user;
  const loaded = await readUploads(await c.req.formData());
  if ("error" in loaded) return goAdmin(c, { problem: loaded.error });
  try {
    const updated = await replaceOffices(
      c.env.DB,
      loaded.files.map((file) => ({ office: file.office, parsed: parseWorkbook(file.data), source: "upload" })),
    );
    const names = updated.map((item) => OFFICE_LABEL[item.office]).join(" and ");
    return goAdmin(c, { notice: "uploaded", detail: names });
  } catch (error) {
    if (error instanceof WorkbookError) return goAdmin(c, { problem: error.message });
    throw error;
  }
});

app.post("/api/sync", async (c) => {
  const header = c.req.header("Authorization") ?? "";
  const match = header.match(/^Bearer\s+(\S+)\s*$/i);
  if (!match || !(await tokenMatches(match[1], c.env.SYNC_TOKEN ?? ""))) {
    return c.json({ ok: false, error: "The sync token was missing or wrong." }, 401);
  }
  if (!(await tablesReady(c.env.DB))) {
    return c.json(
      { ok: false, error: "The database is not ready. Apply the migration first. Existing records were not changed." },
      503,
    );
  }
  let form: FormData;
  try {
    form = await c.req.formData();
  } catch {
    return c.json(
      { ok: false, error: "Send the Excel files as a multipart upload. Existing records were not changed." },
      400,
    );
  }
  const loaded = await readUploads(form);
  if ("error" in loaded) return c.json({ ok: false, error: loaded.error }, 400);
  try {
    const updated = await replaceOffices(
      c.env.DB,
      loaded.files.map((file) => ({ office: file.office, parsed: parseWorkbook(file.data), source: "sync" })),
    );
    return c.json({ ok: true, updated });
  } catch (error) {
    if (error instanceof WorkbookError) return c.json({ ok: false, error: error.message }, 400);
    console.error(error);
    return c.json({ ok: false, error: "The records could not be saved. Existing records were not changed." }, 500);
  }
});

app.notFound(() => html(messagePage("Page not found", "That page does not exist.", null), 404));

app.onError((error, c) => {
  console.error(error);
  if (c.req.path.startsWith("/api/")) {
    return c.json({ ok: false, error: "Something went wrong. Existing records were not changed." }, 500);
  }
  return html(messagePage("Something went wrong", "Please try again in a moment.", null), 500);
});

export default app;

function html(body: string, status = 200): Response {
  return new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8" } });
}

function cookieOptions(url: string) {
  return {
    httpOnly: true,
    secure: new URL(url).protocol === "https:",
    sameSite: "Lax" as const,
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  };
}

function clearSession(c: AppContext): void {
  deleteCookie(c, COOKIE, {
    path: "/",
    secure: new URL(c.req.url).protocol === "https:",
  });
}

function homeFor(user: User): string {
  const offices = officesFor(user);
  return offices.length ? `/${offices[0]}` : "/login?error=none";
}

function noticeText(code: string | undefined): string | null {
  if (code === "created") return "The manager account is ready. Give them the website address, email, and password.";
  if (code === "disabled") return "Access is turned off. They can no longer sign in.";
  if (code === "enabled") return "Access is turned back on.";
  if (code === "password") return "The new password is saved. Tell them the new password.";
  if (code === "self") return "Your password is changed.";
  return null;
}

function goAdmin(c: AppContext, params: { notice?: string; problem?: string; detail?: string }): Response {
  const url = new URL("/admin", c.req.url);
  if (params.notice) url.searchParams.set("notice", params.notice);
  if (params.detail) url.searchParams.set("detail", params.detail);
  if (params.problem) url.searchParams.set("problem", params.problem.slice(0, 300));
  return c.redirect(`${url.pathname}${url.search}`, 303);
}

async function readUploads(
  form: FormData,
): Promise<{ files: { office: Office; data: Uint8Array }[] } | { error: string }> {
  const files: { office: Office; data: Uint8Array }[] = [];
  for (const office of OFFICES) {
    const value = form.get(office);
    if (value == null || value === "") continue;
    if (!(value instanceof File)) {
      return { error: `The ${OFFICE_LABEL[office]} upload was not a file. Existing records were not changed.` };
    }
    if (value.size === 0 || value.size > 5_000_000) {
      return { error: `The ${OFFICE_LABEL[office]} file is empty or too large. Existing records were not changed.` };
    }
    files.push({ office, data: new Uint8Array(await value.arrayBuffer()) });
  }
  if (files.length === 0) {
    return { error: "Choose a Houston file, a Dallas file, or both. Existing records were not changed." };
  }
  return { files };
}

async function gate(c: AppContext): Promise<Response | null> {
  if (!(await tablesReady(c.env.DB))) {
    return html(setupPage("The database tables are not created yet. Apply the D1 migration, then reload this page."));
  }
  if ((c.env.SESSION_SECRET ?? "").length < 16) {
    return html(setupPage("Set the SESSION_SECRET secret to a long random string (at least 16 characters), then reload."));
  }
  const admin = await ensureAdmin(c.env.DB, c.env);
  if (admin === "missing-password") {
    return html(setupPage("Set the ADMIN_PASSWORD secret (at least 8 characters), then reload. That becomes Javier's first password."));
  }
  if (admin === "short-password") {
    return html(setupPage("ADMIN_PASSWORD must be at least 8 characters. Set it again, then reload."));
  }
  return null;
}

async function sessionUser(c: AppContext): Promise<User | null> {
  const userId = await readSession(getCookie(c, COOKIE), c.env.SESSION_SECRET ?? "");
  if (!userId) return null;
  return getUserById(c.env.DB, userId);
}

async function requireUser(c: AppContext): Promise<User | Response> {
  const blocked = await gate(c);
  if (blocked) return blocked;
  const userId = await readSession(getCookie(c, COOKIE), c.env.SESSION_SECRET ?? "");
  if (!userId) return c.redirect("/login", 303);
  const user = await getUserById(c.env.DB, userId);
  if (!user) {
    clearSession(c);
    return c.redirect("/login", 303);
  }
  if (user.disabled) {
    clearSession(c);
    return c.redirect("/login?error=off", 303);
  }
  return user;
}

async function requireAdmin(c: AppContext): Promise<User | Response> {
  const user = await requireUser(c);
  if (user instanceof Response) return user;
  if (user.role !== "admin") {
    return html(messagePage("Owner page", "Only Javier can add managers or change passwords.", user), 403);
  }
  return user;
}

async function renderOffice(c: AppContext, office: Office): Promise<Response> {
  const user = await requireUser(c);
  if (user instanceof Response) return user;
  if (!canSeeOffice(user, office)) {
    const allowed = officesFor(user);
    const where = allowed.length ? OFFICE_LABEL[allowed[0]] : "an office Javier assigns";
    return html(messagePage("Not on your list", `You can view ${where}. This office is not included.`, user), 403);
  }
  return html(
    officePage({
      user,
      office,
      offices: officesFor(user),
      employees: await listEmployees(c.env.DB, office),
      updatedAt: await officeUpdatedAt(c.env.DB, office),
      lowOnly: c.req.query("low") === "1",
      query: c.req.query("q") ?? "",
    }),
  );
}

async function renderDetail(c: AppContext, office: Office): Promise<Response> {
  const user = await requireUser(c);
  if (user instanceof Response) return user;
  if (!canSeeOffice(user, office)) {
    return html(messagePage("Not on your list", "You cannot open employees from this office.", user), 403);
  }
  const slug = c.req.param("slug") ?? "";
  if (!/^[a-z0-9-]+$/.test(slug)) {
    return html(messagePage("Not found", "That employee is not on this list.", user), 404);
  }
  const employee = await getEmployee(c.env.DB, office, slug);
  if (!employee) return html(messagePage("Not found", "That employee is not on this list.", user), 404);
  return html(
    detailPage({
      user,
      office,
      employee,
      logs: await listLogs(c.env.DB, employee.id),
      updatedAt: await officeUpdatedAt(c.env.DB, office),
    }),
  );
}
