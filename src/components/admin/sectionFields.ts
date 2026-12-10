import type { FieldSpec } from "./ui";
import type { SectionType } from "@/lib/content/schema";

const H = (name: string, label: string, hint?: string): FieldSpec => ({ name, label, type: "heading", hint });
const text = (name: string, label: string, hint?: string): FieldSpec => ({ name, label, type: "text", hint });
const area = (name: string, label: string, rows = 3, hint?: string): FieldSpec => ({ name, label, type: "textarea", rows, hint });
const media = (name: string, label: string, accept: "image" | "video" = "image", hint?: string): FieldSpec => ({ name, label, type: "media", accept, hint });

const headline: FieldSpec[] = [
  text("eyebrow", "Eyebrow text"),
  { name: "headline", label: "Headline", type: "textarea", rows: 3, hint: "One line per row — line breaks are preserved." },
  { name: "mutedFrom", label: "Muted tone from line", type: "number", min: 0, max: 10, step: 1, hint: "Lines from this index (0-based) render in the softer tone." },
];
const cta = (two = false): FieldSpec[] => [
  H("cta", "Calls to action"),
  text("ctaLabel", "Primary CTA label"),
  { name: "ctaHref", label: "Primary CTA destination", type: "url", hint: "e.g. /properties or /contact?type=site-visit" },
  ...(two ? [text("cta2Label", "Secondary CTA label"), { name: "cta2Href", label: "Secondary CTA destination", type: "url" } as FieldSpec] : []),
];
const video: FieldSpec[] = [
  H("video", "Video (optional)", "Upload an MP4/WebM or paste a YouTube / Vimeo link. Nothing is shown until “Show video” is on AND a video is set — no empty players, no autoplay."),
  { name: "showVideo", label: "Show video", type: "toggle" },
  media("video", "Video file or link", "video"),
  media("thumbnail", "Poster image"),
  text("videoTitle", "Video title (accessibility)"),
  text("videoCaption", "Caption"),
];
const tokensHint = "You can write {established} and {years} — they are filled in from Global Settings (years are calculated automatically).";
const simpleItems = (label: string, withText: boolean, max = 12, hint?: string): FieldSpec => ({
  name: "items",
  label,
  type: "objectList",
  itemLabel: "Item",
  max,
  hint,
  fields: [
    { name: "n", label: "Number / label", type: "text" },
    { name: "title", label: "Title", type: "text" },
    ...(withText ? [{ name: "text", label: "Text", type: "textarea", rows: 2 } as FieldSpec] : []),
  ],
});
const presentation: FieldSpec[] = [
  H("presentation", "Presentation"),
  { name: "backgroundColor", label: "Background colour (optional)", type: "color" },
  { name: "overlayOpacity", label: "Overlay intensity", type: "number", min: 0, max: 1, step: 0.05, hint: "0 = none, 1 = strongest" },
  { name: "align", label: "Text alignment", type: "select", options: ["left", "center", "right"].map((v) => ({ value: v, label: v })) },
  { name: "spacing", label: "Section spacing", type: "select", options: ["compact", "default", "airy"].map((v) => ({ value: v, label: v })) },
  { name: "animation", label: "Animation preset", type: "select", options: [{ value: "reveal", label: "Masked reveal" }, { value: "fade", label: "Fade" }, { value: "none", label: "None" }] },
  { name: "animationSpeed", label: "Animation speed", type: "number", min: 0.5, max: 2, step: 0.1 },
];
const items = (withHighlight = false, withImage = true): FieldSpec => ({
  name: "items",
  label: "Items",
  type: "objectList",
  itemLabel: "Item",
  max: 12,
  fields: [
    { name: "n", label: "Number", type: "text" },
    { name: "title", label: "Title", type: "text" },
    { name: "text", label: "Text", type: "textarea", rows: 2 },
    ...(withImage ? [{ name: "image", label: "Image", type: "media" } as FieldSpec] : []),
    ...(withHighlight ? [{ name: "highlight", label: "Map highlights", type: "stringList", hint: "Location ids (e.g. gharo, dhabeji) or z:industrial / z:port / z:wind" } as FieldSpec] : []),
  ],
});
const linkedItems: FieldSpec = {
  name: "items",
  label: "Items",
  type: "objectList",
  itemLabel: "Item",
  max: 12,
  fields: [
    { name: "n", label: "Number / label / status", type: "text" },
    { name: "title", label: "Title", type: "text" },
    { name: "text", label: "Text", type: "textarea", rows: 2 },
    { name: "href", label: "Source link (optional)", type: "url" },
    { name: "meta", label: "Source / verification note (optional)", type: "text" },
  ],
};

