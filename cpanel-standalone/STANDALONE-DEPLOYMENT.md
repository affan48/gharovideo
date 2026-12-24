# Gharo Properties: standalone cPanel package

This package is **prebuilt and self-contained**. The Next.js server and every production dependency (including the Linux x64 image library) are already inside `app/`.

On the server you **never** run *Run NPM Install*, `npm install`, a build or Prisma. That removes the memory and disk-quota failures of a server-side `npm install`. It also doesn't use Meridian, Podman or containers.

| | |
| --- | --- |
| Extracted size | ≈ 81 MB (2,748 files), compared with ≈ 1 GB for a server-side `npm install` |
| Node.js | **20.20.2** (Classic Node.js App). Any version from 20.9 up works. |
| Memory (Linux: AlmaLinux 8, glibc 2.28, 1 GB / 1 CPU, Node 20.20.2, 384 MB heap, `MALLOC_ARENA_MAX=2`) | **peak ≈ 360 MB** during a full test run (all pages, image optimisation, admin, uploads, video); ≈ 310–330 MB afterwards. Without `MALLOC_ARENA_MAX=2`: peak ≈ 660 MB. |
| Database | MySQL 8.0+ or MariaDB 10.6+ (`database/gharo-properties.sql`) |
| Platform | Linux x64 with glibc ≥ 2.28 (CloudLinux / AlmaLinux 8 or newer) |

```
gharo-app/                  ← Application root
├── server.js               ← Application startup file
├── package.json            ← no dependencies; only the admin:create script
├── app/                    ← prebuilt site (Next.js standalone) — replace this folder on updates
├── tools/create-admin.mjs  ← creates the first administrator
├── database/               ← install SQL (MySQL 8 / MariaDB) + upgrade SQL
├── .env.example            ← list of environment variables
├── ADMIN-GUIDE.md
└── STANDALONE-DEPLOYMENT.md
```

## A. First installation

### 1. Back up
In **File Manager**, select everything in `public_html`, then **Compress** and download it. If the old site has a database, export it in **phpMyAdmin**.

### 2. Database
1. **MySQL Databases** → create the database `gharo` (it becomes `cpaneluser_gharo`).
2. Create the user `app` with a long generated password, and save the password.
3. **Add User To Database** → **ALL PRIVILEGES**.
4. **phpMyAdmin** → select the **empty** database → **Import** → `database/gharo-properties.sql` (unzip the package on your computer first).
   - Expected result: 39 tables and 5 rows in `_prisma_migrations`.
   - Don't import `demo-listings.sql`.

### 3. Upload the package
1. **File Manager** → home folder (`/home/cpaneluser`, **not** `public_html`) → **+ Folder** `gharo-app`.
2. Open `gharo-app` → **Upload** → `gharo-properties-standalone-cpanel.zip`.
3. Right-click it → **Extract** into `/home/cpaneluser/gharo-app`. At 10 MB/s disk I/O this takes about 1–2 minutes.
4. Check that `gharo-app/server.js` and `gharo-app/app/server.js` exist (turn on *Settings → Show Hidden Files* to see `app/.next`).
5. Delete the ZIP.
6. Home folder → **+ Folder** `gharo-uploads` (permissions 755). Uploaded images and videos are kept here permanently.

### 4. Create the Node.js application
**Setup Node.js App** → **Create Application**:
- Node.js version: **20.20.2**
- Application mode: **Production**
- Application root: `gharo-app`
- Application URL: `gharoproperties.pk`
- Application startup file: `server.js`
- Then **Create**.

**Do not click *Run NPM Install*.** Nothing needs installing, because `package.json` has no dependencies.

### 5. Environment variables
On the same page → **Environment variables** → **Save**:

