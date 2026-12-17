# QA and the release gate

How the site is verified before it ships. The acceptance criteria themselves live in [`DESIGN_SPEC.md`](DESIGN_SPEC.md) §8 (performance budget) and §9 (QA acceptance); this document explains the tools that enforce them, what each check does, and how to read the results. When this file and the spec disagree, the spec wins.

| Tool | Command | Spec | Output |
|---|---|---|---|
| Release gate | `npm run verify` | §9.2 | `qa/verify.json` |
| Browser QA matrix | `npm run qa -- [baseUrl]` | §9.1, §8 | `qa/report.json`, `qa/screenshots/`, `qa/print-*.pdf` |
| Pixel contrast sampling | `npm run qa:contrast -- [baseUrl]` | §3.1, §9.1 | `qa/contrast.json`, `qa/contrast/` |
| Lighthouse | `npm run lighthouse -- [baseUrl]` | §8, §9.2 | `qa/lighthouse.json`, `qa/lighthouse/` |

`qa/` and `dist/` are gitignored. Every tool exits `0` on pass, `1` on any failure and `2` on a setup error (no server, unknown argument, browser missing).

## One-time setup

```bash
npm ci
npx playwright-core install webkit firefox   # the WebKit and Firefox font runs and the firefox group (§9.1); verify fails without them
```

- **Chrome:** the tools drive the installed Chrome (`C:/Program Files/Google/Chrome/Application/chrome.exe`, `/usr/bin/google-chrome`, or the macOS app). Set `CHROME_PATH` to use another one.
- **Lighthouse** is not a dependency: `lighthouse.mjs` runs the pinned `npx -y lighthouse@13.7.0`, so the first run downloads it.
- **Windows / Git Bash:** Git Bash rewrites arguments that start with `/` into Windows paths (`/` becomes `C:/Program Files/Git/`). Prefix such commands with `MSYS_NO_PATHCONV=1`, or leave the leading slash out. `lighthouse.mjs --pages=` undoes the rewrite itself.

## Running the tools by hand

All three browser tools test a running server; the default base URL is `http://localhost:4321/`.

```bash
npm run build
npx astro preview                       # serves dist/ on :4321 (add --port 4411 --background to keep the shell)
node scripts/qa.mjs                     # the full matrix, about 10 minutes
node scripts/contrast-sample.mjs        # about 3 minutes
node scripts/lighthouse.mjs             # 3 mobile + 1 desktop run per page, about 5 minutes
```

While iterating, narrow the run:

```bash
node scripts/qa.mjs http://localhost:4411/ --checks=axe,overflow --only=375,1440
node scripts/qa.mjs --skip=axe,viewports --jobs=6
node scripts/contrast-sample.mjs --only=375 --editions=paper --regions=contact --shots
MSYS_NO_PATHCONV=1 node scripts/lighthouse.mjs --runs=1 --pages=/
```

Any base URL works, including production: `node scripts/qa.mjs https://audacity01.github.io/ --external`. Run each tool from the project root: `qa.mjs` writes `qa/` into the current directory (its `src/data` imports resolve from the script itself).

## `npm run verify`: the release gate

`scripts/verify.mjs` runs every gate in order and writes a stamp that `scripts/deploy.sh` checks before it publishes anything.

| Step | What | Fails when |
|---|---|---|
| 0 | `git status --porcelain` | the tree is dirty: "commit or stash your changes first" |
| 0b | content gate: every case study in `src/data/case-studies`, and `src/data/work-page.ts` (the client case studies in depth) | a case study (or the work page) has `reviewed: false` or any draft Copy; the message names the file (the owner must review it, confirm or replace each draft, and set `reviewed: true`). Without `--allow-unreviewed` verify stops here, before the build. |
| 1 | `npm run build` (fonts, content:check, astro check, astro build), then `git status --porcelain` again | the build fails, or it changed a committed generated file (fonts, metrics, fallback CSS): "commit the regenerated files" |
| 2 | `npm test` | a unit test fails |
| 3 | `astro preview --port 4321 --host 127.0.0.1`; the tools then test `http://127.0.0.1:4321/` | the port is already taken on `127.0.0.1` or `::1` (another preview), or the server answering doesn't serve this `dist/index.html` |
| 4 | `node scripts/qa.mjs` | any QA failure (its advisories, the 4× CPU long-task pass, never fail it) |
| 5 | `node scripts/contrast-sample.mjs` | any contrast failure |
| 6 | `node scripts/lighthouse.mjs` | any Lighthouse budget missed |
| 7 | stops its preview by PID: the process tree it spawned, then any listener on the port that was this preview's when it came up. A process verify didn't start is never killed. | |
| 8 | `distHash`: SHA-256 over the sorted relative paths of `dist/**` and the SHA-256 of each file | |
| 9 | writes `qa/verify.json` | |

```json
{ "sha": "<HEAD, 40 chars>", "dirty": false, "unreviewed": false, "distHash": "<sha256>", "passed": true,
  "passedExceptReview": false, "unreviewedItems": [], "timestamp": "…", "results": [ … ] }
```

`passed` is true only on a clean tree, with every case study reviewed and every step run and passing. The options for iterating, `--allow-dirty`, `--allow-unreviewed` and `--skip=build,test,qa,contrast,lighthouse`, always leave `passed: false`, so `deploy.sh` refuses such a stamp.

