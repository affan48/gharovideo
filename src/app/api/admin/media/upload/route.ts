import { NextResponse } from "next/server";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { z } from "zod";
import { apiStaff } from "@/lib/admin/api";
import { audit } from "@/lib/admin/audit";
import { classify, folderFor, MEDIA_CATEGORIES, MEDIA_RULES, RESPONSIVE_WIDTHS, safeName, sanitizeSvg, sniff, SNIFF_OK, type MediaKind } from "@/lib/admin/media";
import { db } from "@/lib/db";
import { row } from "@/lib/rows";
import { commitFile, newStoragePath, publicUrl, readHead, removeFile, resolveSafe, sizeLimitMb, UploadTooLarge } from "@/lib/media/storage";
import { parseUpload } from "@/lib/media/multipart";

export const runtime = "nodejs";
sharp.cache(false); // never keep uploaded temp files open (Windows/cPanel file locks)
// 1 GB shared hosting: one libvips worker thread keeps peak memory predictable during uploads
sharp.concurrency(1);
export const dynamic = "force-dynamic";

const limit = (kind: MediaKind) =>
  kind === "image" ? sizeLimitMb("MAX_IMAGE_UPLOAD_MB", 10) : kind === "video" ? sizeLimitMb("MAX_VIDEO_UPLOAD_MB", 100) : MEDIA_RULES[kind].max;

const meta = z.object({
  alt: z.string().max(300).default(""),
  title: z.string().max(200).default(""),
  category: z.enum(MEDIA_CATEGORIES).catch("general"),
  replaceId: z.string().uuid().optional().or(z.literal("").transform(() => undefined)),
});

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

/**
 * POST /api/admin/media/upload (multipart: alt, title, category, replaceId?, file)
 *  - streamed to disk with a size cap; extension + MIME allow-list + magic-byte signature check
 *  - raster images → WebP master (≤2560px) + 640/1280/1920 variants + 320px admin thumbnail
 *  - SVG → sanitised; MP4/WebM/GLB → stored as-is after signature check
 */
