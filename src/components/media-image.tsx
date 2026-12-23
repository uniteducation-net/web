import { mediaSource } from "@/lib/media";
import { cn } from "@/lib/utils";

interface MediaImageProps {
  /** Media path, e.g. "/illustrations/educator.svg" (see src/lib/media.ts). */
  src: string;
  alt: string;
  /** Rendered width, so the browser can pick the smallest photo that fits. */
  sizes?: string;
  /** Above the fold: load right away instead of when scrolled near. */
  priority?: boolean;
  className?: string;
}

/**
 * An image from public/media. It always fills its parent, which therefore
 * needs a size and `relative` — so it can never be distorted or shift the
 * layout while loading.
 */
const MediaImage = ({
  src,
  alt,
  sizes = "100vw",
  priority,
  className,
}: MediaImageProps) => {
  const source = mediaSource(src);
  return (
    // Files are already in their final sizes; there is nothing to optimize.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={source.src}
      srcSet={source.srcSet}
      sizes={source.srcSet ? sizes : undefined}
      alt={alt}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      decoding="async"
      className={cn("absolute inset-0 size-full", className)}
    />
  );
};

export { MediaImage };
