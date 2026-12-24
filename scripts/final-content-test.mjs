// Final content release (2026-12-04) — targeted regression tests. Google requests are blocked (no quota use).
//   node scripts/final-content-test.mjs [baseUrl]
// Test enquiries are tagged "zz-final-test" and removed at the end; the Overseas section edit is reverted.
import { chromium } from "playwright-core";
import fs from "node:fs";
import mariadb from "mariadb";
import { config } from "dotenv";

config({ path: ".env.local", override: false });
const BASE = process.argv[2] ?? "http://localhost:3200";
const CHROME = process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const cred = {};
if (fs.existsSync(".devdb/credentials.local"))
  for (const l of fs.readFileSync(".devdb/credentials.local", "utf8").split(/\r?\n/)) {
    const m = /^(TEST_ADMIN_[A-Z]+)=(.*)$/.exec(l.trim());
    if (m) cred[m[1]] = m[2];
  }
for (const k of ["TEST_ADMIN_EMAIL", "TEST_ADMIN_PASSWORD"]) if (process.env[k]) cred[k] = process.env[k];
let pass = 0, fail = 0;
const check = (name, ok, info = "") => (ok ? pass++ : fail++, console.log(`${ok ? "PASS" : "FAIL"}  ${name}${info ? `  (${info})` : ""}`));
const get = (p, init) => fetch(BASE + p, { redirect: "manual", ...init });
const text = (html) => html.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ").replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");

/* ---------------- 1. structure, redirects, sitemap ---------------- */
const SEVEN = [
  ["/", "Home"],
  ["/why-gharo", "Why Gharo?"],
  ["/properties", "Properties"],
  ["/location-intelligence", "Location Intelligence"],
  ["/investment-insights", "Investment Insights"],
  ["/services", "Our Services"],
  ["/contact", "Contact"],
];
for (const [path] of SEVEN) check(`page ${path} → 200`, (await get(path)).status === 200);
for (const [from, to] of [["/about", "/why-gharo"], ["/map", "/location-intelligence"]]) {
  const r = await get(from);
  const loc = r.headers.get("location") ?? "";
  check(`${from} permanently redirects to ${to}`, r.status === 308 && loc.endsWith(to), `${r.status} ${loc}`);
  check(`${to} is not itself redirected (no loop)`, (await get(to)).status === 200);
}
check("/rent retained as a secondary route", (await get("/rent")).status === 200);
check("unknown page → 404", (await get("/no-such-page-xyz")).status === 404);
const sm = await (await get("/sitemap.xml")).text();
const locs = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
check("sitemap lists the seven pages", SEVEN.every(([p]) => locs.includes(p)), locs.join(" "));
check("sitemap excludes redirected URLs", !locs.includes("/about") && !locs.includes("/map"));
const robots = await (await get("/robots.txt")).text();
check("robots.txt disallows /admin and /api", /Disallow: \/admin/.test(robots) && /Disallow: \/api/.test(robots));