**The one exception, for publishing before the owner's review (2026-12-10, DESIGN_SPEC Appendix G rf-13).** With `--allow-unreviewed`, when the content gate is the only failure (clean tree, nothing skipped, every other step run and passing), the stamp says `passed: false` and also `passedExceptReview: true`, and `unreviewedItems` lists the content gate's findings (`[{ "file": "src/data/case-studies/mousebridge.ts", "why": "reviewed: false; draft copy in role" }]`). verify prints `PASSED EXCEPT REVIEW` with the items and still exits 1. `deploy.sh` accepts that stamp only when `ALLOW_UNREVIEWED=1` is set in its environment (docs/DEPLOY.md); `passedExceptReview` is false in every other case. The verdict and the deploy check live in `scripts/lib/verify-stamp.mjs`, unit-tested in `tests/verify-stamp.test.ts`. `--port=4321` only moves the preview; a full run on a clean tree passes on any port. `node scripts/verify.mjs --print-dist-hash` prints the hash of the current `dist/` (deploy.sh uses it to prove `dist/` hasn't changed since verify).

## Content and privacy guards (run before the browser tools)

- `npm run content:check` (every build): the data rules (README, "Editing content"), and the private term check below on the working tree.
- `npm run terms:check` / `scripts/lib/term-guard.mjs`: no term from the owner's private list (kept outside this repository, named by `TERM_DENYLIST`) and no reference tag from private working notes in the working tree, `HEAD`, any commit message or any version of any file (`--history`), or the built site (`--dist dist`). Reports `file:line` and a masked hint only. `deploy.sh` runs it with `--history --dist dist` (required when `TERM_DENYLIST` is set). See [`DEPLOY.md`](DEPLOY.md), "Private terms".
- `npm run publish:check`: no e-mail address but the allowed ones in anything a push publishes, and no commit message that credits an AI assistant (a `Co-Authored-By` line for Claude or Anthropic, or the "Generated with Claude Code" footer).

## `scripts/qa.mjs`: the §9.1 matrix

```
node scripts/qa.mjs [baseUrl] [--external] [--only=375,1440] [--checks=a,b] [--skip=a,b] [--jobs=4]
```

Pages under test: `/`, every URL in the sitemap (mapped onto the base URL; today `/code/`, `/work/mousebridge/` and `/work/platform/`), and `/404.html`. Unless a check says otherwise, a run uses Chromium, Ink, and full motion with the OS reduced-motion preference pinned to `no-preference`. Paper is set the way a returning visitor has it: `localStorage.edition = 'paper'` before load. Below 1024 px the context is a touch device (`isMobile`, `hasTouch`).

Every page view in every group also fails on console errors and warnings, uncaught exceptions, and responses of 400 or more (the 404 probes' own status excepted). An issue seen in many runs (say a missing icon on every page) is reported once; its repeat count is in `report.json` under `repeats`.

| Group | §9.1 item | What it does |
|---|---|---|
| `viewports` | console, visual snapshots | Home at 320, 375, 768, 1024, 1440 and 1920: hero and per-fold screenshots while scrolling, clipped content, content still hidden after the scroll. Then full-page snapshots of every page in both editions at 375 and 1440 for human review (`<page>-<edition>-<width>-full.png`). Short landscape phones (568×320, 667×320, 812×330, 844×340, touch; filtered by `--only`): at scroll 0 the hero's primary CTA (`#top .deck__ctas a`) sits wholly between the fixed header's bottom edge and the viewport's bottom edge (r2-26). Then, at 1366 × 768, 1920 × 1080 and 2560 × 1440 (whatever `--only` says), the centre of every hero cover line, scrolled into view, must hit that line's own link (the masthead glyphs never cover it). |
| `figures` | figures (DESIGN_SPEC Appendix H rw-3) | `/work/platform/` at 375, 768, 1024 and 1440 (Ink, full motion; filtered by `--only`). Every published case study in `src/data/work.ts` has a `section#<slug>` holding exactly one `figure.arch`, and a held one renders no section; one figure per published case, their `data-arch` ids unique. From 1024 px each figure shows its drawing (`.arch__plate`) and its legend; below 1024 neither is displayed. At every width: drawing and legend are `aria-hidden`, the drawing's SVGs carry no `id` and no filter, the drawing (`svg.arch__art`) has exactly one accent element (`.p-acc`), the caption (`figcaption.arch__cap`, 'FIG. W-n — …') shows, and the figure's `aria-describedby` names its step list (`ol.wp-flow`), which shows and sits in the same section. The build asserts the drawing's geometry (`src/lib/figures/arch.ts`, `tests/arch.test.ts`); this group checks what a visitor gets. |
| `axe` | axe matrix | axe-core with `wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa, best-practice` on every page at 320, 375, 768, 1024, 1280, 1440, 1920 and 2560, in Ink and Paper, full and reduced motion (32 runs per page, 128 with today's four pages; `--jobs` in parallel). Each run first scrolls through the page, returns to the top and settles for 1.5 s. Overflow and hidden content are checked on every run too, and so is the build's compound markup: a compound's no-wrap span (`scripts/lib/compounds.mjs`) inside a flex or grid container that also holds bare text fails (each text run would become an item of its own; wrap the text in one element). 0 violations of any impact. |
| `overflow` | no horizontal overflow | Every page at 320, 360, 375, 390, 768, 1024, 1366, 1440, 1920 and 2560, at 200% zoom (640 px at DPR 2) and at 400% zoom (320 px at DPR 4). Because `html` and `body` use `overflow-x: clip`, `scrollWidth` alone can't see content cut off at the edge, so the check also flags boxes and text runs that cross a viewport edge without a clipping ancestor that itself fits (FittedLine's wrapper and the masthead lines clip by design). |
| `links` | links | Collects `a[href]` on every page (never `link[rel=canonical]`). Every `#id` and `/#id` resolves to an id on its target page. Internal URLs answer 200 and end in a slash (or are files). No `target=_blank` (external links open in the same tab). No `href="#"`, no malformed `mailto:`, no duplicate ids. With `--external`, external links must answer below 400. Every URL is fetched once per run (GET, 20 s timeout, up to 5 redirects) and its final result cached; a network error, a timeout or a 5xx is retried twice, 1 s and then 3 s later, so one transient failure of a healthy host never fails the gate. **Unknown** (a note in `groups.links.notes`, not a failure): LinkedIn's 999, any 429, and a timeout that persists through the retries. **Failures:** 404, 410 and every other status of 400 or more, a 5xx that persists, and a network error that persists (DNS, refused connection). Internal links must answer 200, retries included. |
| `seo` | SEO | Title, description, `lang="en"`, a zoomable viewport, exactly one `h1`, no skipped heading levels, no positive `tabindex`. Canonical present and correct on indexable pages; canonical and `og:url` absent and `noindex` present on `/404.html`. `og:image` is absolute, answers 200 and is a 1200×630 PNG. Every JSON-LD block parses (Person and WebSite on `/`; on a project's case page SoftwareApplication whose `softwareVersion` is the case study's `releases[0].tag` without the `v`; any other page under `/work/` but `/work/platform/` fails; `og:type=article` on every page under `/work/`). On `/work/platform/` (`seo.WORK_PAGE_PATH`) a TechArticle node and no SoftwareApplication: its `headline` is the h1's text (word joiners dropped), its `description` the meta description and `derive.workPageDescription()`, and neither names a held case study (its `name` or `short`); `url` is the canonical; `author` names the owner; `isPartOf['@id']` is the WebSite node's; `about` (named things) and `keywords` are set; no date property. `robots.txt` has a `Sitemap:` line; `sitemap-index.xml` answers 200, lists every case page (from `src/data`) and `/work/platform/`, and never a 404 page. |
| `notfound` | §6.10 acceptance | `/does-not-exist/` and `/a/b/c/` answer 404 with the 404 page (same h1 as `/404.html`), `body[data-page="404"]`, no canonical, `noindex`, only root-absolute asset URLs (and no failed asset requests at depth), and no motion or Lenis chunk after load + idle. |
| `reduced` | reduced motion | Both the OS setting (`reducedMotion: 'reduce'`) and the Motion toggle (`localStorage.motion = 'reduce'` with the OS at no-preference); every page at 1440 and home at 375. All content visible without scrolling; nothing in `<main>` changes on its own for 3 s (no autoplay; the clock and live regions excepted); no CSS or Web animation still running on a time-based timeline; no motion or Lenis chunk requested, even after a full scroll; `html` has no `lenis` or `motion-ready` class; `getComputedStyle(html).scrollBehavior === 'auto'`; Motion toggles are `aria-pressed="true"`, and `aria-disabled="true"` under the OS setting. **Demo paste** (r3-5, home at 1440 and 375, after the checks above): with `clipboard-read` and `clipboard-write` granted, the edge-crossing demo's static frame is scrolled into view, its controls must become active (module mounted), then its Copy (`figure.xing [data-copy]`) and `Cross to Mac` (`[data-xing-action="cross"]`) are clicked; 1 s later `.xing__paste` must be visible (not `hidden`). |
| `toggle` | Motion toggle | Uses the `?qa=1` hook (below), at 1440 with a fine pointer. **Mid-page press:** `data-motion="reduce"`, no `motion-ready` or `lenis`, `__qa.scrollTriggers() === 0`, `__qa.liveRuns() === 0`, no GSAP inline state left on any element (elements GSAP touched carry its `_gsap` cache; the inert `translate/rotate/scale: none` its revert leaves behind is reported as a note), no script Web Animation left paused, running or filling (the `kit.hold` / `kit.lift` from-states), everything visible; the setting persists across a reload; un-pressing restarts motion; a rapid full, reduce, full sequence leaves exactly one live run. **Top-then-scroll:** press at the top, scroll to the bottom, and GSAP writes nothing and creates no ScrollTriggers. **Press while Lenis loads:** the Lenis chunk is held back 3 s; pressing reduce meanwhile leaves no `html.lenis`. **Reduce, Full, Reduce:** three presses 2.6 s apart from the Experience section (GSAP's ticker asleep in between, so the next run's sections wake it while they mount): no page error, and no `lenis`, `motion-ready` or live run after the third press. |
| `coarse` | coarse pointer | 375×667, `hasTouch` and `isMobile`, full motion. After `motion-ready`, a `[data-reveal]` (lift or item preferred) whose top was more than 1.2 viewports down is scrolled to half a viewport below the fold: `kit.hold` arms from-states lazily, only within one viewport height below the fold (motion/index.ts), so that is where it must now hold its from-state (opacity 0, or the develop clip) while still out of view. Scrolled into view, it reaches opacity 1. |
| `budget` | ScrollTrigger budget, §8 long tasks | `?qa=1` on every non-404 page at 1440 (fine) and 375 (touch): after a full scroll `__qa.scrollTriggers() <= 8`, one live run, and at most 4 `[data-split]` elements. Before the scroll, no long task (Long Tasks API, > 50 ms) between the load event and `motion-ready` + 500 ms: that window is the tier-2 motion and module init (unthrottled CPU; Lighthouse's mobile TBT covers slow phones). A hit is measured again in a second fresh load and fails only if it repeats, so one stall of a busy machine doesn't fail the gate; a single hit is a note. Each hit is also checked against a trace of the same load: the long task counts only when the main thread's CPU time in it (the overlapping top-level task's thread duration) exceeds 50 ms. A wall-clock long task with less CPU time than that is the OS descheduling the renderer on a busy machine (its raster threads stall at the same moment), reported as a note with both numbers. Long tasks before `load` are reported as a note. **Develop art** (r3-4), after the scroll: no `[data-develop-art]` keeps a scale (computed `scale`, the scale in its computed `transform`, or an inline `scale(`), and no element carries both `[data-develop-art]` and `[data-parallax]` (GSAP owns a parallax element's inline transform and would fold a held develop scale into it for good). **Phone-class CPU pass, advisory** (r2-37; advisory since rf-13; skipped when `--only` names no width below 1024): every non-404 page at 412×823 touch, DPR 1.75, under DevTools CPU throttling 4x. Throttling stretches wall time, so each long task in the same init window is judged by its main-thread CPU time × 4 against the 50 ms target; one within it is a scheduling stall (a note), and a finding must repeat in a second fresh load. Each finding names the heaviest trace events inside the task and the scripts it ran. It never fails the group: findings print as `advisory …` lines, the group's summary line counts them (`+2 advisory, not failing`), and `report.json` keeps them in `advisories` and `groups.budget.advisories`, with every page's long tasks in `groups.budget.slowPhone` (`advisory: true`). It became advisory because it fails on the pre-merge `main` too on the reference machine, so a red result can't be tied to the change under test; Lighthouse's mobile TBT is the slow-phone gate. Everything else in this group, the unthrottled long-task pass included, still fails it. |
| `nojs` | no-JS | JavaScript disabled, every page at 1440 and 375: all content visible; no visible `[data-js-only]`, toggle or dead control (`aria-disabled` or `data-await-module`); masthead characters (`#top .ch`) in their final state; the header stays solid (background alpha ≥ 0.85) when scrolled; at 1440 a header section link brings its section into view; below 1024 the header's Index link reaches `#site-index`. Full-page screenshots `nojs-<width>-<page>.png`, taken after every assertion: without JS `data-cv` stays (`content-visibility: auto`), and a full-page capture leaves the blocks that never neared the viewport blank, so the check removes `data-cv` from every element and returns to the top first. The assertions themselves (and the anchor jump) run on the page as a no-JS visitor gets it. |
| `keyboard` | keyboard path | Tabs through every page at 1440 and 375 (no touch). The first stop is the skip link; every stop is on screen and shows a focus ring (outline ≥ 2 px, or a box-shadow, on the element or its `::before`/`::after`, as a stretched card link draws it on its overlay); none is obscured by the fixed header (hit-tested at the centre and corners; partial cover is reported as a note, 2.4.12 being AAA); no focusable inside `aria-hidden`; no focus trap. The stop count per page is in the report. |
| `focusview` | keyboard path, §4.8 | Focus stays on screen while Lenis scrolls (WCAG 2.4.7 / 2.4.11). Every page but the 404, at 1440 with a fine pointer and full motion; fails if `html.lenis` never appears (the check would test nothing). After a scroll-through, three scenarios, each played once for Tab and once for Shift+Tab: **jump** (from the top, Enter on a same-page section link whose target is at least two viewports down, header links first; focus must then be on the target's heading or the target), **Back to top** (from the page end, Enter on the footer's Back to top link), **wheel flick** (from the top with the first control in `<main>` focused, five 240 px wheel steps). 200 ms into the jump, or right after the wheel, the key is pressed three times; 500 ms after each press the focused element must be inside the band between the fixed header's bottom edge and the viewport's bottom edge (a box taller than the band only has to reach into it; an element in a fixed box or an open dialog always passes). A page without such a section link (today the case study) skips the jump scenario with a note. |
| `forced` | forced colours, §3.1.6 | Chromium's forced-colours emulation (`forcedColors: 'active'`) with the light and the dark colour scheme, every page at 1440 and 375, reduced motion (everything shown). For every visible `.btn--primary` (at 1440 also while hovered) and for the skip link once the first Tab has focused it, the label's computed colour is compared with what is painted behind it: with `forced-color-adjust: auto` Chromium paints a Canvas backplate behind every text run, whatever the box's own background, so the backplate is the backdrop; with `none` it is the nearest opaque background. Each must reach 4.5:1. A Canvas label on a CanvasText fill (what the token remap alone produces) is Canvas on Canvas: 1:1. |
| `fonts` | fonts | Chromium, WebKit and Firefox: `html.fonts-ready` within 5 s of navigation, exactly 2 font files. A freshly launched WebKit or Firefox first loads the page once in a throwaway context, so engine start-up isn't timed; contexts share no cache, so the measured load is still cold. Chromium also checks that the Mona Sans file named in its `@font-face` is preloaded and that the files fit their budgets (Mona ≤ 64 KB, Mono ≤ 16 KB). A fourth run stubs out the head script's detection (`FontFaceSet.prototype.forEach` becomes a no-op) and still expects `fonts-ready` from the `main.ts` backstop. |
| `transfer` | transfer, §8 | See "Budgets" below. |
| `print` | print, §6.12 | Home in both editions, after the `beforeprint` event, under `emulateMedia({ media: 'print' })` at 1440 and 375: no visible element with an accent text colour, background, gradient or SVG fill/stroke (the accent palette is read from the page's own tokens); every visible external link prints its URL (its `data-print-url` `::after`, or the URL as text in its block); `[data-print="hide"]` is not printed, `show` and `only` are; `.on-accent` prints dark on white; the skills table prints; the print project list has one entry per project in `src/data/projects.ts` (all 3; `heldProjects` are not rendered), each showing that project's URL (repo, else releases) as text; a project with neither (its link withheld, `Project.linkWithheld`, r3-1) prints without one, and its entry (matched by `<index> <name>`, the way it starts) is reported neither as missing a URL nor as unlisted. The printed Case studies list in §02 (`#work [data-print="only"] li`) has one line per published case study in `src/data/work.ts`, each starting with the case's index and holding the URL of its section on the depth page without its scheme (`audacity01.github.io/work/platform/#<slug>`, after a ' · '). Then `page.pdf({ format: 'A4', preferCSSPageSize: true })` must be at most 3 pages (`qa/print-ink.pdf`, `qa/print-paper.pdf`). **`/work/platform/`**, in both editions at 1440 and 375, after `beforeprint` under print media: the same accent, link-URL and `data-print` checks; the drawings (`.arch__plate`), legends, Fig. W-0 (`figure.path`) and running heads (`.wp-sec__run`) are not printed; every figure caption (`figcaption.arch__cap`) and every step list (`ol.wp-flow`) is, one caption per published case study and one step list per caption; and each PDF (`qa/print-work-platform-<edition>-<width>.pdf`) is at most 6 A4 pages. Every other page is printed too, in Ink (`qa/print-<page>.pdf`). Each PDF is then read back (see "Reading the PDFs" below): its text must state the owner's name and e-mail from `src/data/profile.ts` and the page's canonical URL (the site root for the 404 page), as the print colophon does, and no two text lines may overprint. **Captions** (r3-11): every printed `caption` or `figcaption` whose text starts `FIG.` is followed line by line through the PDF text, and fails if its lines fall on two pages; on `/` the Skills caption (`FIG. 03 …` since Appendix H) must end on the page that holds the table's first row (the first run after the caption that is one of that row's cell texts). A caption the reader cannot follow to its end (hyphenation, an unmapped glyph) is a note, not a failure; word joiners, soft hyphens and zero-width spaces are dropped before the comparison (the DOM text has them, the PDF's doesn't). **Section heads:** on every page of a PDF but its last, the lowest text line must not be a line of a printed section head (`[data-print="keep"]`: SectionShell's folio, h2 and deck; the Case studies h3; the depth page's label blocks), which would strand the head at the foot of the page. |
| `firefox` | console in every engine (§9.1) | Firefox (Playwright's build), home at 1440 with a fine pointer, full motion, `?qa=1`. After `motion-ready`, PageDown until the page end (fails if PageDown stops scrolling before it), then End and Home (fails if Home doesn't return to the top). Then cold loads (a fresh context each; `FF_COLD_RUNS`, default 3, at 1440 and at 375) scroll with `window.scrollTo` straight after `load`, before `motion-ready` and before Lenis, as a visitor who scrolls at once: native scroll events then drive ScrollTrigger. The warning there depends on timing, so a single clean run proves little; each run logs whether it really scrolled before `motion-ready`. Any console warning or error, or uncaught exception, fails with its text. It catches what only Firefox reports: a scroll-linked positioning effect (script moving content inside a scroll event, r3-31) and scroll anchoring disabled by an animated anchor. |

### Accepted validator warnings (`seo`)

- **Case page JSON-LD, Google's Software App rich result.** Google's Rich Results Test reports the case page's `SoftwareApplication` node as an invalid *Software App* item: that rich result requires `aggregateRating` or `review`, and the node has neither. None is invented (DESIGN_SPEC §2.5, §2.7): the node uses only schema.org `SoftwareApplication` properties with real values, it still describes the app to search engines and AI crawlers, and the Software App rich result is not sought. Accepted (r2-43, DESIGN_SPEC §4.10); `qa.mjs seo` parses the node and checks `softwareVersion`, and does not call Google's tool.

### Reading the PDFs (`print`)

`qa.mjs` reads Chromium's PDFs back without a dependency (`node:zlib` only): it parses the plain objects Skia writes, inflates the FlateDecode content streams, maps glyph codes to text through each font's ToUnicode CMap (Chromium embeds the variable fonts as Type3 fonts, with a `/Widths` array), and follows the text operators (`BT`/`ET`, `Tf`, `Tm`, `Td`, `TJ` and the rest) under the current transformation matrix, Form XObjects included. The result is every horizontal text line drawn, with its page, baseline, type size and horizontal extent, in PDF points.

- **Colophon:** the text must contain the name, the e-mail and the URL.
- **Overprint:** two lines on the same page that share at least half an em of width must have baselines at least 0.95 em (of the smaller type) apart. Set text never comes closer than its leading (the tightest on the site, the About lead at line-height 1.05, measures about 1.06 em); a line printed into another one comes closer (the fragmented Skills legend that overprinted the FIG. 02 caption, r1-22, measured 0.84 em), and text drawn exactly over other text has a gap of 0. `report.json` records each PDF's smallest gap (`groups.print.pdfText[].minGap`).

Limits: the reader expects Skia's output (no object streams, xref streams or encryption; simple or Type3 fonts, Type0 fonts get approximate widths). It does not measure rotated text, text that collides with non-text ink (an image, a rule, an SVG shape), or two type sizes so different that the smaller line sits inside the larger one's leading 0.95 em or more from its baseline. Text hidden by a clip path still counts as drawn. If a Chromium update changes the PDF writer so that no text is found, the check fails rather than passing silently.

The motion chunk pattern the `notfound` and `reduced` groups watch for matches `motion`, `gsap`, `ScrollTrigger`, `SplitText`, `smooth-scroll` and every `*.motion.*` section chunk.

### Budgets (§8) and how they are measured

KB means 1000 bytes throughout, as in `scripts/build-fonts.mjs`.

| Budget | Limit | Measured by |
|---|---|---|
| Transfer before `load` | ≤ 135 KB (was 125 KB; rf-13, below) | `qa.mjs transfer`: Chromium, 375×667, mobile UA, cold cache (cache disabled over CDP). The navigation entry's `transferSize` plus every `performance.getEntriesByType('resource')` entry with `responseEnd ≤ loadEventStart`. Real wire bytes, so it depends on the server compressing: astro preview gzips at level 6, GitHub Pages with its own settings, so the same build measures a little differently live (docs/DEPLOY.md). The run prints the margin left, `before load: 128.2 KB (budget 135.0 KB, margin 6.8 KB)` (negative when over), and records `groups.transfer.beforeLoad.{total, budget, margin}`. |
| Images on first load | grain.png ≤ 3 KB, nothing else | the same entries (icons excluded). With JS the Ink grain is requested in the `load` event (`html.grain`, base.css), so it normally falls outside the before-`load` set; without JS it loads with the page. |
| JS before idle (tier 1) | ≤ 10 KB gzip | scripts in the before-load set, `gzip -9` of their bodies |
| HTML `/` | ≤ 36 KB gzip (was 34 KB; rf-13) | `gzip -9` of the HTML document (inline CSS, plates and demo SVG included). The deferred stylesheet the home page links after the hero (`src/styles/deferred/home.css`, or `home-record.css` while the Experience record renders; DESIGN_SPEC §8) is not part of it; it counts in the before-`load` transfer. |
| Inline CSS | ≤ 16 KB gzip | `gzip -9` of every `<style>` in `/` |
| Head inline JS | ≤ 1.5 KB minified | the inline head scripts with comments and indentation stripped |
| JS after a full scroll | ≤ 90 KB gzip | 1440, fine pointer, full motion: every script fetched after a full scroll and after every `data-module-load="interaction"` root got a `focusin`; `gzip -9` of each body |
| Fonts | 2 files; Mona ≤ 64 KB, Mono ≤ 16 KB | `qa.mjs fonts` (Chromium) |
| Transfer settled after idle | ≤ 195 KB | `lighthouse.mjs`: the mobile `total-byte-weight` audit, median of 3 (home) |
| Lighthouse mobile | Perf ≥ 95, A11y/BP/SEO 100, LCP ≤ 2000 ms, CLS ≤ 0.05, TBT ≤ 200 ms | `lighthouse.mjs`, medians of 3 runs: home, the case studies and `/code/` |
| Lighthouse desktop | Perf 100 (98 or 99 passes with a note), A11y/BP/SEO 100, CLS ≤ 0.01 | `lighthouse.mjs`, one run per page |
| Long tasks from motion/module init | none > 50 ms CPU | `qa.mjs budget`, unthrottled at 1440 and 375 (gate); the 4× CPU phone-class pass is advisory |
| ScrollTriggers | ≤ 8 per page | `qa.mjs budget` |
| HTML `/work/platform/` | ≤ 30 KB gzip (DESIGN_SPEC Appendix H rw-4; measured 27.9 KB after the audit fixes), inline CSS ≤ 16 KB gzip | `qa.mjs transfer`: `gzip -9` of the document (inline CSS and the three figure drawings included), printed as `/work/platform/: HTML 27.1 KB gzip (budget 30.0 KB)` and recorded in `groups.transfer.work` |
| HTML `/code/` | ≤ 30 KB gzip (DESIGN_SPEC Appendix I; measured 22.1 KB), inline CSS ≤ 16 KB gzip (11.4 KB) | `qa.mjs transfer`: `gzip -9` of the document (inline CSS and the six plates included) |
| Print `/code/` | ≤ 3 A4 pages, both editions, 375 and 1440 (measured 1) | `qa.mjs print`: every repository in `codeProjects` printed once, with its URL as text |
| Print `/work/platform/` | ≤ 6 A4 pages, both editions, 375 and 1440, with and without JS (measured 6) | `qa.mjs print`: `page.pdf({ format: 'A4' })` after `beforeprint`, in both editions at 1440 and 375 (with JS; without JS measured by hand) |

**Recalibrated on 2026-12-10** (DESIGN_SPEC §8, Appendix G rf-13), as deliberate, documented decisions rather than a budget lowered to pass a run:

- **Transfer before `load`, HTML `/`.** The résumé content (§04's record and Now rows, About's spec rows, the larger Skills table and lists, and home-record.css in place of home.css) legitimately raised the home page's weight. On the merged build `qa.mjs transfer` measured 128,164 B before `load` (HTML 34.4, Mona 58.8, Mono 13.4, home-record.css 11.7, tier-1 JS 9.8 KB on the wire) and 33,994 B of HTML at `gzip -9`. Each budget is the measurement plus about 5%, rounded: 135 KB and 36 KB. Nothing is excluded from the measurements, and no other budget was loosened: the settled transfer stays at 195 KB (measured 193.4 KB, only 1.6 KB left: watch it).
- **Lighthouse.** TBT ≤ 200 ms is Lighthouse's own "good" threshold. The earlier 100 ms budget proved unmeasurable on the reference machine, where the same build ranged 0 to 160 ms across runs. LCP passes at 2000 ms itself, mobile CLS at 0.05. Desktop is a single run, so 98 or 99 for Performance passes with a printed note. The other three desktop categories must be 100, and desktop CLS stays at 0.01.
- **4× CPU long tasks:** advisory (see `budget` above).

**Audit fixes, round 1 (2026-12-10; DESIGN_SPEC Appendix H ra-1 to ra-17), re-measured on the local build:** no budget changed.

- `qa.mjs --only=375,1440 --checks=viewports,axe,overflow,links,seo,transfer,print`: 0 failures. Before `load` 128.9 KB (135 KB, margin 6.1 KB); home HTML 34.0 KB gzip (36 KB); inline CSS 12.2 KB; tier-1 JS 9.5 KB; JS after a full scroll 82.5 KB; `/work/platform/` HTML 27.9 KB (30 KB).
- Settled transfer (`lighthouse.mjs --pages=/ --no-desktop`, mobile `total-byte-weight`): 194,385 B against the 195 KB budget and the planned gate of 194.4 KB (DESIGN_SPEC Appendix H rc-9: it keeps room for the résumé links); Performance 100, CLS 0. **Corrected in round 2:** that figure came from an uncommitted build. The committed build, which is what deploys, measured 194,438 B, 38 B over the gate: on a clean tree the footer's build stamp is an external link to the commit, with its arrow (53 B more than the plain text of a dirty tree). Round 2 applied the next cut (below). The build's compound spans (DESIGN_SPEC ra-14) cost the home page about 140 B gzip: with them in every piece of text the page measured 194,427 B, so they go only into text that prints (the printed CV is what an applicant-tracking system reads), and the deferred stylesheet shares one skip-link rule between the demo and Skills.
- Print: home 3 A4 pages in both editions (the 'Case studies' heading now on the record's indent; no word joiner left in the PDF text); `/work/platform/` 6 pages in both editions at 1440 and 375 after its ledger was set a little tighter on paper (2 pt row padding, 1.4 leading): the longer ledger (verbs, the App Service row) had pushed the colophon onto a seventh page.
- Layout sweeps (scratch scripts, not part of `qa.mjs`): no About spec-sheet item clipped at any width from 320 to 1920 (8 px steps); at 375 × 667 the hero's deck links end at 646 px (mouse) and 666 px (touch); Lenis jumps from the cover lines land on the scroll-padding line in 3 of 3 runs at 375 and 768; the running head after each figure sits on its first part label (0 px) at 1024, 1280, 1440 and 1920.

**Measure the settled transfer on a clean, committed tree only.** `src/lib/build-info.ts` links the footer's build stamp to its commit only when the tree is clean (a dirty tree has no commit to link), so a dirty build is lighter by that link and its arrow (53 B gzip). Commit, build, start `astro preview`, then run `lighthouse.mjs --pages=/ --no-desktop`; `deploy.sh` refuses a dirty or unpushed `HEAD`, so only the clean figure ever ships.

**Audit fixes, round 2 (2026-12-10; DESIGN_SPEC Appendix H rb-1 to rb-18), re-measured on the local build:** no budget changed.

- `qa.mjs --only=375,1440 --checks=viewports,axe,overflow,links,seo,transfer,print`: 0 failures. Before `load` 127.4 KB (135 KB), home HTML 32.7 KB gzip (36 KB), inline CSS 12.3 KB, tier-1 JS 9.6 KB, JS after a full scroll 82.3 KB, `/work/platform/` HTML 28.2 KB (30 KB); settled 192,961 B on the committed build (Lighthouse mobile `total-byte-weight`, gate 194.4 KB; Performance 100, LCP 912 ms, CLS 0), `/work/platform/` 166.8 KB (Performance 99). Print: home 3 A4 pages and `/work/platform/` 6, both editions, 1440 and 375.
- The settled gate: the round's changes (the record's resilience highlight and body-step highlights, the motion fix, the figure and layout fixes) took the committed home page further over the 194.4 KB gate, so the brief's cut order went one step on (DESIGN_SPEC rb-16): CLI Tools and .NET Toolbox became one 'More on GitHub' line under the flagship. Settled 192,961 B after it, with Performance 100 and CLS 0.
- New assertions: `viewports` hits the centre of every cover line at 1366 × 768, 1920 × 1080 and 2560 × 1440 (always, whatever `--only`); `toggle` presses Reduce, Full, Reduce with 2.6 s pauses (GSAP's ticker asleep in between) and fails on any page error or on Lenis, `motion-ready` or a live run left after the third press. Scratch runs: 18 of 18 such sequences clean in Chromium, Firefox and WebKit at 1440 and 375 (before the fix Chromium failed most of them).
- Layout sweeps (scratch scripts): every case-study h2 sets in three lines or fewer in the label column from 1024 to 1600; no product name splits in Fig. 02 or W-0 at 1024 to 1440, and from 1280 no qualifier wraps; the hero CTA labels keep one line at 320 to 414 (the row wraps below about 360); the printed case-study lines are one line each at the A4 text width.

**The public repositories page (2026-12-12; DESIGN_SPEC Appendix I ri-1 to ri-13), measured on the local build:** no budget changed; `/code/` has its own (30 KB HTML, 3 printed pages, the case pages' Lighthouse gates).

- Home with the More code line only (1a3fe48, committed): HTML 32,500 B gzip (32,505 B before), settled 192,959 B (192,961 B before): byte-neutral.
- Home with the DevKit brief (D11; f3ad23d, committed): settled 194,287 B (Lighthouse mobile `total-byte-weight`, median of 3; gate 194,400 B, budget 195 KB; Performance 98, LCP 1246 ms, CLS 0); `qa.mjs transfer`: before `load` 128.8 KB (135 KB), HTML 33.7 KB gzip (36 KB), inline CSS 12.2 KB, tier-1 JS 9.6 KB, JS after a full scroll 82.6 KB; print 3 A4 pages in both editions.
- `/code/`: HTML 22.1 KB gzip, inline CSS 11.4 KB, Lighthouse mobile median Performance 99, A11y/BP/SEO 100, LCP 1091 ms, CLS 0, desktop Performance 100, settled 161.5 KB; print 1 A4 page in both editions at 1440 and 375; 2 ScrollTriggers at 1440.
- `qa.mjs --external`, every group, on ba2dd1c: one failure, expected while `main` is unpushed: the footer's build stamp links its commit on GitHub (404 until the push). Every repository link answered. The two commits after it (the Skills placeholders and the blog's note) were re-checked with `--checks=axe,overflow,links,seo,transfer,print --only=375,1440 --external`: the same single, expected failure.

**DevKit 1.1.0 on NuGet (2026-12-14; DESIGN_SPEC Appendix I ri-14 to ri-16), measured on the local build of the committed 16def0d:** no budget changed, and home is unchanged.

- Every page but `/code/` byte-identical to 13b98fa's apart from the build stamp's commit; every `/_astro/` asset identical. Home settled 194,287 B (Lighthouse mobile `total-byte-weight`, median of 3; 194,288 B before; gate 194,400 B, budget 195 KB), Performance 100, LCP 907 ms, CLS 0; `qa.mjs transfer`: before `load` 128.8 KB, HTML 33.7 KB gzip, inline CSS 12.2 KB, tier-1 JS 9.6 KB, JS after a full scroll 82.6 KB; print 3 A4 pages in both editions.
- `/code/` with the package block, the 1.1.0 sentence and the targetProduct: HTML 22.4 KB gzip (22.1 KB before), inline CSS 11.5 KB, settled 161.9 KB (161.5 KB before), Lighthouse mobile median Performance 100, A11y/BP/SEO 100, LCP 982 ms, CLS 0, desktop Performance 100; print 1 A4 page in both editions at 1440 and 375.
- `qa.mjs --checks=axe,overflow,links,seo,transfer,print,keyboard --only=375,1440`: 0 failures. A scratch hit test at 320, 375, 412, 768, 1024 and 1440 px: the NuGet link and the command are on top of the card's stretched link, the link is 34 to 37 px tall, and nothing overflows (at 320 the command wraps once, at a space).

**DevKit 1.2.0 (2026-12-17; DESIGN_SPEC Appendix I ri-17), measured on the local build of the committed 5169417:** no budget changed, and home is unchanged.

- Every page but `/code/` byte-identical to cd464b7's apart from the build stamp's commit; every `/_astro/` asset identical. Home settled 194,287 B (Lighthouse mobile `total-byte-weight`, median of 3; unchanged; gate 194,400 B, budget 195 KB), Performance 100, LCP 1,072 ms, CLS 0; `qa.mjs transfer`: before `load` 128.8 KB, HTML 33.7 KB gzip, inline CSS 12.2 KB, tier-1 JS 9.6 KB, JS after a full scroll 82.6 KB; print 3 A4 pages in both editions.
- `/code/` with v1.2.0 and the 1.2.0 sentence: HTML 22.4 KB gzip (as before), inline CSS 11.5 KB, settled 161.9 KB (161,905 B), Lighthouse mobile median Performance 100, A11y/BP/SEO 100, LCP 945 ms, CLS 0, desktop Performance 100; print 1 A4 page in both editions at 1440 and 375. DevKit's spread is one line taller (412 px: 1222; 1440 px: 942), so the featured spreads' placeholders are [1121, 870].
- `qa.mjs --checks=axe,overflow,links,seo,transfer,print,keyboard --only=375,1440`: 0 failures.

**DevKit 1.3.0-rc.1 as devkit-cli (2026-12-18; DESIGN_SPEC Appendix I ri-18), measured on the local build of the committed b71ab40:** no budget changed, and home is unchanged.

- Every page but `/code/` byte-identical to 29fa29c's apart from the build stamp's commit; every `/_astro/` asset identical. Home settled 194,287 B (Lighthouse mobile `total-byte-weight`, median of 3; unchanged; gate 194,400 B, budget 195 KB), Performance 100, LCP 915 ms, CLS 0; `qa.mjs transfer`: before `load` 128.8 KB, HTML 33.7 KB gzip, inline CSS 12.2 KB, tier-1 JS 9.6 KB, JS after a full scroll 82.6 KB; print 3 A4 pages in both editions.
- `/code/` with the devkit-cli package, v1.3.0-rc.1 and the CI-first summary: HTML 22.5 KB gzip (22.4 KB before), inline CSS 11.5 KB, settled 162.0 KB (161,991 B), Lighthouse mobile median Performance 100, A11y/BP/SEO 100, LCP 989 ms, CLS 0, desktop Performance 100; print 1 A4 page in both editions at 1440 and 375. DevKit's spread is one line taller (412 px: 1247; 1440 px: 971), so the featured spreads' placeholders are [1134, 884].
- `qa.mjs --checks=axe,overflow,links,seo,transfer,print,keyboard --only=375,1440`: 0 failures. A scratch probe at 320, 375, 412, 768, 1024 and 1440 px: the install command breaks only at its spaces, 'devkit-cli', '--prerelease' and 'v1.3.0-rc.1' never split (on screen or on paper), and nothing overflows.

### Hooks the checks rely on

The tools only use the contracts in [`CONTRACTS.md`](CONTRACTS.md) and the spec. If a unit renames one of these, update the tool in the same change.

| Hook | Used by |
|---|---|
| `?qa=1` makes `motion/index.ts` expose `window.__qa = { scrollTriggers(), liveRuns() }` | `toggle`, `budget`, `firefox` |
| `html` classes `js`, `fonts-ready`, `mast-compile`/`mast-skip`, `mast-done`, `motion-ready`, `motion-failed`, `lenis`; `html[data-motion]`, `html[data-edition]`; `body[data-page]` | most groups |
| `[data-toggle="motion"]` buttons (keyboard-activated: focus, then Enter) | `toggle`, `reduced` |
| `[data-reveal]`, `[data-reveal-item]`, `[data-split]` | `coarse`, `budget` |
| `[data-develop-art]` (a plate's or portrait's art, scale 1.06 to 1), `[data-parallax]` (a plate's layer) | `budget` |
| `figure.xing`, its `[data-copy]`, `[data-xing-action="cross"]` and `.xing__paste` | `reduced` |
| `caption` / `figcaption` text starting `FIG.`, `#skills table` (its caption and first row) | `print` |
| `[data-cv]` (deferred rendering, released by core/deferred.ts after load): its removal is not counted as motion | `reduced` |
| `[data-js-only]`, `[data-await-module]`, `aria-disabled` | `nojs` |
| `html.lenis`; same-page section links `a[href^="#"]` in the header or `<main>`; the footer's Back to top `footer a[href="#top"]` / `footer a[href="#main"]` | `focusview` |
| `.btn--primary` and its `.btn__label`, the skip link `a[href="#main"]` | `forced` |
| `src/data/profile.ts` (`name`, `email`); the print colophon's text in the PDF | `print` |
| `body > header` (fixed), `#site-index`, the skip link `a[href="#main"]` | `nojs`, `keyboard`, `contrast` |
| `#top .ch` (masthead characters, `--build`), `#top .mast-line`, the scan light `#top .mast-scan` (the spec's earlier name `.hero__scan` is handled too) | `nojs`, `contrast` |
| `src/data/projects.ts` (`index`, `name`, `links.repo` / `links.releases`), `src/data/case-studies/index.ts` (imported by Node's type stripping) | `print`, `seo` |
| `data-print="hide|show|only"`, `data-print-url`, `#skills table`, `#projects article[id^="project-"]`, `#projects [data-print="only"]` | `print` |
| `.on-accent`/`#contact`, `[data-copy]` with `.copy__status`, `.rule`/`.rule__beam`, `a.arrow-link`, `.btn` | `contrast` |
| `.plate`, `figure.xing` | `contrast` |
| `figure.arch[data-arch="W-n"]` (a `/work/platform/` figure) in `section#<slug>`, its `aria-describedby`, its `.arch__plate` (aria-hidden, from 1024 px) with `svg.arch__art` (the drawing: its `text` labels and its one `.p-acc`), `.arch__legend`, `figcaption.arch__cap`; the step list `ol.wp-flow`; `figure.path` (Fig. W-0) and `.wp-sec__run` (screen only) | `figures`, `print`, `contrast` |
| `#work [data-print="only"] li` (the printed Case studies list), `[data-print="keep"]` (section heads, kept with what follows) | `print` |
| `src/data/work.ts` (`workCases`: `slug`, `index`, `name`, `short`, `hold`), `src/lib/derive.ts` (`publishedCases()`, `workPageDescription()`), `src/lib/seo.ts` (`WORK_PAGE_PATH`, `WEBSITE_ID`) | `figures`, `seo`, `print` |
| Vite chunk names `motion*.js` and `*lenis*.js` under `/_astro/` | `reduced`, `notfound`, `toggle` |

### `/code/`

The public repositories' page (DESIGN_SPEC Appendix I) is in the sitemap, so every group that walks the sitemap covers it: `viewports`, `axe`, `overflow`, `links` (with `--external`, every repository link must answer), `nojs`, `keyboard`, `forced`, `reduced`, `budget` and `focusview`. Its own checks: `seo` (a CollectionPage whose name is the h1 and whose description is the meta description; an ItemList with one SoftwareSourceCode per repository of `src/data/projects.ts codeProjects`, in order, each with its `codeRepository`, an SPDX licence URL, its languages and `url` = `/code/#<slug>`, and a `targetProduct` SoftwareApplication whose `downloadUrl` is the package page exactly when the repository's package is published (`links.package`: DevKit on NuGet), with a link to that page on the page; an element `#<slug>` per repository, the anchor its GitHub homepage points to; `/code/` in the sitemap), `transfer` (its 30 KB HTML budget) and `print` (both editions at 1440 and 375: one entry per repository with its URL, at most 3 pages). `lighthouse.mjs` runs it by default with the case pages' gates.

### `/work/platform/`

The client case studies' page is in the sitemap, so every group that walks the sitemap covers it: `viewports` (full-page snapshots), `axe` (8 widths × both editions × both motion profiles), `overflow`, `links` (its anchors, `/work/mousebridge/` and `/#work`), `nojs`, `keyboard`, `forced`, `reduced`, `budget` and `focusview`. On top of that it has checks of its own: `figures` (the architecture figures, above), `seo` (its TechArticle), `transfer` (its 30 KB HTML budget), `print` (both editions at 1440 and 375, at most 6 pages, what prints and what doesn't), `contrast-sample.mjs` (the `figures` region, below) and `lighthouse.mjs` (a default page, with the case pages' gates). The figure geometry itself is proven by the build: `src/lib/figures/arch.ts` throws on any rule it breaks, and `tests/arch.test.ts` runs it over every spec.

## `scripts/contrast-sample.mjs`

```
node scripts/contrast-sample.mjs [baseUrl] [--only=320,1280] [--editions=ink,paper]
                                 [--regions=header,hero,plates,demo,contact,figures] [--percentile=1] [--shots]
```

Runs at 320, 375, 768, 1280 and 2560 in both editions, full motion (OS preference pinned to no-preference). The `figures` region runs on `/work/platform/` instead, at 1024 and 1440 (with `--only`, the given widths from 1024 up), in both editions.

**Method.** For every visible text element in the header (at the top, and scrolled so its glass sits over the first masthead line), the hero, the plates, the demo figure and the contact panel:

1. first, scroll through the whole page once, so every one-shot reveal has run and restored its final DOM (SplitText line wrappers are removed after their reveal; marking texts before that would mark nodes that are about to be replaced);
2. scroll so the text sits below the fixed header and take two screenshots: one as is, and one with only the texts being measured made `color: transparent` (other texts stay, as background). The pixels that differ are the text's ink, and the hidden screenshot's pixels under that ink, plus 1 px around it, are exactly what the text is drawn on: grain, scan light, gradients, header glass, glyphs behind the glass. Shapes that merely share the line box (a hairline under a tall display line, an outline in a plate) are not under the ink and don't count. When no ink differs at all (the text is invisible on its background), the whole line box is sampled instead (`method: "box"`);
3. composite the text's computed colour (its alpha times the ancestors' opacity) over each sampled pixel and compute the WCAG 2.x ratio;
4. fail when the element's worst background is below 4.5:1, or 3:1 for large text (≥ 24 px, or ≥ 18.66 px at weight ≥ 700). "Worst" is the 1st-percentile ratio (`--percentile`), so one anti-aliased pixel of a neighbouring edge can't fail a label, while a hairline or a glow crossing the text still does. The true minimum is recorded too.

A text that moves or is replaced between its measurement and the screenshots is measured and sampled once more; if it is still moving it is scored anyway and noted.

Text dimmed with `opacity` is reported as a note (§3.1.3 rule 6).

**The scan light** is frozen at its peak (mid-pass). The page loads with `?freeze=scan`, and the script also injects, before first paint, the state the flag stands for, so the check holds whether or not the hero implements the flag: the spec's rule `.hero__scan { animation-play-state: paused; animation-delay: -550ms }` (and on its pseudo-elements and children), and for the hero's actual scan element `#top .mast-scan`, which is only animated until `html.mast-done`, the mid-pass frame itself (`visibility: visible; animation: none; transform: translateX(0)`). `qa/contrast.json` records per run which scan element was held, or that there was none.

**The contact panel (`.on-accent`) matrix** (§3.1.2a):
- every text element at rest: folio, h2, headline, line, e-mail, column labels, clock, CopyButton label;
- CopyButton and the Résumé button (when rendered) again under hover (mouse over the control), at the fine-pointer widths 1280 and 2560;
- the copy-failure message after forcing the failure path: `navigator.clipboard.writeText` rejects with `NotAllowedError`, the button is activated from the keyboard, and the `.copy__status` text is sampled. The message must start with the `data-copy-fail-prefix`, and the e-mail must be selected;
- non-text marks at ≥ 3:1 against the panel colour (the median of a ring 3–8 px around the mark): the Rule beam's peak, ArrowLink underlines on hover, and each control's border (or its fill when borderless) at rest and on hover. The static Rule line is recorded but not asserted: §3.1.2a classes `--line` and `--rule-lit` as decorative;
- computed-style assertions, no screenshot: inside the panel `--selection-bg`/`--selection-fg` resolve to `--on-accent`/`--signal` (and that pair is ≥ 4.5:1); `--text` resolves to `--on-accent`; `--text-2` and `--text-3` to `--on-accent-2`; `--line-strong`, `--accent`, `--danger` and `--focus` to `--on-accent`; `--tint` to transparent; and `--on-accent`, `--on-accent-2` and `--signal` hold the edition's values (Ink `#0A0A0B`, `#2A1208`, `#FF5B22`; Paper `#FFFFFF`, `#FFE9DF`, `#B83C0C`).

**The architecture figures** (`figures`, DESIGN_SPEC Appendix H rw-3): every text in each `figure.arch` of `/work/platform/`, sampled by the same method after a scroll-through (so each figure's develop reveal has run): the SVG labels (box labels, sub-labels, edge labels and group labels, judged by their `fill` and their CSS font size in user units, so every one needs 4.5:1), the HTML labels on the plate (FIG. W-n and the stack label), the legend and the caption. Measured 2026-12-10: worst 4.72:1 in Ink and 5.34:1 in Paper (the care-plan service's group label).

`qa/contrast.json` lists every sample (text, colour, worst background, ratio, threshold; each run names its `page`) and mark. `qa/contrast/` holds the text-hidden screenshot of every stop with a failure (`--shots` keeps them all).

## `scripts/lighthouse.mjs`

```
node scripts/lighthouse.mjs [baseUrl] [--runs=3] [--pages=/,/work/mousebridge/,/work/platform/,/code/] [--no-desktop]
```

Per page, `--runs` mobile runs (Lighthouse defaults: Moto G Power emulation, simulated slow 4G) and one `--preset=desktop` run, with `CHROME_PATH` defaulting to the local Chrome. Medians are taken per category and per metric over the mobile runs; the asserted budgets are in the table above (the script prints them first). Every run's raw numbers are printed too (scores, LCP, CLS, TBT, bytes, `benchmarkIndex`), then the medians, so a median that passes on one noisy run shows as such. A desktop Performance of 98 or 99 passes and prints a note (`below the 100 target, within the 98 floor`). The case pages (`/work/mousebridge/` and `/work/platform/`) are held to the same thresholds (§6.11, DESIGN_SPEC Appendix H rw-4); their byte weight is reported, not asserted.

Chrome is started with `--force-prefers-no-reduced-motion`: an OS that turns animations off (common on VMs, remote desktops and CI) would otherwise make headless Chrome report `prefers-reduced-motion: reduce`, and Lighthouse would silently measure the reduced profile without the tier-2 motion bundle. Each run records whether the motion bundle was in the trace (`tier2`); the home page notes it when no run caught it, since `total-byte-weight` then excludes tier 2.

`qa/lighthouse.json` holds every run's scores and metrics, the medians, the LCP element of the median run (from the LCP breakdown insight) and the audits that didn't pass. The raw reports are in `qa/lighthouse/`.

## Reading the results

- Each tool prints one line per failure and a summary. `qa/report.json` has `failures` (all), `groups.<name>.failures`, `groups.<name>.notes` (informative, never failing), `advisories` and `groups.<name>.advisories` (measurements outside the gate, such as the 4× CPU long-task pass: printed as `advisory …`, never failing) and per-group data (axe runs, keyboard stop counts, transfer breakdowns, print audits, font timings).
- Screenshot names: `<width>-hero.png`, `<width>-foldNN.png` and `<width>-full.png` (home, Ink); `<page>-<edition>-<width>-full.png`; `overflow-<page>-<width|200pct|400pct>.png`; `reduced-<reduce|toggle>-<width>-<page>.png`; `nojs-<width>-<page>.png`; `print-<edition>.png`. PDFs: `qa/print-<edition>.pdf` (home), `qa/print-work-platform-<edition>-<width>.pdf` and `qa/print-<page>.pdf` (every other page).
- A failure names its context in brackets, for example `[axe 375 paper reduced /work/mousebridge/]`, `[overflow 400% /]`, `[forced dark 1440 /404.html]`, `[focusview 1440 /]` or `[print ink 375:]`.

## What still needs a human

The scripts cover the §9.1 checklist. These remain manual, before the first release and after visual changes:

- a screen-reader pass (NVDA + Chrome, VoiceOver + Safari): reading order, the demo's announcements, toggle names;
- the edge-crossing demo's full keyboard and touch model (§6.6.4) beyond "every control is reachable and visibly focused";
- the title view transition between home and the case study, in Chromium and Safari (and its absence under reduced motion);
- `forced-colors: active` rendering beyond the `forced` group's labels (borders, marks, focus rings, the demo), and `prefers-contrast: more` (Chromium: `page.emulateMedia({ forcedColors: 'active', contrast: 'more' })` makes a quick look easy);
- WCAG 1.4.12 text spacing with a bookmarklet, and 200% text-only zoom;
- the full-page snapshots in `qa/screenshots/` and the PDFs, looked at in both editions: in the PDFs, no section head (folio, h2, deck) alone at the foot of a page (on the home CV: the 'Case studies' heading with its one line per published case after Education, and the Skills head, legend and FIG. 03 caption on the page where the table starts), and every URL that fits its column on one line, never broken at its own hyphens (§6.12; `qa.mjs print` checks the page count, the colophon and overprinting, not these).

## Troubleshooting

- **"No site at …":** build and start the preview first, or pass the right base URL.
- **`[fonts webkit] cannot launch`:** run `npx playwright-core install webkit firefox` once.
- **Port 4321 busy during verify:** another preview is running (on Windows `astro preview` often listens on `::1` only, which verify checks too); stop it (`npx astro preview stop`) or pass `--port=`. Verify never kills a server it didn't start.
- **Testing a preview you started yourself:** `astro preview` moves to the next free port when the one asked for is busy; use the URL it prints, not the one you asked for.
- **Lighthouse can't start:** check `CHROME_PATH` and network access for the first `npx` download.
- **Flaky Lighthouse scores:** the gate uses medians of 3; close heavy apps and re-run. Don't lower a budget to pass.
- **Console failures only in WebKit or Firefox:** they still count; engines log different things, so read the message and fix the cause. In the `firefox` group: *"This site appears to use a scroll-linked positioning effect"* means script moved something inside a scroll event (write it in the GSAP ticker instead, as generic/parallax.ts, experience.motion.ts and the hero scrub do: a ScrollTrigger with `scrub` renders its animation inside the scroll event whenever Lenis isn't driving it yet); *"Scroll anchoring was disabled … too many consecutive adjustments"* means an element moving under an animation was the scroll anchor (kit.hold takes its targets out of anchoring while they hold or play).
- **`reduced` demo paste fails:** the demo's reduced-motion static frame must still paste after Copy and Cross to Mac (owned by the edge-crossing demo, src/scripts/modules/edge-crossing.ts).
- **External link `unknown` notes:** a host that kept timing out, a 429 or LinkedIn's 999; check it by hand if it persists across runs. A 404 or 410 always fails.