export async function POST(req: Request) {
  const auth = await apiStaff(req, ["media"], { mutation: true });
  if ("error" in auth) return auth.error;
  const { staff } = auth;

  let parsed;
  try {
    parsed = await parseUpload(req, (_f, name, mime) => {
      const k = classify(name, mime);
      return k ? limit(k) : null;
    });
  } catch (e) {
    if (e instanceof UploadTooLarge) return bad(`File exceeds the size limit (images ${sizeLimitMb("MAX_IMAGE_UPLOAD_MB", 10) / 1048576} MB, videos ${sizeLimitMb("MAX_VIDEO_UPLOAD_MB", 100) / 1048576} MB).`, 413);
    return bad((e as Error).message === "Unsupported file type" ? "Unsupported file type. Use JPG, PNG, WebP, AVIF, SVG, MP4, WebM or GLB." : "Upload failed.");
  }
  const { file } = parsed;
  if (!file) return bad("No file received.");
  const m = meta.safeParse(parsed.fields);
  const kind = classify(file.name, file.mime);
  // retried + non-fatal: on Windows a just-closed file can stay locked for a moment (EBUSY)
  const cleanup = () => rm(file.tmp, { force: true, maxRetries: 5, retryDelay: 150 }).catch(() => {});
  if (!m.success || !kind) {
    await cleanup();
    return bad("Invalid upload.");
  }
  const sig = sniff(await readHead(file.tmp));
  if (!sig || !SNIFF_OK[kind].includes(sig)) {
    await cleanup();
    return bad("The file content does not match its type (signature check failed).");
  }

  const replacing = m.data.replaceId ? await db().mediaAsset.findFirst({ where: { id: m.data.replaceId, deletedAt: null } }) : null;
  if (m.data.replaceId && !replacing) {
    await cleanup();
    return bad("The file to replace no longer exists.", 404);
  }
  if (replacing && replacing.kind !== kind) {
    await cleanup();
    return bad(`Replace a ${replacing.kind} with another ${replacing.kind}.`);
  }

  const name = safeName(file.name);
  const base = name.replace(/\.[a-z0-9]+$/, "");
  const ext = kind === "image" ? ".webp" : path.extname(name);
  const folder = replacing ? (replacing.folder as ReturnType<typeof folderFor>) : folderFor(kind, m.data.category);
  const storagePath = replacing?.storagePath ?? newStoragePath(folder, base, ext);
  const written: string[] = [];
  let width: number | null = null;
  let height: number | null = null;
  let mime: string = file.mime;
  let size = file.size;
  const variants: Record<string, string> = {};

  try {
    if (!resolveSafe(storagePath)) throw new Error("Invalid storage path");
    if (kind === "image") {
      const img = sharp(await readFile(file.tmp), { failOn: "error", limitInputPixels: 50_000_000 /* ≈ 48 MP phone photos; bounds decode memory */ }).rotate();
      const info = await img.metadata();
      if (!info.width || !info.height) throw new Error("Not a valid image");
      const master = await img.clone().resize({ width: Math.min(2560, info.width), withoutEnlargement: true }).webp({ quality: 82 }).toBuffer({ resolveWithObject: true });
      const mfull = resolveSafe(storagePath)!;
      await mkdir(path.dirname(mfull), { recursive: true });
      await writeFile(mfull, master.data);
      await cleanup();
      written.push(storagePath);
      width = master.info.width;
      height = master.info.height;
      size = master.data.length;
      mime = "image/webp";
      const stem = storagePath.replace(/\.webp$/, "");
      for (const w of RESPONSIVE_WIDTHS) {
        if (w >= width) continue;
        const vp = `${stem}-${w}w.webp`;
        const full = resolveSafe(vp)!;
        await sharp(master.data).resize({ width: w }).webp({ quality: 78 }).toFile(full);
        written.push(vp);
        variants[String(w)] = publicUrl(vp);
      }
      const thumb = `thumbnails/${storagePath.split("/").slice(1).join("/")}`;
      const tfull = resolveSafe(thumb)!;
      await mkdir(path.dirname(tfull), { recursive: true });
      await sharp(master.data).resize({ width: 320, height: 320, fit: "inside" }).webp({ quality: 70 }).toFile(tfull);
      written.push(thumb);
      variants.thumb = publicUrl(thumb);
    } else if (kind === "svg") {
      const clean = sanitizeSvg(await readFile(file.tmp, "utf8"));
      if (!/<svg[\s>]/i.test(clean)) throw new Error("Not a valid SVG");
      await writeFile(file.tmp, clean);
      await commitFile(file.tmp, storagePath);
      written.push(storagePath);
      size = Buffer.byteLength(clean);
      mime = "image/svg+xml";
    } else {
      await commitFile(file.tmp, storagePath);
      written.push(storagePath);
      mime = kind === "model" ? "model/gltf-binary" : sig === "webm" ? "video/webm" : "video/mp4";
    }
  } catch (e) {
    await cleanup();
    if (!replacing) for (const p of written) await removeFile(p);
    console.error("[media upload]", (e as Error).message);
    return bad("The file could not be processed. Is it a valid " + kind + "?");
  }

  // stale responsive variants from a previous version
  if (replacing) for (const [k, u] of Object.entries((replacing.variants ?? {}) as Record<string, string>)) if (!variants[k] && u.startsWith("/media/")) await removeFile(u.slice(7));

  const fields = { url: publicUrl(storagePath), kind, folder, mime, sizeBytes: BigInt(size), width, height, variants, alt: m.data.alt, title: m.data.title || file.name.slice(0, 200), category: m.data.category };
  const item = replacing
    ? await db().mediaAsset.update({ where: { id: replacing.id }, data: { ...fields, version: { increment: 1 } } })
    : await db().mediaAsset.create({ data: { ...fields, storagePath, createdBy: staff.id } });
  await audit(null, staff, replacing ? "media.replace" : "media.upload", "media", item.id, { path: storagePath, kind, size });
  return NextResponse.json({ item: { ...row(item), path: item.storagePath } }, { headers: { "Cache-Control": "no-store" } });
}
