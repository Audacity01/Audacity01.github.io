# audacity01.github.io

Portfolio of Vaibhav Joshi (@Audacity01), senior software engineer: backend systems on .NET, Azure, SQL Server and Python, now building AI applications. It will be published at <https://audacity01.github.io/>.

The design is **SPECIMEN: Compile / Decompile**: the site is set like a foundry type specimen, and its one signature effect is type that measures itself. The name compiles from hairline proof letters into heavy, expanded ones using build-time font metrics, and decompiles again on scroll. The flagship project, MouseBridge, is shown as a playable true-scale diagram of two real displays, and has its own case-study page. `/code/` lists the public repositories (a full-stack app, a .NET command-line tool, a hardened ASP.NET Core blog, a .NET library, LeetCode practice and Python utilities), each with what its CI enforces, its release and its licence.

| Document | What it covers |
|---|---|
| [`docs/DESIGN_SPEC.md`](docs/DESIGN_SPEC.md) | The full design and technical specification. It is the single source of truth: when this README and the spec disagree, the spec wins. |
| [`docs/CONTRACTS.md`](docs/CONTRACTS.md) | The Foundation contract: data model, components, runtime APIs, data attributes and events that section code is written against, including the changes made at integration. |
| [`docs/QA.md`](docs/QA.md) | The QA tools (`qa.mjs`, `contrast-sample.mjs`, `lighthouse.mjs`, `verify.mjs`), what each check does, the budgets and how to read the results. |
| [`docs/DEPLOY.md`](docs/DEPLOY.md) | One-time repository setup, the release procedure, `deploy.sh`, Pages configuration, rollback and the parked CI workflow. |

## Stack

| | |
|---|---|
| Framework | Astro 7 (static output, no UI framework), TypeScript 6 strict |
| Styling | Plain CSS with design tokens (`src/styles/tokens.css`); no Tailwind. Component styles are global and BEM-prefixed. The critical CSS (tokens, base, header, hero, shared controls) is inlined into each page; on the home page the styles of the sections below the hero come from one deferred stylesheet, `src/styles/deferred/home.css`, linked after the hero, so the first paint never waits for a CSS request. |
| Type | Mona Sans (wdth 75–125, wght 200–800) and JetBrains Mono, subset at build time and served through the Astro Fonts API, with metric-matched local fallbacks |
| Motion | GSAP 3.15 (core, ScrollTrigger, SplitText) and Lenis 1.3, loaded after `load` + idle and only under full motion |
| Hosting | GitHub Pages user site (root path), published from the `gh-pages` branch |

No WebGL, no analytics, no cookies, no backend, no external requests at runtime.

## Getting started

Requires Node 24 (see `.nvmrc`).

```bash
npm ci
npm run dev                                   # regenerates fonts and metrics, then starts astro dev
npx playwright-core install webkit firefox    # once, before the first QA run or verify
```

