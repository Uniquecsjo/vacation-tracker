import { formatUpdated } from "./dates";
import { daysForDetail } from "./parse";
import { esc, page } from "./html";
import { OFFICE_LABEL, type EmployeeRecord, type LogRecord, type Office, type User } from "./types";

const FAVICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" fill="#c8102e"/><rect y="26" width="32" height="6" fill="#1a1a1a"/><text x="16" y="21" text-anchor="middle" font-family="Arial,sans-serif" font-size="16" font-weight="700" fill="#ffffff">U</text></svg>`;

export function faviconSvg(): string {
  return FAVICON;
}

function shell(user: User | null, body: string, title: string): string {
  const who = user
    ? `<div class="who"><span class="hello">${esc(user.name)}</span>${
        user.role === "admin" ? `<a class="btn btn-white" href="/admin">Managers</a>` : ""
      }<form method="post" action="/logout"><button class="btn btn-white" type="submit">Sign out</button></form></div>`
    : "";
  return page({
    title,
    body: `<header class="top"><div class="top-inner"><a class="brand" href="/"><strong>Unique Courier Service</strong><span>Vacation days</span></a>${who}</div></header><div class="blackbar"></div><div class="wrap" id="content">${body}</div>`,
  });
}

function pill(remaining: number | null): string {
  if (remaining === 0) return `<span class="pill pill-zero">0 left</span>`;
  if (remaining === 1) return `<span class="pill pill-one">1 left</span>`;
  if (remaining == null) return `<span class="pill pill-ok">Not set</span>`;
  return `<span class="pill pill-ok">${remaining} left</span>`;
}

function num(value: number | null): string {
  return value == null ? "Not set" : String(value);
}

const POLICY = `<section class="policy"><h2>How vacation days work</h2><p>The vacation year runs from the hire month to the same month next year. Some people use January 1 to December 31 instead. Their year type says Calendar.</p><p>5 days for the first 3 years of service. 10 days after 3 full years.</p><p>No carryover. Unused days do not roll into the next year.</p></section>`;

export function loginPage(error: string | null): string {
  const message =
    error === "credentials"
      ? "That email or password is not right."
      : error === "off"
        ? "This account is turned off. Ask Javier Ortega to turn it back on."
        : error === "none"
          ? "This account cannot see Houston or Dallas yet. Ask Javier Ortega."
          : "";
  return page({
    title: "Sign in · Unique Courier Service",
    body: `<div class="login-wrap"><header class="top"><div class="top-inner"><a class="brand" href="/login"><strong>Unique Courier Service</strong><span>Vacation days</span></a></div></header><div class="blackbar"></div><main class="login-main" id="content"><form class="card stack" method="post" action="/login"><h1>Sign in</h1><p>Look up vacation days for Houston or Dallas.</p>${
      message ? `<p class="problem">${esc(message)}</p>` : ""
    }<div class="field"><label for="email">Email</label><input id="email" name="email" type="email" autocomplete="username" inputmode="email" required></div><div class="field"><label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required></div><button type="submit">Sign in</button><p class="hint">There is no sign-up page. Ask Javier Ortega if you need an account.</p></form></main></div>`,
  });
}

export function setupPage(problem: string): string {
  return page({
    title: "Setup needed · Unique Courier Service",
    body: `<div class="login-wrap"><header class="top"><div class="top-inner"><span class="brand"><strong>Unique Courier Service</strong><span>Vacation days</span></span></div></header><div class="blackbar"></div><main class="login-main" id="content"><div class="card"><h1>The site is not finished being set up</h1><p class="problem">${esc(problem)}</p><p>Open the README and finish the Cloudflare steps, then reload this page.</p></div></main></div>`,
  });
}

export function messagePage(title: string, text: string, user: User | null): string {
  return shell(user, `<h1>${esc(title)}</h1><p>${esc(text)}</p>`, `${title} · Unique Courier Service`);
}

