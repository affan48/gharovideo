/**
 * Assembles the cPanel standalone package from a finished `next build` with `output: "standalone"`.
 * Run on Linux (see .github/workflows/standalone-linux.yml) so the bundled native image library is the Linux one.
 *
 *   node cpanel-standalone/assemble.mjs <outDir> <installSql>
 *
 * Layout: <outDir>/server.js (startup file) · package.json (no dependencies) · app/ (Next standalone server,
 * static assets, public files, traced production node_modules) · tools/create-admin.mjs · database/ · docs.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const [out, installSql] = process.argv.slice(2);
if (!out || !installSql) throw new Error("usage: node cpanel-standalone/assemble.mjs <outDir> <installSql>");
const root = process.cwd();
const app = path.join(out, "app");
const cp = (from, to) => fs.cpSync(path.join(root, from), to, { recursive: true });

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(app, { recursive: true });
cp(".next/standalone", app);
cp(".next/static", path.join(app, ".next/static"));
cp("public", path.join(app, "public"));

// MapLibre worker: normally copied by postinstall; the standalone package has no install step, so ship it
const worker = path.join(app, "public/maplibre/maplibre-gl-worker.mjs");
if (!fs.existsSync(worker)) {
  fs.mkdirSync(path.dirname(worker), { recursive: true });
  fs.copyFileSync(path.join(root, "node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs"), worker);
}

// the build machine's absolute project path → "." (the standalone server chdirs into app/)
const esc = JSON.stringify(root).slice(1, -1);
for (const f of ["server.js", ".next/required-server-files.json"]) {
  const p = path.join(app, f);
  fs.writeFileSync(p, fs.readFileSync(p, "utf8").split(`"${esc}"`).join('"."'));
}
fs.writeFileSync(
  path.join(app, "package.json"),
  JSON.stringify({ name: "gharo-properties-app", private: true, description: "Next.js standalone server (prebuilt). Started by ../server.js." }, null, 2) + "\n"
);

// startup file, root package.json (no dependencies) and the deployment guide
for (const f of ["server.js", "package.json", "STANDALONE-DEPLOYMENT.md"]) fs.copyFileSync(path.join(root, "cpanel-standalone", f), path.join(out, f));
for (const f of [".env.example", "ADMIN-GUIDE.md"]) fs.copyFileSync(path.join(root, f), path.join(out, f));

// first-administrator tool: one self-contained file (no tsx / npm install on the server)
const esbuild = await import(pathToFileURL(path.join(root, "node_modules/esbuild/lib/main.js")).href);
await (esbuild.default ?? esbuild).build({
  entryPoints: [path.join(root, "scripts/create-admin.ts")],
  bundle: true,
  platform: "node",
  target: "node20",
  format: "esm",
  outfile: path.join(out, "tools/create-admin.mjs"),
  legalComments: "none",
  logLevel: "warning",
  banner: { js: 'import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);' },
});

// database: MySQL 8 / MariaDB install SQL + upgrade SQL
fs.mkdirSync(path.join(out, "database/upgrades"), { recursive: true });
fs.copyFileSync(installSql, path.join(out, "database/gharo-properties.sql"));
for (const f of fs.readdirSync(path.join(root, "database/upgrades"))) fs.copyFileSync(path.join(root, "database/upgrades", f), path.join(out, "database/upgrades", f));
fs.copyFileSync(path.join(root, "database/README.md"), path.join(out, "database/README.md"));

// release marker
let commit = "";
try {
  commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim();
} catch {}
fs.writeFileSync(
  path.join(app, "RELEASE.json"),
  JSON.stringify({ buildId: fs.readFileSync(path.join(root, ".next/BUILD_ID"), "utf8").trim(), commit, builtOn: `${process.platform}-${process.arch}`, node: process.version, builtAt: new Date().toISOString(), siteUrl: process.env.SITE_URL || "" }, null, 2) + "\n"
);

// sanity checks
const img = fs.readdirSync(path.join(app, "node_modules/@img"));
if (process.platform === "linux" && !img.includes("sharp-linux-x64")) throw new Error(`Linux image library missing (found: ${img.join(", ")})`);
if (img.some((d) => d.startsWith("sharp-win32") || d.startsWith("sharp-darwin"))) throw new Error(`non-Linux image library bundled: ${img.join(", ")}`);
for (const f of ["server.js", "app/server.js", "app/.next/BUILD_ID", "app/public/maplibre/maplibre-gl-worker.mjs", "tools/create-admin.mjs", "database/gharo-properties.sql"]) {
  if (!fs.existsSync(path.join(out, f))) throw new Error(`missing ${f}`);
}
console.log(`✓ standalone package assembled in ${out} (@img: ${img.join(", ")})`);