The QA tools drive the installed Google Chrome (`C:/Program Files/Google/Chrome/Application/chrome.exe` on Windows; set `CHROME_PATH` for another one). On Windows, run the commands in Git Bash, and prefix commands whose arguments start with `/` with `MSYS_NO_PATHCONV=1`, except the deploy: `deploy.sh` needs no such setting and clears it itself (with it set, an earlier version would have published an empty site).

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server. Runs `npm run fonts` first (`predev`). Placeholder timeline entries are visible in dev. |
| `npm run build` | `fonts` and `content:check` (`prebuild`), then `astro check` and `astro build` into `dist/`. |
| `npm run preview` | Serves `dist/` on <http://localhost:4321/> (`npx astro preview --background` keeps the shell; `npx astro preview stop` stops it). |
| `npm run fonts` | Subsets both fonts (every letter the content uses, in both cases), measures every fitted string, and writes `src/assets/fonts/*`, `src/data/generated/type-metrics.json` and `src/styles/generated/fallback-faces.css`. Deterministic: it only writes when something changed. Fails on arrow characters in sources (use `<Icon>`) or on font budget overruns. |
| `npm run content:check` | Lists draft copy, placeholders, unreviewed case studies and the owner-only case-study fields still unset (`motivation`, `challenges`) for the owner; fails on broken content rules (dates, slugs, deck tokens, release order, unknown tools, owner-only fields not `verbatim`, a figure caption that repeats the one-liner, the meta strip's five-tool limit, a client case study without its depth section or a page description that names a held case, figure-spec basics) and on any finding of the private term check (`scripts/lib/term-guard.mjs`). Lists held cases and held projects too. |
| `npm test` | Unit tests (`node --test`, `tests/**/*.test.ts`). |
| `npm run check` | `astro check` (types and templates). |
| `npm run qa -- [baseUrl]` | The browser QA matrix against a running server: console, axe, overflow, links, SEO, 404, reduced motion, Motion toggle, coarse pointer, ScrollTrigger and long-task budget, no-JS, keyboard path, fonts in three engines, transfer budgets and print. Narrow it with `--only=375,1440`, `--checks=` or `--skip=`. See [`docs/QA.md`](docs/QA.md). |
| `npm run qa:contrast -- [baseUrl]` | Pixel contrast sampling of every text in the header, hero, plates, demo and contact panel, in both editions. |
| `npm run lighthouse -- [baseUrl]` | Lighthouse: 3 mobile runs and 1 desktop run per page, medians asserted against the §8 budgets. |
| `npm run verify` | The release gate on a clean tree: the content gate (every case study `reviewed: true`, no draft copy in it), then build, tests, QA, contrast and Lighthouse. Writes `qa/verify.json`, the stamp `deploy` checks. `--allow-unreviewed` runs on past the content gate; the stamp then says `passed: false`, plus `passedExceptReview: true` and the unreviewed items when every other step passed. `deploy` accepts that stamp only with `ALLOW_UNREVIEWED=1`. |
| `npm run deploy` | `node scripts/deploy.mjs`: runs `scripts/deploy.sh` in Bash from any shell (on Windows always Git for Windows' `bash.exe`, never WSL's), passing `-- --dry-run` and the exit code through. Publishes `dist/` to `gh-pages`, but only with a passing verify stamp for the current commit and `dist/`, and only if the staged tree is exactly `dist/` plus `.nojekyll`. See [`docs/DEPLOY.md`](docs/DEPLOY.md). |
| `npm run publish:check` | `scripts/lib/publish-guard.mjs`: fails when anything a push would publish holds an e-mail address other than the contact address (and GitHub noreply addresses): every commit's author and committer, every commit message, every version of every file in the history, and `git config user.email` for the next commit. It also fails on any commit message that credits an AI assistant (a `Co-Authored-By` line for Claude or Anthropic, or the "Generated with Claude Code" footer), so only the owner is listed as a contributor. `deploy.sh` runs it on `HEAD` and `dist/`; `scripts/hooks/pre-push` runs it on every push once enabled (`git config core.hooksPath scripts/hooks`). See [`docs/DEPLOY.md`](docs/DEPLOY.md), "The commit identity". |
| `npm run terms:check` | `scripts/lib/term-guard.mjs --history`: checks the working tree, `HEAD`, every commit message and every version of every file for the terms on the owner's private list (a file **outside** this repository, named by `TERM_DENYLIST`), and for reference tags from private working notes. It prints only `file:line` and a masked hint (two characters and a length), never a term. Without `TERM_DENYLIST` it warns and runs the built-in checks only. `content:check` (every build), the pre-push hook and `deploy.sh` run it too. See [`docs/DEPLOY.md`](docs/DEPLOY.md), "Private terms". |
| `npm run og` / `npm run icons` | Regenerate the Open Graph image and the favicon/app-icon set into `public/` (commit the files). |

`qa/` (reports, screenshots, PDFs) and `dist/` are gitignored.

## Project structure

```
src/
  data/          all content and interface strings (see "Editing content")
    generated/   type-metrics.json, written by npm run fonts (never hand-edit)
  lib/           derive.ts (pure helpers over the data), metrics.ts, seo.ts, build-info.ts, images.ts,
                 crossing.ts (demo physics), plates/ (generative project plates and their motifs),
                 figures/arch.ts (the architecture figures of /work/platform/: layout, routing, asserts)
  styles/        tokens.css, base.css, motion.css, print.css, generated/fallback-faces.css,
                 deferred/home.css (+ home-record.css): the home page's below-the-fold styles
  layouts/       BaseLayout.astro: head, skip link, header, <main>, footer, live region, runtime
  components/
    ui/          shared primitives: Button, ArrowLink, Chip, Icon, CropMarks, FittedLine, LockedTitle,
                 SectionShell, Rule, EditionToggle, MotionToggle, CopyButton, LiveRegion, SkipLink, Clock
    seo/         Head, JsonLd, HeadScript (the inline head script)
    layout/      Header, Logotype, MobileIndex, Footer, SwatchBar
    sections/    Hero, About, Experience, Skills, Projects, Contact, in page order (nav order, src/data/site.ts)
    hero/ about/ skills/ projects/ demo/ experience/ contact/ case/ work/   section and page parts
                 (a component that renders only below the hero keeps its styles in a kebab-case .css file beside
                 it, imported by styles/deferred/home.css; every other component has a <style is:global> block)
  scripts/       main.ts (tier 1), core/* (profile, toggles, anchors, module loader, clipboard, scroll, ...),
                 modules/* (interaction code, one lazy chunk per [data-module]; header, mobile-index and hero
                 are bundled into the tier-1 chunk),
                 motion/* (tier 2: GSAP runtime, shared reveal observer, generic hooks, per-section motion)
  pages/         index.astro, 404.astro, code.astro (/code/: the public repositories, from projects.ts codeProjects),
                 work/[slug].astro (one case study per project that has one),
                 work/platform.astro (the client case studies in depth, from src/data/work-page.ts; its parts
                 are in components/work/: WorkHeader and ArchFigure)
  assets/        fonts/ (generated subsets); put a portrait and project cover images here
scripts/         build-fonts, check-content, qa, contrast-sample, lighthouse, verify, deploy, pages-config, og, icons;
                 lib/ publish-guard (e-mail addresses) and term-guard (private terms) for push and deploy
tests/           unit tests for derive.ts, the demo physics, the JSON-LD (seo.ts), the architecture figures
                 (figures/arch.ts) and the two guards
public/          .nojekyll, robots.txt, site.webmanifest, grain.png, favicons, app icons, og.png
deploy/          github-pages.yml, a parked deploy workflow (see docs/DEPLOY.md)
.github/         workflows/ci.yml: verification on every push and pull request to main (never deploys)
docs/            DESIGN_SPEC.md, CONTRACTS.md, QA.md, DEPLOY.md
```

Components never hard-code copy, links, facts or dates. Owner facts live in the domain modules, and every interface string (labels, captions, headings, help text, announcements, `aria-label`s) lives in `src/data/copy.ts`. Client scripts never import `copy.ts`: components hand them their strings through `data-*` attributes or a JSON island.

## Editing content

| I want to... | Edit |
|---|---|
| Change name, role, tagline, e-mail, location, lead, About text, spec-sheet facts (`specFacts`), current focus (`focus`), contact lines, the hero meta strip's stack (`stripStack`: at most five tool ids, shown by each tool's `short` label; the lead must name each of them) or the JSON-LD concepts (`knowsAbout`) | `src/data/profile.ts` (the e-mail link in `site.ts` follows `profile.email`). After changing the name or e-mail, run `npm run fonts`; after the name or role, also `npm run og` and `npm run icons`. |
| Change nav labels, section folios and decks | `src/data/site.ts`, then `npm run fonts` (section titles are measured). In the projects deck, keep `{count}`. |
| Change social links | `socials` in `src/data/site.ts` |
| Reword any button, caption, heading, help text, announcement or 404 text | `src/data/copy.ts` (one namespace per section) |
| Add or edit projects, stack, links, cover images | `src/data/projects.ts` (side projects only, §04; `heldProjects` holds the ones not shown, empty today) |
| Add or edit a repository on `/code/`, or the page's title, lead and meta description | `codeProjects` and `codePage` in `src/data/projects.ts` (see "Adding a repository to /code/" below); the page's headings and Back link are `copy.codePage` |
| Edit the client-work case studies (titles, summaries, chips, `uses`, the platform's shape in `signalPath`) | `src/data/work.ts`. On the home page they are the Case studies block at the end of §02 Experience (`#work`; its heading, kicker and intro are `copy.experience.work`); the first two published cases' `cover` lines are the hero's first two cover lines, and each published case's `uses` puts its number (02.1…) in the Skills table and a button in Trace. A case with `hold` (a neutral note for me) renders nowhere; delete the field to publish it. Their in-depth page, `/work/platform/`, reads `src/data/work-page.ts` (`reviewed: false` and its draft decision records keep `npm run verify` failing until I check every line). Never add the client's name, internal names, volumes or month-level dates. |
| Change a figure on `/work/platform/` (Fig. W-1 to W-3: boxes, edges, labels, ownership marks, the one accent) | `figure.spec` of the case study in `src/data/work-page.ts`: boxes sit on a 4 × 3 cell grid (`col`, `row`), edges name their two boxes by id. Labels are upper case with no digits (versions go in `stackLabel`); a box label holds at most 16 characters (sub-label 18), an edge label 12. Mark a box `own: 'mine'` only where the facts say I built, designed or own it (the legend reads 'Designed, built or owned by me'); `own: 'contributed'` is the hollow mark (a band takes either too). Decision records are numbered across the page, `ADR-01` onwards, as on the MouseBridge case study. A case whose work has two parts sets `around` (`first`, `heading`, `built`, `result`): "What I built" and "Result" then list each part under its own heading. The build draws the figure (`src/lib/figures/arch.ts`) and fails with a message naming the box or edge when something doesn't fit: an edge with no clear route, a label with no clear place, an overlap. Move a box to fix it. The caption and the "Step by step" list (`figure.caption`, `figure.flow`) must still describe what is drawn, and make sense without the drawing (phones, print and screen readers never see it): never 'left', 'right', 'signal box' or 'signal line'. |
| Approve a project's derived wording | `pendingApproval` on the project in `src/data/projects.ts` lists the fields derived from its public repository or my own lines (`name`, `what`, `summary`, `stack`, `highlights`); the build lists each with its text. Delete an entry once the wording is approved (or rewrite the field first). |
| Restore a project that is held back | A project in `heldProjects` (`src/data/projects.ts`) is not rendered anywhere; its `linkWithheld` note (never shown) is listed by the build. Put the URL back in `links.repo`, delete `linkWithheld`, give it an index and move it into `projects`. Before restoring a link, check that repository's commits (`TERM_DENYLIST=<file> npm run terms:repos`; [`docs/DEPLOY.md`](docs/DEPLOY.md), "Linked repositories"). The public repositories are on `/code/` (`codeProjects`); §04 shows one of them, DevKit, as a brief (the same entry, `{ ...devkit, index: '04.2', tier: 'brief' }`), then links the page with one line, `moreOnGitHub`. Another brief on home costs about 1 KB of the settled transfer, which has about 0.1 KB left under its gate: measure it on a clean, committed build first (DESIGN_SPEC Appendix I). |
| Edit skills, layers or what is "daily" and "exploring" | `src/data/skills.ts` (daily tools first: their order is the About spec sheet's Daily stack row; `short` is the meta-strip label; `jsonLdLabel` spells out an abbreviation in the JSON-LD). A language that is not daily shows only while a published case study or project uses it or one of its tools: JavaScript and React come back only with a published project that uses them. |
| Edit the "Now" ledger (WORK, FOCUS, BUILDING rows) | `now.rows` and `historyFallback` in `src/data/experience.ts`; row labels in `copy.experience.nowRows`. An in-page link's arrow (up or down) is derived from the section order. |
| Add or edit jobs and education | `timeline` in `src/data/experience.ts` (filled from the résumé and my cleared work facts) |
| Edit the MouseBridge case study or add another | `src/data/case-studies/*.ts`, plus `caseStudy: '<slug>'` on the project |
| Confirm my role on a case study | `role` in `src/data/case-studies/<slug>.ts` (MouseBridge: "Sole developer", derived from its README): rewrite it if needed and set its status to `'verbatim'`. The Role row in the case-study header stays hidden while the status is `'draft'`. |
| Say why I built a project and what was hard | `motivation` and `challenges` in `src/data/case-studies/<slug>.ts`: lists of `{ text, status: 'verbatim' }` paragraphs in my own words. They appear in the case study's Overview, after its paragraphs and before the spec table; unset, nothing shows. |
| Reword the case-study figure caption | `figCaption` in `src/data/case-studies/<slug>.ts` (Fig. CS-1: describe what the plate draws, not the one-liner) |
| Ship a new MouseBridge release | Add it at the **top** of `releases` in `src/data/case-studies/mousebridge.ts`. The home page's "Latest release" fact and the JSON-LD version follow automatically. |
| Change the physical displays in the demo | `src/data/displays.ts` (every millimetre label is derived from it) |

Every `Copy` value has a status: `verbatim` (the owner's words), `derived` (rephrased from owner facts) or `draft` (placeholder copy the owner must approve). The build lists every draft item, every placeholder, every unreviewed case study and every unset `motivation` / `challenges` as warnings. `npm run verify` goes further for case studies and `src/data/work-page.ts`: it fails while any of them has `reviewed: false` or contains a draft.

Two more rules fail `content:check` (and so the build):

- A tool from `skills.ts` named in a project's `what`, `summary` or `highlights` (or a client case study's `title` or `summary`) must be in its `uses`, which drives the Skills cross-references and Trace (".NET" inside "ASP.NET Core" counts once; "Git" never matches "GitHub").
- A hyphenated compound in visible copy ("Wi-Fi", "cross-platform") carries a word joiner after each hyphen, so it never breaks across lines: write `'Wi-\u2060Fi'` in the source (Mona Sans has no non-breaking hyphen). Exempt: `site.title`, `site.description`, `site.ogImageAlt` and `profile.name` / `role` / `handle` (they feed the page title, meta tags, JSON-LD and the OG image), URLs, slugs and ids. In text that prints, the build turns each such compound into the plain compound in a no-wrap span (scripts/lib/compounds.mjs), so the printed CV's PDF reads "Wi-Fi" with no hidden character.

### Adding the résumé

1. Put the PDF in `public/` with a lowercase-kebab name, for example `public/vaibhav-joshi-resume.pdf`.
2. Set `resumeUrl: '/vaibhav-joshi-resume.pdf'` in `src/data/profile.ts`. On the next build the Résumé links appear in the header, the hero deck and Contact (and in the WORK row of Experience's Now ledger).

### Editing experience and education

The `timeline` in `src/data/experience.ts` holds the résumé: two jobs and the degree.

1. Each entry has `kind` (`'work'` or `'education'`), `role`, `org`, optional `orgUrl` (only a verified official address), `location`, `summary` (first person), `highlights` (at most ten full sentences, strongest first; `content:check` fails on an eleventh), `tools` (tool ids from `skills.ts`; on screen only, the printed Skills table is the inventory on paper) and an optional `print` trim for the 3-page printed CV (`{ summary: false }`, `{ highlights: n }`), and `start`/`end` as `'YYYY-MM'` (`end` may be `'present'`).
2. A not-yet-real entry can carry `placeholder: true`: it never renders in production builds, and `content:check` fails if a non-placeholder entry still contains placeholder text. To preview placeholders in a production build, build with `PUBLIC_SHOW_PLACEHOLDERS=1`.
3. The timeline, its rail and the computed durations render automatically. The Now ledger's WORK row links the work history on LinkedIn only while the timeline has no real entry.

### Adding a portrait photo

1. Put the image in `src/assets/` with a lowercase-kebab name (for example `src/assets/portrait.jpg`), at least 640 px wide and roughly 4:5.
2. Set `photo: { src: 'portrait.jpg', alt: '…' }` in `src/data/profile.ts`. The About plate switches from the monogram to the photo; Astro generates the responsive formats.

### Adding a repository to /code/

1. Add an entry to `codeProjects` in `src/data/projects.ts`, in page order: the featured ones (`tier: 'spread'`, with `summary` and two or three `highlights`) first, then the rows (`tier: 'brief'`). `slug` is the repository's name (its anchor, `/code/#<slug>`, is the repository's GitHub homepage), `index` the next two-digit number, `links.repo` `https://github.com/Audacity01/<slug>`, and `cover.motif` as for a project.
2. The quality line comes from `checks` (what CI enforces: `'CI'`, `'tests'`), an optional `note`, `version` (the latest release tag; leave it out while there is no release), `registry` and `license`; `languages` feeds the JSON-LD. Once a release is on a package registry (only NuGet today; DevKit since v1.1.0), set `links.package` (the package page, `https://www.nuget.org/packages/<id>`), `registry: 'NuGet'` and `install` (the command, e.g. `dotnet tool install -g <id>`) together: a featured card then shows the command and a NuGet link, the quality line names NuGet, and the JSON-LD gains the package as `downloadUrl`. Never before the registry lists it. State only what the repository shows, never a count (tests drift), and only public repositories: `content:check` fails on a held link, a link that isn't the slug's repository, a bad release tag, a tool the copy names that `uses` lacks, or a package that is incomplete, isn't a nuget.org package page, has no release, or whose `install` doesn't name its id.
3. List the fields you derived in `pendingApproval` for the owner.

### Adding a project

1. Add an entry to `projects` in `src/data/projects.ts`, in page order: `slug` (lowercase-kebab), `index` (`'04.5'`), `name`, `what`, `stack` (display labels), `uses` (tool ids from `skills.ts`, which drive the Skills cross-references and Trace), `links` (`repo` and/or `releases`), `tier` (`'spread'` or `'brief'`; there is one `'feature'`) and `cover.motif` (`seam`, `bids`, `ledger`, `pipe`, `pegboard`, `flow` or `tree`).
2. Optional cover image: put it under `src/assets/projects/` and set `cover.image: 'projects/<file>.webp'` and `cover.imageAlt`.
3. Optional case study: add `src/data/case-studies/<slug>.ts` (same shape as `mousebridge.ts`), register it in `case-studies/index.ts` and set `caseStudy: '<slug>'` on the project. `/work/<slug>/` is built automatically.

### Before the first release (owner checklist)

1. Approve or replace every `draft` item in the build warning list (the client-work decision records in `src/data/work-page.ts` among them).
2. Check the experience timeline and the About spec sheet against the résumé, add the résumé PDF (above), and a photo if wanted.
3. In `src/data/case-studies/mousebridge.ts`: confirm or rewrite `role`, add `motivation` and `challenges` in your own words if you want them, check every other line, then set `reviewed: true` (`npm run verify` fails until then).
4. Commit, run `npm run verify`, then deploy (below).

## Motion: the declarative API

Motion is progressive. Without JavaScript, with reduced motion (the OS setting or the site's Motion toggle) or on low-capability devices, every element is shown in its final state; CSS never pre-hides content. The runtime only animates elements that start below the fold. Add these attributes to markup instead of writing per-element animation code:

| Attribute | Effect |
|---|---|
| `data-reveal="lift"` | Fade and lift (12 px, 500 ms) when the element enters |
| `data-reveal="develop"` | Clip-path "develop" (1000 ms); an inner `[data-develop-art]` settles from scale 1.06 |
| `data-reveal-group` + `data-reveal-item` | Items lift with a 60 ms stagger (capped at 500 ms) |
| `data-split="lines"` | Masked line rise. Never on elements that contain links; at most 4 per page. |
| `data-parallax="0.04"` | Scrubbed parallax (±4%) on inner art: fine pointer, at least 1024 px, capability not low. The parent is the trigger and must clip the art. |
| `data-locked-title` | Section h2 unsqueeze and rise (rendered by `LockedTitle`) |
| `data-rule` | Beam rule (rendered by `Rule`) |
| `data-motion-section="<name>"` | Loads `src/scripts/motion/sections/<name>.motion.ts` for section-specific motion |
| `data-module="<name>"` + `data-module-load="eager\|visible\|interaction"` | Loads `src/scripts/modules/<name>.ts` (interaction code, independent of motion) |

One-shot reveals share one IntersectionObserver. ScrollTrigger is reserved for scrubbed effects, with a budget of 8 per page. The rules for section motion files (including never calling a `kit.safe` wrapper synchronously) are in [`docs/CONTRACTS.md`](docs/CONTRACTS.md) §5.

## Accessibility

WCAG 2.2 AA is an acceptance criterion: skip link, one `h1` per page, labelled landmarks and sections, visible focus everywhere, 44 px primary targets, no information by colour alone, a single throttled live region, keyboard scrolling that always works (even during smooth wheel scrolling), `prefers-reduced-motion`, `prefers-contrast: more`, `prefers-reduced-transparency`, `forced-colors`, and a print stylesheet that prints the home page as a 3-page A4 CV. External links open in the same tab and carry a screen-reader destination suffix. Ink (dark) is the default edition; Paper (light) is a persisted opt-in.

## Deployment

The source lives on `main`; the built site is published to the `gh-pages` branch, which GitHub Pages serves from its root. There is no CI deploy: the gate runs locally. `.github/workflows/ci.yml` only verifies: on every push and pull request to `main` it runs `npm ci`, the content rules (without the private term list), the unit tests and `npm run build`, and fails if the build changed a tracked file; it uploads and deploys nothing.

```bash
git status --porcelain     # must print nothing: commit first
npm run publish:check      # must pass: no address but the contact one in what the push publishes
git push origin main       # the footer's build stamp links to this commit
npm run verify             # must pass; writes qa/verify.json for this commit and this dist/
bash scripts/deploy.sh     # publishes dist/, configures Pages, waits for the build, runs live checks
```

This repository commits as the GitHub noreply address (`git config user.email`); `publish:check` refuses any other address, and any commit message that credits an AI assistant (no `Co-Authored-By` line for Claude or Anthropic, no "Generated with Claude Code" footer: only the owner is a contributor), and the opt-in pre-push hook runs it on every push. [`docs/DEPLOY.md`](docs/DEPLOY.md), "The commit identity" and "Linked repositories", has the rules, including the check on the commits of the other public repositories the site or the GitHub profile exposes.

`npm run deploy` does the same from PowerShell or cmd too. Neither needs `MSYS_NO_PATHCONV=1`: the script clears it if your shell sets it. `deploy.sh` refuses a dirty tree, an e-mail address that must not be published (`publish:check` on `HEAD` and `dist/`, plus the identity of its own gh-pages commit), an unpushed `HEAD`, or a verify stamp that doesn't match the current commit and `dist/` (a stamp that passed everything but the content review only with `ALLOW_UNREVIEWED=1`, which lists the unreviewed items in a loud warning), and it pushes nothing unless the staged `gh-pages` tree is exactly `dist/` plus `.nojekyll`. The one-time repository setup, every gate and option, rollback and the optional CI workflow are in [`docs/DEPLOY.md`](docs/DEPLOY.md).

GitHub Pages notes: `public/.nojekyll` keeps Jekyll from dropping `_astro/`; paths are case-sensitive (keep file names lowercase-kebab); internal links end in `/` (`trailingSlash: 'always'`); `404.html` is served for any missing path, so its links are root-absolute.