export function officePage(options: {
  user: User;
  office: Office;
  offices: Office[];
  employees: EmployeeRecord[];
  updatedAt: string | null;
  lowOnly: boolean;
  query: string;
}): string {
  const { office, employees } = options;
  const label = OFFICE_LABEL[office];
  const low = employees.filter((employee) => employee.remaining === 0 || employee.remaining === 1).length;
  const lowSentence =
    low === 0
      ? "Everyone has at least 2 days left."
      : low === 1
        ? "1 employee has 1 day left or none."
        : `${low} employees have 1 day left or none.`;
  const tabs =
    options.offices.length > 1
      ? `<nav class="tabs" aria-label="Office">${options.offices
          .map(
            (item) =>
              `<a class="tab" href="/${item}" ${item === office ? 'aria-current="page"' : ""}>${OFFICE_LABEL[item]}</a>`,
          )
          .join("")}</nav>`
      : "";
  const rows = employees
    .map((employee) => {
      const name = `${employee.displayName} ${employee.name}`.toLowerCase();
      const left = employee.remaining == null ? "" : String(employee.remaining);
      return `<a class="person" href="/${office}/${esc(employee.slug)}" data-employee data-name="${esc(name)}" data-left="${esc(left)}"><span class="nm">${esc(employee.displayName)}</span><span class="hd"><span class="lbl">Hired</span>${esc(employee.hireDateDisplay)}</span><span class="yb"><span class="lbl">Year type</span>${esc(employee.yearBasis)}</span><span class="yr"><span class="lbl">Vacation year</span>${esc(employee.yearDisplay)}</span><span class="nums"><span class="al"><span class="lbl">Allowed</span>${esc(num(employee.allowance))}</span><span class="us"><span class="lbl">Used</span>${esc(num(employee.used))}</span></span><span class="lf">${pill(employee.remaining)}</span></a>`;
    })
    .join("");
  const updated = options.updatedAt
    ? `Last updated ${formatUpdated(options.updatedAt)}`
    : "These records have not been loaded yet.";
  const body = `${tabs}<h1>${esc(label)} vacation days</h1><p class="summary">${employees.length} employees. ${esc(lowSentence)}</p><p class="updated">${esc(updated)}</p><div class="tools"><div class="field"><label for="q">Find an employee</label><input id="q" type="search" value="${esc(options.query)}" placeholder="Type a name" autocomplete="off"></div><button type="button" id="low" aria-pressed="${options.lowOnly ? "true" : "false"}">Only 0 or 1 days left</button></div><p class="legend" id="showing">Showing ${employees.length} of ${employees.length}</p><p class="legend"><span class="pill pill-zero">0 left</span> means no days left.</p><p class="legend"><span class="pill pill-one">1 left</span> means one day left.</p><div class="list"><div class="head" aria-hidden="true"><span>Employee</span><span>Hired</span><span>Year type</span><span>Vacation year</span><span>Allowed</span><span>Used</span><span>Days left</span></div>${rows}</div><p id="empty" class="problem" hidden>No one matches. Clear the search box, or turn off the filter.</p>${POLICY}<p class="note">Houston and Dallas stay on separate lists.</p><script>${FILTER_SCRIPT}</script>`;
  return shell(options.user, body, `${label} vacation days · Unique Courier Service`);
}

const FILTER_SCRIPT = `
(function () {
  var input = document.getElementById("q");
  var button = document.getElementById("low");
  var rows = Array.prototype.slice.call(document.querySelectorAll("[data-employee]"));
  var showing = document.getElementById("showing");
  var empty = document.getElementById("empty");
  function apply() {
    var query = input.value.trim().toLowerCase();
    var onlyLow = button.getAttribute("aria-pressed") === "true";
    var visible = 0;
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      var name = row.getAttribute("data-name") || "";
      var leftRaw = row.getAttribute("data-left");
      var match = !query || name.indexOf(query) !== -1;
      var lowOk = !onlyLow || (leftRaw !== "" && Number(leftRaw) <= 1);
      var show = match && lowOk;
      row.hidden = !show;
      if (show) visible++;
    }
    showing.textContent = "Showing " + visible + " of " + rows.length;
    empty.hidden = visible !== 0;
  }
  input.addEventListener("input", apply);
  button.addEventListener("click", function () {
    var on = button.getAttribute("aria-pressed") === "true";
    button.setAttribute("aria-pressed", on ? "false" : "true");
    apply();
  });
  apply();
})();
`;

