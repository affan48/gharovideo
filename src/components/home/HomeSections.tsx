"use client";
import Image from "next/image";
import Link from "next/link";
import { useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { gsap, ScrollTrigger, useGSAP } from "@/lib/gsap";
import { Counter, Eyebrow, Reveal, RevealText } from "@/components/ui/Reveal";
import MagneticButton from "@/components/ui/MagneticButton";
import MiniCorridor from "@/components/ui/MiniCorridor";
import PropertyCard from "@/components/properties/PropertyCard";
import LandExplorerLazy from "@/components/explorer/LandExplorerLazy";
import CinematicVideo from "@/components/home/CinematicVideo";
import type { ExplorerItem } from "@/lib/explorer";
import type { Property, Service } from "@/data/types";
import { headlineLines, type SectionContent } from "@/lib/content/schema";
import { CORRIDOR_FIGURES } from "@/lib/content/figures";
import { useSiteData } from "@/components/layout/SiteData";
import { fillTokens } from "@/lib/contact";

/** Replaces {established} / {years} in admin copy (years are calculated from the established year). */
export function useFill() {
  const { settings } = useSiteData();
  return (t: string) => fillTokens(t, settings.brand);
}

/** Headline lines with the admin-configured muted tail. */
export function useLines(c: SectionContent) {
  const fill = useFill();
  return headlineLines(c).map((l, i) => (i >= c.mutedFrom ? <span key={i} className="text-bone/50">{fill(l)}</span> : fill(l)));
}

/* ----------------------------- 02 Perspective ----------------------------- */
export function PerspectiveSection({ content: c, n = "02" }: { content: SectionContent; n?: string }) {
  const lines = useLines(c);
  const fill = useFill();
  return (
    <section className="py-section relative overflow-hidden" data-chapter={n} data-chapter-title="Perspective" aria-label={c.eyebrow || "Introduction"}>
      <div className="arch-grid pointer-events-none absolute inset-0 opacity-40" />
      <div className="pad-x relative grid grid-cols-12 gap-y-12">
        <div className="col-span-12 lg:col-span-8">
          <Eyebrow n={n}>{c.eyebrow}</Eyebrow>
          <RevealText as="h2" className="t-hero mt-8 md:mt-10" stagger={0.12} lines={lines} />
        </div>
        <div className="col-span-12 flex flex-col justify-end gap-6 lg:col-span-3 lg:col-start-10">
          {c.subheadline && (
            <Reveal>
              <p className="t-sub text-bone/85">{fill(c.subheadline)}</p>
            </Reveal>
          )}
          {c.description && (
            <Reveal delay={0.05}>
              <p className="text-sm text-mist">{fill(c.description)}</p>
            </Reveal>
          )}
          {c.statement && (
            <Reveal delay={0.1}>
              <p className="t-label text-gold">{fill(c.statement)}</p>
            </Reveal>
          )}
        </div>
        {c.items.length > 0 && (
          <Reveal className="col-span-12">
            <ul className="flex flex-wrap gap-x-8 gap-y-3 border-y hairline py-5 text-sm text-bone/85" aria-label="About Gharo Properties">
              {c.items.map((it, i) => (
                <li key={i} className="flex items-center gap-3">
                  <span className="h-px w-4 bg-gold" aria-hidden />
                  {fill(it.title)}
                </li>
              ))}
            </ul>
          </Reveal>
        )}
        <div className="col-span-12 grid grid-cols-12 gap-4 md:gap-6">
          {/* one wide cinematic media block: admin-uploaded drone video, or the fallback image until one is published */}
          {(c.video || c.image) && (
            <CinematicVideo video={c.video} poster={c.thumbnail} fallback={c.image} alt={c.imageAlt} title={c.videoTitle} className="col-span-12 aspect-video md:aspect-[21/9]" />
          )}
          <div className="col-span-12 md:col-span-6 md:col-start-7 lg:col-span-4 lg:col-start-9">
            {c.showCounters && (
              <dl className="grid grid-cols-2 gap-6 border-t hairline pt-6">
                <div>
                  <dt className="t-label text-mist">Karachi → Thatta</dt>
                  <dd className="mt-2 font-mono text-3xl font-light md:text-4xl">
                    <Counter value={CORRIDOR_FIGURES.totalKm} decimals={1} />
                    <span className="text-base text-mist md:text-lg"> km</span>
                  </dd>
                </div>
                <div>
                  <dt className="t-label text-mist">Port Qasim → Gharo</dt>
                  <dd className="mt-2 font-mono text-3xl font-light md:text-4xl">
                    <Counter value={CORRIDOR_FIGURES.portToGharoKm} decimals={1} />
                    <span className="text-base text-mist md:text-lg"> km</span>
                  </dd>
                </div>
                <p className="col-span-2 text-[11px] text-mist/80">Distances along the N-5 as mapped in OpenStreetMap.</p>
              </dl>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------ 04 Why Gharo ------------------------------ */
export function WhyGharoSection({ content: c, n = "04" }: { content: SectionContent; n?: string }) {
  const wrap = useRef<HTMLElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const items = c.items;

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(min-width: 768px) and (prefers-reduced-motion: no-preference)", () => {
        const el = track.current!;
        const distance = () => el.scrollWidth - window.innerWidth;
        const tw = gsap.to(el, {
          x: () => -distance(),
          ease: "none",
          scrollTrigger: {
            trigger: wrap.current,
            start: "top top",
            end: () => `+=${distance() * 0.85}`,
            pin: true,
            scrub: 0.5,
            invalidateOnRefresh: true,
            onUpdate: (s) => setActive(Math.min(items.length - 1, Math.round(s.progress * (items.length - 1)))),
          },
        });
        el.querySelectorAll<HTMLElement>("[data-num]").forEach((num) => {
          gsap.fromTo(num, { xPercent: 30 }, { xPercent: -30, ease: "none", scrollTrigger: { trigger: num.parentElement, containerAnimation: tw, start: "left right", end: "right left", scrub: true } });
        });
        return () => tw.scrollTrigger?.kill();
      });
      return () => mm.revert();
    },
    { scope: wrap, dependencies: [items.length] }
  );

  if (!items.length) return null;
  return (
    // Stable wrapper: GSAP pinning re-parents the section into a pin-spacer, so React must own a parent it never moves.
    <div>
      <section ref={wrap} className="relative overflow-hidden bg-ink-2" data-chapter={n} data-chapter-title="Why Gharo" aria-label={c.eyebrow || "Why Gharo"}>
        <div className="pad-x pointer-events-none absolute inset-x-0 top-[calc(var(--nav-h)+2vh)] z-10 flex items-center justify-between">
          <Eyebrow n={n}>{c.eyebrow}</Eyebrow>
          <span className="t-coord hidden text-mist md:block">
            <span className="text-gold">{items[active]?.n}</span> / {String(items.length).padStart(2, "0")}
          </span>
        </div>
        <div ref={track} className="flex flex-col md:h-[100svh] md:w-max md:flex-row">
          {items.map((w, idx) => (
            <article key={w.n + idx} className="relative flex min-h-[78svh] w-full shrink-0 items-end overflow-hidden md:h-full md:min-h-0 md:w-[86vw] lg:w-[72vw]">
              {w.image && <Image src={w.image} alt="" fill sizes="(min-width: 768px) 72vw, 100vw" className="object-cover opacity-70" />}
              <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/40 to-ink/10" />
              <span data-num aria-hidden className="pointer-events-none absolute -top-[4vw] right-[4vw] font-display text-[38vw] font-extralight leading-none tracking-[-0.06em] text-bone/[0.06] md:text-[26vw]">
                {w.n}
              </span>
              <div className="pad-x relative grid w-full grid-cols-12 gap-6 pb-14 md:pb-20">
                <div className="col-span-12 md:col-span-7">
                  <p className="t-coord text-gold">{w.n}</p>
                  <h3 className="t-section mt-3 md:mt-4">{w.title}</h3>
                  <p className="mt-4 max-w-md text-mist md:mt-6">{w.text}</p>
                </div>
                <div className="col-span-12 hidden self-end sm:block md:col-span-5">
                  <MiniCorridor
                    highlight={w.highlight.filter((h) => !h.startsWith("z:"))}
                    zonesOf={w.highlight.filter((h) => h.startsWith("z:")).map((h) => h.slice(2))}
                    labels={false}
                    animate={false}
                    className="w-full max-w-sm opacity-80"
                  />
                </div>
              </div>
              <div className="absolute inset-y-0 right-0 w-px bg-line" />
            </article>
          ))}
          {c.ctaLabel && (
            <div className="pad-x relative flex w-full shrink-0 flex-col justify-center gap-6 py-16 md:h-full md:w-[42vw] md:py-0 lg:w-[34vw]">
              <p className="t-coord text-gold">{c.eyebrow}</p>
              <MagneticButton href={c.ctaHref || "/why-gharo"} variant="outline" className="self-start">
                {c.ctaLabel}
              </MagneticButton>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

/* --------------------------- 05 Featured Properties ------------------------ */
export function FeaturedSection({ content: c, properties, n = "05" }: { content: SectionContent; properties: Property[]; n?: string }) {
  const lines = useLines(c);
  const featured = (properties.filter((p) => p.featured).length ? properties.filter((p) => p.featured) : properties).slice(0, c.limit);
  const [a, b, d, e, ...rest] = featured;
  return (
    <section className="pad-x py-section relative" data-chapter={n} data-chapter-title="Featured" aria-label={c.eyebrow || "Featured land"}>
      <div className="mb-12 flex flex-col justify-between gap-8 md:mb-16 md:flex-row md:items-end">
        <div>
          <Eyebrow n={n}>{c.eyebrow}</Eyebrow>
          <RevealText as="h2" className="t-section mt-6 md:mt-8" lines={lines} />
        </div>
        <div className="max-w-sm">
          {c.description && <p className="text-sm text-mist">{c.description}</p>}
          {c.ctaLabel && (
            <MagneticButton href={c.ctaHref || "/properties"} variant="outline" className="mt-6">
              {c.ctaLabel}
            </MagneticButton>
          )}
        </div>
      </div>
      {featured.length === 0 && (
        <Reveal>
          <div className="border hairline px-6 py-14 text-center md:py-20" data-empty-inventory>
            <p className="font-display text-2xl font-light md:text-3xl">New land opportunities coming soon.</p>
            <p className="mx-auto mt-3 max-w-md text-sm text-mist">Tell us what you are looking for and we will let you know when suitable land becomes available.</p>
            <MagneticButton href="/contact?type=land-purchase#enquiry" variant="outline" className="mt-8">
              Share your requirements
            </MagneticButton>
          </div>
        </Reveal>
      )}
      <div className="grid grid-cols-12 gap-5 md:gap-8">
        {a && (
          <Reveal className="col-span-12 md:col-span-7">
            <PropertyCard p={a} size="lg" />
          </Reveal>
        )}
        {b && (
          <Reveal className="col-span-12 md:col-span-5 md:mt-32" delay={0.1}>
            <PropertyCard p={b} />
          </Reveal>
        )}
        {d && (
          <Reveal className="col-span-12 md:col-span-5 md:-mt-16">
            <PropertyCard p={d} />
          </Reveal>
        )}
        {e && (
          <Reveal className="col-span-12 md:col-span-7" delay={0.1}>
            <PropertyCard p={e} size="lg" />
          </Reveal>
        )}
        {rest.map((p) => (
          <Reveal key={p.slug} className="col-span-12 sm:col-span-6 md:col-span-4">
            <PropertyCard p={p} />
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ---------------------------- 06 Land cutting explorer --------------------------- */
export function LandExplorerSection({ content: c, items, n = "06" }: { content: SectionContent; items: ExplorerItem[]; n?: string }) {
  const lines = useLines(c);
  return (
    <section id="land-explorer" className="pad-x py-section relative" data-chapter={n} data-chapter-title="Land Explorer" aria-label={c.eyebrow || "Interactive land explorer"}>
      <div className="mb-10 grid grid-cols-12 gap-6 md:mb-14">
        <div className="col-span-12 md:col-span-7">
          <Eyebrow n={n}>{c.eyebrow || "Interactive Land Explorer"}</Eyebrow>
          <RevealText as="h2" className="t-section mt-6 md:mt-8" lines={lines} />
        </div>
        {c.description && (
          <Reveal className="col-span-12 self-end text-mist md:col-span-4 md:col-start-9">
            <p>{c.description}</p>
          </Reveal>
        )}
      </div>
      <LandExplorerLazy items={items} />
    </section>
  );
}

/* -------------------------------- 07 Services ------------------------------ */
export function ServicesSection({ content: c, services, n = "07" }: { content: SectionContent; services: Service[]; n?: string }) {
  const [active, setActive] = useState(0);
  const lines = useLines(c);
  if (!services.length) return null;
  const cur = services[Math.min(active, services.length - 1)];
  return (
    <section className="py-section relative overflow-hidden" data-chapter={n} data-chapter-title="Services" aria-label={c.eyebrow || "Services"}>
      <div className="absolute inset-0">
        <AnimatePresence mode="sync">
          <motion.div key={active} className="absolute inset-0" initial={{ opacity: 0, scale: 1.08 }} animate={{ opacity: 0.35, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 1.4, ease: [0.22, 1, 0.36, 1] }}>
            <Image src={cur.image} alt="" fill sizes="100vw" className="object-cover" />
          </motion.div>
        </AnimatePresence>
        <div className="absolute inset-0 bg-gradient-to-r from-ink via-ink/85 to-ink/40" />
      </div>
      <div className="pad-x relative grid grid-cols-12 gap-y-10">
        <div className="col-span-12 lg:col-span-4">
          <Eyebrow n={n}>{c.eyebrow}</Eyebrow>
          <RevealText as="h2" className="t-section mt-6 md:mt-8" lines={lines} />
          {c.description && <p className="mt-6 max-w-sm text-sm text-bone/80">{c.description}</p>}
          <AnimatePresence mode="wait">
            <motion.p key={active} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.5 }} className="mt-8 max-w-sm text-mist md:mt-10">
              {cur.description}
            </motion.p>
          </AnimatePresence>
          {c.ctaLabel && (
            <MagneticButton href={c.ctaHref || "/services"} variant="outline" className="mt-8 md:mt-10">
              {c.ctaLabel}
            </MagneticButton>
          )}
        </div>
        <ul className="col-span-12 border-t hairline lg:col-span-7 lg:col-start-6">
          {services.map((s, i) => (
            <li key={s.slug} className="relative border-b hairline">
              <Link href={`/services#${s.slug}`} onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} className="group flex items-baseline gap-5 py-5 md:gap-6 md:py-8" data-cursor="link">
                <span className={`t-coord transition-colors ${active === i ? "text-gold" : "text-mist"}`}>{String(i + 1).padStart(2, "0")}</span>
                <span className="flex-1">
                  <span className={`block font-display text-[clamp(1.35rem,3vw,3rem)] font-light leading-[1.08] tracking-[-0.03em] transition-[color,transform] duration-700 ease-[var(--ease-cine)] ${active === i ? "translate-x-2 text-bone md:translate-x-3" : "text-bone/45"}`}>
                    {s.title}
                  </span>
                  <span className={`mt-2 hidden text-sm text-mist transition-opacity duration-500 md:block ${active === i ? "opacity-100" : "opacity-0"}`}>{s.short}</span>
                </span>
                <span className={`t-label transition-all duration-500 ${active === i ? "text-gold opacity-100" : "opacity-0"}`}>→</span>
              </Link>
              <span className={`absolute bottom-[-1px] left-0 h-px bg-gold transition-[width] duration-[1.2s] ease-[var(--ease-cine)] ${active === i ? "w-full" : "w-0"}`} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ------------------------------ 08 Philosophy ------------------------------ */
export function PhilosophySection({ content: c, n = "08" }: { content: SectionContent; n?: string }) {
  const ref = useRef<HTMLElement>(null);
  const bg = useRef<HTMLDivElement>(null);
  const lines = useLines(c);
  useGSAP(
    () => {
      if (!document.documentElement.classList.contains("motion-ok")) return;
      gsap.fromTo(bg.current, { scale: 1.22, yPercent: -6 }, { scale: 1.05, yPercent: 6, ease: "none", scrollTrigger: { trigger: ref.current, start: "top bottom", end: "bottom top", scrub: 0.6 } });
    },
    { scope: ref }
  );
  return (
    <section ref={ref} className="relative flex min-h-[92svh] items-center overflow-hidden md:min-h-[110svh]" data-chapter={n} data-chapter-title="Philosophy" aria-label={c.eyebrow || "Philosophy"}>
      <div ref={bg} className="absolute inset-0 will-change-transform">
        {c.backgroundImage && <Image src={c.backgroundImage} alt="" fill sizes="100vw" className="object-cover" style={{ opacity: 1 - c.overlayOpacity * 0.6 }} />}
      </div>
      <div className="absolute inset-0 bg-gradient-to-b from-ink via-ink/30 to-ink" />
      <div className={`pad-x relative mx-auto max-w-6xl ${c.align === "center" ? "text-center" : c.align === "right" ? "text-right" : ""}`}>
        <Eyebrow n={n} className={c.align === "center" ? "justify-center" : ""}>
          {c.eyebrow}
        </Eyebrow>
        <RevealText as="h2" className="t-hero mt-8 md:mt-10" lines={headlineLines(c).map((l, i) => (i >= c.mutedFrom ? <span key={i} className="italic text-gold/90">{l}</span> : l))} />
        {c.subheadline && (
          <Reveal className={`mt-8 max-w-xl md:mt-10 ${c.align === "center" ? "mx-auto" : ""}`}>
            <p className="t-sub text-bone/80">{c.subheadline}</p>
          </Reveal>
        )}
        {c.description && (
          <Reveal className={`mt-5 max-w-xl ${c.align === "center" ? "mx-auto" : ""}`} delay={0.05}>
            <p className="text-mist">{c.description}</p>
          </Reveal>
        )}
        {c.ctaLabel && (
          <Reveal className={`mt-10 ${c.align === "center" ? "flex justify-center" : ""}`} delay={0.1}>
            <MagneticButton href={c.ctaHref || "/investment-insights"} variant="outline">
              {c.ctaLabel}
            </MagneticButton>
          </Reveal>
        )}
        {lines.length === 0 && null}
      </div>
    </section>
  );
}

/* -------------------------------- 09 Final CTA ----------------------------- */
const ridge = (seed: number, amp: number, base: number) => {
  const p = [`M0,${base}`];
  for (let x = 0; x <= 1600; x += 16) {
    const y = base - amp * (0.5 + 0.3 * Math.sin(x / 210 + seed) + 0.15 * Math.sin(x / 73 + seed * 2) + 0.05 * Math.sin(x / 21 + seed));
    p.push(`L${x},${y.toFixed(1)}`);
  }
  p.push("L1600,400L0,400Z");
  return p.join("");
};

export function FinalCTASection({ content: c, n = "09" }: { content: SectionContent; n?: string }) {
  const ref = useRef<HTMLElement>(null);
  const lines = useLines(c);
  useGSAP(
    () => {
      if (!document.documentElement.classList.contains("motion-ok")) return;
      ref.current?.querySelectorAll<SVGPathElement>("[data-layer]").forEach((el, i) => {
        gsap.fromTo(el, { y: 60 + i * 30 }, { y: 0, ease: "none", scrollTrigger: { trigger: ref.current, start: "top bottom", end: "bottom bottom", scrub: 0.6 } });
      });
    },
    { scope: ref }
  );
  return (
    <section ref={ref} className="relative flex min-h-[88svh] flex-col justify-center overflow-hidden md:min-h-[100svh]" data-chapter={n} data-chapter-title="Begin" aria-label={c.eyebrow || "Call to action"}>
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_55%_at_50%_100%,rgba(185,161,124,0.22),rgba(25,53,76,0.35)_45%,transparent_75%)]" />
      <svg viewBox="0 0 1600 400" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-[38vh] w-full md:h-[45vh]" aria-hidden>
        <path data-layer d={ridge(1, 120, 260)} fill="#10243A" opacity="0.8" />
        <path data-layer d={ridge(3, 90, 300)} fill="#0B1B2D" />
        <path data-layer d={ridge(5, 60, 340)} fill="#071321" stroke="#B9A17C" strokeOpacity="0.35" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="pad-x relative z-10 pb-[16vh] text-center">
        {c.eyebrow && (
          <Eyebrow n={n} className="justify-center">
            {c.eyebrow}
          </Eyebrow>
        )}
        <RevealText as="h2" className="t-hero mx-auto mt-8 md:mt-10" lines={lines} />
        {c.subheadline && <p className="mx-auto mt-6 max-w-xl text-mist">{c.subheadline}</p>}
        <Reveal className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row sm:gap-4 md:mt-12">
          {c.ctaLabel && (
            <MagneticButton href={c.ctaHref || "/contact"} size="lg">
              {c.ctaLabel}
            </MagneticButton>
          )}
          {c.cta2Label && (
            <MagneticButton href={c.cta2Href || "/contact"} variant="outline" size="lg">
              {c.cta2Label}
            </MagneticButton>
          )}
        </Reveal>
        {c.cta3Label && (
          <Reveal className="mt-8" delay={0.1}>
            <Link href={c.cta3Href || "/contact?type=overseas-consultation#enquiry"} className="t-label text-mist underline-offset-8 transition-colors hover:text-gold hover:underline" data-cursor="link">
              {c.cta3Label} →
            </Link>
          </Reveal>
        )}
      </div>
    </section>
  );
}

/* --------------------------- Chapter indicator ----------------------------- */
export function ChapterIndicator() {
  const [ch, setCh] = useState({ n: "01", t: "The Arrival", hide: true });
  useGSAP(() => {
    const els = gsap.utils.toArray<HTMLElement>("[data-chapter]");
    const triggers = els.map((el) =>
      ScrollTrigger.create({ trigger: el, start: "top 55%", end: "bottom 55%", onToggle: (s) => s.isActive && setCh({ n: el.dataset.chapter!, t: el.dataset.chapterTitle ?? "", hide: el.hasAttribute("data-chapter-hide") }) })
    );
    return () => triggers.forEach((t) => t.kill());
  });
  return (
    <div
      style={{ transform: "rotate(-90deg)", transformOrigin: "left center" }}
      className={`pointer-events-none fixed left-6 top-[62%] z-50 hidden mix-blend-difference transition-opacity duration-700 xl:block ${ch.hide ? "opacity-0" : "opacity-100"}`}
      aria-hidden
    >
      <AnimatePresence mode="wait">
        <motion.span key={ch.n} initial={{ y: 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -12, opacity: 0 }} transition={{ duration: 0.5 }} className="t-coord text-bone">
          {ch.n} — {ch.t}
        </motion.span>
      </AnimatePresence>
    </div>
  );
}
