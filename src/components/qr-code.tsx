import encodeQR from "qr";

import { cn } from "@/lib/utils";

interface QrCodeProps {
  /** Text to encode (e.g. an EPC/GiroCode payload). */
  value: string;
  /** Accessible name for the image. */
  label: string;
  className?: string;
}

/** Module matrix → one SVG path, merging horizontal runs of dark modules. */
const toPath = (matrix: boolean[][]) => {
  let d = "";
  matrix.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      if (!row[x]) {
        x += 1;
        continue;
      }
      const start = x;
      while (x < row.length && row[x]) x += 1;
      d += `M${start} ${y}h${x - start}v1h-${x - start}z`;
    }
  });
  return d;
};

/**
 * QR code rendered on the server as inline SVG — no client JS, scales
 * crisply to any size. Error correction M (required by the EPC/GiroCode
 * spec) with the standard 4-module quiet zone baked into the matrix.
 *
 * Deliberately black on white in both themes rather than theme tokens:
 * many banking-app scanners can't read inverted (light-on-dark) codes.
 */
const QrCode = ({ value, label, className }: QrCodeProps) => {
  const matrix = encodeQR(value, "raw", { ecc: "medium", border: 4 });
  const size = matrix.length;
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
      className={cn("bg-white text-black", className)}
    >
      <path d={toPath(matrix)} fill="currentColor" />
    </svg>
  );
};

export { QrCode, toPath };
