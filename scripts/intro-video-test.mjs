// Homepage Section 02 cinematic video (2026-12-11) — layout, fallback, admin upload/preview/publish/replace/remove,
// validation, permissions, Range streaming and play/pause behaviour. Test videos are generated locally in the browser
// (canvas + MediaRecorder); every test upload, revision and section change is removed/restored at the end.
//   node scripts/intro-video-test.mjs [baseUrl]
import { chromium } from "playwright-core";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import mariadb from "mariadb";
import { config } from "dotenv";

config({ path: ".env.local", override: false });
const BASE = process.argv[2] ?? "http://localhost:3200";
const cred = {};
if (fs.existsSync(".devdb/credentials.local"))
  for (const l of fs.readFileSync(".devdb/credentials.local", "utf8").split(/\r?\n/)) {
    const m = /^(TEST_ADMIN_[A-Z]+)=(.*)$/.exec(l.trim());
    if (m) cred[m[1]] = m[2];
  }
for (const k of ["TEST_ADMIN_EMAIL", "TEST_ADMIN_PASSWORD"]) if (process.env[k]) cred[k] = process.env[k];
let pass = 0, fail = 0;
const check = (name, ok, info = "") => (ok ? pass++ : fail++, console.log(`${ok ? "PASS" : "FAIL"}  ${name}${info ? `  (${info})` : ""}`));
const UPLOADS = path.resolve(process.env.UPLOAD_DIR || "./storage/uploads");
const SHOTS = "deploy/screenshots/intro-video";
fs.mkdirSync(SHOTS, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "gp-video-"));

const u = new URL(process.env.DATABASE_URL);
const db = await mariadb.createConnection({ host: u.hostname, port: Number(u.port || 3306), user: decodeURIComponent(u.username), password: decodeURIComponent(u.password), database: u.pathname.slice(1), bigIntAsNumber: true });
// Prisma stores DATETIME in UTC: compare against the DB's UTC clock as a string (no driver timezone conversion)
const started = (await db.query("SELECT DATE_FORMAT(DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 2 SECOND), '%Y-%m-%d %H:%i:%s.%f') t"))[0].t;
const sec = (await db.query("SELECT s.* FROM page_sections s JOIN pages p ON p.id = s.page_id WHERE p.slug = '' AND s.type = 'intro' LIMIT 1"))[0] ?? (await db.query("SELECT * FROM page_sections WHERE type = 'intro' LIMIT 1"))[0];
check("homepage intro section exists", !!sec);
const snapshot = { ...sec };
const createdMedia = [];

