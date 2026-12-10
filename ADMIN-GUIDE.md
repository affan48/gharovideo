# Admin guide

The admin panel is at **`/admin`** on your website. Everything you change here is stored in the MySQL database; published changes appear on the live site immediately, without a rebuild.

## Signing in

- Sign in with the email and password your Super Admin gave you (the first Super Admin is created on the server with `npm run admin:create`).
- After **5 failed attempts** the account is locked for 15 minutes; repeated failures from one network are also slowed down.
- Sessions end after 8 hours of inactivity (7 days maximum). **Sign out** is at the bottom of the sidebar.
- **Change your password:** sidebar → *Password* (all your other sessions are signed out).
- **Forgot your password?** If email (SMTP) is configured, use *Forgot password?* on the sign-in page. Otherwise ask a Super Admin for a one-time reset link.

Passwords must be at least 12 characters, not repetitive, and must not contain your email name.

## Roles

| Role | Can manage |
| --- | --- |
| **Super Admin** | Everything, including users, global settings and activity logs |
| **Content Manager** | Pages, sections, media, services, navigation, header & footer, SEO, map content, animation settings |
| **Property Manager** | Properties, rentals, land cutting, map locations, media, listing SEO |
| **Enquiry Manager** | Enquiries (inbox, notes, assignment, CSV export) |

Permissions are checked on the server for every page, action, upload and download — hiding a menu item is not the only protection. The live permission matrix is stored in the `roles`, `permissions` and `role_permissions` tables.

## Users & Roles (Super Admin)

- **Add a staff member:** enter email, name and role → *Create account*. A **one-time set-password link** (valid 1 hour) appears — send it to the person over a trusted channel. If SMTP is configured it is also emailed. Nobody, including you, ever sees their password.
- **Reset link:** creates a fresh one-time link for a user who forgot their password (older links stop working).
- **Change role / Deactivate:** takes effect immediately — the user's open sessions are ended.
- You can't change your own role or deactivate yourself, and the last active Super Admin can't be removed.

## Pages and sections — draft → preview → publish

1. **Website Pages** lists the seven core pages and any extra pages you create.
2. Open a page to see its sections. Drag to reorder, toggle visibility, add or duplicate sections.
3. Open a section, edit, and click **Save draft**. Drafts are visible only to signed-in staff.
4. **Preview** shows the draft at desktop, tablet and mobile widths (or use *Preview draft ↗* on the page to browse the whole site with drafts).
5. **Save & publish** saves the form and makes it live immediately, storing a revision. *Publish all changes* on the page publishes every changed section.
6. **Revision history** (bottom of a section) restores any earlier published version into the draft — review and publish it again.

Changing a page's URL automatically creates a permanent redirect from the old address.

### The seven pages (2026-12 structure)

| Page | URL | Main editable sections |
| --- | --- | --- |
| 01 Home | `/` | Hero, brand introduction (with credibility points), Regional Connectivity map text, Why Gharo cards + CTA, **Documentation & transfer assistance**, Selected Opportunities, Interactive Land Explorer text, services intro, investment philosophy, **Overseas Pakistanis**, final call to action |
| 02 Why Gharo? | `/why-gharo` | Hero, investor perspective, regional connectivity cards, corridor map, **Regional projects** (verified panels), land categories, closing CTA |
| 03 Properties | `/properties` | Hero; listings come from Listings → Properties |
| 04 Location Intelligence | `/location-intelligence` | Hero; the map and its locations/routes/zones come from Maps → Regional Connectivity |
| 05 Investment Insights | `/investment-insights` | Hero, **interactive due-diligence checklist**, documentation insights, industrial considerations, overseas guidance, disclaimer |
| 06 Our Services | `/services` | Hero and closing CTA; the five services come from **Services** |
| 07 Contact | `/contact` | Hero; contact details come from Global Settings |

`/about` now redirects to Why Gharo? and `/map` to Location Intelligence. `/rent` remains available as a secondary page (not in the menu). The homepage section numbers (01, 02 …) follow the saved order automatically.

**Copy placeholders:** in the introduction, Overseas trust statement and similar fields you can type `{established}` (→ 2003) and `{years}` (→ years since then, calculated automatically).

### Homepage drone video — Section 02 “A Different Perspective”

Section 02 has **one wide cinematic media block** below the credibility points. It shows the fallback image until a video is published. The video is muted, loops, and plays only while it is on screen.

**To upload or replace the video:**