export function detailPage(options: {
  user: User;
  office: Office;
  employee: EmployeeRecord;
  logs: LogRecord[];
  updatedAt: string | null;
}): string {
  const { employee, office } = options;
  const label = OFFICE_LABEL[office];
  const days = daysForDetail(options.logs);
  const rows = days.current.length
    ? days.current
        .map(
          (day) =>
            `<tr><td>${esc(day.dateMissed)}</td><td>${esc(day.payDate)}</td></tr>`,
        )
        .join("")
    : `<tr><td colspan="2">No vacation days used this year.</td></tr>`;
  const earlier =
    days.earlierCount > 0
      ? `<p>${days.earlierCount} ${days.earlierCount === 1 ? "day is" : "days are"} from before this vacation year and ${days.earlierCount === 1 ? "is" : "are"} not counted.</p>`
      : "";
  const updated = options.updatedAt ? `<p class="updated">Last updated ${esc(formatUpdated(options.updatedAt))}</p>` : "";
  const body = `<a class="btn btn-white back" href="/${office}">Back to ${esc(label)}</a><h1>${esc(employee.displayName)}</h1>${updated}<p class="facts">Hired ${esc(employee.hireDateDisplay)}. Year type: ${esc(employee.yearBasis)}. Vacation year: ${esc(employee.yearDisplay)}.</p><p class="facts">${esc(num(employee.allowance))} days allowed. ${esc(num(employee.used))} used. ${pill(employee.remaining)}</p><h2>Days missed this vacation year</h2><div class="days-wrap"><table class="days"><thead><tr><th>Day missed</th><th>Paid on</th></tr></thead><tbody>${rows}</tbody></table></div>${earlier}${POLICY}`;
  return shell(options.user, body, `${employee.displayName} · ${label}`);
}

export type ManagerView = {
  id: string;
  name: string;
  email: string;
  houston: boolean;
  dallas: boolean;
  disabled: boolean;
};

export function adminPage(options: { user: User; managers: ManagerView[]; notice: string | null; problem: string | null }): string {
  const managers = options.managers.length
    ? options.managers
        .map((manager) => {
          const offices = [manager.houston ? "Houston" : "", manager.dallas ? "Dallas" : ""].filter(Boolean).join(" and ") || "no office";
          const status = manager.disabled
            ? `<p class="off">Access is off.</p><form method="post" action="/admin/managers/${esc(manager.id)}/enable"><button type="submit">Turn on access</button></form>`
            : `<p>Access is on.</p><form method="post" action="/admin/managers/${esc(manager.id)}/disable"><button class="btn-black" type="submit">Turn off access</button></form>`;
          return `<article class="manager stack"><h2>${esc(manager.name)}</h2><p class="muted">${esc(manager.email)}</p><p class="muted">Can see ${esc(offices)}.</p>${status}<form method="post" action="/admin/managers/${esc(manager.id)}/password" class="stack"><label for="pw-${esc(manager.id)}">New password</label><div class="actions"><input id="pw-${esc(manager.id)}" name="password" type="password" autocomplete="new-password" minlength="8" required placeholder="At least 8 characters"><button type="submit">Save new password</button></div></form></article>`;
        })
        .join("")
    : `<p>No managers yet. Add one below.</p>`;
  const body = `<h1>Managers</h1><p>You are signed in as ${esc(options.user.name)}, the owner.</p>${
    options.notice ? `<p class="ok">${esc(options.notice)}</p>` : ""
  }${options.problem ? `<p class="problem">${esc(options.problem)}</p>` : ""}<section class="card stack"><h2>Add a manager</h2><p>They can look at vacation days. They cannot change records or add other people.</p><form method="post" action="/admin/managers" class="stack"><div class="field"><label for="name">Name</label><input id="name" name="name" type="text" autocomplete="name" required></div><div class="field"><label for="email">Email</label><input id="email" name="email" type="email" autocomplete="off" required></div><div class="field"><label for="password">Password</label><input id="password" name="password" type="text" autocomplete="new-password" minlength="8" required><span class="muted">At least 8 characters. You will tell them this password.</span></div><div class="actions"><label class="check"><input type="checkbox" name="houston" value="1"> Houston</label><label class="check"><input type="checkbox" name="dallas" value="1"> Dallas</label></div><button type="submit">Save manager</button></form></section><h2>People who can sign in</h2><div class="stack">${managers}</div><section class="card stack"><h2>Change my password</h2><form method="post" action="/admin/password" class="stack"><div class="field"><label for="current">Current password</label><input id="current" name="current" type="password" autocomplete="current-password" required></div><div class="field"><label for="next">New password</label><input id="next" name="next" type="password" autocomplete="new-password" minlength="8" required></div><button type="submit">Change my password</button></form></section><section class="card stack"><h2>Update the Excel files yourself</h2><p>Use this if the automatic weekly update did not run. You can upload Houston, Dallas, or both. A file that cannot be read will not erase the records already here.</p><form method="post" action="/admin/upload" enctype="multipart/form-data" class="stack"><div class="field"><label for="houston">Houston file</label><input id="houston" name="houston" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></div><div class="field"><label for="dallas">Dallas file</label><input id="dallas" name="dallas" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></div><button type="submit">Update records</button></form></section>`;
  return shell(options.user, body, "Managers · Unique Courier Service");
}
