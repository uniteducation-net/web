import { buildSecurityTxt } from "@/lib/security-txt";

// Plain text from a route handler (media and files stay out of public/).
// The proxy matcher skips paths with an extension, so this is never
// locale-redirected.
export const dynamic = "force-static";

export function GET() {
  return new Response(buildSecurityTxt(), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
