"use client";

import { ErrorView } from "@/components/error-view";
import "./globals.css";

/** Last resort, when a layout itself fails: has to bring its own document. */
export default function GlobalError(props: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full">
        <main>
          <ErrorView {...props} />
        </main>
      </body>
    </html>
  );
}