1. **Admin → Website Pages → Home**, then open the section **intro** (“A Different Perspective / Land Is Only The Beginning”). Or go to **Sections** and open it there.
2. Scroll to **Cinematic video block**.
3. Under **Drone video (MP4 / WebM)**, click **Choose from library** (or **Change** to replace it). Drop the file into the box or click it to pick the file. A progress bar shows the upload. When the upload finishes, the dialog closes and a playable preview appears under the field. A video that is already in the Media Library can simply be clicked.
4. Optional: under **Poster image (optional)**, upload a still frame. It is shown while the video loads. Without one, the **Fallback image** is used.
5. Fill in **Image / video description** and **Video title** (for screen readers).
6. Click **Save draft**, then **Preview** (desktop / tablet / mobile) to check it.
7. Click **Save & publish**. The homepage updates straight away. No rebuild or redeployment is needed.

**To remove the video:** click **Remove** under *Drone video*, then **Save & publish**. The homepage goes back to the fallback image. The file stays in the Media Library, where you can delete it once nothing uses it.

**File requirements**

| | |
| --- | --- |
| Formats | **MP4 (H.264 video, AAC or no audio) recommended**; WebM (VP8/VP9) also accepted. MOV, AVI, MKV and YouTube/Vimeo links are not used in this block. |
| Maximum size | **100 MB** by default (server setting `MAX_VIDEO_UPLOAD_MB`). Larger files are refused with a message. |
| Recommended | **1920 × 1080**, 24–30 fps, **15–30 s loop**, about **4–6 Mbit/s** → typically **10–25 MB**. Remove the audio track (it is never played). Wide shots crop well: the block is 21:9 on desktop and 16:9 on phones, so keep the subject near the centre. |
| How to prepare | e.g. HandBrake → preset *Web / Creator 1080p30*, video codec H.264, “Web Optimized” ticked, audio track removed. The server does not convert videos, so upload the web-ready file. |

Visitors who have reduced motion turned on see the still image with a *Play video* button. If a video cannot load, the fallback image is shown instead.

### Documentation & transfer assistance (Home)

Eyebrow, headline, description, the list of service areas, the supporting statement, two CTAs and the **WhatsApp opening message**. When a confirmed WhatsApp number is set in Global Settings the primary CTA opens WhatsApp with that message; otherwise it opens the enquiry form (*Primary CTA destination*). Optional video (hidden until a video is set and *Show video* is on).

### Overseas Pakistanis (Home)

