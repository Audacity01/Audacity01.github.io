/**
 * src/lib/images.ts: resolves image files under src/assets/ for astro:assets, e.g.
 * `<Picture src={asset(profile.photo.src)} … />` with `photo.src: 'portrait.jpg'` (docs/DESIGN_SPEC.md §6.3, §6.5.5).
 *
 * GitHub Pages paths are case-sensitive and Windows' aren't, so a name must be lowercase-kebab and match the file
 * on disk exactly. A missing or miscased file throws, failing the build instead of shipping a broken image.
 */
import type { ImageMetadata } from 'astro';

type ImageModule = { default: ImageMetadata };

const ROOT = '/src/assets/';
/** Lazy: only the images a page actually uses are imported (and emitted). */
const files = import.meta.glob<ImageModule>('/src/assets/**/*.{avif,gif,jpeg,jpg,png,svg,webp}');
/** 'portrait.jpg', 'projects/mousebridge-cover.png': lowercase-kebab folders and file names. */
const KEBAB = /^(?:[a-z0-9]+(?:-[a-z0-9]+)*\/)*[a-z0-9]+(?:-[a-z0-9]+)*\.(?:avif|gif|jpe?g|png|svg|webp)$/;

/** The image module for a path relative to src/assets/. Pass the result straight to `<Image src>` / `<Picture src>`. */
export function asset(name: string): Promise<ImageModule> {
  const key = ROOT + name;
  const load = files[key];
  if (!load) {
    const miscased = Object.keys(files).find((k) => k.toLowerCase() === key.toLowerCase());
    throw new Error(miscased
      ? `asset("${name}"): case mismatch, the file is "${miscased.slice(ROOT.length)}". GitHub Pages paths are case-sensitive.`
      : `asset("${name}"): no image at src/assets/${name}.`);
  }
  if (!KEBAB.test(name)) throw new Error(`asset("${name}"): rename the file to lowercase-kebab-case (GitHub Pages is case-sensitive).`);
  return load();
}
