// End-to-end integration tests against a REAL MySQL/MariaDB database and a production build.
//   npm run build && node scripts/integration-test.mjs
// Requires: DATABASE_URL + AUTH_SECRET (.env / .env.local), a seeded database, and a Super Admin whose
// credentials are passed as TEST_ADMIN_EMAIL / TEST_ADMIN_PASSWORD (env or .devdb/credentials.local).
// The script starts its own `next start` (port 3300) so it can restart the server mid-test.
// Every change it makes is reverted at the end (content, price, plot status); test users/files it creates are removed.
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { config } from "dotenv";
import mariadb from "mariadb";
import sharp from "sharp";
import { chromium } from "playwright-core";

config({ path: ".env" });
config({ path: ".env.local", override: false });
if (existsSync(".devdb/credentials.local"))
  for (const l of readFileSync(".devdb/credentials.local", "utf8").split(/\r?\n/)) {
    const m = /^(TEST_ADMIN_[A-Z]+)=(.*)$/.exec(l.trim());
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
const ADMIN = { email: process.env.TEST_ADMIN_EMAIL, password: process.env.TEST_ADMIN_PASSWORD };
if (!process.env.DATABASE_URL || !ADMIN.email || !ADMIN.password) {
  console.error("Set DATABASE_URL and TEST_ADMIN_EMAIL / TEST_ADMIN_PASSWORD first.");
  process.exit(2);
}

const PORT = 3300;
const BASE = `http://localhost:${PORT}`;
const OUT = "scripts/raw/integration";
await fs.mkdir(OUT, { recursive: true });
const results = [];
const check = (name, ok, extra = "") => {
  results.push({ name, ok: !!ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? " — " + extra : ""}`);
};

/* ------------------------------ database ------------------------------ */
const u = new URL(process.env.DATABASE_URL);
const pool = mariadb.createPool({ host: u.hostname, port: Number(u.port || 3306), user: decodeURIComponent(u.username), password: decodeURIComponent(u.password), database: u.pathname.slice(1), connectionLimit: 3, bigIntAsNumber: true, decimalAsNumber: true });
const q = (sql, params = []) => pool.query(sql, params);
const one = async (sql, params = []) => (await q(sql, params))[0];
const J = (v) => (typeof v === "string" ? JSON.parse(v) : v ?? {});
const S = (v) => (typeof v === "string" ? v : JSON.stringify(v));

/* ------------------------------ server ------------------------------ */
let server = null;
async function startServer() {
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { stdio: ["ignore", "pipe", "pipe"], env: process.env });
  server.stdout.on("data", () => {});
  server.stderr.on("data", (d) => process.env.DEBUG_SERVER && process.stderr.write(d));
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(BASE + "/robots.txt");
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("server did not start");
}
async function stopServer() {
  if (!server) return;
  const p = server;
  server = null;
  const done = new Promise((r) => p.once("exit", r));
  if (process.platform === "win32") spawn("taskkill", ["/pid", String(p.pid), "/T", "/F"]);
  else p.kill("SIGTERM");
  await done;
}
const html = async (p, init) => (await fetch(BASE + p, { redirect: "manual", ...init })).text();

const cleanup = [];
let browser;
try {
  await startServer();

  /* ============ 1. database connectivity + raw CRUD + constraints ============ */
  {
    const v = await one("SELECT VERSION() AS v");
    check("connected to real MySQL/MariaDB", /mariadb|^\d+\.\d+/i.test(v.v), v.v);
    const t = await one("SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE()");
    check("all tables present (36 required + login_attempts + _prisma_migrations)", t.n >= 38, `${t.n} tables`);
    const engines = await q("SELECT DISTINCT engine, table_collation FROM information_schema.tables WHERE table_schema = DATABASE()");
    check("InnoDB + utf8mb4 everywhere", engines.every((e) => e.engine === "InnoDB" && String(e.table_collation).startsWith("utf8mb4")), JSON.stringify(engines));
    let fkOk = false;
    try {
      await q("INSERT INTO property_images (id, property_id, url, alt, position) VALUES (UUID(), '00000000-0000-0000-0000-000000000000', '/x', '', 0)");
    } catch (e) {
      fkOk = /foreign key/i.test(e.message);
    }
    check("foreign keys enforced", fkOk);
    let uniqOk = false;
    const slug = (await one("SELECT slug FROM properties LIMIT 1")).slug;
    try {
      await q("UPDATE properties SET slug = ? WHERE slug <> ? LIMIT 1", [slug, slug]);
    } catch (e) {
      uniqOk = /duplicate/i.test(e.message);
    }
    check("unique constraints enforced", uniqOk);
    const users = await one("SELECT COUNT(*) AS n FROM users WHERE email LIKE 'admin@%' AND password_hash NOT LIKE '$argon2id$%'");
    check("no plain-text / non-Argon2 password hashes", users.n === 0);
  }

  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe" });
  const admin = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const page = await admin.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => r.status() >= 500 && errors.push(`HTTP ${r.status()} ${new URL(r.url()).pathname}`));

  /* ============ 2. authentication ============ */
  {
    // login also purges EXPIRED sessions, so compare by creation time rather than by total count
    const loginStart = await one("SELECT UTC_TIMESTAMP(3) AS t");
    await page.goto(BASE + "/admin/login", { waitUntil: "load" });
    await page.fill("#email", ADMIN.email);
    await page.fill("#password", ADMIN.password + "x");
    await page.click("button:has-text('Sign in')");
    await page.waitForSelector("form [role=alert]");
    check("wrong password rejected with generic message", (await page.textContent("form [role=alert]")).includes("Incorrect email or password"));
    await page.fill("#password", ADMIN.password);
    await page.click("button:has-text('Sign in')");
    await page.waitForURL(BASE + "/admin", { timeout: 30000, waitUntil: "commit" });
    check("Super Admin login works", page.url() === BASE + "/admin");
    const cookie = (await admin.cookies()).find((c) => c.name === "gp_session");
    check("session cookie is HTTP-only + SameSite=Lax", cookie && cookie.httpOnly && cookie.sameSite === "Lax");
    const s = await one("SELECT COUNT(*) AS n, SUM(token_hash = ?) AS plain FROM sessions WHERE created_at >= ?", [cookie?.value ?? "", loginStart.t]);
    check("session stored in MySQL (hashed token)", Number(s.n) >= 1 && !Number(s.plain), `new=${s.n} plaintext=${s.plain}`);
    const raw = await one("SELECT COUNT(*) AS n FROM sessions WHERE token_hash = ?", [cookie?.value ?? ""]);
    check("raw session token is NOT stored in the database", raw.n === 0);
    const dash = await page.textContent("main");
    const realCount = (await one("SELECT COUNT(*) AS n FROM properties WHERE deleted_at IS NULL")).n;
    check("dashboard shows real database statistics", dash.includes("Total properties") && dash.includes(String(realCount)), `properties=${realCount}`);
    check("no Supabase setup notice in admin", !/supabase/i.test(dash));
  }
  const csrf = await page.getAttribute("#gp-csrf", "data-token");
  const authedFetch = (url, init = {}) => page.evaluate(async ([url, init, csrf]) => {
    const r = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), ...(init.noCsrf ? {} : { "x-csrf-token": csrf }) } });
    return { status: r.status, body: await r.text() };
  }, [url, init, csrf]);

  const uiHero = async (id, text) => {
    await page.goto(`${BASE}/admin/sections/${id}`, { waitUntil: "load" });
    await page.fill("#f-subheadline", text);
    await page.click("button:has-text('Save draft')");
    await page.waitForSelector(`[role=status]:has-text("Draft saved")`, { timeout: 20000 });
  };
  const uiPublish = async (id) => {
    await page.goto(`${BASE}/admin/sections/${id}`, { waitUntil: "load" });
    await page.click("button:text-is('Save & publish')");
    await page.waitForSelector(`[role=status]:has-text("Published")`, { timeout: 20000 });
  };
  const uiPrice = async (id, type, amount) => {
    await page.goto(`${BASE}/admin/properties/${id}`, { waitUntil: "load" });
    await page.selectOption("#f-price_type", type);
    if (type === "asking") await page.fill("#f-price_pkr", String(amount));
    await page.click("button:has-text('Save changes')");
    await page.waitForSelector(`[role=status]:has-text("Saved")`, { timeout: 20000 });
  };
  const uiSubdivision = async (id, on) => {
    await page.goto(`${BASE}/admin/properties/${id}`, { waitUntil: "load" });
    const sw = page.locator("#f-enable_subdivision");
    if ((await sw.getAttribute("aria-checked")) !== String(on)) await sw.click();
    await page.click("button:has-text('Save changes')");
    await page.waitForSelector(`[role=status]:has-text("Saved")`, { timeout: 20000 });
  };
  const uiPlot = async (project, plotNumber, availability) => {
    await page.goto(`${BASE}/admin/land/${project}`, { waitUntil: "load" });
    await page.locator("tr", { has: page.locator(`td:text-is("${plotNumber}")`) }).locator("select").first().selectOption(availability);
    await page.waitForSelector(`[role=status]:has-text("marked ${availability.replace("-", " ")}")`, { timeout: 20000 });
  };

  /* ============ 3. hero change → homepage (draft private until publish) ============ */
  {
    const sec = await one("SELECT ps.id, ps.draft_content, ps.content FROM page_sections ps JOIN pages p ON p.id = ps.page_id WHERE p.slug = '' AND ps.`key` = 'hero'");
    const original = J(sec.content).subheadline ?? "";
    const marker = `Integration hero ${Date.now()}`;
    cleanup.push(async () => {
      await uiHero(sec.id, original); // through the admin so the public cache is invalidated
      await uiPublish(sec.id);
      await q("UPDATE page_sections SET content = ?, draft_content = ?, dirty = 0 WHERE id = ?", [S(sec.content), S(sec.draft_content), sec.id]);
    });
    await uiHero(sec.id, marker);
    const d = await one("SELECT JSON_UNQUOTE(JSON_EXTRACT(draft_content, '$.subheadline')) AS s, dirty FROM page_sections WHERE id = ?", [sec.id]);
    check("draft saved to MySQL", d.s === marker && d.dirty === 1);
    check("draft NOT visible on the public homepage", !(await html("/")).includes(marker));
    // a draft-mode cookie alone (no staff session) must not reveal drafts
    await page.goto(BASE + "/api/preview?path=/", { waitUntil: "load" });
    check("staff preview shows the draft", (await page.content()).includes(marker));
    const bypass = (await admin.cookies()).find((c) => c.name === "__prerender_bypass");
    const anon = await browser.newContext();
    if (bypass) await anon.addCookies([{ ...bypass }]);
    const ap = await anon.newPage();
    await ap.goto(BASE + "/", { waitUntil: "load" });
    check("draft-mode cookie without a staff session does not expose drafts", !(await ap.content()).includes(marker));
    await anon.close();
    await page.goto(BASE + "/api/preview/exit", { waitUntil: "load" }).catch(() => {});
    await uiPublish(sec.id);
    check("published hero change appears on homepage without rebuild", (await html("/")).includes(marker));
    const rev = await one("SELECT COUNT(*) AS n FROM section_revisions WHERE section_id = ? AND JSON_UNQUOTE(JSON_EXTRACT(content, '$.subheadline')) = ?", [sec.id, marker]);
    check("publish recorded a section revision", rev.n === 1);
  }

  /* ============ 4. property price change propagates ============ */
  {
    const p = await one("SELECT id, slug, price_type, price_pkr FROM properties WHERE status = 'published' AND deleted_at IS NULL ORDER BY slug LIMIT 1");
    cleanup.push(async () => uiPrice(p.id, p.price_type, p.price_pkr));
    await uiPrice(p.id, "asking", 123450000);
    const row = await one("SELECT price_type, price_pkr FROM properties WHERE id = ?", [p.id]);
    check("price saved in MySQL", row.price_type === "asking" && Number(row.price_pkr) === 123450000);
    const detail = await html(`/properties/${p.slug}`);
    check("new price on the property detail page", detail.includes("PKR 12.35 Crore"));
    check("new price on the Properties listing", (await html("/properties")).includes("PKR 12.35 Crore"));
    const audit = await one("SELECT COUNT(*) AS n FROM audit_logs WHERE entity_id = ? AND action = 'property.update'", [p.id]);
    check("audit log entry written", audit.n >= 1);
  }

  /* ============ 5. plot marked sold → land explorer ============ */
  {
    const plot = await one(
      "SELECT lp.id AS parcel, lp.plot_number, lp.availability, pr.id AS project, p.slug, p.id AS property, p.enable_subdivision FROM land_parcels lp JOIN land_projects pr ON pr.id = lp.project_id JOIN properties p ON p.id = pr.property_id WHERE pr.status = 'published' AND p.status = 'published' AND lp.availability = 'available' ORDER BY lp.plot_number LIMIT 1"
    );
    if (!plot) check("plot sold → explorer (needs a published land project with an available plot)", false, "no suitable plot in DB");
    else {
      cleanup.push(async () => uiPlot(plot.project, plot.plot_number, plot.availability));
      // plots are shown inside a property only when the admin enabled subdivision for it (never automatic)
      cleanup.push(async () => uiSubdivision(plot.property, !!plot.enable_subdivision));
      await uiSubdivision(plot.property, false);
      const off = await html(`/properties/${plot.slug}`);
      check("subdivision off: property page shows no plots", !off.includes(plot.parcel) && !off.includes("Land cutting explorer"));
      await uiSubdivision(plot.property, true);
      const countSold = (h) => {
        // the explorer's parcel list is serialised into the RSC payload: inspect this parcel's own object
        let n = 0;
        for (let i = h.indexOf(plot.parcel); i >= 0; i = h.indexOf(plot.parcel, i + 1)) {
          const chunk = h.slice(i, i + 1200).split(/\\?"id\\?":/)[0];
          if (/availability\\?"\s*:\s*\\?"sold/.test(chunk)) n++;
        }
        return n;
      };
      const before = countSold(await html(`/properties/${plot.slug}`));
      await uiPlot(plot.project, plot.plot_number, "sold");
      const r = await one("SELECT availability FROM land_parcels WHERE id = ?", [plot.parcel]);
      check("plot availability saved in MySQL", r.availability === "sold");
      const after = countSold(await html(`/properties/${plot.slug}`));
      check("land explorer data on the property page shows the plot as sold", before === 0 && after >= 1, `before=${before} after=${after}`);
    }
  }

  /* ============ 6. media upload, security, persistence across restart ============ */
  let uploaded = null;
  {
    const png = await sharp({ create: { width: 1600, height: 900, channels: 3, background: { r: 30, g: 90, b: 140 } } }).png().toBuffer();
    const upload = (name, type, bytes, opts = {}) =>
      page.evaluate(async ([name, type, b64, csrf, noCsrf, category]) => {
        const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        const fd = new FormData();
        fd.append("category", category);
        fd.append("alt", "integration test");
        fd.append("file", new File([bin], name, { type }));
        const r = await fetch("/api/admin/media/upload", { method: "POST", body: fd, headers: noCsrf ? {} : { "x-csrf-token": csrf } });
        return { status: r.status, body: await r.json().catch(() => ({})) };
      }, [name, type, Buffer.from(bytes).toString("base64"), csrf, !!opts.noCsrf, opts.category ?? "general"]);

    const noToken = await upload("a.png", "image/png", png, { noCsrf: true });
    check("upload without CSRF token rejected", noToken.status === 403, String(noToken.status));
    const php = await upload("shell.php", "application/x-php", Buffer.from("<?php system($_GET['c']); ?>"));
    check("PHP upload rejected", php.status === 400, String(php.status));
    const js = await upload("x.js", "text/javascript", Buffer.from("alert(1)"));
    check("JavaScript upload rejected", js.status === 400, String(js.status));
    const fake = await upload("photo.jpg", "image/jpeg", Buffer.from("<?php echo 1; ?>" + "x".repeat(200)));
    check("disguised file rejected by signature check", fake.status === 400, String(fake.status));
    const svg = await upload("logo.svg", "image/svg+xml", Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(2)</script><rect width="10" height="10"/></svg>'), { category: "branding" });
    if (svg.status === 200) {
      const served = await (await fetch(BASE + svg.body.item.url)).text();
      check("SVG sanitised (no script / event handlers)", !/<script|onload/i.test(served) && /<rect/.test(served));
      cleanup.push(async () => {
        await q("DELETE FROM media_assets WHERE id = ?", [svg.body.item.id]);
        await fs.rm(path.resolve(process.env.UPLOAD_DIR || "./storage/uploads", ...svg.body.item.path.split("/")), { force: true });
      });
    } else check("SVG sanitised (no script / event handlers)", false, JSON.stringify(svg));

    const ok = await upload("Integration Test.png", "image/png", png, { category: "properties" });
    check("image upload accepted", ok.status === 200, String(ok.status));
    uploaded = ok.body.item;
    if (uploaded) {
      check("image optimised to WebP with responsive variants", uploaded.mime === "image/webp" && uploaded.variants?.["640"] && uploaded.variants?.["1280"] && uploaded.variants?.thumb, JSON.stringify(uploaded.variants));
      check("stored in the properties folder under UPLOAD_DIR", uploaded.url.startsWith("/media/properties/"));
      const row = await one("SELECT storage_path, size_bytes FROM media_assets WHERE id = ?", [uploaded.id]);
      const onDisk = path.resolve(process.env.UPLOAD_DIR || "./storage/uploads", ...row.storage_path.split("/"));
      check("file written to disk and recorded in media_assets", existsSync(onDisk) && row.size_bytes > 0);
      const r1 = await fetch(BASE + uploaded.url);
      check("public media served with correct headers", r1.status === 200 && r1.headers.get("content-type") === "image/webp" && r1.headers.get("x-content-type-options") === "nosniff");
      const range = await fetch(BASE + uploaded.url, { headers: { Range: "bytes=0-99" } });
      check("HTTP Range requests supported (video seeking)", range.status === 206 && range.headers.get("content-range")?.startsWith("bytes 0-99/"));
      const bytes1 = Buffer.from(await (await fetch(BASE + uploaded.url)).arrayBuffer());
      cleanup.push(async () => {
        const m = await one("SELECT storage_path, variants FROM media_assets WHERE id = ?", [uploaded.id]);
        await q("DELETE FROM media_assets WHERE id = ?", [uploaded.id]);
        const root = process.env.UPLOAD_DIR || "./storage/uploads";
        const files = [m?.storage_path, ...Object.values(J(m?.variants)).map((v) => String(v).replace(/^\/media\//, ""))].filter(Boolean);
        for (const f of files) await fs.rm(path.resolve(root, ...f.split("/")), { force: true });
      });

      // media reference tracking blocks deletion while in use
      const p = await one("SELECT id, featured_image FROM properties WHERE status = 'published' AND deleted_at IS NULL ORDER BY slug LIMIT 1");
      await page.goto(`${BASE}/admin/properties/${p.id}`, { waitUntil: "load" });
      const fi = page.locator("#f-featured_image");
      if (await fi.count()) {
        await fi.fill(uploaded.url);
        await page.click("button:has-text('Save changes')");
        await page.waitForSelector(`[role=status]:has-text("Saved")`, { timeout: 20000 });
        const refs = await one("SELECT COUNT(*) AS n FROM media_references WHERE media_id = ?", [uploaded.id]);
        check("media_references tracks where the file is used", refs.n >= 1);
        cleanup.push(async () => {
          await page.goto(`${BASE}/admin/properties/${p.id}`, { waitUntil: "load" });
          await page.locator("#f-featured_image").fill(p.featured_image ?? "");
          await page.click("button:has-text('Save changes')");
          await page.waitForSelector(`[role=status]:has-text("Saved")`, { timeout: 20000 });
        });
      } else check("media_references tracks where the file is used", false, "featured image field not found");

      await stopServer();
      await startServer();
      const r2 = await fetch(BASE + uploaded.url);
      const bytes2 = Buffer.from(await r2.arrayBuffer());
      check("uploaded media persists across a server restart", r2.status === 200 && bytes1.equals(bytes2));
      const still = await one("SELECT COUNT(*) AS n FROM media_assets WHERE id = ?", [uploaded.id]);
      check("media record persists across restart", still.n === 1);
      // session survives restart too (database-backed)
      await page.goto(BASE + "/admin/media", { waitUntil: "load" });
      check("admin session survives server restart (DB sessions)", page.url().startsWith(BASE + "/admin/media"));
    }
    // traversal + private folders
    for (const p of ["/media/..%2F..%2F.env.local", "/media/images/..%2F..%2F..%2Fpackage.json", "/media/%2e%2e/%2e%2e/.env", "/media/survey-documents/x.pdf", "/media/private-documents/x.pdf", "/media/.tmp/x.part"]) {
      const r = await fetch(BASE + p);
      check(`blocked: ${p}`, r.status === 404, String(r.status));
    }
  }

  /* ============ 7. private documents + role permissions ============ */
  {
    const project = await one("SELECT id FROM land_projects ORDER BY slug LIMIT 1");
    const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
    const up = await page.evaluate(async ([pid, b64, csrf]) => {
      const fd = new FormData();
      fd.append("landProjectId", pid);
      fd.append("kind", "survey");
      fd.append("file", new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], "survey-plan.pdf", { type: "application/pdf" }));
      const r = await fetch("/api/admin/documents", { method: "POST", body: fd, headers: { "x-csrf-token": csrf } });
      return { status: r.status, body: await r.json().catch(() => ({})) };
    }, [project.id, pdf.toString("base64"), csrf]);
    check("private survey document uploaded", up.status === 200 && up.body.id, String(up.status));
    const doc = await one("SELECT id, storage_path FROM property_documents WHERE id = ?", [up.body.id ?? ""]);
    cleanup.push(async () => {
      if (doc) {
        await q("DELETE FROM property_documents WHERE id = ?", [doc.id]);
        await fs.rm(path.resolve(process.env.UPLOAD_DIR || "./storage/uploads", ...doc.storage_path.split("/")), { force: true });
      }
    });
    check("stored in survey-documents (outside public folders)", doc?.storage_path.startsWith("survey-documents/"));
    const anon = await fetch(`${BASE}/api/admin/documents/${doc?.id}`);
    check("anonymous users cannot download private documents", anon.status === 401, String(anon.status));
    const direct = await fetch(`${BASE}/media/${doc?.storage_path}`);
    check("private document not reachable via public /media", direct.status === 404, String(direct.status));
    const own = await authedFetch(`/api/admin/documents/${doc?.id}`);
    check("authorised staff can download it", own.status === 200 && own.body.startsWith("%PDF"));

    // create an Enquiry Manager via the UI → one-time link → set password → login
    const email = `enquiry-test-${Date.now()}@gharo.local`;
    const password = "Correct-Horse-" + Math.random().toString(36).slice(2, 12);
    cleanup.push(async () => q("DELETE FROM users WHERE email = ?", [email]));
    await page.goto(BASE + "/admin/users", { waitUntil: "load" });
    await page.fill("input[placeholder=Email]", email);
    await page.fill("input[placeholder='Full name']", "Enquiry Tester");
    await page.selectOption("select[aria-label=Role]", "enquiry_manager");
    await page.click("button:has-text('Create account')");
    const linkInput = page.locator("input[aria-label='Set-password link']");
    await linkInput.waitFor({ timeout: 20000 });
    const link = await linkInput.inputValue();
    check("admin-created user gets a one-time set-password link", /\/admin\/reset-password\?token=[A-Za-z0-9_-]{40,}/.test(link));
    const stored = await one("SELECT COUNT(*) AS n FROM password_reset_tokens t JOIN users u ON u.id = t.user_id WHERE u.email = ? AND t.token_hash = ?", [email, new URL(link).searchParams.get("token")]);
    check("reset token stored only as a hash", stored.n === 0);

    const ctx2 = await browser.newContext();
    const p2 = await ctx2.newPage();
    await p2.goto(link.replace(/^https?:\/\/[^/]+/, BASE), { waitUntil: "load" });
    await p2.fill("#password", "short");
    await p2.fill("#confirm", "short");
    await p2.click("button:has-text('Set password')").catch(() => {});
    await p2.fill("#password", password);
    await p2.fill("#confirm", password);
    await p2.click("button:has-text('Set password')");
    await p2.waitForURL(/\/admin\/login\?reset=1/, { timeout: 20000, waitUntil: "commit" });
    check("password set via one-time link", true);
    await p2.goto(link.replace(/^https?:\/\/[^/]+/, BASE), { waitUntil: "load" });
    await p2.fill("#password", password + "2");
    await p2.fill("#confirm", password + "2");
    await p2.click("button:has-text('Set password')");
    await p2.waitForSelector("form [role=alert]");
    check("reset link cannot be reused", (await p2.textContent("form [role=alert]")).includes("invalid or has expired"));
    await p2.goto(BASE + "/admin/login", { waitUntil: "load" });
    await p2.fill("#email", email);
    await p2.fill("#password", password);
    await p2.click("button:has-text('Sign in')");
    await p2.waitForURL(BASE + "/admin", { timeout: 20000, waitUntil: "commit" });
    await p2.goto(BASE + "/admin/properties", { waitUntil: "load" });
    check("Enquiry Manager is denied the Properties module", p2.url().includes("/admin?denied=properties"));
    const priv = await p2.evaluate(async (id) => (await fetch(`/api/admin/documents/${id}`)).status, doc?.id);
    check("Enquiry Manager cannot download survey documents (403)", priv === 403, String(priv));
    const media = await p2.evaluate(async () => (await fetch("/api/admin/media")).status);
    check("Enquiry Manager cannot list media (403)", media === 403, String(media));
    await p2.goto(BASE + "/admin/enquiries", { waitUntil: "load" });
    check("Enquiry Manager can open the enquiries inbox", p2.url().endsWith("/admin/enquiries"));

    // deactivation revokes sessions immediately
    const uid = (await one("SELECT id FROM users WHERE email = ?", [email])).id;
    await page.goto(BASE + "/admin/users", { waitUntil: "load" });
    await page.locator("tr", { hasText: email }).locator("button:has-text('Deactivate')").click();
    await page.waitForSelector(`[role=status]:has-text("User updated")`, { timeout: 20000 });
    const sess = await one("SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?", [uid]);
    await p2.goto(BASE + "/admin/enquiries", { waitUntil: "load" });
    check("deactivating a user revokes their sessions", sess.n === 0 && p2.url().includes("/admin/login"));
    // lockout after repeated failures
    await q("UPDATE users SET active = 1 WHERE id = ?", [uid]);
    for (let i = 0; i < 5; i++) {
      await p2.goto(BASE + "/admin/login", { waitUntil: "load" });
      await p2.fill("#email", email);
      await p2.fill("#password", "wrong-password-" + i);
      await p2.click("button:has-text('Sign in')");
      await p2.waitForSelector("form [role=alert]");
    }
    await p2.fill("#password", password);
    await p2.click("button:has-text('Sign in')");
    await p2.waitForTimeout(1500);
    check("account locks after 5 failed sign-ins (correct password then refused)", p2.url().includes("/admin/login") && /locked|Too many/i.test(await p2.textContent("body")));
    await ctx2.close();
  }

  /* ============ 8. enquiries are stored in MySQL ============ */
  {
    const email = `enq-${Date.now()}@example.com`;
    cleanup.push(async () => q("DELETE FROM enquiries WHERE email = ?", [email]));
    const r = await fetch(BASE + "/api/enquiry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Integration Tester", email, phone: "+92 300 1234567", type: "general-consultation", message: "Integration test enquiry — please ignore.", consent: true, company: "" }),
    });
    const body = await r.json().catch(() => ({}));
    const row = await one("SELECT notification_status FROM enquiries WHERE email = ?", [email]);
    check("enquiry stored in MySQL", r.status === 200 && body.stored === true && !!row, `${r.status} ${JSON.stringify(body)}`);
    const smtp = !!(process.env.SMTP_HOST && process.env.SMTP_USER);
    check(`notification status recorded (${smtp ? "SMTP configured" : "SMTP not configured → not_configured"})`, row && (smtp ? ["sent", "failed"].includes(row.notification_status) : row.notification_status === "not_configured"), row?.notification_status);
    await page.goto(BASE + "/admin/enquiries", { waitUntil: "load" });
    check("enquiry visible in the admin inbox", (await page.textContent("main")).includes("Integration Tester"));
    const csv = await authedFetch("/api/admin/enquiries/export");
    check("CSV export works", csv.status === 200 && csv.body.includes(email));
  }

  check("no uncaught browser errors in admin", errors.length === 0, errors.slice(0, 3).join(" | "));
  await page.screenshot({ path: `${OUT}/admin-final.png` }).catch(() => {});
} catch (e) {
  check("integration run completed without crashing", false, e.stack?.split("\n").slice(0, 3).join(" "));
} finally {
  for (const fn of cleanup.reverse()) await fn().catch((e) => console.warn("cleanup:", e.message));
  await browser?.close().catch(() => {});
  await stopServer().catch(() => {});
  await pool.end().catch(() => {});
}
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
await fs.writeFile(`${OUT}/results.json`, JSON.stringify(results, null, 2));
process.exit(failed ? 1 : 0);
