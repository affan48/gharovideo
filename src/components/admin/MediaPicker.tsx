"use client";
/* eslint-disable @next/next/no-img-element -- admin previews of arbitrary storage URLs */
import { useCallback, useEffect, useState } from "react";
import { uploadMedia, fmtBytes, type MediaItem } from "./upload";

/** Pick an existing asset from the Media Library, upload new files (drag & drop) or paste a URL. */
export default function MediaPicker({
  value,
  onChange,
  accept = "image",
  buttonLabel,
  id,
}: {
  id?: string;
  value: string;
  onChange: (url: string) => void;
  accept?: "image" | "video" | "any";
  buttonLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<MediaItem[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const [pct, setPct] = useState(0);
  const [limits, setLimits] = useState<{ imageMb: number; videoMb: number } | null>(null);

  const load = useCallback(async () => {
    const r = await fetch(`/api/admin/media?kind=${accept}&q=${encodeURIComponent(q)}`).then((x) => x.json()).catch(() => ({ error: "Failed to load" }));
    if (r.error) setErr(r.error);
    else {
      setItems(r.items ?? []);
      if (r.limits) setLimits(r.limits);
    }
  }, [accept, q]);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [open, load]);

  const upload = async (files: FileList | File[]) => {
    // client-side checks give an instant, clear message; the server re-validates type, signature and size
    for (const f of Array.from(files)) {
      const vid = /\.(mp4|webm)$/i.test(f.name);
      if (accept === "video" && !vid) return setErr(`“${f.name}” is not an MP4 or WebM video.`);
      if (accept === "image" && vid) return setErr(`“${f.name}” is a video — choose an image here.`);
      const max = limits ? (vid ? limits.videoMb : limits.imageMb) : 0;
      if (max && f.size > max * 1048576) return setErr(`“${f.name}” is ${fmtBytes(f.size)}; the limit for ${vid ? "videos" : "images"} is ${max} MB.`);
    }
    setBusy(true);
    setErr(null);
    setPct(0);
    try {
      let last: MediaItem | null = null;
      for (const f of Array.from(files)) last = await uploadMedia(f, { onProgress: setPct });
      await load();
      if (last && Array.from(files).length === 1) {
        onChange(last.url);
        setOpen(false);
      }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const isVideo = /\.(mp4|webm)(\?|$)/i.test(value);
  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        {value && !buttonLabel && (
          <div className="relative h-16 w-24 overflow-hidden rounded border border-slate-200 bg-slate-100">
            {isVideo ? <video src={value} className="h-full w-full object-cover" muted preload="metadata" /> : <img src={value} alt="" className="h-full w-full object-cover" />}
          </div>
        )}
        <button type="button" onClick={() => setOpen(true)} className="h-9 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 hover:bg-slate-50">
          {buttonLabel ?? (value ? "Change" : "Choose from library")}
        </button>
        {value && !buttonLabel && (
          <button type="button" onClick={() => onChange("")} className="text-xs text-red-600 hover:underline">
            Remove
          </button>
        )}
      </div>
      {isVideo && !buttonLabel && (
        <video key={value} src={value} controls muted playsInline preload="metadata" className="mt-2 aspect-video w-full max-w-md rounded border border-slate-200 bg-slate-900" aria-label="Video preview" />
      )}
      {!buttonLabel && (
        <input
          id={id}
          className="mt-2 w-full rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] text-slate-600"
          value={value}
          placeholder="…or paste an image/video URL (/images/… or https://…)"
          onChange={(e) => onChange(e.target.value)}
          aria-label="Media URL"
        />
      )}

      {open && (
        <div className="fixed inset-0 z-[900] flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true" aria-label="Media library">
          <div className="flex max-h-[88vh] w-full max-w-4xl flex-col rounded-lg bg-white shadow-xl">
            <div className="flex items-center gap-3 border-b border-slate-200 p-4">
              <h2 className="text-sm font-semibold">Media library</h2>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" className="ml-auto h-9 w-56 rounded-md border border-slate-300 px-3 text-sm" />
              <button type="button" onClick={() => setOpen(false)} className="h-9 px-2 text-slate-500 hover:text-slate-900" aria-label="Close">
                ✕
              </button>
            </div>
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                if (e.dataTransfer.files.length) upload(e.dataTransfer.files);
              }}
              className={`m-4 flex cursor-pointer flex-col items-center justify-center rounded-md border-2 border-dashed px-4 py-5 text-sm ${drag ? "border-slate-700 bg-slate-50" : "border-slate-300 text-slate-500"}`}
            >
              {busy ? (
                <span className="w-full max-w-sm text-center">
                  {pct < 100 ? `Uploading… ${pct}%` : "Processing…"}
                  <span className="mt-2 block h-1.5 overflow-hidden rounded bg-slate-200" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Upload progress">
                    <span className="block h-full bg-slate-700 transition-[width]" style={{ width: `${pct}%` }} />
                  </span>
                </span>
              ) : accept === "video" ? (
                `Drop a video here or click to upload — MP4 (H.264) or WebM${limits ? `, up to ${limits.videoMb} MB` : ""}`
              ) : (
                "Drop files here or click to upload (JPG, PNG, WebP, AVIF, SVG, MP4, WebM, GLB)"
              )}
              <input type="file" multiple className="hidden" accept={accept === "image" ? "image/*" : accept === "video" ? "video/mp4,video/webm" : "image/*,video/mp4,video/webm,.glb"} onChange={(e) => e.target.files && upload(e.target.files)} />
            </label>
            {err && <p className="mx-4 rounded bg-red-50 px-3 py-2 text-xs text-red-700">{err}</p>}
            <div className="grid flex-1 grid-cols-2 gap-3 overflow-y-auto p-4 sm:grid-cols-4 md:grid-cols-5">
              {items.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    onChange(m.url);
                    setOpen(false);
                  }}
                  className="group overflow-hidden rounded border border-slate-200 text-left hover:border-slate-500"
                >
                  <div className="aspect-[4/3] bg-slate-100">
                    {m.kind === "video" ? (
                      <video src={m.url} className="h-full w-full object-cover" muted preload="metadata" />
                    ) : m.kind === "model" ? (
                      <div className="grid h-full place-items-center text-xs text-slate-500">GLB model</div>
                    ) : (
                      <img src={m.variants?.["640"] ?? m.url} alt={m.alt} className="h-full w-full object-cover" loading="lazy" />
                    )}
                  </div>
                  <p className="truncate px-2 py-1 text-[11px] text-slate-600">{m.title}</p>
                  <p className="px-2 pb-1 text-[10px] text-slate-400">{fmtBytes(m.size_bytes)}</p>
                </button>
              ))}
              {!items.length && !err && <p className="col-span-full py-10 text-center text-sm text-slate-500">No media yet — upload above.</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
