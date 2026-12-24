# cPanel deployment guide — gharoproperties.pk

Deploys Gharo Properties on the existing cPanel account (Setup Node.js App / Phusion Passenger on CloudLinux, MariaDB/MySQL, 1 GB RAM, 2.3 GB disk). **Every step can be done in the cPanel web interface — no SSH or Terminal required.** Steps that may need help are marked **[Host]**.

> Status: prepared and verified locally, **not deployed**. Nothing here changes your domain, DNS, email accounts or SSL certificate.

## The package: prebuilt — no build on the server

`gharo-properties-cpanel-final.zip` (+ `.sha256`) is a **prebuilt runtime package**:
- It contains the compiled website (`.next`, built with Webpack for `https://gharoproperties.pk`), the pre-generated database client (`src/generated`), the source code, `server.js`, the SQL files and the guides. Extract it and the application root is the top level (`package.json`, `server.js`, `.next/`, …).
- **No `npm run build` is needed on the server.** The build needs ≈ 1–1.3 GB of RAM, which a 1 GB account cannot provide reliably; it was done before packaging.
- The server only installs the runtime dependencies (`Run NPM Install`, production mode). npm downloads the **Linux** builds of the native packages (image processing, etc.) — no Windows binaries are shipped.
- Google keys, the site URL, database and email settings are all read **when the app starts** from the cPanel environment variables — changing one needs a **Restart**, never a rebuild.

## Requirements

