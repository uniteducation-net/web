// Turns an original photo into the files the site serves.
//
//   node scripts/add-photo.mjs <original file> </team/name/photo.jpg>
//
// Writes WebP copies in up to three widths plus one JPEG for social previews
// under public/media/, without camera metadata, and records the sizes in
// src/lib/photos.json. Content then refers to the photo by the second
// argument (see src/components/media-image.tsx).
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const WIDTHS = [480, 960, 1600];
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifestPath = path.join(root, "src/lib/photos.json");

const [input, name] = process.argv.slice(2);
if (!input || !/^\/[\w./-]+\.(jpe?g|png|webp)$/i.test(name ?? "") || name.includes("..")) {
  console.error("Usage: node scripts/add-photo.mjs <original file> </team/name/photo.jpg>");
  process.exit(1);
}

const source = sharp(await readFile(input)).rotate();
const { info } = await source.clone().toBuffer({ resolveWithObject: true });
const widths = WIDTHS.filter((width) => width < info.width);
if (widths.length < WIDTHS.length) widths.push(info.width);

const base = path.join(root, "public/media", name.replace(/\.\w+$/, ""));
await mkdir(path.dirname(base), { recursive: true });
for (const width of widths) {
  await source.clone().resize({ width }).webp({ quality: 78 }).toFile(`${base}-${width}.webp`);
}
await source
  .clone()
  .resize({ width: 1200, withoutEnlargement: true })
  .jpeg({ quality: 80, mozjpeg: true })
  .toFile(`${base}-share.jpg`);

const manifest = JSON.parse(await readFile(manifestPath, "utf8").catch(() => "{}"));
manifest[name] = widths;
const sorted = Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b)));
await writeFile(manifestPath, `${JSON.stringify(sorted, null, 2)}\n`);
console.log(`${name}: ${widths.join(", ")}`);
