export function esc(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function page(options: { title: string; body: string; wide?: boolean }): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <meta name="theme-color" content="#c8102e">
  <title>${esc(options.title)}</title>
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <style>${CSS}</style>
</head>
<body>
  <a class="skip" href="#content">Skip to content</a>
  ${options.body}
</body>
</html>`;
}

const CSS = `
:root { color-scheme: light; }
* { box-sizing: border-box; }
html { font-size: 18px; }
body {
  margin: 0;
  font-family: "Segoe UI", "Helvetica Neue", Arial, sans-serif;
  color: #1a1a1a;
  background: #fff;
  line-height: 1.45;
}
a { color: #1a1a1a; }
:focus-visible { outline: 3px solid #1a1a1a; outline-offset: 2px; }
.skip {
  position: absolute;
  left: 12px;
  top: -40px;
  background: #fff;
  color: #1a1a1a;
  padding: 8px 12px;
  z-index: 5;
}
.skip:focus { top: 12px; }
.top {
  background: #c8102e;
  color: #fff;
}
.top-inner, .wrap { width: min(1120px, calc(100% - 32px)); margin: 0 auto; }
.top-inner {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  padding: 16px 0;
}
.brand { color: #fff; text-decoration: none; }
.brand strong { display: block; font-size: 1.45rem; letter-spacing: -0.02em; }
.brand span { display: block; font-size: 1rem; opacity: 0.95; }
.who { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.who .hello { font-weight: 700; margin-right: 4px; }
.btn, button, .tab {
  font: inherit;
  font-weight: 700;
  border: 2px solid #1a1a1a;
  border-radius: 10px;
  padding: 10px 16px;
  min-height: 48px;
  text-decoration: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  background: #c8102e;
  color: #fff;
}
.btn-white, .top .btn, .top button {
  background: #fff;
  color: #1a1a1a;
}
.btn-black { background: #1a1a1a; color: #fff; }
.blackbar { height: 6px; background: #1a1a1a; }
.wrap { padding: 20px 0 56px; }
h1 { font-size: 1.8rem; line-height: 1.2; margin: 0 0 8px; }
h2 { font-size: 1.3rem; margin: 0 0 8px; }
.tabs { display: flex; gap: 10px; margin: 4px 0 16px; }
.tab { flex: 1; background: #fff; color: #1a1a1a; font-size: 1.25rem; }
.tab[aria-current="page"] { background: #c8102e; color: #fff; }
.summary { font-size: 1.28rem; font-weight: 700; margin: 0 0 4px; }
.updated { margin: 0 0 14px; }
.tools { display: flex; flex-wrap: wrap; gap: 10px; align-items: end; margin: 8px 0 12px; }
.field { display: flex; flex-direction: column; gap: 6px; flex: 1 1 240px; }
label { font-weight: 700; }
input[type="text"], input[type="email"], input[type="password"], input[type="search"], input[type="file"] {
  font: inherit;
  font-size: 1.05rem;
  padding: 12px 14px;
  border: 2px solid #1a1a1a;
  border-radius: 10px;
  background: #fff;
  color: #1a1a1a;
  width: 100%;
  min-height: 48px;
}
.legend { margin: 0 0 14px; display: flex; flex-wrap: wrap; gap: 8px 14px; align-items: center; }
.pill {
  display: inline-block;
  font-weight: 800;
  border: 2px solid #1a1a1a;
  border-radius: 999px;
  padding: 4px 12px;
  line-height: 1.3;
  white-space: nowrap;
}
.pill-zero { background: #c8102e; color: #fff; }
.pill-one { background: #ffe08a; color: #1a1a1a; }
.pill-ok { background: #fff; color: #1a1a1a; }
#low[aria-pressed="true"] { background: #1a1a1a; color: #fff; }
.list { border: 2px solid #1a1a1a; border-radius: 12px; overflow: hidden; }
.head, .person {
  display: grid;
  grid-template-columns: minmax(11rem, 1.7fr) minmax(7rem, 0.9fr) 8.5rem minmax(13rem, 1.5fr) 5.5rem 4.5rem 7rem;
  gap: 0.35rem 0.75rem;
  align-items: center;
  padding: 0.75rem 0.85rem;
}
.head { background: #1a1a1a; color: #fff; font-weight: 700; }
.person {
  color: #1a1a1a;
  text-decoration: none;
  border-top: 1px solid #e4e4e4;
  background: #fff;
}
.person[hidden] { display: none !important; }
.person:nth-child(even) { background: #f6f6f6; }
.person:hover, .person:focus-visible { background: #fff1f2; }
.nm { font-weight: 800; font-size: 1.12rem; text-decoration: underline; text-underline-offset: 3px; }
.nums { display: contents; }
.lbl {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  border: 0;
}
.policy, .problem, .ok, .card, .manager {
  border: 2px solid #1a1a1a;
  border-radius: 12px;
  padding: 14px 16px;
  background: #fff;
}
.login-main .card { width: min(520px, 100%); }
.policy { border-left: 8px solid #c8102e; margin-top: 22px; }
.policy h2 { font-size: 1.15rem; }
.policy p { margin: 0 0 8px; }
.policy p:last-child { margin: 0; }
.problem { border-left: 8px solid #c8102e; margin: 0 0 16px; font-weight: 700; }
.ok { border-left: 8px solid #1a1a1a; margin: 0 0 16px; font-weight: 700; }
.stack { display: flex; flex-direction: column; gap: 14px; }
.actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: end; }
.check { display: flex; align-items: center; gap: 8px; font-weight: 700; min-height: 48px; }
.check input { width: 1.3rem; height: 1.3rem; }
.manager h2 { margin-bottom: 2px; }
.muted { margin: 0; }
.off { font-weight: 800; }
.login-wrap { min-height: 100vh; display: flex; flex-direction: column; }
.login-main { flex: 1; display: grid; place-items: center; padding: 24px 16px 48px; }
.card h1 { margin-top: 4px; }
.hint { margin: 4px 0 0; }
.days { width: 100%; border-collapse: collapse; margin-top: 8px; }
.days th, .days td { text-align: left; padding: 12px 14px; border-bottom: 1px solid #e4e4e4; font-size: 1.08rem; }
.days th { background: #1a1a1a; color: #fff; }
.days tr:last-child td { border-bottom: 0; }
.days-wrap { border: 2px solid #1a1a1a; border-radius: 12px; overflow: hidden; }
.facts { font-size: 1.12rem; margin: 0 0 8px; }
.back { margin-bottom: 12px; }
footer.note { margin-top: 18px; font-size: 0.95rem; }
@media (max-width: 860px) {
  html { font-size: 17px; }
  .top-inner { flex-direction: column; align-items: stretch; }
  .head { display: none; }
  .list { border: 0; border-radius: 0; overflow: visible; }
  .person {
    display: grid;
    grid-template-columns: 1fr auto;
    grid-template-areas:
      "name left"
      "hired hired"
      "basis basis"
      "year year"
      "nums nums";
    border: 2px solid #1a1a1a;
    border-radius: 14px;
    margin: 0 0 12px;
    padding: 14px;
  }
  .person:nth-child(even) { background: #fff; }
  .nm { grid-area: name; font-size: 1.32rem; }
  .lf { grid-area: left; justify-self: end; }
  .hd { grid-area: hired; }
  .yb { grid-area: basis; }
  .yr { grid-area: year; }
  .nums { display: block; grid-area: nums; }
  .lbl {
    position: static;
    width: auto;
    height: auto;
    margin: 0 6px 0 0;
    clip: auto;
    overflow: visible;
    font-weight: 800;
  }
  .al::after { content: " · "; }
}
`;