export function sectionFields(type: SectionType): FieldSpec[] {
  switch (type) {
    case "hero":
      return [
        H("mode", "Hero mode", "Switch between the interactive 3D landscape, a cinematic video or a still image."),
        { name: "heroMode", label: "Mode", type: "select", options: [{ value: "3d", label: "Interactive 3D landscape" }, { value: "video", label: "Cinematic background video" }, { value: "image", label: "High-resolution image" }] },
        ...headline,
        area("subheadline", "Supporting text", 2),
        ...cta(true),
        H("media", "Media", "Also used as the poster/fallback for 3D and video modes."),
        media("backgroundImage", "Background image"),
        media("desktopImage", "Desktop-specific image (optional)"),
        media("mobileImage", "Mobile-specific image (optional)"),
        text("imageAlt", "Image alt text"),
        media("video", "Background video (MP4/WebM)", "video"),
        media("thumbnail", "Video poster / thumbnail"),
        { name: "overlayOpacity", label: "Overlay intensity", type: "number", min: 0, max: 1, step: 0.05 },
      ];
    case "intro":
      return [
        ...headline,
        area("subheadline", "Supporting text", 3, tokensHint),
        area("description", "Second paragraph", 3, tokensHint),
        text("statement", "Supporting statement (e.g. Local Experience. Informed Decisions.)"),
        simpleItems("Credibility points", false, 8, tokensHint),
        { name: "showCounters", label: "Show measured corridor distances", type: "toggle" },
        H(
          "cinematic",
          "Cinematic video block",
          "One wide video below the credibility points: muted, looping, plays only while on screen. Upload an MP4 (H.264, 1920×1080, ideally under 25 MB) or WebM. Until a video is set, the fallback image is shown. Remove the video to return to the image. Save the draft, preview it, then publish."
        ),
        media("video", "Drone video (MP4 / WebM)", "video", "Uploaded files only; YouTube/Vimeo links are not used here."),
        media("thumbnail", "Poster image (optional)", "image", "Shown while the video loads. Falls back to the image below."),
        media("image", "Fallback image", "image", "Shown when no video is set, for reduced-motion visitors, or if the video cannot play."),
        text("imageAlt", "Image / video description (accessibility)"),
        text("videoTitle", "Video title (accessibility)"),
      ];
    case "connectivity":
      return [...headline, area("subheadline", "Description", 2), ...cta(true), { name: "heading-ch", label: "Chapters", type: "heading", hint: "Chapter titles, facts and cameras are edited in Maps → Regional Connectivity → Connectivity chapters." }];
    case "why":
      return [text("eyebrow", "Eyebrow text"), items(true), ...cta(), ...presentation];
    case "featured":
      return [...headline, area("description", "Description", 3), { name: "limit", label: "Number of featured properties", type: "number", min: 1, max: 12, step: 1 }, ...cta(), ...presentation];
    case "landExplorer":
      return [...headline, area("description", "Description", 3), { name: "heading-lp", label: "Land project", type: "heading", hint: "The explorer shows the published land project linked to a featured property (Land Cutting Manager)." }];
    case "services":
      return [...headline, area("description", "Description", 2), ...cta(), { name: "heading-sv", label: "Services", type: "heading", hint: "Service entries are edited in Services." }];
    case "philosophy":
      return [...headline, area("subheadline", "Supporting text", 3), area("description", "Second paragraph", 3), ...cta(), media("backgroundImage", "Background image"), ...presentation];
    case "cta":
      return [
        ...headline,
        area("subheadline", "Supporting text", 2),
        ...cta(true),
        text("cta3Label", "Additional link label (e.g. overseas consultation)"),
        { name: "cta3Href", label: "Additional link destination", type: "url" },
        ...presentation,
      ];
    case "documentation":
      return [
        ...headline,
        area("description", "Description", 3),
        simpleItems("Service areas", false, 8),
        area("statement", "Supporting statement (shown under the list)", 2),
        ...cta(true),
        area("whatsappMessage", "WhatsApp opening message for the primary CTA", 2, "Used only when a confirmed WhatsApp number is set in Global Settings; otherwise the primary CTA opens the enquiry form (Primary CTA destination)."),
        ...video,
      ];
    case "overseas":
      return [
        ...headline,
        area("subheadline", "Lead sentence", 2),
        area("description", "Description", 3),
        simpleItems("Service highlights (drag order with ↑ ↓)", true, 6),
        media("image", "Supporting image"),
        text("imageAlt", "Image alt text"),
        text("statement", "Trust statement", tokensHint),
        ...cta(true),
        area("whatsappMessage", "WhatsApp prefilled message", 2, "Shown as a WhatsApp link only when a confirmed number is set in Global Settings."),
        area("disclaimer", "Disclaimer", 2),
        ...video,
      ];
    case "cards":
      return [...headline, area("description", "Description", 3), linkedItems, area("statement", "Note under the cards (optional)", 2), ...cta()];
    case "checklist":
      return [...headline, area("description", "Description", 2), simpleItems("Checklist items", false, 20), area("statement", "Disclaimer under the checklist", 2)];
    case "projects":
      return [
        ...headline,
        area("description", "Description", 3),
        { name: "locationIds", label: "Verified map locations to show", type: "stringList", max: 20, hint: "Location ids from Maps → Regional Connectivity (e.g. dhabeji-sez, port-qasim). Each panel shows that location's status, official source and verification date." },
        { ...linkedItems, label: "Additional entries without a verified map location" },
        area("disclaimer", "Disclaimer", 2),
      ];
    case "pageHero":
      return [...headline, area("description", "Intro text", 3), text("ctaLabel", "CTA label (optional)"), { name: "ctaHref", label: "CTA destination", type: "url" }, text("supporting", "Small caption (e.g. coordinates)"), media("image", "Wide image below the headline (optional)"), text("imageAlt", "Image alt text"), media("backgroundImage", "Full-height background (switches to parallax hero)"), media("mobileImage", "Mobile background (optional)"), ...presentation];
    case "policy":
      return [
        text("title", "Page title (shown as the heading)"),
        area("subheadline", "Short introduction", 2),
        { name: "effectiveDate", label: "Effective date", type: "date" },
        { name: "lastUpdated", label: "Last updated", type: "date" },
        { name: "draftNotice", label: "Show “draft pending legal review” notice", type: "toggle", hint: "Switch off once the business owner and legal adviser have approved this text." },
        { name: "body", label: "Policy content", type: "richtext", hint: "Headings (H2/H3), paragraphs, bold, italic, lists and links. Unsafe HTML is removed when saved." },
      ];
    case "richText":
      return [...headline, area("subheadline", "Lead paragraph", 3), area("description", "Body", 8, "Separate paragraphs with a blank line."), ...cta(), ...presentation];
    case "imageText":
      return [...headline, area("description", "Text", 4), media("image", "Image"), text("imageAlt", "Image alt text"), ...cta(), { name: "align", label: "Image side", type: "select", options: [{ value: "left", label: "Image right" }, { value: "right", label: "Image left" }] }];
    case "statement":
      return [items(false, false), media("image", "Image below"), text("imageAlt", "Image alt text")];
    case "approach":
      return [text("eyebrow", "Eyebrow text"), items(false, false)];
    case "region":
      return [...headline, area("description", "Description", 3)];
    case "listing":
      return [area("supporting", "Demonstration notice (shown while any listing is a demo)", 2)];
    default:
      return [{ name: "heading-x", label: "This module has no editable content", type: "heading", hint: "Its data is managed in its own admin area." }];
  }
}
