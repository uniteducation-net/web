import { match as matchLocale } from "@formatjs/intl-localematcher";
import Negotiator from "negotiator";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { i18n } from "@/i18n-config";

function getLocale(request: NextRequest): string {
  const negotiatorHeaders: Record<string, string> = {};
  request.headers.forEach((value, key) => (negotiatorHeaders[key] = value));

  const locales: string[] = [...i18n.locales];
  const languages = new Negotiator({ headers: negotiatorHeaders }).languages(
    locales,
  );

  return matchLocale(languages, locales, i18n.defaultLocale);
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const pathnameHasLocale = i18n.locales.some(
    (locale) => pathname.startsWith(`/${locale}/`) || pathname === `/${locale}`,
  );

  if (pathnameHasLocale) return;

  // Redirect if there is no locale, e.g. /products -> /en/products.
  // Temporary, because the answer depends on the visitor: a permanent one is
  // remembered by browsers and would pin the first language forever.
  const locale = getLocale(request);
  request.nextUrl.pathname = `/${locale}${pathname}`;
  return NextResponse.redirect(request.nextUrl, {
    status: 307,
    headers: { Vary: "Accept-Language" },
  });
}

export const config = {
  matcher: [
    // Skip API routes, the workspace app, the public resources explorer,
    // internal paths, favicon, and files with an extension (public assets)
    "/((?!api|workspace|resources|_next/static|_next/image|favicon.ico|.*\\..*).*)",
  ],
};
