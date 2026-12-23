import localFont from "next/font/local";

// The font files live in this repo (Latin subset, SIL Open Font License, see
// src/fonts/LICENSE-*.txt), so neither a visitor nor the build ever contacts
// Google.

const poppins = localFont({
  variable: "--font-poppins",
  display: "swap",
  src: [
    { path: "../fonts/poppins-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "../fonts/poppins-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "../fonts/poppins-latin-600-normal.woff2", weight: "600", style: "normal" },
    { path: "../fonts/poppins-latin-700-normal.woff2", weight: "700", style: "normal" },
  ],
});

const nunito = localFont({
  variable: "--font-nunito",
  display: "swap",
  src: "../fonts/nunito-latin-wght-normal.woff2",
  weight: "200 1000",
});

const inter = localFont({
  variable: "--font-inter",
  display: "swap",
  src: "../fonts/inter-latin-wght-normal.woff2",
  weight: "100 900",
});

const geistMono = localFont({
  variable: "--font-geist-mono",
  display: "swap",
  src: "../fonts/geist-mono-latin-wght-normal.woff2",
  weight: "100 900",
});

export const fontVariables = `${poppins.variable} ${nunito.variable} ${inter.variable} ${geistMono.variable}`;
