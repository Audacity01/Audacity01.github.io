// @ts-check
import { defineConfig, fontProviders } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { fileURLToPath } from 'node:url';
import { wrapCompoundsInDir } from './scripts/lib/compounds.mjs';

/**
 * Dependency preloads of lazy chunks (Vite's dynamic-import helper), client build only.
 * Dropped: the entry chunks of Astro's processed <script>s (`<Name>.astro_astro_type_script_index_N_lang.<hash>.js`,
 * BaseLayout's main.ts). The page has already loaded its entry through <script type="module"> before any lazy chunk
 * asks for it, so preloading it again is redundant: Chromium and Firefox resolve it from the module map, but WebKit
 * without rel=modulepreload falls back to rel=preload as=script, fetches the file a second time and warns that the
 * preload went unused. A list left holding only the imported chunk itself is dropped too (the import fetches it).
 * Every other dependency preload is kept. A plugin hook, because Astro's build config replaces a plain
 * vite.build.modulePreload with its own { polyfill: false }; the hook's result is merged into that.
 */
const ENTRY_CHUNK = /\.astro_astro_type_script_index_\d+_lang\.[\w-]+\.js$/;
/** @type {import('vite').Plugin} */
const lazyPreloads = {
  name: 'site:lazy-preloads',
  configEnvironment(name) {
    if (name !== 'client') return;
    return { build: { modulePreload: { resolveDependencies: (file, deps) => {
      const kept = deps.filter((dep) => !ENTRY_CHUNK.test(dep));
      return kept.length === 1 && kept[0] === file ? [] : kept;
    } } } };
  },
};

/**
 * The browsers the CSS minifier (lightningcss, through Vite) keeps vendor prefixes for. Astro builds with target
 * 'esnext', and the minifier then drops every prefix no current engine needs, among them the header's
 * -webkit-backdrop-filter, so Safari and iOS 16 and 17 lose the header blur (unprefixed only from 18). Naming
 * Safari / iOS 17.5, the last release that needs it, keeps every -webkit- prefix Safari and iOS 16 to 17 read
 * (backdrop-filter, user-select, text-decoration-color: about 45 B gzip on the home page's before-load transfer)
 * and adds nothing Chromium or Firefox render differently. An older version (16.0 or 16.4) adds the same prefixes
 * plus fallbacks the site doesn't need (light-dark() variables, min-/max-width rewrites of every range media
 * query: 25 to 60 B more) against a before-load transfer at its budget. CSS only; the JS target stays Astro's.
 */
const CSS_TARGETS = ['safari17.5', 'ios17.5'];

/**
 * Hyphenated compounds in the built pages: the source's word joiner after each hyphen ('event-\u2060driven') becomes
 * a no-wrap span around the plain compound in text that prints, so the printed CV's PDF reads 'event-driven'
 * (scripts/lib/compounds.mjs). Build only: the dev server serves the source text, which looks the same.
 * @type {import('astro').AstroIntegration}
 */
const compounds = {
  name: 'site:compounds',
  hooks: {
    'astro:build:done': async ({ dir, logger }) => {
      const changed = await wrapCompoundsInDir(fileURLToPath(dir));
      logger.info(`compounds: ${changed} page(s) rewritten`);
    },
  },
};

export default defineConfig({
  site: 'https://audacity01.github.io',            // user site: NO `base`
  trailingSlash: 'always',
  build: { format: 'directory', inlineStylesheets: 'always' }, // no render-blocking CSS request
  compressHTML: true,                                // Astro 7 default 'jsx' glues words [B]
  integrations: [sitemap(), compounds],              // sitemap: 404 excluded automatically [B]; compounds: above
  image: { layout: 'constrained', responsiveStyles: true },
  vite: {
    plugins: [lazyPreloads],                         // see lazyPreloads above
    build: { cssTarget: CSS_TARGETS },               // keeps -webkit-backdrop-filter (Safari/iOS 16-17), see above
  },
  fonts: [
    {
      provider: fontProviders.local(),
      name: 'Mona Sans',
      cssVariable: '--font-sans',
      fallbacks: ['Mona Text Fallback', 'sans-serif'], // our measured Arial / Arial Bold pair (fallback-faces.css, §3.2.2 (3))
      optimizedFallbacks: false,                     // Astro would emit Arial-only, wght-capped, sized for wght 200
      options: { variants: [{
        weight: '200 800', style: 'normal', stretch: '75% 125%', display: 'swap',
        src: ['./src/assets/fonts/mona-sans-vf.subset.woff2'],
      }] },
    },
    {
      provider: fontProviders.local(),
      name: 'JetBrains Mono',
      cssVariable: '--font-mono',
      fallbacks: ['monospace'],
      options: { variants: [{
        weight: '400 700', style: 'normal', display: 'swap',
        src: ['./src/assets/fonts/jetbrains-mono-vf.subset.woff2'],
      }] },
    },
  ],
});
