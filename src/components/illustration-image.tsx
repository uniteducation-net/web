
import { MediaImage } from "@/components/media-image";
import { cn } from "@/lib/utils";

interface IllustrationImageProps {
  /** Media path, e.g. "/illustrations/educator.svg". */
  src: string;
  alt: string;
  /** Sizing wrapper classes — set aspect ratio / height here (e.g. "aspect-video w-full"). */
  className?: string;
  /** Classes for the <img> itself. `object-contain` by default; pass `object-cover` to crop-fill. */
  imageClassName?: string;
  /** Responsive `sizes` for the fill image — pass an accurate value at hot
   *  spots; defaults to "100vw" (the browser's assumption when omitted). */
  sizes?: string;
  priority?: boolean;
}

/**
 * Site image inside its own sized wrapper: scales to any container without
 * distortion.
 */
const IllustrationImage = ({
  src,
  alt,
  className,
  imageClassName,
  sizes,
  priority,
}: IllustrationImageProps) => {
  return (
    <div className={cn("relative overflow-hidden", className)}>
      <MediaImage
        src={src}
        alt={alt}
        sizes={sizes ?? "100vw"}
        priority={priority}
        className={cn("object-contain", imageClassName)}
      />
    </div>
  );
};

export { IllustrationImage };