Eyebrow, heading, lead sentence, description, **service highlights** (reorder with ↑ ↓), supporting image + alt text, trust statement, primary/secondary CTA labels and destinations, **WhatsApp prefilled message**, disclaimer, optional video, visibility and position (from the page's section list). Draft → preview → publish works as for every section.

### Section types for new content

- **Cards / key points** — headline, description, items (number/label, title, text, optional source link and note), note, CTA.
- **Interactive checklist** — items visitors can tick; ticks stay in the visitor's browser and are never submitted.
- **Regional projects (verified panels)** — list the *ids* of published map locations (e.g. `dhabeji-sez`, `port-qasim`); each panel shows that location's status, official source and verification date from Maps → Regional Connectivity, so there is one source of truth. *Additional entries* cover items without a verified map location (e.g. a reported project) — label their verification status honestly.

## Policies & Legal Pages

**Content → Policies & Legal Pages** manages the Privacy Policy, Terms & Conditions, Property & Investment Disclaimer, Cookie Policy and any other legal page you create.

- **Footer legal links:** reorder with ↑ ↓ and *Save footer order*; switch each link on/off with *In footer*; change the label in the policy's settings.
- **Edit a policy:** open it, edit with the rich text editor (paragraph, H2, H3, bold, italic, bulleted/numbered lists, links), set the *Effective* and *Last updated* dates, then **Save draft**. Drafts are invisible to visitors; use **Preview** to check them.
- **Publish latest changes** makes the policy (and its footer link) live immediately; **Unpublish** hides both. Every publish is stored in **Revision history** — *Restore* puts an earlier version back into the draft for review.
- **Draft notice:** the supplied policies are drafts written from what the website actually does. They show a "Draft pending review" notice and contain [square-bracket] placeholders (business name, registration, hosting provider, retention period, governing courts). Have the owner and a qualified lawyer approve the text, fill in the placeholders, then switch the notice off and publish.
- **New policy:** enter a title (the URL slug fills in automatically) → *Create draft*. It stays hidden until published.
- **SEO:** each policy has its own SEO title, description, canonical URL and *no-index* switch; published, indexable policies are added to the sitemap automatically.
- Pasted or typed HTML is cleaned on the server: only safe formatting is kept (no scripts, styles, frames or unsafe links).

## Listings

- **Properties:** title, category, location, area (any unit — converted to acres), price or *price on request*, availability (available / under offer / sold), documentation status, gallery, video, map boundary and SEO. Status *published* makes it live on the Properties page, its detail page, featured sections and maps.
  - **Images:** the *Featured image* is shown first in the property hero and on listing cards. *Gallery images* follow it in the hero slider: add each by uploading or choosing from the media library, then write alt text, reorder with ←/→, *Replace* or remove (✕).
  - **Location:** *Location name* (e.g. "Gharo, District Thatta"), optional *Full address*, and latitude/longitude, which stay in sync with the satellite picker (search a place, click the map or drag the pin, or type the numbers). Leaving coordinates at 0, 0 shows "Location unavailable" instead of a map.
  - **Boundary (optional):** draw, edit, import GeoJSON/KML or paste coordinates; *Clear* removes it. A boundary is drawn on the property map with its provenance label; it never creates plots.
  - **Map & Location:** Deh and District (shown in the explorer panel); *Show on Land Explorer*, *Show on Properties listing*, *Show on Location map*; *Featured in explorer* and *Explorer order*; *Show marker / boundary / label*; *Enable subdivision* (off by default) and an optional camera (range, tilt, heading, zoom). The location picker also accepts a pasted full Google Maps URL, decimal coordinates or degrees-minutes-seconds (short `maps.app.goo.gl` links cannot be read — open them and copy the full address-bar URL). When Google is unavailable the picker switches to an open-data satellite map.
  - **Property map:** each property page has one map, always centred on the property's own coordinates (never a substitute location). The Land Cutting (subdivision) Explorer appears only when **Enable subdivision** is on *and* a Land Cutting project with plots is linked to the property; otherwise the page shows "Explore the Property Location" with the marker and, unless *Show boundary* is off, the saved boundary. Saving updates the live page immediately — no rebuild.
- **Rental Listings:** rent or *on request*, term, facilities, gallery, availability.
- **Land Cutting Manager:** draw or import (GeoJSON/KML) the outer boundary and plots. Changing a plot's availability updates the public satellite explorer immediately. **Survey documents** uploaded here are private: they can only be downloaded by signed-in staff with the Land permission.

Demonstration listings carry a "Demonstration" badge on the site until you replace them.

## Maps

Admin → **Maps** has four pages.

### Regional Connectivity (`/admin/map`)

The homepage's cinematic connectivity map.

- **Regional map display:** show/hide the map, legend, markers, routes, zones and CPEC/proposed layers; route animation speed (0.25–3×); the default chapter used for reduced motion and the interactive *Reset*.
- **Locations:** name, category, heading, significance, relation to the primary location, status, precision, source and verification date. CPEC or proposed items cannot be saved without an official source URL and a verification date.
- **Routes & zones (`/admin/map/layers`):** draw a route or zone on the map, drag vertices, insert a vertex with the mid-point handles, right-click a vertex to remove it, *Undo / Redo*, import GeoJSON/KML, and validation (self-intersection, closed rings, coordinate ranges). Style: category (existing / supporting / CPEC / proposed / under construction), mode (road, motorway, rail…), colour, width, dashed, animated and animation duration. Multi-part routes are supported (*Add part*). Only add CPEC routes from an official, verifiable source — nothing is inferred.
- **Connectivity chapters (`/admin/map/chapters`):** title, subtitle, facts, camera target, distance, tilt, heading and duration (each within safe limits), visible labels, emphasised routes and zones. Reorder with ↑ ↓ (1–16 chapters); numbering (01, 02 …) follows the order automatically. Hidden chapters are kept as drafts. Use *Preview* to open the homepage at the map.
- **Which locations a chapter shows:** every published, visible location always has a small marker on the homepage map. The chapter's *Visible labels* list decides which locations get a full marker and a name label (the *Focus location* also pulses). Add `*` to the list to make the chapter a regional overview: every published location then competes for a label (the chapter's own locations first). Labels never overlap or run off the screen — a label with no free space waits for the next camera position. The last chapter always works as an overview.
- **Indicative locations (Dhabeji SEZ, BYD plant):** when an official boundary or exact site is not published, keep *Position precision* = *Approximate*. The map then shows a dashed marker labelled "indicative" and — if an official area is entered (with its scope) — a dashed circle of that area, explained in the legend as *not a boundary*. When a verified boundary becomes available, draw it in the location's *Boundary* field: it replaces the circle automatically. When the exact site of the BYD plant is published, set its coordinates (and *Exact*) — no other change is needed.
- **Road connections:** the Industrial and CPEC chapters emphasise the route `n5-dhabeji-gharo` (the existing N-5 between Dhabeji and Gharo, OpenStreetMap geometry). Add another verified road under *Routes & zones* (tick *Animate*) and list its id in a chapter's *Emphasised routes* to draw it on during that chapter. Proposed roads must be categorised *Proposed* (dashed) with an official source.
- New categories *Landmark* and *Recreation* are available for places such as Café Imran, Big Tree Farmhouse and the Arabian Sea Country Club. Every change appears on the homepage map and on Location Intelligence as soon as it is saved — no rebuild.