/* ---------------- 2. content on every page ---------------- */
const pages = {
  "/": ["Beyond Land", "Gharo Properties | Est. 2003", "Land Is Only", "Local Experience. Informed Decisions.", "Connected by Geography", "Documents Cancelled?", "Selected", "See The Land", "Expertise", "Invest With", "Closer to Home.", "Your Next Opportunity"],
  "/why-gharo": ["The Gharo Advantage", "A Region Worth Understanding.", "Location Is Only One Part", "N-110", "Verified Regional", "Different Land.", "Explore the Region."],
  "/properties": ["Land Opportunities,", "Grounded in Location."],
  "/location-intelligence": ["Regional Location Intelligence", "Understand the Geography"],
  "/investment-insights": ["Informed Property Decisions", "Invest With", "Before You Commit.", "Common Documentation", "Evaluating Industrial", "Managing Property Decisions", "does not constitute a guarantee"],
  "/services": ["Expertise", "Land Sales & Transactions", "Land Marketing & Sales", "Documentation & Transfer Assistance", "Industrial & Commercial Land Solutions", "Land Development & Planning"],
  "/contact": ["Let's Discuss Your", "Karachi office", "Shop No. 9, Plot C-16, Burhani Avenue Road"],
};
const allHtml = {};
for (const [path, wanted] of Object.entries(pages)) {
  const html = await (await get(path)).text();
  allHtml[path] = html;
  const t = text(html).toLowerCase();
  const missing = wanted.filter((w) => !t.includes(w.toLowerCase()));
  check(`content on ${path}`, missing.length === 0, missing.join(" | "));
}
const years = new Date().getFullYear() - 2003;
check("years of experience calculated from 2003", text(allHtml["/"]).includes(`${years} years of local experience`), `${years}`);
const forbidden = ["+92 300 0000000", "923000000000", "info@example.com", "to be confirmed", "lorem ipsum", "Mon – Sat · 10:00 – 18:00", "gharoproperties.com"];
for (const [path, html] of Object.entries(allHtml)) {
  const t = text(html).toLowerCase() + html.toLowerCase();
  const hit = forbidden.filter((f) => t.includes(f.toLowerCase()));
  check(`no placeholder / wrong-domain text on ${path}`, hit.length === 0, hit.join(" | "));
}
// browser keys must come from /gp-config.js only — never inside page HTML
const env = fs.existsSync(".env.local") ? fs.readFileSync(".env.local", "utf8") : "";
const keys = [...env.matchAll(/^NEXT_PUBLIC_GOOGLE_[A-Z_]*KEY="?([^"\r\n]+)"?/gm)].map((m) => m[1]).filter((k) => k.length > 10);
check("no Google key value inside page HTML", Object.values(allHtml).every((h) => keys.every((k) => !h.includes(k))), `${keys.length} keys checked`);
const cfg = await (await get("/gp-config.js")).text();
check("/gp-config.js serves runtime browser config", /^window\.__GP_CONFIG__=\{/.test(cfg));
// services numbering follows the saved order
const svc = text(allHtml["/services"]);
check("service numbering 01–05 on the Services page", ["01", "02", "03", "04", "05"].every((n) => svc.includes(`${n} / 05`)));

/* ---------------- 3. overseas enquiry: validation + persistence ---------------- */
// a fresh documentation-range address per run, so the 5-per-10-minutes enquiry rate limit is not hit by re-runs
const TEST_IP = `198.51.100.${1 + Math.floor(Math.random() * 250)}`;
const post = (body) => fetch(BASE + "/api/enquiry", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": TEST_IP }, body: JSON.stringify(body) });
const tag = `zz-final-test-${Date.now()}`;
const base = { name: `Overseas ${tag}`, email: "overseas.tester@example.net", phone: "+971 50 123 4567", type: "overseas-consultation", message: `Automated test enquiry ${tag} — please ignore.`, consent: true };
let r = await post({ ...base, country: "", purpose: "" });
let j = await r.json().catch(() => ({}));
check("overseas enquiry without country/purpose rejected", r.status === 422 && j.fieldErrors?.country && j.fieldErrors?.purpose, `${r.status} ${Object.keys(j.fieldErrors ?? {}).join(",")}`);
r = await post({ ...base, country: "United Arab Emirates", purpose: "virtual-site-visit", preferredLocation: "Gharo", landCategory: "agricultural", preferredTime: "evenings GMT+4" });
j = await r.json().catch(() => ({}));
check("overseas enquiry stored (confirmation only after save)", r.status === 200 && j.ok && j.stored === true, `${r.status} ${JSON.stringify(j)}`);
r = await post({ ...base, type: "documentation", name: `Doc ${tag}`, message: `Documentation test ${tag}` });
check("documentation enquiry type accepted", (await r.json().catch(() => ({}))).stored === true);
const u = new URL(process.env.DATABASE_URL);
const db = await mariadb.createConnection({ host: u.hostname, port: Number(u.port || 3306), user: decodeURIComponent(u.username), password: decodeURIComponent(u.password), database: u.pathname.slice(1) });
const rows = await db.query("SELECT type, country, purpose, preferred_location, land_category, preferred_time FROM enquiries WHERE message LIKE ?", [`%${tag}%`]);
const ov = rows.find((x) => x.type === "overseas-consultation");
check("overseas fields persisted in MySQL", ov && ov.country === "United Arab Emirates" && ov.purpose === "virtual-site-visit" && ov.preferred_location === "Gharo" && ov.land_category === "agricultural" && ov.preferred_time === "evenings GMT+4", JSON.stringify(ov));

/* ---------------- 4. browser: sections, WhatsApp, checklist, form, admin ---------------- */
const b = await chromium.launch({ executablePath: CHROME, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => sessionStorage.setItem("gp-intro", "1"));
await ctx.route(/googleapis\.com|gstatic\.com|google\.com\/maps/, (rt) => rt.abort());
const p = await ctx.newPage();
const errors = [];
p.on("pageerror", (e) => errors.push(e.message.slice(0, 160)));
p.on("console", (m) => m.type() === "error" && /Minified React error #(418|423|425)|Hydration/i.test(m.text()) && errors.push(m.text().slice(0, 160)));
await p.goto(BASE + "/", { waitUntil: "load", timeout: 120000 });
await p.waitForTimeout(2500);
const navLabels = await p.evaluate(async () => {
  document.querySelector('button[aria-controls="site-menu"]')?.click();
  await new Promise((r) => setTimeout(r, 1500));
  return [...document.querySelectorAll("#site-menu nav ul a")].map((a) => [a.getAttribute("href"), a.textContent.trim()]);
});
check("menu has exactly the seven primary pages in order", navLabels.length === 7 && SEVEN.every(([href], i) => navLabels[i]?.[0] === href), JSON.stringify(navLabels.map((x) => x[0])));
await p.keyboard.press("Escape");
const chapters = await p.evaluate(() => [...document.querySelectorAll("[data-chapter]")].map((e) => e.getAttribute("data-chapter")));
check("homepage section numbers follow the saved order (01…n)", chapters.every((c, i) => c === String(i + 1).padStart(2, "0")), chapters.join(","));
const order = await p.evaluate(() => [...document.querySelectorAll("[data-chapter-title]")].map((e) => e.getAttribute("data-chapter-title")));
check("Documentation after Why Gharo; Overseas after Philosophy, before the final CTA", order.indexOf("Documentation") === order.indexOf("Why Gharo") + 1 && order.indexOf("Overseas") === order.indexOf("Philosophy") + 1 && order.indexOf("Begin") === order.indexOf("Overseas") + 1, order.join(" › "));
// WhatsApp: built from central settings; overseas message prefilled when a number is configured
const waRow = await db.query("SELECT JSON_UNQUOTE(JSON_EXTRACT(value,'$.contact.whatsapp')) AS w FROM site_settings WHERE id='global'");
const configured = /^\d{8,15}$/.test(waRow[0]?.w ?? "");
const overseasWa = await p.locator("#overseas a[data-overseas-whatsapp]").getAttribute("href").catch(() => null);
if (configured) check("overseas WhatsApp link uses the central number + overseas message", !!overseasWa && overseasWa.includes(`wa.me/${waRow[0].w}`) && decodeURIComponent(overseasWa).includes("I am based overseas"), overseasWa ?? "none");
else check("no WhatsApp link when no number is configured (form used instead)", !overseasWa);
const docCta = await p.locator("#documentation-assistance a").first().getAttribute("href");
check("documentation primary CTA → WhatsApp when configured, else the enquiry form", configured ? docCta.includes("wa.me/") : docCta.includes("/contact?type=documentation"), docCta);
// checklist
await p.goto(BASE + "/investment-insights", { waitUntil: "load" });
await p.waitForTimeout(1500);
const boxes = p.locator("[data-checklist] [role=checkbox]");
check("due-diligence checklist has 12 items", (await boxes.count()) === 12);
await boxes.nth(0).click();
await boxes.nth(4).click();
await p.waitForTimeout(400);
check("checklist ticks are counted", (await p.locator("[data-checklist]").innerText()).includes("02 / 12"));
// contact form: overseas fields appear for the overseas type
await p.goto(BASE + "/contact?type=overseas-consultation&purpose=virtual-site-visit#enquiry", { waitUntil: "load" });
await p.waitForTimeout(1500);
check("overseas fields shown for Overseas Property Consultation", await p.isVisible("[data-overseas-fields] input[name=country]"));
check("purpose pre-selected from the link", (await p.inputValue("select[name=purpose]")) === "virtual-site-visit");
await p.selectOption("select[name=type]", "general-consultation");
await p.waitForTimeout(300);
check("overseas fields hidden for other types", !(await p.isVisible("input[name=country]")));
check("office shown as written address (no unconfirmed pin)", await p.isVisible("[data-office-unpinned], iframe[title^='Map']"));

// admin: overseas section editing (draft → publish → revert) and enquiry filters
if (cred.TEST_ADMIN_EMAIL) {
  await p.goto(BASE + "/admin/login", { waitUntil: "load" });
  await p.fill("#email", cred.TEST_ADMIN_EMAIL);
  await p.fill("#password", cred.TEST_ADMIN_PASSWORD);
  await p.click('button:has-text("Sign in")');
  await p.waitForURL("**/admin", { timeout: 30000, waitUntil: "commit" });
  await p.waitForTimeout(1000);
  const sec = (await db.query("SELECT s.id, s.content FROM page_sections s JOIN pages pg ON pg.id = s.page_id WHERE pg.slug = '' AND s.`key` = 'overseas'"))[0];
  check("Overseas section exists in the Sections Manager", !!sec);
  if (sec) {
    const original = (typeof sec.content === "string" ? JSON.parse(sec.content) : sec.content).statement ?? "";
    const marker = `Trust statement ${tag}`;
    // each admin action waits for ITS OWN server-action response (a previous status message may still be visible)
    const act = async (button) => {
      await Promise.all([p.waitForResponse((res) => res.request().method() === "POST" && res.url().includes("/admin/sections/"), { timeout: 30000 }), p.click(button)]);
      await p.waitForTimeout(600);
    };
    await p.goto(`${BASE}/admin/sections/${sec.id}`, { waitUntil: "load" });
    await p.fill("#f-statement", marker);
    await act("button:has-text('Save draft')");
    check("overseas draft NOT public before publishing", !text(await (await get("/")).text()).includes(marker));
    await act("button:text-is('Save & publish')");
    await p.waitForTimeout(1500); // save + publish are two server actions
    check("published overseas edit appears without rebuild", text(await (await get("/")).text()).includes(marker));
    await p.fill("#f-statement", original);
    await act("button:has-text('Save draft')");
    await act("button:text-is('Save & publish')");
    await p.waitForTimeout(1500); // save + publish are two server actions
    check("overseas edit reverted", !text(await (await get("/")).text()).includes(marker));
  }
  await p.goto(`${BASE}/admin/enquiries?overseas=1&country=United`, { waitUntil: "load" });
  const listed = await p.locator("tbody").innerText();
  check("admin enquiries: overseas + country filter finds the test enquiry", listed.includes(`Overseas ${tag}`) && !listed.includes(`Doc ${tag}`));
  await p.goto(`${BASE}/admin/enquiries?purpose=virtual-site-visit`, { waitUntil: "load" });
  check("admin enquiries: purpose filter", (await p.locator("tbody").innerText()).includes(`Overseas ${tag}`));
  for (const path of ["/admin/sections", "/admin/services", "/admin/settings", "/admin/navigation", "/admin/map", "/admin/map-explorer", "/admin/map-health", "/admin/seo", "/admin/policies"]) {
    const res = await p.goto(BASE + path, { waitUntil: "load" });
    check(`admin ${path} loads`, res?.status() === 200 && !(await p.isVisible("text=/This page couldn.t load/")));
  }
} else check("admin checks (TEST_ADMIN_* not set)", false);

check("no page errors or hydration errors", errors.length === 0, errors[0]);
await b.close();
// cleanup test enquiries
const del = await db.query("DELETE FROM enquiries WHERE message LIKE ?", [`%${tag}%`]);
console.log(`cleanup: removed ${del.affectedRows} test enquiries`);
await db.end();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