const b = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required"] });
try {
  /* ---------- generate two tiny local test videos (no downloads) ---------- */
  const gen = await (await b.newContext()).newPage();
  await gen.goto("about:blank");
  const makeVideo = (mime, hue) =>
    gen.evaluate(
      async ([mime, hue]) => {
        if (!MediaRecorder.isTypeSupported(mime)) return null;
        const c = Object.assign(document.createElement("canvas"), { width: 640, height: 360 });
        const g = c.getContext("2d");
        const rec = new MediaRecorder(c.captureStream(24), { mimeType: mime, videoBitsPerSecond: 400_000 });
        const parts = [];
        rec.ondataavailable = (e) => parts.push(e.data);
        let f = 0;
        const t = setInterval(() => {
          g.fillStyle = `hsl(${hue}, 40%, ${20 + (f % 24)}%)`;
          g.fillRect(0, 0, 640, 360);
          g.fillStyle = "#cdb383";
          g.fillRect((f * 12) % 640, 160, 60, 40);
          f++;
        }, 42);
        rec.start();
        await new Promise((r) => setTimeout(r, 2200));
        rec.stop();
        await new Promise((r) => (rec.onstop = r));
        clearInterval(t);
        const buf = new Uint8Array(await new Blob(parts).arrayBuffer());
        let s = "";
        for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
        return btoa(s);
      },
      [mime, hue]
    );
  const mp4 = await makeVideo("video/mp4;codecs=avc1", 210);
  // MediaRecorder occasionally returns an almost empty clip on software-rendered browsers: retry
  let webm = "";
  for (let i = 0; i < 4 && webm.length < 2000; i++) webm = (await makeVideo("video/webm;codecs=vp8", 30)) ?? "";
  const useMp4 = !!mp4 && mp4.length > 1000;
  const vidA = path.join(TMP, useMp4 ? "zz-test-drone-a.mp4" : "zz-test-drone-a.webm");
  fs.writeFileSync(vidA, Buffer.from(useMp4 ? mp4 : await makeVideo("video/webm;codecs=vp8", 210), "base64"));
  const vidB = path.join(TMP, "zz-test-drone-b.webm");
  fs.writeFileSync(vidB, Buffer.from(webm, "base64"));
  const fake = path.join(TMP, "zz-test-fake.mp4");
  fs.writeFileSync(fake, "this is not a video file ".repeat(40));
  check("generated local test videos", fs.statSync(vidA).size > 1000 && fs.statSync(vidB).size > 1000, `${path.basename(vidA)} ${fs.statSync(vidA).size} B, ${path.basename(vidB)} ${fs.statSync(vidB).size} B`);
  await gen.context().close();

  /* ---------- permissions: anonymous upload is refused ---------- */
  const fd = new FormData();
  fd.append("file", new Blob([fs.readFileSync(vidB)], { type: "video/webm" }), "x.webm");
  const anon = await fetch(BASE + "/api/admin/media/upload", { method: "POST", body: fd });
  check("anonymous upload rejected", [401, 403].includes(anon.status), String(anon.status));
  const anonList = await fetch(BASE + "/api/admin/media?kind=video");
  check("anonymous media listing rejected", [401, 403].includes(anonList.status), String(anonList.status));

  /* ---------- public layout before any video: one wide fallback image ---------- */
  const layout = async (label) => {
    const out = {};
    for (const [name, w, h] of [["desktop", 1440, 900], ["tablet", 820, 1180], ["mobile", 390, 844]]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
      await ctx.route(/googleapis\.com|gstatic\.com|google\.com\/maps|maps\.google/, (r) => r.abort());
      const p = await ctx.newPage();
      const errs = [];
      p.on("pageerror", (e) => errs.push(e.message.slice(0, 160)));
      p.on("console", (m) => m.type() === "error" && !/googleapis|ERR_FAILED|net::/i.test(m.text()) && errs.push(m.text().slice(0, 160)));
      const media = [];
      p.on("request", (r) => /\.(mp4|webm)(\?|$)/.test(r.url()) && media.push(r.url()));
      await p.addInitScript(() => {
        window.__cls = 0;
        new PerformanceObserver((l) => l.getEntries().forEach((e) => !e.hadRecentInput && (window.__cls += e.value))).observe({ type: "layout-shift", buffered: true });
      });
      await p.goto(BASE + "/", { waitUntil: "load", timeout: 120000 });
      await p.waitForTimeout(1500);
      const videoBeforeScroll = media.length;
      const box = p.locator('section[data-chapter-title="Perspective"] .aspect-video').first();
      await box.scrollIntoViewIfNeeded();
      await p.evaluate(() => window.__cls = 0);
      await p.waitForTimeout(2500);
      // software-rendered CI browsers can take a moment to start decoding: wait up to 6 s for playback to advance
      await p.waitForFunction((sel) => { const v = document.querySelector(sel); return !v || v.currentTime > 0; }, 'section[data-chapter-title="Perspective"] video', { timeout: 6000 }).catch(() => {});
      const r = await box.evaluate((el) => {
        const b = el.getBoundingClientRect();
        const sec = el.closest("section").getBoundingClientRect();
        const v = el.querySelector("video");
        return { w: b.width, h: b.height, secW: sec.width, imgs: el.querySelectorAll("img").length, oldCards: el.closest("section").querySelectorAll(".aspect-\\[4\\/3\\]").length, radius: getComputedStyle(el).borderRadius, video: v ? { src: v.currentSrc, t: v.currentTime, paused: v.paused, muted: v.muted, loop: v.loop, inline: v.playsInline } : null, counters: !!el.closest("section").querySelector("dl"), overflow: document.documentElement.scrollWidth - innerWidth };
      });
      const cls = await p.evaluate(() => window.__cls);
      await p.screenshot({ path: `${SHOTS}/${label}-${name}.png` });
      let pausedAway = null;
      if (r.video) {
        await p.evaluate(() => scrollTo(0, 0));
        await p.waitForTimeout(800);
        pausedAway = await box.evaluate((el) => el.querySelector("video")?.paused ?? null);
      }
      out[name] = { ...r, cls, errs, videoBeforeScroll, pausedAway, ratio: r.w / r.h };
      await ctx.close();
    }
    return out;
  };

  const before = await layout("fallback");
  for (const [name, r] of Object.entries(before)) {
    check(`[fallback ${name}] single wide media block, fallback image, no video element`, r.imgs === 1 && !r.video && r.oldCards === 0, `${Math.round(r.w)}×${Math.round(r.h)}`);
    check(`[fallback ${name}] aspect ${name === "mobile" ? "16:9" : name === "tablet" ? "21:9" : "21:9"} without overflow, sharp edges`, Math.abs(r.ratio - (name === "mobile" ? 16 / 9 : 21 / 9)) < 0.03 && r.overflow <= 0 && (r.radius === "0px" || r.radius === ""), `ratio ${r.ratio.toFixed(2)}, overflow ${r.overflow}`);
    check(`[fallback ${name}] distance statistics preserved`, r.counters);
    check(`[fallback ${name}] no layout shift around the block (CLS < 0.02)`, r.cls < 0.02, r.cls.toFixed(4));
    check(`[fallback ${name}] no console/hydration errors`, r.errs.length === 0, r.errs[0]);
  }

  /* ---------- admin ---------- */
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.route(/googleapis\.com|gstatic\.com|google\.com\/maps|maps\.google/, (r) => r.abort());
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message.slice(0, 160)));
  await p.goto(BASE + "/admin/login", { waitUntil: "load" });
  await p.fill("#email", cred.TEST_ADMIN_EMAIL);
  await p.fill("#password", cred.TEST_ADMIN_PASSWORD);
  await p.click('button:has-text("Sign in")');
  await p.waitForURL("**/admin", { timeout: 60000, waitUntil: "commit" });
  await p.waitForTimeout(800);

  // server-side validation via the authenticated API
  const csrf = async () => p.evaluate(() => document.getElementById("gp-csrf")?.dataset.token ?? "");
  await p.goto(BASE + `/admin/sections/${sec.id}`, { waitUntil: "load" });
  await p.waitForTimeout(1200);
  const token = await csrf();
  const apiUpload = (file, name, type) =>
    p.evaluate(
      async ([b64, name, type, token]) => {
        const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        const fd = new FormData();
        fd.append("category", "general");
        fd.append("file", new File([bin], name, { type }));
        const r = await fetch("/api/admin/media/upload", { method: "POST", body: fd, headers: { "x-csrf-token": token } });
        return { status: r.status, body: await r.json().catch(() => ({})) };
      },
      [fs.readFileSync(file).toString("base64"), name, type, token]
    );
  const spoof = await apiUpload(fake, "zz-test-fake.mp4", "video/mp4");
  check("server rejects a non-video renamed to .mp4 (signature check)", spoof.status === 400 && /signature/i.test(spoof.body.error ?? ""), `${spoof.status} ${spoof.body.error}`);
  const wrong = await apiUpload(fake, "zz-test.mov", "video/quicktime");
  check("server rejects unsupported formats (.mov)", wrong.status === 400 && /Unsupported/i.test(wrong.body.error ?? ""), `${wrong.status} ${wrong.body.error}`);
  const limits = await p.evaluate(() => fetch("/api/admin/media?kind=video").then((r) => r.json()));
  check("media API reports configured upload limits", limits.limits?.videoMb > 0 && limits.limits?.imageMb > 0, JSON.stringify(limits.limits));

  // editor shows the new cinematic fields, not the removed image cards
  const formText = await p.locator("form", { has: p.locator("button:has-text('Save draft')") }).first().innerText();
  if (!/Cinematic video block/i.test(formText)) console.log("form text:", formText.slice(0, 1500).replace(/\s+/g, " "));
  check("editor: Cinematic video block fields present", /Cinematic video block/i.test(formText) && /Drone video/i.test(formText) && /Poster image/i.test(formText) && /Fallback image/i.test(formText));
  check("editor: secondary image card field removed", !/Secondary image/i.test(formText));

  const field = (name) => p.locator(`#f-${name}`).locator("xpath=..");
  const uploadVia = async (name, file) => {
    await field(name).getByRole("button", { name: /Choose from library|Change/ }).click();
    const dlg = p.getByRole("dialog", { name: "Media library" });
    await dlg.waitFor();
    const progressSeen = p.waitForSelector('[role="progressbar"]', { timeout: 15000 }).then(() => true).catch(() => false);
    await dlg.locator('input[type="file"]').setInputFiles(file);
    const seen = await progressSeen;
    await dlg.waitFor({ state: "detached", timeout: 60000 }).catch(async (e) => {
      console.log("dialog still open:", (await dlg.innerText()).slice(0, 400).replace(/\s+/g, " "));
      throw e;
    });
    return { url: await p.inputValue(`#f-${name}`), progress: seen };
  };
  const clientReject = async (name, file) => {
    await field(name).getByRole("button", { name: /Choose from library|Change/ }).click();
    const dlg = p.getByRole("dialog", { name: "Media library" });
    await dlg.locator('input[type="file"]').setInputFiles(file);
    await p.waitForTimeout(400);
    const msg = await dlg.locator(".text-red-700").innerText().catch(() => "");
    await dlg.getByRole("button", { name: "Close" }).click();
    return msg;
  };
  const save = async () => {
    await p.click("button:has-text('Save draft')");
    await p.waitForTimeout(1500);
  };
  const publish = async () => {
    await p.getByRole("button", { name: "Save & publish", exact: true }).click();
    await p.waitForTimeout(2000);
  };

  const rejectMsg = await clientReject("video", path.join(process.cwd(), "public/images/aerial/gharo.webp"));
  check("client validation: image chosen in the video field shows a clear message", /not an MP4 or WebM/.test(rejectMsg), rejectMsg);

  const up1 = await uploadVia("video", vidA);
  check("admin upload: video uploaded through the Sections Manager", /^\/media\/videos\/.+\.(mp4|webm)$/.test(up1.url), up1.url);
  check("admin upload: progress bar shown", up1.progress);
  createdMedia.push(up1.url);
  check("admin preview: playable video preview under the field", (await field("video").locator("video[controls]").count()) === 1);
  const up2 = await uploadVia("thumbnail", path.join(process.cwd(), "public/images/aerial/corridor.webp"));
  check("admin upload: optional poster image uploaded", /^\/media\/images\/.+\.webp$/.test(up2.url), up2.url);
  createdMedia.push(up2.url);
  await save();
  const draft = (await db.query("SELECT draft_content, content, dirty FROM page_sections WHERE id = ?", [sec.id]))[0];
  const dj = typeof draft.draft_content === "string" ? JSON.parse(draft.draft_content) : draft.draft_content;
  const pj = typeof draft.content === "string" ? JSON.parse(draft.content) : draft.content;
  check("draft saved (video + poster) while the live content is unchanged", dj.video === up1.url && dj.thumbnail === up2.url && pj.video !== up1.url && draft.dirty === 1);
  check("homepage still shows the fallback before publishing", !(await (await fetch(BASE + "/")).text()).includes(up1.url));

  // Range streaming
  const range = await fetch(BASE + up1.url, { headers: { Range: "bytes=0-99" } });
  check("video served with HTTP Range (206, 100 bytes, Accept-Ranges)", range.status === 206 && (await range.arrayBuffer()).byteLength === 100 && range.headers.get("accept-ranges") === "bytes", `${range.status} ${range.headers.get("content-range")}`);
  const head = await fetch(BASE + up1.url, { method: "HEAD" });
  check("video content type correct", /^video\/(mp4|webm)$/.test(head.headers.get("content-type") ?? ""), head.headers.get("content-type"));

  await publish();
  const live = await layout("video");
  for (const [name, r] of Object.entries(live)) {
    check(`[video ${name}] published video plays inline, muted, looping`, !!r.video && r.video.src.includes(up1.url) && r.video.t > 0 && r.video.muted && r.video.loop && r.video.inline, r.video ? `t=${r.video.t.toFixed(2)}s paused=${r.video.paused}` : "no video");
    check(`[video ${name}] video not requested during the hero (lazy)`, r.videoBeforeScroll === 0, String(r.videoBeforeScroll));
    check(`[video ${name}] pauses when scrolled away`, r.pausedAway === true);
    check(`[video ${name}] same box size as fallback (no layout shift), CLS < 0.02, no overflow`, Math.abs(r.h - before[name].h) < 1 && r.cls < 0.02 && r.overflow <= 0, `h ${r.h.toFixed(0)} vs ${before[name].h.toFixed(0)}, cls ${r.cls.toFixed(4)}`);
    check(`[video ${name}] no console/hydration errors`, r.errs.length === 0, r.errs[0]);
  }

  // reduced motion: no autoplay, poster + play button
  {
    const c2 = await b.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
    const q = await c2.newPage();
    await q.goto(BASE + "/", { waitUntil: "load" });
    const box = q.locator('section[data-chapter-title="Perspective"] .aspect-video').first();
    await box.scrollIntoViewIfNeeded();
    await q.waitForTimeout(1500);
    const rm = await box.evaluate((el) => ({ video: !!el.querySelector("video"), btn: !!el.querySelector("button") }));
    check("reduced motion: no autoplay, still image with an opt-in play button", !rm.video && rm.btn);
    await c2.close();
  }

  // failure fallback: a broken video URL falls back to the image
  {
    const c3 = await b.newContext({ viewport: { width: 1440, height: 900 } });
    await c3.route(/\/media\/videos\//, (r) => r.fulfill({ status: 404, body: "" }));
    const q = await c3.newPage();
    const errs = [];
    q.on("pageerror", (e) => errs.push(e.message));
    await q.goto(BASE + "/", { waitUntil: "load" });
    const box = q.locator('section[data-chapter-title="Perspective"] .aspect-video').first();
    await box.scrollIntoViewIfNeeded();
    await q.waitForTimeout(2500);
    const f = await box.evaluate((el) => ({ video: !!el.querySelector("video"), img: !!el.querySelector("img") }));
    check("playback failure: falls back to the image without errors", !f.video && f.img && errs.length === 0);
    await c3.close();
  }

  // replacement
  const up3 = await uploadVia("video", vidB);
  createdMedia.push(up3.url);
  await save();
  await publish();
  check("replacement: new video published", (await (await fetch(BASE + "/")).text()).includes(up3.url) && !(await (await fetch(BASE + "/")).text()).includes(up1.url));
  check("persistence: uploaded files stored under UPLOAD_DIR", [up1.url, up3.url].every((x) => fs.existsSync(path.join(UPLOADS, x.slice(7)))));
  const rows = await db.query("SELECT url, kind FROM media_assets WHERE url IN (?, ?) AND deleted_at IS NULL", [up1.url, up3.url]);
  check("persistence: media library records saved in MySQL", rows.length === 2 && rows.every((r) => r.kind === "video"));

  // removal → fallback image again
  await field("video").getByRole("button", { name: "Remove" }).click();
  await field("thumbnail").getByRole("button", { name: "Remove" }).click();
  await save();
  await publish();
  const after = await (await fetch(BASE + "/")).text();
  check("removal: homepage returns to the fallback image", !after.includes(up3.url) && !after.includes(up2.url) && after.includes("corridor.webp"));
  check("no page errors in admin", errors.length === 0, errors[0]);
  await ctx.close();
} finally {
  /* ---------- cleanup: restore the section exactly, delete test revisions, media rows and files ---------- */
  const j = (v) => (typeof v === "string" ? v : JSON.stringify(v));
  await db.query("UPDATE page_sections SET content = ?, draft_content = ?, visible = ?, draft_visible = ?, position = ?, draft_position = ?, dirty = ?, published_at = ?, draft_updated_at = ?, updated_at = ? WHERE id = ?", [
    j(snapshot.content), j(snapshot.draft_content), snapshot.visible, snapshot.draft_visible, snapshot.position, snapshot.draft_position, snapshot.dirty, snapshot.published_at, snapshot.draft_updated_at, snapshot.updated_at, sec.id,
  ]);
  const revs = await db.query("DELETE FROM section_revisions WHERE section_id = ? AND created_at >= ?", [sec.id, started]);
  const media = await db.query("SELECT id, storage_path, variants FROM media_assets WHERE created_at >= ? AND (title LIKE 'zz-test-%' OR url IN (?))", [started, createdMedia.length ? createdMedia : [""]]);
  for (const m of media) {
    const files = [m.storage_path, ...Object.values(typeof m.variants === "string" ? JSON.parse(m.variants) : m.variants ?? {}).filter((x) => String(x).startsWith("/media/")).map((x) => String(x).slice(7))];
    for (const f of files) fs.rmSync(path.join(UPLOADS, f), { force: true });
    await db.query("DELETE FROM media_references WHERE media_id = ?", [m.id]);
    await db.query("DELETE FROM media_assets WHERE id = ?", [m.id]);
  }
  fs.rmSync(TMP, { recursive: true, force: true });
  const restored = (await db.query("SELECT content, dirty FROM page_sections WHERE id = ?", [sec.id]))[0];
  check("cleanup: section restored, test revisions + media removed", j(restored.content) === j(snapshot.content) && (await db.query("SELECT COUNT(*) c FROM media_assets WHERE created_at >= ?", [started]))[0].c === 0, `${revs.affectedRows} revisions, ${media.length} media`);
  await b.close();
  await db.end();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
