import photos from "./photos.json";

const PHOTO_WIDTHS: Record<string, number[]> = photos;

const mediaBase = (src: string) => `/media${src.replace(/\.\w+$/, "")}`;

export interface MediaSource {
  src: string;
  srcSet?: string;
}

/**
 * Content refers to media by a short path ("/illustrations/team.svg",
 * "/team/kiarash/kiarash1.jpg"). Drawings are served as they are; photos
 * exist as WebP in the widths scripts/add-photo.mjs recorded.
 */
export function mediaSource(src: string): MediaSource {
  const widths = PHOTO_WIDTHS[src];
  if (!widths) {
    if (!src.endsWith(".svg")) throw new Error(`Unknown photo: ${src}`);
    return { src: `/media${src}` };
  }
  const base = mediaBase(src);
  return {
    src: `${base}-${widths[Math.min(1, widths.length - 1)]}.webp`,
    srcSet: widths.map((width) => `${base}-${width}.webp ${width}w`).join(", "),
  };
}

/** Site path of the JPEG used in social previews (not every app reads WebP). */
export const sharePhoto = (src: string): string => `${mediaBase(src)}-share.jpg`;

/**
 * The card shown when a page without its own picture is shared. Three fixed
 * files, 1200 x 630, so another slogan or logo needs new ones; the code that
 * once drew them is in commit 31737a0 (opengraph-image.tsx).
 */
export const shareImage = (name: "en" | "de" | "resources") => ({
  url: `/media/share/${name}.png`,
  width: 1200,
  height: 630,
  alt: "UnitEd — Free Training Resources for Educators",
});