### Land Explorer (`/admin/map-explorer`)

The homepage's **Interactive Land Explorer** (section 06), driven entirely by the property records — there is no separate demo data.

- **Properties table:** search and filter; toggle *Published*, *On explorer* and *Featured*; set the order; *Edit* opens the property's Map & Location fields. *Preview* opens `/#land-explorer`.
- **Settings:** default mode (3D, Hybrid, Satellite, Street), opening camera, the property opened after the intro, auto-fit, fly duration, marker style (pin, dot, label), clustering, boundary colour and opacity, and whether filters, the property list, prices and documentation status are shown.
- A property appears on the explorer only when it is published, has valid coordinates and *Show on Land Explorer* is on. With none, visitors see "New land opportunities coming soon." Plots appear only for properties with *Enable subdivision* on and a linked Land Cutting project.

### API Health & Usage (`/admin/map-health`)

- Status of each provider (Google 2D, Google 3D, Places, Embed, MapLibre satellite, MapLibre terrain) as reported by visitors' browsers: Available, Quota exhausted, Configuration / key restriction, Temporarily unavailable, Recovering, and whether the fallback is active.
- **Local counters** (initialisations per 24 h / 7 days) are best-effort browser reports. They are **not** Google's official usage or billing figures.
- **Official quota metrics unavailable** here — use the link to Google Cloud Console → Google Maps Platform → Metrics. Quotas and billing are managed only in Google Cloud; this page never changes them.
- **Retry Google now:** after fixing a key or when a quota has reset. Each visitor's browser makes one fresh attempt on its next page view; if Google still fails, the fallback returns with a longer cooldown. There is no automatic polling.

### General Map Settings (`/admin/map/settings`)

Map provider (Google or open-data only), default camera and per-page map behaviour.

## Media Library

- Drag and drop or click to upload: JPG, PNG, WebP, AVIF, SVG, MP4, WebM and GLB. Size limits are set on the server (images 10 MB and video 100 MB by default). A progress bar shows the upload, and a wrong format or a file over the limit is refused with a message before it is uploaded.
- Images are converted to WebP with responsive sizes; SVGs are cleaned of scripts. Scripts, PHP, HTML and executable files are always rejected, and every file's content is checked against its type.
- **Replace** swaps a file but keeps its address, so every page using it updates (visitors whose browser cached the old copy see the new one within an hour).
- A file that is still used somewhere (page, listing, setting, location…) **can't be deleted** — the library tells you where it is used.

## Enquiries

Every enquiry from the website is saved here, whether or not email is configured. The *Notification* column shows **Email sent**, **Email failed** or **Stored only** (no SMTP). Open an enquiry to change its status (new → contacted → qualified → site visit scheduled → closed), assign it to a colleague (assignment history is kept), and add internal notes. **Export CSV** downloads the filtered list (including the overseas fields).

**Enquiry types:** Buy Land, Sell Land, Land Marketing, Documentation & Transfer, Industrial & Commercial Land, Development & Planning, **Overseas Property Consultation**, Arrange a Site Visit, General Enquiry, Business & Collaboration (rental enquiries from `/rent` are still accepted).

**Overseas consultations** record the country of residence, enquiry purpose, preferred location, land category and preferred consultation time. Filter with **Overseas only**, **Country**, **Purpose** and **Status**. The public form never asks for passports, CNICs or ownership documents.

## Settings

- **Global Settings:** branding (including the **year established** — years of experience are calculated from it), contact details, appearance, map focus.
  - Enter **confirmed details only**. An empty phone, WhatsApp number or business hours field is simply hidden everywhere (header menu, footer, contact page, WhatsApp buttons, property/overseas/documentation CTAs) and visitors use the enquiry form instead.
  - Business email (shown as *Business & collaboration enquiries*), optional enquiry notification email, address label (*Karachi office*) and address, default WhatsApp message.
  - **Office coordinates are confirmed** — leave off until the exact pin is verified; the Contact page then shows the written address with an address-based *Open in Google Maps* link instead of a map pin.
- **Services:** the official five services — title, short and full description, highlights, image, **CTA label and destination**, optional video. The order on this page sets the numbering (01–05) on the homepage, the Services page and the footer.
- **Header & Footer:** header call-to-action, footer text, link columns and social links.
- **Navigation:** menu labels, links, order, visibility and preview images.
- **Animation Settings:** scrolling feel, cursor, preloader and story lengths, clamped to safe limits.
- **SEO Manager:** titles, descriptions, canonical URLs, social images, no-index and redirects.

## Activity Logs (Super Admin)

Every sign-in, change, publish, upload, download of a private document and export is recorded with who did it and when.