| Name | Value |
| --- | --- |
| `DATABASE_URL` | `mysql://cpaneluser_app:PASSWORD@localhost:3306/cpaneluser_gharo` (encode special characters in the password: `@`→`%40`, `#`→`%23`, `:`→`%3A`, `/`→`%2F`, `?`→`%3F`, `%`→`%25`) |
| `AUTH_SECRET` | 40 random characters |
| `SITE_URL` | `https://gharoproperties.pk` |
| `UPLOAD_DIR` | `/home/cpaneluser/gharo-uploads` |
| `DB_CONNECTION_LIMIT` | `3` |
| `NODE_OPTIONS` | `--max-old-space-size=384`. This keeps the app well inside 1 GB; tested with this exact limit. |
| `MALLOC_ARENA_MAX` | `2`. **Important on Linux:** it stops the image library from fragmenting memory. Measured peak 360 MB with it, 660 MB without. |
| `GOOGLE_MAPS_API_KEY`, `GOOGLE_MAPS_EMBED_API_KEY`, `GOOGLE_PLACES_API_KEY` | optional: domain-restricted browser keys (see step 8). Without them, the open-data maps are used automatically. |
| `SMTP_HOST` … `ENQUIRY_TO_EMAIL` | optional: enquiry emails (see `.env.example`) |

Don't set `PORT`; Passenger provides it. Click **Restart** after any change.

### 6. Create the administrator
1. Add three temporary variables, `ADMIN_EMAIL`, `ADMIN_NAME` and `ADMIN_PASSWORD` (at least 12 characters), then **Save**.
2. **Run JS script** → `admin:create`. It should show *"✓ … created as a Super Admin"*.
3. **Delete the three variables** → **Save** → **Restart**.

### 7. Check the site
- `https://gharoproperties.pk`: all pages, the hero, the regional map, and the Section 02 image block.
- `https://gharoproperties.pk/admin`: sign in.
- `/sitemap.xml` and `/robots.txt`.
- HTTPS: in **SSL/TLS Status**, run AutoSSL if the certificate isn't valid.

### 8. Drone video and Google Maps
1. **Drone video:** Admin → Website Pages → Home → **intro** → *Drone video* → upload the MP4 (H.264, "Web Optimized", ideally 10–25 MB) → **Save & publish**.
2. **Google Maps:** restrict the keys to `https://gharoproperties.pk/*` and `https://www.gharoproperties.pk/*`, add them in step 5, then **Restart**.

## B. Updating later
1. Back up the database and `gharo-uploads`.
2. Import any new files from `database/upgrades/` (see `database/README.md`; never re-import `gharo-properties.sql` over a live database).
3. **Stop App** → delete `gharo-app/app` → upload and extract the new ZIP into `gharo-app` → **Start App**.
   - Environment variables and `gharo-uploads` stay unchanged.

## Troubleshooting
| Symptom | Fix |
| --- | --- |
| Error page right after creating the app | Normal until the environment variables are saved and the app is restarted. |
| `Node.js 20.9 or newer` in `stderr.log` | Select Node.js 20.20.2 in Setup Node.js App. |
| Login or database errors | Check `DATABASE_URL`; the password must be URL-encoded. |
| Image uploads fail, or photos don't appear (`sharp` / `libvips` / `GLIBC` in `stderr.log`) | The server's glibc is older than 2.28 (CloudLinux 7). Ask the host for a CloudLinux 8+ server. |
| Changes made directly in phpMyAdmin don't appear | The site caches pages. Admin saves clear the cache automatically. After direct database edits, delete `app/.next/cache` and `app/.next/server/route-cache`, then **Restart**. |
| `failed to get redirect response … 127.0.0.1:9` in `stderr.log` | Expected and harmless (shared-hosting protection after admin sign-in). |
| Large video upload fails below the 100 MB limit | The host's web-server request limit is lower; ask them to raise it, or upload a smaller file. |
| *"node_modules folder exists in the application root"* | You clicked *Run NPM Install*. Delete the `gharo-app/node_modules` link and restart; it isn't needed. |