| Item | Value |
| --- | --- |
| Node.js | **22.x** recommended (supported: 20.19+, 22.12+, 24+). Not Node 18 |
| Database | MariaDB 10.6+ or MySQL 8.0+ |
| Memory | Running site measured ≈ 100 MB idle, ≈ 370 MB peak under load (see the hosting report). No build runs on the server |
| Disk | ≈ 1.0 GB installed (see [Storage](#storage-and-memory)) |
| SSL | Your existing certificate (HTTPS required) |

`cpaneluser` below stands for your cPanel username.

---

## A. Fresh installation (new website)

### 1. Back up existing website files and database
1. **File Manager** → `public_html` → select all → **Compress** (ZIP) → download. Download `public_html/.htaccess` separately.
2. If a database exists for the current site: **phpMyAdmin** → select it → **Export** → *Quick* → SQL → download.
3. Optional: **Backup** → *Download a Full Account Backup*.

### 2. Preserve the existing domain
Nothing to change. The Node.js app is attached to `gharoproperties.pk` in step 13; DNS stays as it is.

### 3. Preserve the existing SSL configuration
Nothing to change. Passenger serves the app through the existing web server and certificate (AutoSSL / Let's Encrypt).

### 4. Preserve existing email accounts
Nothing to change. Email uses separate mail services; this deployment never touches *Email Accounts* or MX records.

### 5. Create a MySQL database
**MySQL Databases** → *Create New Database* → `gharo` (cPanel names it `cpaneluser_gharo`).

### 6. Create a database user
*MySQL Users → Add New User* → `app` (becomes `cpaneluser_app`), long password from the **Password Generator** (save it).

### 7. Assign database permissions
*Add User To Database* → `cpaneluser_app` → `cpaneluser_gharo` → **ALL PRIVILEGES** → *Make Changes*.

### 8. Import the latest SQL file
**phpMyAdmin** → click `cpaneluser_gharo` (it must be **empty**) → **Import** → `database/gharo-properties.sql` (from the extracted ZIP on your computer) → **Import**.
Result: 39 tables; `_prisma_migrations` with 5 rows. It contains the seven pages, all content, the Overseas and Documentation sections, the official five services, contact details (Karachi office, admin@gharoproperties.pk), roles and permissions, policy pages, map content including CPEC — and **no users, passwords or listings**. `database/optional/demo-listings.sql` is for staging only — **do not import it on the live site**.

### 9. Upload the final deployment ZIP
**File Manager** → home directory (`/home/cpaneluser`, **not** `public_html`) → **+ Folder** `gharo-app` → open it → **Upload** `gharo-properties-cpanel-final.zip`. (Optional: compare its SHA-256 with the `.sha256` file — Windows: `certutil -hashfile gharo-properties-cpanel-final.zip SHA256`.)

### 10. Extract the package
Right-click the ZIP → **Extract** → `/home/cpaneluser/gharo-app`. Check that `gharo-app/package.json`, `gharo-app/server.js` and the folder `gharo-app/.next` exist (enable *Show Hidden Files* in File Manager settings to see `.next`). Delete the ZIP. There must be **no** `node_modules` folder in `gharo-app`.

### 11. Configure the Node.js application
**Setup Node.js App** → **Create Application** (steps 12–14 on this screen).

### 12. Select a compatible Node.js version
**22.x**. If only versions below 20.19 are offered, ask the host to enable Node.js 22 **[Host]**.

### 13. Set the application root
*Application mode* **Production** · *Application root* `gharo-app` · *Application URL* `gharoproperties.pk` (empty path).

### 14. Set the startup file
*Application startup file* `server.js` → **Create**. (An error page until step 16 is expected.)

### 15. Configure production environment variables
App page → **Environment variables** → add each row (placeholders shown; details in `.env.example`) → **Save**:

| Name | Value |
| --- | --- |
| `DATABASE_URL` | `mysql://cpaneluser_app:URL_ENCODED_PASSWORD@localhost:3306/cpaneluser_gharo` |
| `AUTH_SECRET` | 32+ random characters (e.g. from random.org/strings, length 40) |
| `SITE_URL` | `https://gharoproperties.pk` |
| `UPLOAD_DIR` | `/home/cpaneluser/gharo-uploads` |
| `DB_CONNECTION_LIMIT` | `3` |
| `MAX_VIDEO_UPLOAD_MB` | optional — default `100` (homepage drone video and other videos) |
| `MAX_IMAGE_UPLOAD_MB` | optional — default `10` |
| `GOOGLE_MAPS_API_KEY` / `GOOGLE_MAPS_EMBED_API_KEY` / `GOOGLE_PLACES_API_KEY` | new, domain-restricted browser keys (step 21) — optional |
| `GOOGLE_MAPS_MAP_ID` | optional production Map ID |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `ENQUIRY_TO_EMAIL` | optional — enquiry email notifications |

Do **not** set `PORT` (Passenger provides it). URL-encode special characters in the DB password (`@`→`%40`, `:`→`%3A`, `/`→`%2F`, `#`→`%23`, `?`→`%3F`, `%`→`%25`). All values are read at start-up — after any change click **Restart**.

### 16. Install required dependencies
App page → **Run NPM Install** (production mode installs runtime packages only — ≈ 3–8 min, ≈ 0.94 GB). The `postinstall` step copies the map worker and reports *"using the pre-generated Prisma client"*. If the button times out, click it again (npm resumes); if it keeps failing, ask the host to run `npm install --omit=dev` in `gharo-app` **[Host]**.

### 17. Generate the Prisma client
**Not needed** — the package ships the generated client in `src/generated`.

### 18. Build the application
**Not needed** — the package is prebuilt. (Only if you later change the source code: install with dev dependencies and run `npm run build` on a machine with ≥ 2 GB RAM, then upload the new `.next` folder.)

### 19. Configure persistent media storage
**File Manager** → home → **+ Folder** `gharo-uploads` (permissions 755), matching `UPLOAD_DIR`. It is outside `gharo-app` and `public_html`, so uploads survive redeployments and private documents are never publicly listed.

### 20. Create the production administrator
No default admin exists. Add **temporary** variables `ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_PASSWORD` (≥ 12 characters) → **Save** → **Run JS script** → `admin:create` (shows *"✓ … created as a Super Admin"*) → **delete all three variables** → **Save** → **Restart**.

### 21. Configure Google Maps domain restrictions
Google Cloud Console → *APIs & Services → Credentials* → for each browser key:
- **Website restrictions:** `https://gharoproperties.pk/*` and `https://www.gharoproperties.pk/*` (remove `localhost` entries).
- **API restrictions:** Maps key → *Maps JavaScript API*; Embed key → *Maps Embed API*; Places key → *Places API (New)*.
- **Create new keys** — the development keys were shared during testing. Enter them in step 15 and **Restart** (no rebuild).
- Quotas and billing are managed only in Google Cloud; this guide never changes them. Without keys, or when Google is unavailable, the site uses the open-data MapLibre maps automatically.

### 22. Start and restart the application
App page → **Start App** (or **Restart**). Logs: `gharo-app/stderr.log` (File Manager).

### 23. Verify HTTPS
**SSL/TLS Status** → `gharoproperties.pk` and `www.` valid (else **Run AutoSSL**). `http://gharoproperties.pk` must end on `https://` (else **Domains → Force HTTPS Redirect**).

### 24. Verify the public website
- The seven pages load: `/`, `/why-gharo`, `/properties`, `/location-intelligence`, `/investment-insights`, `/services`, `/contact`; `/about` and `/map` redirect to Why Gharo? / Location Intelligence.
- Homepage: cinematic hero, Regional Connectivity map chapters 01–09 (09 = CPEC; 04 and 09 show the Dhabeji SEZ and BYD plant markers labelled "indicative" and draw the N-5 Dhabeji – Gharo link; 07 labels the whole region), Documentation section, Selected Opportunities (“New land opportunities coming soon” until listings exist), Interactive Land Explorer, services, Overseas section, footer with *Established 2003*.
- Homepage Section 02: one wide image block below the credibility points. It stays an image until the drone video is uploaded (step 25b).
- Footer policy links; `/sitemap.xml` lists `https://gharoproperties.pk/…`; `/robots.txt` disallows `/admin`.

### 25. Verify the admin panel
`https://gharoproperties.pk/admin` → sign in → Dashboard, Sections Manager (Home → Overseas Pakistanis / Documentation & transfer assistance), Services, Global Settings, Maps → Regional Connectivity / Land Explorer / API Health & Usage.

### 25b. Upload the homepage drone video
Videos uploaded on the development computer are **not** in the package (media lives in `gharo-uploads`, not in the app). Upload it once on the live site: **Admin → Website Pages → Home → intro → Cinematic video block → Drone video → Choose from library** → drop the MP4 (H.264, ≤ 100 MB; 10–25 MB recommended) → wait for 100 % → optional poster image → **Save & publish**. Open the homepage, scroll to Section 02 and check that it plays. **Restart** the app → it still plays (the file is in `gharo-uploads/videos/`).

### 26. Test property uploads
**Listings → Properties → Add**: title, coordinates (paste a Google Maps link or click the map), featured image → **Publish**. Check it on `/properties`, its page and the Land Explorer. **Restart** the app → the image still loads from `/media/…`.

### 27. Test overseas enquiries
`/contact?type=overseas-consultation` → fill name, email, international phone, country, purpose → submit → *Enquiry received*. **Admin → Enquiries** → tick *Overseas only* → it is listed with country and purpose. Delete the test enquiry afterwards.

### 28. Verify database persistence
Edit a homepage section (Sections Manager → save draft → **Publish**), **Restart** the app, reload the homepage — the change remains.

### 29. Monitor memory and disk usage
cPanel → **Resource Usage** (memory, entry processes, I/O) and **Disk Usage**. Expected: ≈ 1.0 GB used by the app (+ media). Delete old ZIPs; keep backups off the account; prune `stderr.log` if it grows.

### 30. Roll back if deployment fails
1. **Setup Node.js App** → stop and **destroy** the app (removes Passenger's lines from `public_html/.htaccess`).
2. Restore `public_html/.htaccess` (and files, if changed) from step 1.
3. The new site used its own new database — the old site's database is untouched. To retry, empty `cpaneluser_gharo` (phpMyAdmin → *Drop all tables*) and repeat from step 8.
DNS, email and SSL were never changed.

---

## B. Updating an existing installation (site already running)

**Never import `database/gharo-properties.sql` over an existing database** — it is for empty databases only.

1. Back up: phpMyAdmin → **Export** the database; download `gharo-uploads`.
2. phpMyAdmin → run `SELECT migration_name FROM _prisma_migrations;` — note which migrations exist.
3. Import, **oldest first**, every file in `database/upgrades/` whose name is **not** in that list. The newest migration file (`20261204120000_final_content.sql`) contains content: it adds the new pages/sections, the enquiry and service fields, and applies the **guarded content upgrade** — each text is updated only while it still equals the previous release's default, so anything an administrator edited is kept. Placeholder contact values are replaced by the confirmed details or left empty.
3b. **Then import `database/upgrades/20261209120000_regional_map_content.sql`** (regional map update — content only, no schema change, safe to import more than once; it is not listed in `_prisma_migrations`). It adds Café Imran, Big Tree Farmhouse, the Arabian Sea Country Club and the BYD – Mega Motor NEV plant (indicative) as map locations, the existing N-5 Dhabeji – Gharo route, and the chapter updates. Chapters you edited in the admin are left as they are; nothing is deleted or overwritten.
3c. The homepage drone video (2026-12-11) needs **no SQL**. It uses the existing section and media tables. Upload the video afterwards in **Admin → Website Pages → Home → intro → Cinematic video block** (see ADMIN-GUIDE.md).
4. Stop the app → upload the new ZIP to `gharo-app` → **Extract** (overwrite). Your environment variables and `gharo-uploads` are kept.
5. **Run NPM Install** → **Restart**.
6. Check the site (step 24) and the admin (step 25).

*Preview of the content changes before applying* (needs Terminal **[Host]**, optional): `npm run content:upgrade` lists every change it would make and every value it would skip because it was edited — nothing is written; `npm run content:upgrade -- --apply` applies.

## Storage and memory

| Part | Size |
| --- | --- |
| ZIP / extracted package | ≈ 8 MB / 28 MB |
| Runtime dependencies (production install) | ≈ 0.94 GB (measured on Windows; Linux builds are similar) |
| Media | grows ≈ 1–3 MB per photo (WebP master + resized variants); a homepage drone video ≈ 10–25 MB (keep it under 30 MB; replacing a video keeps one file, so disk use doesn't grow) |
| npm download cache during install | up to ≈ 0.3 GB temporarily in `~/.npm` — ask the host to clear it if disk runs short **[Host]** |

Running memory measured locally ≈ 100 MB idle and ≈ 370 MB peak for the Node process. The account's 1 GB covers the site; the build is never run on the server.

### Video uploads on cPanel

- Uploads stream straight to `UPLOAD_DIR` (`gharo-uploads`), with no conversion and no full-file buffering in memory. Peak memory stays low and the files survive restarts and redeployments.
- Videos are served by the app from `/media/videos/…` with HTTP Range support (seeking, partial downloads) and a 1-hour browser cache.
- The default limit is 100 MB (`MAX_VIDEO_UPLOAD_MB`). With 2.3 GB of disk, a 10–25 MB H.264 MP4 is recommended. Delete unused videos in the Media Library.
- If a large upload fails with *Network error* or *HTTP 413* even though it is under the limit, the web server in front of Node has a smaller request-body limit **[Host]**. Ask the host to allow at least 100 MB (Apache `LimitRequestBody`, or LiteSpeed *Max Request Body Size*), or upload a smaller file.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `failed to get redirect response … 127.0.0.1:9` in `stderr.log` after an admin sign-in or save | Expected and harmless. `server.js` stops Next from fetching another app on `localhost:3000` on shared servers, so Next falls back to a normal redirect. |
| 503 / "something went wrong" | Read `gharo-app/stderr.log`; usually a missing variable (step 15) or dependencies not installed (step 16) |
| "node_modules folder exists in the application root" | Delete `gharo-app/node_modules` → **Run NPM Install** |
| "AUTH_SECRET must be set…" | Add a 32+ character `AUTH_SECRET` → Restart |
| Login fails with a server error | DB password not URL-encoded in `DATABASE_URL` |
| `Too many connections` | `DB_CONNECTION_LIMIT=3` → Restart |
| Maps show "Open-data map shown" | **Admin → Maps → API Health & Usage** shows the reason (key restriction, quota…); fix in Google Cloud → *Retry Google now* |
| Contact page shows the address but no map pin | Expected until *Office coordinates are confirmed* is switched on in Global Settings |
