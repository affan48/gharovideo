import { NextResponse } from "next/server";
import { apiStaff } from "@/lib/admin/api";
import { db } from "@/lib/db";
import { row } from "@/lib/rows";
import { sizeLimitMb } from "@/lib/media/storage";
import type { Prisma } from "@/generated/prisma/client";

export const dynamic = "force-dynamic";

/** GET /api/admin/media?q=&kind=&category=&page= — media library listing for staff. */
export async function GET(req: Request) {
  const auth = await apiStaff(req, ["media", "properties", "rentals", "land", "sections", "services", "map", "settings", "header_footer", "navigation", "seo"]);
  if ("error" in auth) return auth.error;
  const u = new URL(req.url);
  const q = (u.searchParams.get("q") ?? "").trim().slice(0, 80);
  const kind = u.searchParams.get("kind");
  const category = u.searchParams.get("category");
  const page = Math.min(1000, Math.max(0, Number(u.searchParams.get("page") ?? 0) || 0));
  const where: Prisma.MediaAssetWhereInput = { deletedAt: null };
  if (q) where.OR = [{ title: { contains: q } }, { alt: { contains: q } }, { storagePath: { contains: q } }];
  if (kind && kind !== "any") where.kind = kind === "image" ? { in: ["image", "svg"] } : kind;
  if (category && category !== "all") where.category = category;
  const [items, count] = await Promise.all([
    db().mediaAsset.findMany({ where, orderBy: { createdAt: "desc" }, skip: page * 48, take: 48, include: { _count: { select: { references: true } } } }),
    db().mediaAsset.count({ where }),
  ]);
  return NextResponse.json({ items: items.map((i) => ({ ...row(i), path: i.storagePath, references: i._count.references })), count, limits: { imageMb: sizeLimitMb("MAX_IMAGE_UPLOAD_MB", 10) / 1048576, videoMb: sizeLimitMb("MAX_VIDEO_UPLOAD_MB", 100) / 1048576 } }, { headers: { "Cache-Control": "no-store" } });
}
