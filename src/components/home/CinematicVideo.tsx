"use client";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";

/** Direct video files only (uploaded MP4/WebM or a direct https link); YouTube/Vimeo pages are not autoplayable here. */
const isDirectVideo = (u: string) => /\.(mp4|webm)(\?.*)?$/i.test(u);

/**
 * Wide, muted, looping cinematic video for the homepage introduction.
 *  - The fallback / poster image always renders first and reserves the box (fixed aspect ratio → no layout shift).
 *  - The <video> element is only created once the block is near the viewport, so nothing downloads during the hero.
 *  - Plays only while visible, pauses when scrolled away or when the tab is hidden.
 *  - Reduced motion: no autoplay; the still image stays, with an optional play button.
 *  - Load or playback errors silently fall back to the image.
 * Files are streamed by /media/… with HTTP Range support (seeking, partial downloads).
 */
export default function CinematicVideo({ video, poster, fallback, alt, title, className = "" }: { video: string; poster: string; fallback: string; alt: string; title: string; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const vid = useRef<HTMLVideoElement>(null);
  const [near, setNear] = useState(false);
  const [visible, setVisible] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [optIn, setOptIn] = useState(false);
  const still = poster || fallback;
  const hasVideo = !!video && isDirectVideo(video) && !failed;

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setReduced(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  useEffect(() => {
    const el = box.current;
    if (!el || !hasVideo) return;
    const pre = new IntersectionObserver(([e]) => e.isIntersecting && setNear(true), { rootMargin: "600px 0px" });
    const vis = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.2 });
    pre.observe(el);
    vis.observe(el);
    return () => {
      pre.disconnect();
      vis.disconnect();
    };
  }, [hasVideo]);

  const mount = hasVideo && near && (!reduced || optIn);

  useEffect(() => {
    const v = vid.current;
    if (!v || !mount) return;
    const sync = () => {
      if (visible && document.visibilityState === "visible") v.play().catch(() => {});
      else v.pause();
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, [mount, visible]);

  return (
    <div ref={box} className={`relative overflow-hidden bg-ink-2 ${className}`}>
      {still && <Image src={still} alt={alt} fill sizes="100vw" className="object-cover" />}
      {mount && (
        <video
          ref={vid}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ${ready ? "opacity-100" : "opacity-0"}`}
          muted
          loop
          playsInline
          preload="metadata"
          poster={still || undefined}
          aria-label={title || alt || "Video"}
          onPlaying={() => setReady(true)}
          onError={() => setFailed(true)}
        >
          <source src={video} type={/\.webm(\?|$)/i.test(video) ? "video/webm" : "video/mp4"} onError={() => setFailed(true)} />
        </video>
      )}
      {hasVideo && reduced && !optIn && (
        <button
          type="button"
          onClick={() => setOptIn(true)}
          className="absolute bottom-4 left-4 border border-bone/30 bg-ink/70 px-3 py-2 text-[11px] uppercase tracking-[0.18em] text-bone/85 hover:border-gold hover:text-gold"
        >
          Play video
        </button>
      )}
    </div>
  );
}
