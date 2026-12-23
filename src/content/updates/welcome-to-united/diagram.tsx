import type { SVGProps } from "react";

/** Decorative roadmap sketch, inlined so it follows the text color. */
export default function Diagram(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 400 200"
      fill="none"
      role="img"
      {...props}
    >
      <rect width="400" height="200" rx="12" fill="currentColor" opacity="0.06" />
      <circle cx="80" cy="100" r="36" fill="currentColor" opacity="0.25" />
      <rect x="150" y="70" width="180" height="16" rx="8" fill="currentColor" opacity="0.35" />
      <rect x="150" y="100" width="130" height="16" rx="8" fill="currentColor" opacity="0.2" />
      <rect x="150" y="130" width="90" height="16" rx="8" fill="currentColor" opacity="0.1" />
    </svg>
  );
}
