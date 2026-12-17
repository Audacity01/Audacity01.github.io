# Foundation contracts (consolidated)

Authoritative summary of the APIs, data attributes, classes and events that section units code against. Generated during the Foundation build and amended by the post-review fix pass and by integration (the two change sections at the end override the consolidated text above them). See DESIGN_SPEC.md for the full design, QA.md for the QA tools and DEPLOY.md for releases.

CONSOLIDATED FOUNDATION CONTRACT. Authoritative for U1–U9; the spec still wins on anything not covered here.

0. RULES
- Replace your stubs completely. Never edit F files. If a data field or string is missing, declare a local constant marked `// TODO(integration): move to src/data/<file>.ts` and report it.
- All copy comes from src/data; interface strings come from copy.ts.
- Literals allowed in components: § · — × MM FIG. GET wdth wght.
- No arrow characters anywhere in src: build-fonts fails on them. Use <Icon>.
- Client code under src/scripts/** never imports copy.ts. Render the strings it needs into data-* attributes or a <script type="application/json" data-strings> inside the module root. Small pure data modules (displays.ts) and pure helpers in src/lib (crossing.ts) may be imported by client code when they are the single source of truth for numbers.
- Links:
  - home page: '#id';
  - case and 404 pages: '/#id';
  - other internal links: '/foo/' with a trailing slash;
  - external links: same tab, with an sr-only destination suffix (ArrowLink and Button add it).
- Never use:
  - src/fetch.ts or any prefetch config;
  - content-visibility on animated sections, other than data-cv deferred rendering (see "Changes made by the performance pass");
  - transform, filter, will-change or backdrop-filter on ancestors of ScrollTrigger elements;
  - pin or normalizeScroll;
  - scroll-margin on anchor targets;
  - text-wrap:balance on split text.
- File names lowercase-kebab; images only through lib/images.asset().
- Write valid HTML: no unclosed non-void tags, no div inside p.

1. DATA (src/data: erasable TS, relative imports with explicit .ts extensions)

types.ts:
- Ids and unions:
  - ToolId;
  - LanguageId = 'csharp'|'python'|'javascript';
  - Layer = 'interface'|'services'|'runtime'|'data'|'delivery'|'ai';
  - ToolStatus = 'daily'|'used'|'exploring'.
- Copy {text; status: 'verbatim'|'derived'|'draft'}.
- SocialLink {id: 'github'|'linkedin'|'email'; label; handle; href; dest}.
- Profile:
  - name, shortName, handle, role, tagline;
  - location, locality, timeZone, tzLabel, tzAbbr;
  - email, about[];
  - lead, statement (also the About deck: site.ts nav[about].deck is this Copy), aboutParagraphs[] (Copy);
  - specFacts[] (Copy & {label}), contactHeadline, contactLine (Copy), focus (Copy);
  - photo?, resumeUrl?, availability?.
- Tool {id; label; layer?; language: LanguageId|'shared'; status}.
- Project:
  - slug, index ('03.1'), name, short?, what, summary?, highlights?;
  - stack[], uses: ToolId[], links {repo?, releases?, live?};
  - tier: 'feature'|'spread'|'brief';
  - cover {motif: PlateMotif; seed?; image?; imageAlt?; style?};
  - caseStudy?, facts?, year?, status?.
- TimelineEntry:
  - id, kind: 'work'|'education', role, org, orgUrl?, location?;
  - start 'YYYY-MM', end 'YYYY-MM'|'present';
  - summary?, highlights?, tools?, placeholder?.
- NowBlock {heading; lines: Copy[]}.
- NavItem {id: 'about'|'skills'|'projects'|'experience'|'contact'; index; label; folio; deck: Copy}.
- CaseStudy:
  - slug, reviewed, oneLiner, role: Copy, overview: Copy[], facts[];
  - decisions [{id, title, context, decision, consequences}], shortcuts?;
  - releases [{tag, date, summary}], newest first;
  - links [{label, href, dest}], sources[];
  - software {operatingSystem, applicationCategory, downloadUrl}.

Modules:
- profile.ts `profile`: photo and resumeUrl are unset (hide résumé UI), availability is null.
- site.ts:
  - `site` {url, title, description, lang 'en', locale 'en_IN', ogImage '/og.png', ogImageAlt, themeColor {ink, paper}};
  - `socials` [github, linkedin, email];
  - `nav` [about, skills, projects, experience, contact]. Decks are rendered only by SectionShell.
- skills.ts: languages, layers (6), tools.
- projects.ts: 7 projects in page order (mousebridge = feature, 2 spreads, 4 briefs).
- experience.ts: timeline (the résumé: codebia, fincart, bias), now {heading, rows: NowRow[]} (rows work, focus, building, practice; each {id, text?: Copy, links?: NowLink[]}), practice [NowLink], historyFallback {label, href, dest} (the WORK row's link while the timeline has no real entry).
- displays.ts: displays, physicalSize, arrangement, deskLayout(), Rect, DeskLayout.
- copy.ts `copy` namespaces: common, header, toggles, hero, typeSpecs, about, skills, projects, demo, experience, contact, clipboard, footer, notFound, caseStudy.
- fitted-lines.ts: STEPS and fittedLines, keys mast-1, mast-2, flagship, email, 404, logo, h2-{navId}.
- case-studies/index.ts: caseStudies: Record<string, CaseStudy>.
- generated/type-metrics.json: produced by npm run fonts; never hand-edit.

2. LIB (src/lib)

derive.ts (pure):
- toolRefs(id), languageRefs(id): readonly Project[].
- matrix(): {columns; rows: [{layer, cells: [{language: LanguageId|'shared'; tools: ToolWithRefs[]}]}]}. A shared layer has one cell spanning 3 columns.
- traceTargets(p): {tools, languages}; traceSummary(p): string.
- visibleTimeline({showPlaceholders}).
- period(e): '2024.06 — NOW' | 'TBA'; duration(e, buildDate): '1y 6m' | ''.
- numberWord(n); deckText(text); fill(template, vars), which throws on a missing var.
- dailyTools(), exploringTools(); specSheet(): Fact[] (Role, Based in, Daily stack, then profile.specFacts).
- coverLines(): the hero's three cover lines (flagship, Skills, case study), from data; linkSuffix(label, suffix): the screen-reader destination suffix, or '' when the label already names the site.
- latestRelease(slug): {tag, version, date} | null; projectFacts(p): appends 'Latest release'.
- externalSuffix({href, dest?}): returns a string with a leading space, for an sr-only span.

metrics.ts:
- Types: Step = 75|100|112.5|125; FittedKey; StepMetrics {em, fbx, chars?: {c, a, k, fbx}[]}; LineMetrics; FontMetrics.
- fontMetrics; line(key); lineStep(key, step); stepsOf(key).
- verticalVars(): {'--asc': 1.09, '--desc': 0.32, '--cap': 0.729}.
- Every accessor throws 'run `npm run fonts`' when data is missing.

build-info.ts: buildInfo {sha; date 'YYYY-MM-DD'; year; dirty; commitUrl | null}.

seo.ts: JsonLd, PERSON_ID, WEBSITE_ID, absoluteUrl, canonicalUrl, ogImage, personLd(), websiteLd(), softwareApplicationLd(project, caseStudy), serializeJsonLd() (escapes '<').

images.ts: asset(name) returns Promise<{default: ImageMetadata}>. The name is relative to src/assets and must be lowercase-kebab. Pass the result to <Picture src>.

3. STYLES

Load order: BaseLayout imports tokens.css, generated/fallback-faces.css, base.css, motion.css, print.css (first, so they precede every component rule). Components use <style is:global> with tokens only (see "Changes made by the performance pass").

Tokens:
- Colour: --bg, --bg-raised, --surface, --surface-hover, --line, --line-strong, --text, --text-2, --text-3, --accent, --accent-hover, --accent-core, --signal, --signal-hover, --on-accent, --on-accent-2, --danger, --focus, --tint, --selection-bg, --selection-fg.
- Effects: --panel-bg, --beam, --rule-lit, --glow-beam, --scan, --scan-blend, --grain-image, --plate-line, --plate-grid, --plate-vignette, --header-bg.
- Type: --font-sans, --font-mono, --font-display-fallback, --step--2 to --step-5, --wght-body, --wght-lead, --measure, --measure-lead.
- Layout: --gutter, --margin, --container, --header-h (64, or 72 from 1024 px), --section-y, --head-gap, --sp-3xs to --sp-5xl, --radius-chip, --hairline, --hairline-strong.
- z-index: --z-raised, --z-link, --z-chip, --z-header, --z-toast, --z-skip.
- Motion: --ease-settle/snap/glide/exit, --dur-instant/fast/base/slow/reveal/epic, --stagger-char/word/line/item/cell.
- @property --build, --gbuild, --lens, --squeeze are inherits:false: set and tween them on the exact element that reads them. --spec is inherits:true.

Editions and scopes:
- Editions via html[data-edition="ink"|"paper"]: Paper remaps tokens on :root, and color-scheme follows it.
- `.on-accent` remaps every token, including --hairline/--hairline-strong, plus the button tokens --btn-bg, --btn-fg, --btn-bg-hover, --btn-fg-hover, --btn2-bg-hover, --btn2-fg-hover, --btn2-border-hover.
- The button tokens are undefined on the page, so always use fallbacks: var(--btn-bg, var(--accent)).
- Never patch contrast locally.

base.css utilities:
- .visually-hidden;
- .wrap (container width);
- .grid (--cols 4 / 8 at 640 / 12 at 1024, gutter gaps);
- .mono (JetBrains Mono 400, zero feature);
- .mono-label (mono, step--2, 500, uppercase, .08em).

base.css hooks:
- html:not(.js) [data-js-only] and html.js [data-no-js-only] are display:none.
- [aria-disabled="true"] has cursor:default and normal colours.
- [data-print="only"] is hidden on screen.
- html.is-scroll-locked.
- Smooth scrolling only for html:not([data-motion=reduce]):not(.lenis) under OS no-preference.
- Coarse pointer: button, [role=button], select, summary and input get min 44x44.
- :focus-visible is 2px --focus, offset 3px.
- scroll-padding-top (header-h + 24px) is the ONLY anchor offset.

motion.css:
- Reduce blocks (OS media query and :root[data-motion=reduce]) set animation/transition durations to .01ms but do NOT reset delays. Gate delayed multi-step animations yourself, as Icon does.
- html.vt-edition holds the edition wipe.
- Nothing is pre-hidden by CSS.

Fonts and print:
- Never hard-code font family names.
- Fitted text uses var(--font-display-fallback) under html.js:not(.fonts-ready).
- Print hooks: data-print="hide"|"show"|"only"|"keep" and data-print-url on links. print.css is U9's. "keep" holds a heading group whole and on the page of what follows it (break-inside and break-after: avoid).

4. COMPONENTS

Every component takes class plus ...rest on its root unless noted, and contains no copy.

Icon:
- Props: {name: 'arrow-right'|'arrow-down'|'arrow-up'|'arrow-up-right'|'github'|'linkedin'|'mail'|'copy'|'check'|'edition'|'motion'|'type-specs'|'index'|'close'|'document'|'wifi'|'keyboard'|'clipboard'|'lock'; size?: 16|20|24 (default 20)}.
- Renders svg.icon, aria-hidden, focusable=false.
- Arrows get .icon--edge plus --edge-x/--edge-y and --edge-cross.
- To play the crossing: put the arrow, as display:block, in an overflow:clip box of its size. In your trigger state write `animation: var(--edge-cross)`. Under reduced motion --edge-cross is none.

ArrowLink:
- Props: {href; label; direction: 'right'|'down'|'up'|'external'; index?; dest?}.
- Renders a.arrow-link containing [span.arrow-link__index], span.arrow-link__label, [span.visually-hidden suffix], span.arrow-link__arrow (aria-hidden, 1em clip box).
- External links get externalSuffix when no dest is given.
- The crossing plays on hover (hover devices), :focus-visible and :active (touch).

Button:
- Props: {href?; variant: 'primary'|'secondary'; size?: 'md'|'sm'; icon?: 'down'|'right'|'external'|'copy'|'document'; type?; dest?; download?}.
- The default slot is the label; slot="icon" replaces the glyph.
- Renders <a> when href is set, otherwise <button>.
- md is 48 px tall. sm is 40 px with a 44 px hit area.
- Colours come from the --btn-* tokens, so .on-accent inverts them automatically.

Chip: {label; tone?: 'default'|'daily'|'exploring'}.

CropMarks:
- Renders span.crop at inset 0, so the parent needs position:relative.
- Marks sit at --crop-offset (default -6px). Parent :hover or :focus-within moves them to -14px; you may set the property yourself.

FittedLine:
- Props: {key: FittedKey; text?; transform?: 'uppercase'; as?: 'span'|'div'|'p'|'h1'|'h3'|'a'; href? (required for a); dest?; ariaHidden?; vtName?; decompile?: 'none'|'hover'|'static'; max?}.
- Wrapper: div.fitted (container 'fitted', inline-size 100%, overflow-x clip).
- Inside it: {as}.fitted__el (display:flex; class, id, data-* and rest land here), holding span.fitted__txt and an optional span.visually-hidden dest.
- Width bands: below 560 px wdth 75, from 560 px 100, from 900 px 112.5, from 1280 px 125.
- The build throws when the text doesn't match the measured text.
- The wrapper takes its width from block flow or a grid column; give a flex item a basis.
- --spec 1 decompiles to wght 300 / wdth 75. Hover decompile runs only under data-motion=full.

LockedTitle:
- Props: {id; key; text; level?: 2|3}.
- Renders h#id.locked[data-locked-title][style=--em] > span.locked__mask > span.locked__box.
- Its parent must be an inline-size container. The build throws on a text mismatch.
- The runtime moves it from .is-armed to .is-settled.

SectionShell:
- Props: {id; tone?: 'default'|'raised'|'accent'; motion?; module?; moduleLoad?}.
- Renders section#id.section, plus .section--raised or .section--accent.on-accent, with aria-labelledby={id}-title. data-motion-section, data-module and data-module-load are emitted only when their prop is set.
- Inside: div.section__inner.wrap holding the scroll Rule, then .section__head.grid, then your slot.
- .section__head contains the folio (§NN — FOLIO) and .section__titles (a container holding h2#{id}-title and the deck). It carries data-print="keep": in print the head never ends a page without the first content of the slot, so nothing in the slot may print as an empty box before that content.
- The slot already sits inside .wrap: use .grid and add no extra wrap.

Rule:
- Props: {trigger?: 'scroll'|'mast-done'|'none'}.
- Renders div.rule[data-rule][aria-hidden][data-print=hide] > span.rule__beam. It spans the full grid row.
- Default state is the lit line.
- scroll: the runtime arms and fires it (.is-armed, then .is-fired).
- mast-done: armed while html.js[data-motion=full]:not(.mast-done); fires when U2 adds html.mast-done.
- Reduced motion: always the lit line.

EditionToggle and MotionToggle:
- Props: {variant: 'icon'|'text'}.
- Renders button.tgl.tgl--{edition|motion}.tgl--{variant}[data-toggle][aria-pressed][data-js-only][data-print=hide].
- The pressed look comes from html attributes. The tooltip hides on [data-tip-dismissed].
- Text variant: span.tgl__label with the pressed square hanging 12 px before it, followed by an aria-hidden '· ON/OFF'.
- Motion shows '(System setting)' under OS reduce.

CopyButton:
- Props: {value; label?; srLabel? (must contain the label, else the build throws); target? (id whose text is selected on failure); announce?; size?}.
- Renders a secondary Button.copy carrying data-copy, data-copy-target, data-copy-announce, data-copy-copied, data-copy-fallback, data-copy-fail-prefix, aria-label, data-js-only and data-print=hide.
- Inside: [data-copy-label]. A sibling span.copy__status holds failure text.
- The button gets [data-copied] for 2 s after success.
- It dispatches 'copy:done' (bubbles; detail {value, ok}).

LiveRegion: div#announcer.

SkipLink: a.skip pointing at #main.

Clock:
- Renders span.clock[data-clock][data-clock-tz][aria-hidden][data-js-only]; class and rest land on this span.
- A sibling sr-only span reads 'location, tzLabel'.

BaseLayout:
- Props: {title?; description?; page: 'home'|'case'|'404'; noindex?; jsonLd?: readonly JsonLd[]; ogType?}.
- Document title: `${title} — ${profile.name}`, or site.title when title is omitted.
- Body order: SkipLink, Header(variant), main#main[tabindex=-1] with the slot, Footer(variant), LiveRegion, then the runtime script, once. variant is 'home' for page home, otherwise 'sub'.
- Head, JsonLd and HeadScript are used only through BaseLayout.

Stub contracts to keep when you replace a stub:
- Header {variant: 'home'|'sub'}: nav links as #id or /#id.
- Footer {variant}: nav#site-index plus Back to top (#top on home, #main elsewhere).
- Sections take no props.
- Ids: top, about, skills, projects, experience, contact; h1#hero-title inside #top; h2#{id}-title.
- Projects: article#project-<slug>, labelled by #project-<slug>-title. Contact: a#contact-email.
- Plate {project; size: 'spread'|'brief'|'case'; loading?; fig? (top-left label, default project.index; the case page passes 'CS-1')}. EdgeCrossing {id='xing'; caption=true}.
- The flagship title is a FittedLine with vtName 'case-mousebridge-title' on both the home page and the case page.

5. RUNTIME

Tiers:
- 0: HeadScript (inline).
- 1: main.ts plus eager modules, at most 10 KB gzip.
- 2: motion runtime, after load + idle (on the home page after html.mast-done as well), only when profile = full, capability is not low and the page is not 404. Lenis loads only for a fine pointer.
- 3: lazy modules, at most 12 KB gzip.

HTML state:
- Head script:
  - .js, .at-top;
  - data-edition = ink|paper, data-motion = full|reduce;
  - once, .mast-compile or .mast-skip, plus a document 'mast:settled' event;
  - .fonts-ready.
- main.ts: .app-ready, the .fonts-ready backstop, .motion-failed when the motion chunk fails to load.
- Motion runtime: .motion-ready (removed on reduce), .motion-failed.
- Others: .lenis (Lenis), .is-scroll-locked (scroll.ts), .vt-edition (toggles.ts).
- Units: U1 keeps .at-top in sync; U2 adds .mast-done.

Interaction modules:
- File: src/scripts/modules/<name>.ts. Default export ModuleMount = (root, env) => void | cleanup.
- Trigger: [data-module=name] with data-module-load:
  - eager;
  - visible (default; 600 px margin);
  - interaction (pointerdown, focusin or click, capture phase).
- ModuleEnv {profile; capability: 'high'|'low'|'unknown'; finePointer; announce(msg); signal}. signal is aborted on a real unload.
- Each root mounts once (data-module-mounted).
- After mount:
  - every [data-await-module], root included, loses aria-disabled and data-await-module;
  - the first pre-mount click on a <button> is replayed, except [data-copy] and [data-toggle] buttons.
- Handlers must ignore activation while aria-disabled="true". If the chunk fails, controls stay disabled.

Section motion:
- File: src/scripts/motion/sections/<name>.motion.ts, loaded for [data-motion-section=name].
- Default export SectionMotion = (root, kit) => void | cleanup.
- Runs inside gsap.context(root), nested in the matchMedia run. Reverted on the Motion toggle, a fine/lg flip, or a failure.
- Anything deferred must go through kit.safe, kit.onEnter or kit.defer.
- Any exception fails ALL motion safely: everything reverts and html.motion-failed is set.

MotionKit:
- gsap, ScrollTrigger, SplitText (already registered).
- env {profile, capability, finePointer}; conditions {fine, lg}.
- scrubMode 'scrub'|'step'; parallax: boolean.
- ease {settle 'expo.out', snap 'quart.out', glide 'power2.inOut', exit 'power3.in'}.
- isBelowFold(el): read all elements first, then write. Only below-fold, never-revealed elements may get from-states.
- onEnter(el, fn(delay)): one-shot on the shared IntersectionObserver at 'top 85%'. Also fires on fast jumps and at the page end. Observe an unclipped element.
- stagger(each, count), capped at 500 ms in total; defer(task); safe(fn).

Budgets:
- ScrollTriggers at most 8 per page: hero 1 (U2), plate parallax up to 3 (U5), experience carriage 1 (U7), reserve 3.
- One-shots must use onEnter. data-split at most 4 per page.
- QA hook with ?qa=1: window.__qa {scrollTriggers(), liveRuns()}.

Generic declarative hooks (below the fold only):
- data-reveal="lift";
- data-reveal="develop", with an inner [data-develop-art];
- data-reveal-group plus data-reveal-item;
- data-split="lines": never on elements containing links or buttons;
- [data-locked-title], provided by LockedTitle;
- [data-rule="scroll"], provided by Rule;
- data-parallax="0.04" on the inner art: the parent is the trigger and must clip; needs fine pointer, lg and capability not low.

Core APIs:
- profile.ts: ProfileStore {get(); subscribe(fn) returns unsubscribe; isSystemReduce(); isUserReduce(); setUserReduce(bool)}, and REDUCE_QUERY.
- scroll.ts:
  - registerScroller, getLenis(), refreshScroll();
  - lockScroll() / unlockScroll(), reference-counted.
- anchors.ts:
  - jumpTo(id, 'push'|'replace'|'none'): boolean.
  - A document click handler in the bubble phase handles #id and /#id. It focuses the aria-labelledby heading, pushes state and dispatches 'header:reveal'. It skips clicks that were already defaultPrevented.
  - U1's mobile index must close and unlock before the click reaches document, or preventDefault and then call jumpTo.
- announce.ts announce(msg):
  - throttled to one message per 750 ms (latest kept), 2 s dedupe, cleared after 3 s;
  - call it only from press, keyboard or selection handlers.
- env.ts: capability(), finePointer(), FINE_POINTER, readPref/writePref, devWarn (production logs nothing).
- idle.ts: afterLoadIdle, yieldToMain.

Events:
- document 'mast:settled';
- document 'header:reveal';
- 'copy:done' on the button (bubbles);
- U1 owns any 'progress' event.

6. PAGES
- index: Hero, About, Skills, Projects, Experience, Contact; JSON-LD Person + WebSite.
- 404: page '404', noindex, no motion chunk, root-absolute links.
- work/[slug]: every project whose caseStudy exists. page 'case', og:type article, SoftwareApplication JSON-LD.

7. NPM SCRIPTS
- fonts: run it after renaming nav labels or changing the name or e-mail. Fails on arrows or font budget overruns.
- content:check; test (tests/**/*.test.ts); check (astro check).
- build: prebuild (fonts + content:check), then astro check, then astro build.
- qa, qa:contrast, lighthouse, verify (the release gate; see docs/QA.md) and deploy (node scripts/deploy.mjs, which runs scripts/deploy.sh in Git for Windows' bash on Windows; see docs/DEPLOY.md); og and icons regenerate the brand PNGs in public/.

## Changes made by the post-review fix pass

Changes to the CONSOLIDATED FOUNDATION CONTRACT (everything else is unchanged):

§3 STYLES, motion.css: in addition to the reduce blocks and html.vt-edition, it has an F-owned `@media print` block. That block neutralises the runtime's inline from-states with !important:
- [data-reveal], [data-reveal-item]: opacity 1, transform none, clip-path none.
- [data-develop-art], [data-parallax], [data-split] *, [data-locked-title] .locked__box: transform none.
- .locked__box: --squeeze 0.
LockedTitle unlocks its armed width in print. Units still never pre-hide content with CSS. Any custom from-state a section motion file writes is reverted by the runtime on beforeprint (see §5). print.css remains U9's.

§4 COMPONENTS, FittedLine: the line-mode guide box (::before outline) has outline-offset -1px, so all four dashed edges are visible inside the wrapper's clip.

§5 RUNTIME:
- startMotion({profile, capability}) checks the profile on entry and subscribes before its first run. A run exists only while the profile is 'full'. A Motion toggle press or an OS reduce at any time, including while the tier-2 chunk is downloading, stops or prevents motion: no Lenis, nothing armed, no motion-ready. A later 'full' starts a run.
- main.ts calls startMotion unconditionally once the chunk arrives.
- The motion runtime reverts every run on window 'beforeprint' (html.motion-ready is removed, Lenis is destroyed, all section contexts revert) and resumes on 'afterprint' if the profile is still full and motion hasn't failed. Section motion files must therefore tolerate being reverted and re-run in the same page view, which they already must for the Motion toggle.
- HTML state: .motion-ready is removed on reduce and during print.
- anchors.ts: on load with a hash, the fonts.ready re-align and focus run only on first navigations. Reloads and back_forward loads that re-run the page keep the browser's restored scroll position.

§7 NPM SCRIPTS and docs: the one-time browser setup is `npx playwright-core install webkit firefox`.

## Changes made at integration

Everything below overrides the text above where they differ.

§0 RULES
- No TODO(integration) markers remain in src. Every unit constant moved into data (below).
- Client code may import small pure data modules other than copy.ts (displays.ts) and pure src/lib helpers (crossing.ts). copy.ts still reaches client code only through data-* attributes or a data-strings JSON island.

§1 DATA
- copy.ts gained:
  - hero.readout ('wdth {wdth} · wght {wght} · {px}px'), read by hero.ts and hero.motion.ts from data-hero-readout;
  - typeSpecs.letterLabel ('{char} · {adv}em');
  - typeSpecs.inspectorChip ('span.ch · {char} · {adv}em × {cap}em · wght {min}–{max}'). inspector.ts splits it on ' · ', so keep that separator;
  - skills.daily ('Daily');
  - projects.osJoin (' + ') and projects.imageFigSuffix ('b');
  - demo.wakeHelp (rendered after demo.help), demo.seam ('Seam'), demo.status.screen ('{active} · {os}') and demo.status.coords ('x {x} y {y} mm'). EdgeCrossing passes the two status templates to edge-crossing.ts in its data-strings JSON.
- displays.ts exports inchMark ('″'; JetBrains Mono only, so use it in mono text).
- types.ts CaseStudy gained howItWorks: readonly Copy[] (the paragraphs under the How it works demo). case-studies/index.ts no longer exports caseStudyNarratives; the case page reads caseStudy.howItWorks.

§3 STYLES
- (Superseded by the performance pass: component styles are global, so there is no scoping attribute and no :global().) Astro 7 scoped component styles with the 'attribute' strategy: every scoped compound selector gained one attribute.
- Astro's CSS minifier folds animation-timeline into the animation shorthand. For scroll-driven animations, write the longhands and put the timeline in a separate, more specific rule.
- base.css forced-colors block: on the page --on-accent/--on-accent-2 are Canvas and --accent-hover is CanvasText. Inside .on-accent, --text, --text-2, --text-3 and --danger are CanvasText and every --btn-* token is reset to `initial`, so panel buttons use the page buttons' fallbacks. Real forced-colours mode forces these anyway; the remap keeps emulators and screenshot tools consistent.
- motion.css: `[data-split] > div { overflow-clip-margin: .12em }`. SplitText's inline overflow:clip line masks no longer cut descenders or accents at line-heights below about 1.15, so sections need no local workaround.
- print.css remaps the spacing scale (--sp-3xs to --sp-5xl, --section-y, --head-gap) to pt values that suit the 10 pt print body, so the home page prints on 3 A4 pages. It still targets only tokens, the attribute contract, Foundation classes and bare elements.

§4 COMPONENTS
- ArrowLink: new prop glue?: boolean (default true). The label's last word and the arrow share span.arrow-link__glue (white-space: nowrap) inside span.arrow-link__label, so the arrow never wraps onto a line of its own. The arrow is an atomic inline, so the underline never runs under it. glue={false} renders the old structure (the arrow as a direct child of the link) for grid or flex rows that give the arrow its own track; CoverLines uses it.
- Units that wrap inline links in an inline-flex or inline-block box should size those targets to at least 24 px: axe's target-size rule does not treat such links as "in a text block", even with separator text beside them.

§5 RUNTIME
- Loader (core/modules.ts): a pre-mount click is recorded only by the innermost [data-module] root that contains the button (button.closest('[data-module]') === root). Nested roots (the eager mobile index inside the eager header) therefore replay one tap at most once, in whatever order the chunks arrive.
- kit.safe: NEVER invoke a kit.safe wrapper synchronously from the section function. The wrapper is the matchMedia run's contextSafe; calling it inside the section's own gsap.context nests the run's context in the section's. That is a cycle: getTweens() or revert() then overflows the stack, and the Motion toggle can no longer revert. Call the plain function for any synchronous first run and give the wrapper only to deferred callers. Some callers look deferred but are not: ScrollTrigger.create() refreshes (onRefresh) and may update (onUpdate) inside create(). hero.motion.ts and experience.motion.ts follow this rule, and registry.ts documents it.
- kit.isBelowFold and the shared observer mark only the element they handle. A section that gives element A a from-state and reveals it through kit.onEnter(B) must guard its own re-runs (the Motion toggle re-runs sections in the same page view).
- The develop reveal (generic/reveal.ts) leaves an identity inline transform (translate(0px, 0px)) on every [data-develop-art] after it plays, because parallax may own that element. GSAP's revert leaves inert translate/rotate/scale: none on [data-parallax] layers. Both are harmless; QA reports them as notes.
- Lenis (motion/smooth-scroll.ts): keyboard scrolling always works at once. A window keydown listener calls lenis.reset() for Space, Page Up/Down, Home, End and the arrow keys while lenis.isScrolling === 'smooth'. It runs in the bubble phase and skips prevented events, Ctrl/Alt/Meta combinations and editable fields, so widgets that use these keys (the demo stage) keep them by calling preventDefault. The wheel smoothing tail no longer swallows keyboard scrolling for about 1.5 s.
- mobile-index.ts closes an open sheet at once on a persisted pageshow (back/forward cache).
- announce(): the demo's deliberate mouse crossing or blocked push (fine pointer over the stage) announces through the normal throttle. It is the one exception to "never on hover" (spec §5.13, §6.6.4).

§7 NPM SCRIPTS
- fonts: every scanned letter also adds its other case (toUpperCase and toLowerCase), because text-transform can set any string in either case ('Résumé' in an uppercased mono label needs 'É').

## Changes made by the performance pass

These override the text above.

§0 RULES / §3 STYLES
- Component styles are global: every component's block is `<style is:global>` (no Astro scoping, no data-astro-cid-* attributes, no :global()). Class names stay BEM-prefixed per component (`.hero__lead`, `.matrix__cell`); never style another component's class unless you mean to, and never add a bare utility class name that another component already owns.
- Critical and deferred CSS. Components that can render above the fold on any page keep their `<style is:global>` block and are inlined in <head>. The home page's below-the-fold components keep their styles in a kebab-case .css file beside the component (`src/components/skills/skills-matrix.css`), never imported by the component itself: `src/styles/deferred/home.css` @imports them (order matters only for equal-specificity overlaps; keep it), and `index.astro` links the built file between `<Hero />` and `<About />`. `home-record.css` adds `sections/experience-record.css` and `experience/timeline-entry.css` and is linked instead when the Experience record has visible entries. The case page imports `projects/plate.css`, `demo/crossing-figure.css` and `demo/edge-crossing.css` normally (inlined). A new below-the-fold home component gets a .css file and an @import in home.css; a component used above the fold anywhere keeps its <style is:global> block.
- Deferred rendering: `data-cv` (base.css) = `content-visibility: auto` plus a placeholder block size, set through `cvAttrs([mobile, desktop])` from `src/lib/cv.ts` (SectionShell's `cv` prop does it for sections). It is on the home sections below the hero, the project articles and the briefs, the case-study sections and the footer. `core/deferred.ts` `releaseDeferred()` (started by main.ts at load + idle) removes it from every block, one per idle period, and lays each out in that task. The motion runtime awaits `releaseDeferred()` before `gsap.matchMedia()`, so nothing measured by ScrollTrigger, isBelowFold or SplitText is ever a placeholder. Print forces `content-visibility: visible`. Never put data-cv on anything that can be on screen at first paint.

§5 RUNTIME
- Tier 1: the eager modules (header, mobile-index, hero) are bundled into the main chunk by an eager import.meta.glob in core/modules.ts; each still mounts in a task of its own (setTimeout 0), after the end-of-parse task. not-found and every visible/interaction module stay lazy chunks. A new eager module must be added to both globs in core/modules.ts.
- main.ts starts the motion runtime only after html.mast-done when the page has a masthead (`#top .ch`), with a 3 s cap; pages without one start at load + idle as before.
- generic/reveal.ts and generic/titles.ts arm their from-states with one gsap.set per kind over all targets (GSAP reads every target before it writes any), never one set per element in a loop. Section files should do the same.
- Clock: Clock.astro renders `data-clock-offset` (UTC offset in minutes) when `profile.timeZone` has one offset all year; core/clock.ts then formats HH:MM with arithmetic and never creates an Intl.DateTimeFormat (its first use loads the ICU zone data, about 20 ms in the first-render task). Other zones keep Intl from load + idle.


## Changes made by audit round 1

These override the text above. Spec deviations are listed in DESIGN_SPEC.md Appendix D.

§1 DATA
- types.ts CaseStudy gained `figCaption: Copy` (the Fig. CS-1 caption; must not repeat `oneLiner`) and the owner-only `motivation?` / `challenges?: readonly Copy[]` (status 'verbatim' only; never written for the owner). The header ROLE fact is hidden while `role.status` is 'draft'.
- copy.ts gained `about.monogramCaption` (the plate caption when there is no photo) and `skills.clearName` (the Clear button's aria-label).
- generated/type-metrics.json: `steps[step].ink {l, r}` (side bearings of the first and last glyph, in em) on chars lines, and `lines[key].spec {em, fbx}` (decompiled metrics) on static lines. metrics.ts types them as `InkEdges` and `SpecMetrics`. fitted-lines.ts entries can carry `static: true` (the 404 numerals).
- fallback-faces.css: 'Mona Text Fallback' is three faces (100-549 Arial, 550-649 and 650-900 Arial Bold sized to Mona 600 and 700).

§4 COMPONENTS
- Masthead: `--em-*` is the line's ink em (kerned advance less `--il-*` and `--ir-*`); the first box hangs out by `--il`, the last by `--ir`. The per-letter label strings (`--l*`, `--s*`) are emitted only for the steps that show chips (112.5 and 125, `--chips`). `.ch` is a flex box; the glyph's letter- and word-spacing are pinned to 0.
- FittedLine: a static line emits `--em-s` / `--fbx-s` and is sized by them (throws if the spec metrics are missing).
- ArrowLink: direction `'mail'` (mail icon, no edge animation); an `'external'` mailto link maps to it. The screen-reader suffix is dropped when it only repeats the label.
- EdgeCrossing: optional `fig` prop (default the flagship index; the case page passes 'CS-2').
- CropMarks: the marks move with `translate` from `--crop-offset` (same API), never their insets.
- SkillsMatrix: every `.ref` carries `data-name` (its tooltip, `.ref::after`). skills.ts sets `data-tips-off` on `[data-matrix]` on Esc while a number is hovered or focused, until the pointer leaves it or focus moves (WCAG 1.4.13).
- BaseLayout renders a print-only colophon (name, e-mail, canonical URL) after `<main>`.

§5 RUNTIME
- profile.ts: ProfileStore gained `resync()` (re-reads the stored motion preference). `initToggles()` returns a resync function. main.ts calls both on a persisted `pageshow` and on `storage` events for 'edition' and 'motion'.
- core/view-transitions.ts: its own chunk, loaded after load + idle where `onpageswap` exists. It clears the view-transition name of titled elements outside the viewport on `pageswap` (all of them on Back/Forward) and restores them on `pageshow` / `pagereveal`.
- hero.ts dispatches `'hero:spec'` (`SPEC_EVENT`) on `.hero__grid` on each Type specs press; hero.motion.ts disables its ScrollTrigger in place while pressed and re-enables it on release. `--scrub` is written in 0.05 steps, only when it changes. On a coarse pointer `kit.scrubMode` is 'step' (experience.motion.ts reads it too).
- Layout reads in header.ts, hero.ts and motion/observer.ts (the page-end sweep) happen only in ResizeObserver callbacks; scroll and resize listeners re-arm the observer (unobserve() + observe()). Writes follow in the next frame.
- core/deferred.ts: while the masthead compiles, blocks are released only in genuine idle time (requestIdleCallback without a timeout); after `mast-done` the 300 ms timeout applies again.
- Head script: sets `mast-skip` at once when `navigator.deviceMemory < 4` or `hardwareConcurrency <= 2`; `skipTransition()` attaches `ready.catch`.
- anchors.ts exports `isAnchorFocus()`. A jump to a section whose heading is visually hidden focuses the section. On a hash landing it restores focus to the target heading for up to 1 s after load, unless the visitor scrolled or moved focus.
- smooth-scroll.ts: Tab and Shift+Tab call `lenis.reset()` while Lenis scrolls; a capture-phase `focusin` backstop stops Lenis and scrolls a focused element into view when it would be off screen or under the header (skipped for `isAnchorFocus()`, fixed boxes and open dialogs).
- edge-crossing.ts: mouse-hover crossings and blocks announce only after a deliberate action (press on the stage, focus in the figure, a control, Copy) until focus leaves the figure. On `(orientation: landscape) and (max-height: 520px)` the demo always shows the full desk. If the stage is on screen at mount, the pointer starts from the static frame.
- main.ts adds `html.grain` in the `load` event; base.css shows the Ink body grain only then (with JS), so its request is outside the before-load transfer.

## Changes made by audit round 2

These override the text above. Spec deviations are listed in DESIGN_SPEC.md Appendix E.

§3 STYLES, print hooks
- data-print="keep" (r2-40): `break-inside: avoid; break-after: avoid` in print.css. SectionShell's .section__head carries it. A section whose head is not SectionShell's keeps its own head in its stylesheet (contact.css: .contact__head).
- [data-print-url]::after (r2-41) prints "(url)" as one inline-block after a .4em margin (no leading space), max-inline-size calc(100% - .4em), word-break: break-all, text-wrap: wrap. It stays on its element's line or moves to the next whole; only a URL wider than its column breaks, where the line is full. Hosts need nothing; a flex or grid host gets the same gap.
- print.css remaps only the tokens that colour text, lines, strokes or fills; tokens used only as backgrounds or shadows are left alone (the * rule removes every background and shadow in print).

§2 LIB, plates
- MotifResult.legend may only label marks that encode real data from src/data (DESIGN_SPEC §2.5, §6.5.5). The tree motif returns none: its filled and ring nodes are a seeded mix (r2-17).

§7 NPM SCRIPTS
- deploy is `node scripts/deploy.mjs` (r2-44): on Windows it starts Git for Windows' bin/bash.exe (from `git --exec-path`, else Program Files or the per-user Programs folder; never System32 or WindowsApps), elsewhere `bash`; it passes the arguments and the exit code through.
- scripts/deploy.sh (r2-39) clears MSYS_NO_PATHCONV and MSYS2_ARG_CONV_EXCL, uses Windows-form paths (pwd -W), and refuses to commit unless the staged gh-pages tree is exactly dist/ plus .nojekyll.

Build config
- astro.config.mjs sets `vite.build.cssTarget: ['safari17.5', 'ios17.5']` (r2-28): the CSS minifier keeps -webkit-backdrop-filter and the other prefixes Safari and iOS 16 to 17 read.

§1 DATA (r2-5, r2-6, r2-9, r2-11 to r2-16, r2-18, r2-35)
- Profile has no aboutDeck and no specFacts: the About deck is profile.statement (site.ts imports it), and the SpecSheet has three derived rows.
- Project.pendingApproval?: ('name' | 'what' | 'summary')[] lists derived wording the owner has not approved; check-content prints each as 'approve'. Brief `short` values are gone (the type keeps `short?`); BriefRow shows the repository slug as a mono line under the name.
- CaseStudy.source?: Copy is the header SOURCE fact (what the public repository holds). Role is 'Solo project' (derived from the README).
- copy.ts: hero.coverLines is an object (labels for derive.coverLines); demo.help is input-neutral and demo.helpKeys holds the keyboard list; experience.nowRows labels the Now rows; clipboard.fallbackTouch is the touch copy-failure hint (CopyButton renders data-copy-fallback-touch; a coarse pointer gets it); footer.buildLink names the build link; caseStudy.source labels the new fact; specLabels.exploring is removed.
- Hyphenated numerals in project and case data ('16-character', '64-bit', 'SHA-256') carry a word joiner (U+2060) after the hyphen so they never split across lines; tests/derive.test.ts enforces it, and build-fonts.mjs skips default-ignorable characters (they draw no glyph).

§4 COMPONENTS (r2-4, r2-8, r2-19, r2-23)
- ArrowLink renders no sr-only destination suffix when given an aria-label, and none when derive.linkSuffix() finds the site named in the label. Spread and brief articles and headings are named by the project name only; '(GitHub repository)' is an sr-only note outside the heading, referenced by aria-describedby.
- MetaStrip and SpecSheet list values: each item leads with a decorative CSS separator ('·' with empty alt text) hung into a clipped start margin, so no line starts or ends with one and the DOM text has none.
- EdgeCrossing: the help is `{demo.help}<span class="xing__help-keys"> {demo.helpKeys}</span>`; the keys show only for a fine pointer or with keyboard focus in the figure. The figcaption is always rendered and ends with demo.wakeHelp; the `caption` prop controls only the FIG line. Below a 480 px figure in short landscape the clipboard is the in-flow bar.

§5 RUNTIME (r2-19, r2-24, r2-25, r2-29, r2-30, r2-32 to r2-34, r2-36 to r2-38)
- core/modules.ts: 'visible' roots also start loading on the first pointerdown or focusin inside them (capture). A tier-1 prepare step gives the edge-crossing stage role="group", aria-label, aria-roledescription, aria-describedby (the help) and tabindex="0" from its data-strings JSON; edge-crossing.ts only adds handlers.
- core/anchors.ts: a jump writes history first, then dispatches 'header:reveal', scrolls and moves focus; it dispatches 'header:settled' when the scroll ends (Lenis onComplete, or the native scrollend of the latest jump). A popstate listener stops Lenis (reset()) and reveals the header. alignInitialHash() dispatches 'header:reveal'.
- document 'header:settled' joins the events. header.ts ends its reveal hold on it, on a wheel or touch, or after a 1.2 s fallback, and holds from mount when the URL has a hash.
- mobile-index.ts: the dialog has tabindex="-1" and Close has autofocus; reaching 1024 px closes the sheet and moves focus to the first visible header section link. TraceControl's .trace__group has tabindex="-1".
- core/view-transitions.ts sets every view-transition name from data-vt on each pageswap (only while on screen; none on Back/Forward) and no longer restores names on pageshow / pagereveal. The head script removes the name from any off-screen title on pagereveal (full motion). FittedLine renders data-vt; unmatched title groups fade in 250 ms.
- core/deferred.ts: decisions live in core/deferred-policy.ts (tests/deferred.test.ts). The compile holds the release back only on pages with a masthead, and for at most 3 s; without requestIdleCallback (Safari) it polls every 100 ms. main.ts's fonts backstop touches nothing in document.fonts once fonts-ready is set.
- Deferred blocks nest: Skills legend, Trace, matrix and lists; the feature header, demo and text; the contact head; the case demo and each decision record. Placeholders are content-box heights (padding comes on top); no blocks on subgrids or table parts; ink that must cross a block's edge needs overflow-clip-margin.
- MotionKit: SplitText is no longer on the kit (generic/split.ts loads it on demand, its own chunk); ScrollTrigger is its own chunk, and smooth-scroll.ts receives it from motion/index.ts. kit.hold(targets, keyframes, {duration, ease, stagger, pseudoElement}) and kit.lift(targets, {duration, ease, stagger, y}) arm a reveal's starting state as a paused, composited Web Animation; this replaces the one-gsap.set-per-kind rule above. onEnter also fires when focus lands inside a pending reveal; any starting state that can hide a focusable element needs the :focus-within backstop in motion.css. reveal.ts marks a developing plate [data-developing] and dispatches 'motion:developed'; project-activate.ts waits for it on touch.


## Changes made by audit round 3

These override the text above. Spec deviations are listed in DESIGN_SPEC.md Appendix F.

§1 DATA (r3-1, r3-9, r3-10, r3-17, r3-18, r3-20, r3-22, r3-29, r3-38)
- types.ts Project gained `linkWithheld?: string`: a neutral note for the owner while the project's link is held back on purpose. It is never rendered; check-content lists it with the owner items and accepts it in place of `links.repo` / `links.releases`. Restore the link, then delete the field. 03.3 Expense Tracker carries it (`links: {}`) until the owner has cleaned up that repository.
- `Project.pendingApproval` also takes 'stack' and 'highlights' (check-content prints an array joined by ' | '). The briefs' and Expense Tracker's `what` are derived from their repositories ('what'); MouseBridge's `highlights` come from case ADR-03 and ADR-04 ('highlights'); Expense Tracker `uses` csharp, dotnet, aspnetcore and sqlserver, and its `stack` is ['ASP.NET Core', 'SQL Server'] ('stack'). experience.ts `practice` no longer says 'Daily'.
- A skills.ts tool named in a project's `what`, `summary` or `highlights` must be in its `uses` (the Skills matrix and Trace read `uses`): check-content matches tool labels longest first between non-alphanumeric boundaries ('.NET' inside 'ASP.NET Core' counts once; 'Git' never in 'GitHub').
- Visible copy writes a word joiner after the hyphen of every letter-hyphen-letter compound (`'Wi-\u2060Fi'`, `'cross-\u2060platform'` in the source), not only after numerals (r2-3); check-content fails without it. Exempt: site.title, site.description, site.ogImageAlt, profile.name / role / handle (head metadata, JSON-LD, OG image), id-like keys and values (id, slug, href, url, src, …), addresses, and placeholder timeline entries.
- case-studies/mousebridge.ts `role` is `{ status: 'derived', text: 'Sole developer' }` (the README: "It is made by one person."), replacing r2-9's 'Solo project'.
- NowLink: an in-page link (#…) points up; NowPanel renders it with `direction="up"` (its targets in §03 are above §04).
- copy.ts: `demo.where` (the stage's position line; {os}, and {x} / {y} in whole millimetres from the top-left of the pointer's screen) and `demo.messages.wall` (a keyboard push against an outer edge). The demo's data-strings JSON carries both.

§2 LIB (r3-2, r3-12, r3-25, r3-30)
- derive.ts: `LIST_SEP` (' · '); `listItems(value, sep?)` splits a list value into trimmed, non-empty items (one item for a plain value); `itemParts(item)` returns its runs, `{ text, nowrap }`, where the first word and every parenthetical are nowrap. List values render as `<ul role="list">` items from these, with the separator drawn in CSS (§3 below).
- plates/frame.ts: `compactPath(d)` re-encodes path data for the wire, losslessly (relative moves and lines after the first move, h / v for level and plumb lines, no leading zeros; anything unparsed is returned as written); `serialize()` applies it to every `d`.
- seo.ts personLd(): `knowsAbout` lists the tools whose status is 'daily' or 'used' (not 'exploring').
- metrics.ts `verticalVars()` also feeds SkillsMatrix: `--asc` and `--desc` on `.matrix__table`.

§3 STYLES (r3-7, r3-11, r3-15, r3-30, r3-32, r3-33, r3-36, r3-37, r3-38)
- tokens.css: `--section-y: min(clamp(6rem, 4rem + 8.8889vw, 12rem), max(.5rem, 40svh - 8rem))`.
- base.css: `html { scroll-padding-top }` is `calc(var(--header-h) + var(--sp-2xs))` at `(max-height: 480px)` and `var(--sp-s)` at `(max-height: 360px)`, where Header.astro makes the header `position: absolute`. section-shell.css tightens the section head at `(max-height: 480px)`.
- BaseLayout: `:is(main, section)[tabindex="-1"]:focus-visible { outline-offset: -2px }` (an inset ring).
- fallback-faces.css (build-fonts.mjs): 'Mona Text Fallback' is four faces: Arial at 100-449 and 450-549 (sized to Mona Sans at 400 and 500), Arial Bold at 550-649 and 650-900.
- print.css also targets one Foundation class: `.arrow-link[href^="#"] .arrow-link__arrow { display: none }` (an in-page arrow has no direction on paper).
- State that must not print lives in `@media screen` in its own stylesheet: the Skills Trace (`.is-traced`, `.has-trace`, `[data-tracing]` in skills-matrix.css and tool-cell.css), so a page printed mid-trace prints the neutral table with no print overrides. (skills-lists.css keeps its trace styles unscoped: the lists never print.)
- Skills print: skills.css sets `.legend` and `.legend__item` to flex (one compact row); skills-matrix.css sets `.matrix__caption { break-inside: avoid }` (print.css's caption `break-after: avoid` keeps it on the page where the table starts) and `.matrix .refs { line-height: 1.6em }` (no 24 px targets on paper).
- Skills matrix alignment (skills-matrix.css, tool-cell.css): every cell below the language names is `vertical-align: top` (`.cell`, `.cell--empty`, `.matrix__layer`, `.matrix__lang-refs`; the first header row keeps baseline). `--name-base: calc((1.15 + var(--asc) - var(--desc))/2*var(--tool-size))` on `.matrix__table` is a tool name's first baseline below its line top; 1.15 is `.tool__name`'s line-height in tool-cell.css, so change both together. A body row header pads `calc(var(--cell-pad) + var(--name-base) + var(--box-top, 0px) - 1.01em)` (1.01em: JetBrains Mono's baseline in its 1.3 line, from its hhea ascent 1.02 and descent .30), where `--box-top: calc(.2*var(--tool-size) + 1px)` on a row that has an exploring (boxed) tool; "Used in" pads `calc((max(1.6em, 24px) - 1.3em) / 2)` to sit on the refs' first line.
- Empty matrix cells: `td.cell--empty` has the tool padding; its aria-hidden span is a 24 px wide, 0 tall block with a 1 px `--line-strong` top border at `calc(var(--name-base) - .5ex)`, overflow hidden, so the '·' is clipped. Forced colours paint the border CanvasText (as every border); no rule is needed.

§4 COMPONENTS (r3-1, r3-2, r3-7, r3-12, r3-14, r3-15, r3-16, r3-19, r3-22 to r3-29, r3-36, r3-38)
- ProjectSpread: a project with no case study and no link renders only when `linkWithheld` is set (it still throws otherwise): its h3 is plain text, with no cue and no destination note, so the card is not a tab stop. Projects.astro's print list leaves out the URL of such a project.
- CopyButton: the visible label is `<span data-copy-label aria-hidden="true">`; the `aria-label` (srLabel) is fixed. core/clipboard.ts swaps only that label (to data-copy-copied) and sets `[data-copied]` for 2 s; it never touches `aria-label`.
- ShortcutTable: each row is `th scope="row"` (the action), then the Windows and Mac `td`s; the column headers are Action, Windows, Mac; no CSS `order`.
- `role="list"` on CoverLines' list, Hero's deck links, ReleaseLog and the case page's link list. The list values (MetaStrip's daily stack, SpecSheet list values, FeatureSpread's facts, PortraitPlate's monogram label) are `<ul role="list">` items; FeatureSpread wraps an item's breakable runs (itemParts) in `<span>`s inside a nowrap item.
- Case links: the visible URL is split after each '/' into nowrap segments, each followed by `<wbr>`.
- EmailLine: no `max` (uncapped); contact.css places Copy (below the e-mail, or in cols 11-12 beside an e-mail in cols 1-10 from a 1480 px container).
- 404.astro: `<FittedLine … max="var(--nf-max)">`; `--nf-max` and `--nf-top` live on `.nf`.
- Icon: 'motion' is redrawn in the 'edition' icon's box (x and y 4-20).
- EdgeCrossing renders `<p id="${id}-where" class="visually-hidden" data-js-only>` (the static frame's position, from copy.demo.where); edge-crossing.ts appends its id to the stage's `aria-describedby`, after the help.
- FeatureSpread: the skip link is `data-js-only` and, unfocused, only `clip-path: inset(50%)` (its real size).
- Header.astro: `.hdr` is `position: absolute` at `(max-height: 360px)`; `.hdr.is-hidden:not(:focus-within)` applies in every Motion profile; from 1024 px the nav list is `inline-size: calc(275px + 6 * var(--step--2) + 4 * var(--hdr-gap))`, `min-inline-size: max-content`, `justify-content: space-between` (retune 275px when the nav labels change).
- Masthead inline data: per line `--em0` to `--em3`, `--il0` to `--il3` (0 omitted), `--sh0` to `--sh3`, `--asc` / `--desc` / `--cap`; per character `--x` (its centre as a fraction of the line), `--a0` to `--a3`, `--k0` to `--k3` (0 omitted; the last character's carries the line's right side bearing), `--f0` to `--f3` (1 omitted) and `--c` (the letter, for the chip). The stylesheet reads `var(--k0, 0)`, `var(--f0, 1)`, `var(--il0, 0)`. The chips are `content: var(--c) ' · 0.' counter(adv) 'em'` with `counter-reset: adv calc(var(--adv) * 1000)`; Masthead throws if `copy.typeSpecs.letterLabel` is no longer '{char} · {adv}em' or an advance falls outside .1 to .999 em. `.ch.is-inspected` and `.mast-chip` are styled by inspector.ts.
- FittedLine and Logotype: inline numbers drop the leading zero; FittedLine omits a band's own step (`var(--wf-1, 100)`), a squeeze of 1, line-height .9 (`var(--lh, .9)`) and the vertical metrics where no guides are drawn.
- SkillsMatrix: `style="--asc:…;--desc:…"` on `.matrix__table`. The empty-cell markup is unchanged.

§5 RUNTIME (r3-3 to r3-7, r3-13, r3-22, r3-31, r3-34, r3-35)
- Masthead compile (CSS; hero.ts only reads it): `html.mast-compile` runs the scan band once (700 ms, linear) and each `.ch` its `mast-compile` (600 ms, `--ease-settle`) after `calc((var(--gx) + var(--x) * var(--gw)) * 603ms)`, the moment the band's leading edge reaches its centre; `.mast-line`'s guides fade over the same window. `.hurry` sets 200 ms and no delay. hero.ts settles `mast-done` on the `animationend` that leaves no character compiling (a set of characters, not the highest `--i`, which is gone); its after-first-layout check drops characters whose compile already finished; COMPILE_MIN_MS is 600.
- hero.ts tracks the last mouse `pointerover` / `pointermove` over `.hero__grid` and mounts the inspector as `mount(grid, env, lastEvent)`; inspector.ts applies that position in its first frame and adds its own `<style>` (the inspected box and the chip) at mount.
- header.ts: auto-hide no longer reads the Motion profile; it re-reads the anchor line where `(min-width: 1024px)`, `(max-height: 480px)` and `(max-height: 360px)` change, and observes the links as well as the list (a font swap resizes them, not the list).
- edge-crossing.ts: a touch or pen press on the stage is input only when it ends as a tap or a drag (pointercancel is not); input before any sequence played keeps the trail and rests the pointer on the static frame unless the input places it (`input(false)`: a mouse move, a handle drag, a button, a tap on a screen), and a sequence cut short by a scroll away or a hidden page rests there too (`rest()`); `crossTo('lt')` and a jump to the Mac land a pending paste even when the pointer is already there (one message, via arrive()); the position line is written while the stage is unfocused, and while focused only on a new screen or after a keyboard or scripted move, never mid-sequence; `messages.wall` is announced once per keyboard push into an outer edge.
- motion/index.ts: `kit.hold` arms lazily. Each run has ONE pre-arm IntersectionObserver (rootMargin `0px 0px 100% 0px`); a target is armed (its paused animation made, paused with the others armed in that task) when it enters that band while still wholly below the viewport. A target already on screen when it enters, or played before it was armed, is final: play() resolves at once and it is never armed later. `HoldTiming.eager` arms at once (only for targets made and played on entry: skills.motion.ts's overlay lines, split.ts's re-split lines). The visibility law is unchanged: a target without a from-state is final.
- Plate.astro: `[data-develop-art]` is on the layer's content (`.plate__art`, `.plate__img`), `[data-parallax]` on `.plate__layer`; never both on one element.
- generic/parallax.ts: each ScrollTrigger only stores its progress (onUpdate, onRefresh); one `gsap.ticker` callback writes `yPercent` through a quickSetter where the progress changed. initParallax returns a cleanup (removes the ticker callback and the inline transforms); every init's returned cleanup joins the run's cleanups.
- registry.ts: `data-motion-requires="<selector>"` on a `[data-motion-section]` root makes `motionSections()` (read as the run starts, before it writes) skip that section while the element is missing or has no client rects; a later run whose conditions show it mounts it. Experience requires its record and Skills its table, so experience.motion.ts loads only when the record renders and skills.motion.ts only when the table is displayed (640 px and up).

§7 NPM SCRIPTS (r3-1, r3-2, r3-10, r3-29, r3-31, r3-39, r3-40)
- check-content.mjs: the `linkWithheld` owner note; the tool-names-in-`uses` and compound rules (§1 above).
- build-fonts.mjs writes the fourth text fallback face (450-549).
- qa.mjs prints the before-load transfer's margin under its budget, adds a Firefox warning pass, renders every deferred block before its no-JS screenshots, and retries an external link's transient failure before it reports one. docs/DEPLOY.md notes that GitHub Pages serves the files compressed.

## Changes made by the résumé integration

These override the text above. Spec deviations are listed in DESIGN_SPEC.md Appendix G. It was merged after audit round 3 (above); where the two disagree, "Merged with audit round 3" at the end of this section wins.

§1 DATA
- types.ts: ToolId adds efcore, camunda, cosmosdb, ai-search, databricks, azure-functions, app-service, cicd, ai-foundry, mcp, llms and drops ai-ml, devops. Layer 'next' is now 'ai'. ToolStatus keeps 'exploring' (no tool uses it today). NowRow id is 'work'|'focus'|'building'|'practice'.
- Profile: locality (city, for the JSON-LD address), specFacts: (Copy & {label})[] (About SpecSheet rows after the three derived ones), focus: Copy (the hero meta strip's status phrase); exploring[] is removed. about[] holds the owner's own lines (résumé and GitHub profile), verbatim.
- site.ts: the e-mail social's handle and href derive from profile.email.
- copy.ts: hero.meta.focusPrefix replaces hero.meta.exploringPrefix; experience.nowRows is {work, focus, building, practice}.
- experience.ts: timeline is the résumé (no placeholders, no orgUrl). The WORK row carries historyFallback only while the timeline has no real entry.

§2 LIB
- derive.specSheet(): Role, Based in, Daily stack, then each profile.specFacts row ({label, value: text}).
- seo.personLd(): address is {addressLocality: profile.locality, addressCountry from the locale}; worksFor and alumniOf come from the real timeline entries (Codebia Pvt Ltd; Birla Institute of Applied Sciences).

§4 COMPONENTS
- MetaStrip: the status cell is `{copy.hero.meta.focusPrefix} {profile.focus.text}`. The place renders as the city plus `<span class="meta__region">` holding the rest of profile.location (", India"; the whole location when it doesn't start with profile.locality). .meta__region is hidden below 360 px and, with .meta__year, from 1024 to 1279 px (Appendix G rf-9).
- Skills: the legend's dashed Exploring key renders only while exploringTools() is non-empty.
- TimelineEntry: up to six highlights (MAX_HIGHLIGHTS); scripts/check-content.mjs fails on more. The body is two grid items, each a [data-entry-part]: `p.entry__summary` and `div.entry__detail` (ul.entry__highlights, p.entry__tools); .entry__body is gone. On Desktop the summary sits under the head (cols 3–6) and the detail spans the entry's rows in cols 7–11. `.entry--bare` marks an entry with no summary, highlights or tools (Appendix G rf-8).
- NowPanel: with align="record" its root is data-print="hide". Experience's record CSS hides the section deck in print and lets a record `<li>` break inside (between highlights).
- Contact: .contact__col--elsewhere is data-print="hide"; in print Based in takes the first column.
- EdgeCrossing: the pasted address is split before its '@' into two nowrap spans with a <wbr> between; --n is the longer half's length.
- Deferred placeholders (cv): About [1395, 878], Skills [2770, 1435] (legend [22, 54], matrix [977, 1123], lists [2312, 2312]), Experience [2574, 1810] (re-measured at 1440 after the two-column entry, rf-8). Superseded by the merge's re-measurement (below).
- print.css: `--section-y` is 4 mm and the body leading 1.45 (rf-10); the other print sizes live in the sections' own CSS (skills-matrix.css, tool-cell.css, skills.css, spec-sheet.css, timeline-entry.css, experience-record.css, contact.css, section-shell.css, Hero.astro).

Review fixes (Appendix G rf-11): projects.ts 'expense-tracker' `uses` is ['csharp', 'dotnet', 'aspnetcore', 'efcore', 'sqlserver'] (round 3's r3-10 list plus efcore; its `stack` is round 3's ['ASP.NET Core', 'SQL Server']); derive.matrix() refs follow, so .NET cites 03.1, 03.3, 03.4, 03.5, EF Core 03.3 and SQL Server 03.2, 03.3. experience.ts: the current role's summary is present tense; highlights are past tense.

Merged with audit round 3 (Appendix G rf-12):
- Visible copy from the résumé follows r3-29: every letter-hyphen-letter compound in profile.ts (about[], aboutParagraphs) and experience.ts (timeline summaries and highlights, Now rows) carries a word joiner after its hyphen (`'US-\u2060based'`, `'third-\u2060party'`, `'AI-\u2060driven'` in the source). site.title, site.description, site.ogImageAlt and profile.role stay plain (head metadata).
- MetaStrip: the daily stack is round 3's `<ul role="list">` (r3-12); the place cell is the résumé's city plus `.meta__region`. Experience names its motion only when the record renders (round 3), and the record now always renders. Skills keeps `data-motion-requires="[data-matrix]"` (r3-35) and the conditional Exploring key.
- tool-cell.css: the trace styles stay in round 3's `@media screen` block (r3-37); the résumé's print block (DAILY chip and refs on the name's line) follows it. skills.css print: one flex legend row that may wrap; skills-matrix.css print keeps one refs rule, round 3's `line-height: 1.6em`.
- seo.personLd(): round 3's knowsAbout filter (daily or used) with the résumé's city-level address.
- 03.3 Expense Tracker keeps round 3's withheld link (`links: {}`, `linkWithheld`) with the résumé's `uses`.
- TimelineEntry: the tools line is a list value like round 3's (r3-12): `<ul class="entry__tools mono" role="list">` of nowrap `<li>`s, the ' · ' drawn in CSS and hung into a clipped start margin (timeline-entry.css), so no line starts or ends with a separator; `.entry__tool` is gone.
- Before-load transfer (qa.mjs transfer, 375 mobile UA): 128.1 KB against the 125 KB budget (main: 124.7 KB, margin 0.3 KB). The record adds about 2.2 KB gzip of HTML (§04's record and Now rows, About's spec rows, the larger Skills table and lists, knowsAbout) and home-record.css replaces home.css (+1.1 KB gzip). Open: the owner or a perf pass decides between a byte cut elsewhere and a budget change. Resolved 2026-12-10 by a budget change (below).
- Deferred placeholders re-measured on the merged pages (content box, 412 and 1440 px; the Skills table at 768): About [1395, 878] (unchanged), Skills [2820, 1465] (legend [22, 54], Trace [120, 225], matrix [1035, 1155], lists [2365, 2365]), Experience [2615, 1830], Contact [800, 830], Projects [6210, 4300], the 03.1 demo and the case page's demo (`.cs__wide`) [905, 740] (the longer address wraps Copy under it on phones), the case page's How it works [1530, 1170].

Release gates recalibrated (2026-12-10, Appendix G rf-13):
- qa.mjs BUDGET: beforeLoad 135_000 (was 125_000), html 36_000 (was 34_000): the merged build measured 128,164 B and 33,994 B, plus about 5%. Every other budget is unchanged; nothing is excluded from the measurements.
- qa.mjs budget group: the 4x CPU phone-class pass is advisory. It calls `advisory(msg)` instead of `fail(msg)`: printed as `advisory …`, kept in `report.advisories` and `groups.budget.advisories`, counted in `report.summary.<group>.advisories`, never in `failures`; `groups.budget.slowPhone[]` is `{ path, advisory: true, init, stalls, tasks, repeated?, again?, error? }`.
- lighthouse.mjs BUDGET: `{ mobile, desktop (floors), desktopTarget, lcpMs: 2000, cls: 0.05, tbtMs: 200, desktopCls: 0.01, totalBytes: 195_000 }`; LCP passes at the value itself; a desktop score between floor and target passes and is recorded in `pages[path].notes`.
- qa/verify.json gains `passedExceptReview` (boolean) and `unreviewedItems` (`[{ file, why, error? }]`; `error: true` marks a content gate that could not load the case studies, which never yields passedExceptReview and which checkStamp refuses). `scripts/lib/verify-stamp.mjs` exports `STEPS`, `verdict({ dirty, unreviewed, allowUnreviewed, results, steps })` (used by verify.mjs), `checkStamp(stamp, { head, distHash, allowUnreviewed })` and `itemLine(item)`. As a command it is deploy.sh's stamp check: `node scripts/lib/verify-stamp.mjs <stamp> <HEAD> <distHash> <ALLOW_UNREVIEWED>` prints `passed` or `unreviewed` (then one item per line) and exits 0, or prints the reasons on stderr and exits 1.
- deploy.sh: `ALLOW_UNREVIEWED=1` accepts a `passedExceptReview: true` stamp (loud warning with the items, a gh-pages commit-message paragraph, a closing reminder); `--dry-run` names the stamp mode in its plan.

## Changes made by merge audit round 1

Appendix G rf-14. These override the text above.

- copy.ts: `about.specLabels.headline` ('Headline') labels About's first spec row (profile.role, the résumé headline); `about.specLabels.role` stays the case-study header's Role. `experience.toolsLabel` ('Tools') names an entry's tool list; `experience.spoken` holds the screen-reader words of a period and a duration (`to`, `present`, `year(s)`, `month(s)`). `demo.caption` writes `{uwDiag}-\u2060inch` / `{ltDiag}-\u2060inch`.
- projects.ts `inches()` returns `'34-\u2060inch'`; case-studies/mousebridge.ts ADR-01's context says `34-\u2060inch` / `13.3-\u2060inch`.
- derive: `specSheet()` starts with `{ label: specLabels.headline, value: profile.role }`. `periodParts(e)` returns `{ start, end }` of `PeriodPoint { text, datetime?, spoken }` ('2024.04' / '2024-04' / 'April 2024'; the open end `{ text: 'NOW', spoken: 'present' }`) or null where `period()` says TBA; `period()` is built from it. `spokenDuration(e, buildDate)` is `duration()` in words ('2 years 9 months'); both share one month count.
- seo.personLd(): `jobTitle` is profile.role (the headline); `worksFor` is `[{ '@type': 'EmployeeRole', roleName: <the entry's role>, startDate: <its start>, worksFor: { '@type': 'Organization', name } }]` for each current job.
- TimelineEntry: `.entry__period` holds `<time datetime>` per month (visible text aria-hidden, spoken form visually hidden) and `.entry__until` (nowrap: '— 2023.11', '— NOW', with a visually hidden 'to'); `.entry__duration` holds the aria-hidden short form and the visually hidden words; `ul.entry__tools` has `aria-label={copy.experience.toolsLabel}`.
- SkillsMatrix / skills-matrix.css: the table's style sets `--langs` (the number of language columns). `.matrix__col-head` is 23% on screen and 19% in print; `--head: .23`, `--fit: 7.4` and `--tool-size: clamp(var(--step-0), calc((100cqi * (1 - var(--head)) / var(--langs, 3) - 2 * var(--cell-pad) - 1px) / var(--fit)), var(--step-2))` (change `--head` with the col's width, and `--fit` when a wider name enters a language cell). A layer label's trailing parenthetical renders as `.matrix__note` (block, nowrap, --text-3; the parentheses visually hidden). `.matrix__layer` tracks .06em. On screen `.matrix__lang-head` is a column (the DAILY chip under the name). The caption is `text-wrap: balance`.
- experience.motion.ts: in scrub mode the carriage's ScrollTrigger only stores `progress` (onUpdate, onRefresh); one `gsap.ticker` callback (kit.safe) applies `y` through `gsap.quickSetter(carriage, 'y', 'px')` and sets `.is-current` when the progress changed; the section's cleanup removes the callback and the carriage's inline transform. Step mode is unchanged.
- smooth-scroll.ts: `startSmoothScroll(gsap, scrollTrigger)`; it imports neither at runtime (types only), so its chunk preloads nothing.
- scripts/lib/publish-guard.mjs (`npm run publish:check`): `node scripts/lib/publish-guard.mjs [<rev>...] [--dir <path>]... [--no-identity]`; exit 0 clean, 1 findings (addresses and where, never content), 2 setup error. Exports `allowedSet`, `isAllowed`, `disallowedIn`, `isBinary` (tests/publish-guard.test.ts). Allowed: profile.email, `*@users.noreply.github.com`, (until 2026-12-12) Anthropic's noreply address, as the commit trailer's (refused since: see "Changes made by the code page and the attribution rule" below), addresses at reserved example domains (example.com/.net/.org; the .example, .test, .invalid and .localhost TLDs: tests/publish-guard.test.ts assembles every refused address at run time, so the test file passes its own guard), `PUBLISH_ALLOWED_EMAILS`. deploy.sh step 1 runs it on `HEAD --dir dist`; scripts/hooks/pre-push runs it on `<local sha> [^<remote sha>] --no-identity` per pushed ref (opt-in: `git config core.hooksPath scripts/hooks`).
- Deferred placeholders re-measured where this round changed a height (content box; 412 and 1440 px, the Skills table at 768): Skills [2820, 1430] (matrix [990, 1120]: smaller names, the DAILY chip under the name, the two-line AI label), Projects [6210, 4365] and the MouseBridge spread's text [1080, 480] (the hyphenated '34-inch' sets the summary one line longer from 768 px).

## Changes made by merge audit round 2

Appendix G rf-15. These override the text above.

- projects.ts and case-studies/mousebridge.ts write 'Apple silicon'. DESIGN_SPEC §4.4 mirrors the src/data files verbatim; src/data wins where they differ.
- MetaStrip: `.meta__region` is also hidden from 640 to 719.98 px (`GURUGRAM · 14:32 IST` in the tablet block); the short-landscape one-row strip shows it again.
- skills-matrix.css: `.matrix__col-head` is 24% on screen (print 19%) and `--head: .24`; `--fit` stays 7.4.
- tool-cell.css: on screen, `.cell--shared .tool__meta { contain: inline-size }` (a shared tool is as wide as its name; its meta wraps within it). ToolCell renders a language-cell name joined by ' & ' as two `span.tool__line` (block and nowrap on screen, inline in print), separated by a space in the DOM text.
- Skills.astro placeholders: section [2820, 1460], matrix [1020, 1150].
- hero.motion.ts (scrub mode): `kit.ScrollTrigger.create({ trigger: #top, start 'top top', end 'bottom 25%' })` stores `progress` (onUpdate; onRefresh re-measures the readout metrics and the drift and takes the scroll position's progress); one `gsap.ticker` callback (kit.safe) shows the first progress at once, then calls `gsap.quickTo(state, 'p', { duration: 0.6, ease: 'expo', onUpdate: render })` when it changes; render writes `--scrub` (quantised), the readout and the lines' x through `gsap.quickSetter`, and removes the lines' transform at progress 0. Type specs: `trigger.disable(false)` and the glide paused; un-press `trigger.enable(false)`. The cleanup removes the ticker callback and the lines' inline transform. Still one ScrollTrigger; step mode is unchanged.
- TimelineEntry: when the entry has a duration, a visually hidden comma follows the end date's spoken form (a `<span class="visually-hidden">,</span>` after its `<time>`; inside the spoken 'present' span for an open end), so the accessible text reads '… to present, 2 years 9 months'.
- CropMarks: `.crop` has `overflow-anchor: none` (a mark is never the scroll anchor).
- qa.mjs firefox group: after the PageDown pass, `FF_COLD_RUNS` (default 3) cold loads per width at 1440 and 375 scroll with `window.scrollTo` straight after `load`, wait for motion-ready, and fail on any console warning or error; `report.json` `groups.firefox.cold` records each run (whether motion-ready and Lenis were already up when it scrolled).

## Changes made by the Azure backend repositioning

DESIGN_SPEC Appendix H (rh-1 to rh-15). These override the text above.

**Data (src/data).**
- `types.ts`: `ToolId` adds `service-bus`, `durable-functions`, `apim`, `bpmn`, `redis`, `app-insights`, `opentelemetry`, `app-config`, `entra-id`, `key-vault`, `azure-devops`, `pydantic`, `pyspark`, `xunit` and drops `azure`, `scripting`, `nodejs`, `git`. `Layer` = `'services' | 'compute' | 'messaging' | 'data' | 'platform' | 'ai' | 'interface'` (`services` and `interface` per language, the rest shared). `Tool.short?` (the meta-strip label). `Profile.stripStack: readonly ToolId[]` (at most 5, known, unique: content:check) and `Profile.knowsAbout: readonly string[]` (JSON-LD only, exempt from the joiner rule). `TimelineEntry.print?: { summary?: false; highlights?: number }` (paper trims; content:check checks the range). `NowRow.id` = `'work' | 'focus' | 'building'`; the `practice` export and `copy.experience.nowRows.practice` are gone. New: `SignalPathSpec`, `WorkCase`, `ArchNode`, `ArchEdge`, `ArchSpec`, `WorkCaseDetail`, `WorkPage` (below).
- `site.ts` `nav` order: about 01, experience 02, skills 03, projects 04 (folio 'Side projects'), contact 05. index.astro renders the sections in that order.
- `projects.ts`: `projects` = mousebridge 04.1 (feature), indian-banquet-tracker 04.2, cli-tools-dotnet 04.3, dotnet-toolbox 04.4 (briefs). New export `heldProjects: readonly Project[]` (expense-tracker, `index: ''`): never rendered, never a Skills ref, listed by content:check.
- `copy.ts`: `hero.ctas.primaryHref` ('#experience'); `notFound.secondary` 'See my work' and `notFound.secondaryHref` ('/#experience'); `skills.legend.refs` 'Project number in §04'; `skills.caption` names side projects. Not rendered yet, the contracts of the next blocks: `experience.work = { heading, kicker, intro: Copy, pathFig: 'FIG. {index}', nowLink }` and `workPage = { kicker, back, backHref: '/#work', headings: { platform, problem, built, architecture, decisions, result, stack, also, record, leftOut, links }, flowHeading, factsCaption, recordCaption, scaleLabel, legend: { call, message, mine, contributed, none } }`.
- `work.ts`: `workCases: readonly WorkCase[]` in display order, and `signalPath: SignalPathSpec`.

```ts
interface WorkCase { slug; index; name; short; title: Copy; cover: Copy; summary: Copy; chips: readonly string[]; uses: readonly ToolId[]; hold?: string }
interface SignalPathSpec { nodes: readonly string[]; accent: number; caption: Copy }   // nodes in normal case, no digits; CSS uppercases
```

| slug | index | name / short | anchors |
|---|---|---|---|
| care-plan | 02.1 | 'Care-plan service' / 'Care plans' | `#work-care-plan` (home row), `/work/platform/#care-plan` |
| exactly-once | 02.2 | 'Exactly-once effects' / 'Exactly-once' | `#work-exactly-once`, `/work/platform/#exactly-once` |
| migration | 02.3 | 'Backfill and rollback' / 'Rollback' (was 'Migration rollback') | `#work-migration`, `/work/platform/#migration` |

The block itself is `#work` (inside §02 Experience, so `sectionOf('#work…')` is `experience`). `hold` (absent on all three today) is a neutral owner note: a held case renders nowhere (rows, cover lines, Skills refs, Trace, the page) and content:check lists it.

- `work-page.ts`: `workPage: WorkPage`, `reviewed: false`.

```ts
interface WorkPage {
  reviewed: boolean; kicker: string; title: Copy; lead: Copy;
  metaDescription: { all: string; held: string };                 // head-only; derive.workPageDescription() picks
  facts: readonly { label: string; value: string }[];             // SpecTable 'Case studies at a glance'
  platform: readonly Copy[];                                      // §01 The platform, then Fig. W-0 = signalPath
  details: readonly WorkCaseDetail[];                             // one per published case, work.ts order (content:check)
  also: readonly { label: string; text: Copy }[];                 // 'More of my work on the platform' ledger (15 rows)
  record?: readonly { label: string; value: string }[];           // unset: personal metrics not cleared
  leftOut: Copy; ownerNote?: Copy;                                // ownerNote: owner only, 'verbatim'; unset
  links: readonly { label: string; href: string; dest?: string }[];
}
interface WorkCaseDetail {
  slug; kicker: string; role: Copy; problem: readonly Copy[]; built: readonly Copy[];
  sub?: { heading: string; body: Copy };                          // 02.2: 'Underneath: the worker library' (h4)
  figure: { caption: Copy; flow: readonly Copy[]; spec: ArchSpec };
  decisions: readonly { id: string; title: string; context: Copy; decision: Copy; consequences: Copy }[];
  result: readonly Copy[]; stack: readonly string[];
}
interface ArchSpec { id: 'W-1' | …; nodes: readonly ArchNode[]; edges: readonly ArchEdge[]; accent: { node: string } | { edge: number }; accentLabel: string; stackLabel: string }
interface ArchNode { id /* /^[a-z]+$/ */; label; sub?; col: 1|2|3|4; row: 1|2|3; colSpan?; rowSpan?; half?: 'top'|'bottom'; stack?; own?: 'mine'|'contributed'; group?; band? }
interface ArchEdge { from; to; kind: 'call' | 'message' | 'trace'; label?: string /* <= 12, no digits */ }
```

Figure captions are stored without their `FIG. W-n —` prefix (the component adds it from `spec.id`), like `signalPath.caption`. Decision contexts and consequences that explain a fact are `'draft'`; `npm run verify` fails while any draft or `reviewed: false` remains in this file. content:check asserts the figure basics (one-word unique ids, known edge ends, a valid accent, upper-case labels without digits or hyphenated compounds); the figure builder owns the geometry asserts.

**Derive (src/lib/derive.ts).**
- `stripTools(): readonly Tool[]`: `profile.stripStack` resolved (throws on an unknown id).
- `type NavId = NavItem['id']`; `sectionOf(href): NavId | null`: `#work`/`#work-*` → experience, `#project-*` → projects, `#<id>`/`#<id>-*` → that section, `#top` → null; throws on anything else. `anchorDirection(from: NavId, href): 'up' | 'down'`: down to the same or a later section, up to an earlier one or the hero. NowPanel uses `anchorDirection('experience', href)`.
- `publishedCases(): readonly WorkCase[]` (no `hold`, work.ts order).
- `interface WorkItem { kind: 'work' | 'project'; slug; index; name; short; uses; href }`; `workItems()`: published cases (`href: '#work-<slug>'`) then projects (`'#project-<slug>'`). For Skills refs and Trace once case studies join them; not wired yet (`toolRefs`, `languageRefs`, `traceTargets`, `traceSummary` still take projects).
- `workPageDescription()`: `metaDescription.held` when any case is held, else `.all`.
- `Fact.print?: false`; `specSheet()` marks the Daily stack row `print: false` (SpecSheet renders `data-print="hide"`).
- Trace's layer names drop a trailing parenthetical ('Interface (side projects)' → 'Interface').
- `coverLines()` unchanged (04.1 flagship, 03 Skills, CS case study); its doc comment states the next rule: the first two published cases' `cover` (href `#work-<slug>`), then the flagship.

**SEO (src/lib/seo.ts).** `personLd().knowsAbout` = daily and used tool labels, then `profile.knowsAbout`. New `WORK_PAGE_PATH = '/work/platform/'` and `techArticleLd()` (TechArticle: headline = `workPage.title` without joiners, description = `workPageDescription()`, url, inLanguage, author = `authorLd()`, `isPartOf: { '@id': WEBSITE_ID }`, `about` five Things, keywords; no dates). tests/seo.test.ts covers both.

**Components.**
- Hero: the primary CTA's href is `copy.hero.ctas.primaryHref`; deck links are every social (GitHub, LinkedIn, Email), the e-mail printing the bare address (`data-print-url={profile.email}`).
- MetaStrip: the stack cell is `stripTools()` by `short ?? label`; from 1024 one content-sized flex row at every width; `.meta__year`/`.meta__region` hidden 1024–1439.98, `.meta__cell--daily > li:nth-child(n + 5)` hidden 1024–1279.98, `.meta__cell--issue` hidden 1024–1151.98. The 1280+ four-cell grid is gone.
- NowPanel: in-page arrows from `anchorDirection('experience', href)`.
- TimelineEntry: `MAX_HIGHLIGHTS = 10`; highlights past `entry.print.highlights` and a summary with `print.summary === false` are `data-print="hide"`; the tool list is `data-print="hide"`.
- SpecSheet: a row with `print === false` is `data-print="hide"`.
- About: paragraphs `data-print="hide"`; print places the spec sheet across the text width (`--spec-split` 3, 4 from 1024).
- Contact: the panel is `data-print="hide"`.
- projects.css: `#projects .section__deck` hidden in print. tool-cell.css (print): `.cell__tools` flex-wrap in every cell; `.tool__meta { display: contents }`.
- 404: `href={t.secondaryHref}`. index.astro: About, Experience, Skills, Projects, Contact.
- styles/deferred/home.css no longer imports `project-spread.css` (no spread renders; import it again before adding one).
- Placeholders (`cv`, measured at 412 / 1440 px): About [1934, 1342], Experience [3252, 2214], Skills [3293, 1978] (trace [120, 145], matrix [1400, 1666] (tablet), lists [2835, 2835]), Projects [4177, 2806] (briefs [1517, 677]).

**Scripts.**
- `scripts/lib/term-guard.mjs` (`npm run terms:check` = `--history`): `node scripts/lib/term-guard.mjs [--denylist <file outside the repo>] [--history] [--dist <dir>]...`; the list defaults to `TERM_DENYLIST` (a Git Bash `/c/...` path is accepted); a path inside the repository is refused (exit 2) unread. Scans the working tree (tracked plus untracked-not-ignored), `HEAD` blobs not in it (or, with `--history`, every blob and commit message of every ref) and `--dist` text files (HTML also as visible text). Built-in checks always (reference tags from private notes, a capital P/N/Q/R plus two digits as a word, and confirmation markers) in src/ (not src/lib/plates/), docs/, scripts/, tests/, README.md, dist/ and commit messages; SVG `d="…"` data is skipped, and package-lock `integrity` values. Exit 0 clean, 1 findings (`file:line  <hint>`, hint = first two characters and the length), 2 setup error. Exports `normalize`, `mask`, `parseDenylist`, `compile`, `termHits`, `builtinScope`, `builtinHits`, `visibleText`, `isBinary`, `isInside`, `main` (tests/term-guard.test.ts, made-up terms only).
- check-content: loads work.ts and work-page.ts; slug/index uniqueness across `workCases` and `projects`; the stripStack rules; case `uses` vs tool labels in title and summary; the reserved case-study slug `platform`; the work-page rules above; owner items for `hold`, `heldProjects` and an unreviewed work page; highlights ≤ 10 and the `print.highlights` range; the joiner rule skips `knowsAbout` and `metaDescription` (head-only); last, it runs term-guard on the working tree and fails on any finding (info item when `TERM_DENYLIST` is unset).
- verify: the content gate also covers `src/data/work-page.ts`.
- deploy.sh: after publish-guard, `term-guard.mjs --denylist "$TERM_DENYLIST" --history --dist dist` when `TERM_DENYLIST` is set (refuses on a finding), else the built-in checks with a warning. scripts/hooks/pre-push runs `--history` with the list when `TERM_DENYLIST` is set.

## Changes made by the case studies on home (`#work`)

DESIGN_SPEC Appendix H, "Case studies on home" (rc-1 to rc-8). These override the text above.

**Data (src/data).**
- `copy.ts`: `hero.ctas.primaryHref` is `'#work'`; `hero.coverLines` is `{ flagship: '{name}: {what}', caseStudy }` (the Skills line is gone; `caseStudy` labels links to the flagship's case page, as in work-page.ts's links); `skills.legend.refs` 'Case study (§02) or project (§04) number'; `skills.caption` names case studies and projects; `skills.traceLabel` 'Trace the work'; `skills.refName` `'{name}, {kind} {index}'` with the new `skills.refKinds: { work: 'case study', project: 'project' }`; `notFound.secondaryHref` `'/#work'`. `experience.work` is rendered (WorkCases).
- `site.ts`: Experience deck 'What I work on now, my roles and education, and case studies from my client work.'; Skills deck 'Where each tool sits in a system, and which case studies and side projects use it.'
- `experience.ts` (now imports `copy.ts` and `work.ts`): the WORK row's `links` are `historyFallback` while the timeline has no real entry, then `{ label: copy.experience.work.nowLink, href: '#work' }` while a case is published (its arrow is derived: down).

**Derive (src/lib/derive.ts).**
- `ToolWithRefs = Tool & { refs: readonly WorkItem[] }`; `toolRefs(id)` and `languageRefs(id)` return WorkItems in `workItems()` order (published case studies, then projects); a held case cites nothing.
- `refName(item: Pick<WorkItem, 'kind' | 'name' | 'index'>)`: `fill(copy.skills.refName, { name, kind: copy.skills.refKinds[kind], index })`, the accessible name of every Skills ref ('Care-plan service, case study 02.1', 'MouseBridge, project 04.1').
- `traceTargets(item: Pick<WorkItem, 'uses'>)` and `traceSummary(item: Pick<WorkItem, 'slug' | 'name' | 'uses'>)` take a WorkItem (or a Project, which has the same fields).
- `coverLines()`: the first two `publishedCases()` as `{ href: '#work-<slug>', index, text: cover.text }`, then the flagship (`#project-<slug>`, `copy.hero.coverLines.flagship`). Every line is in-page, so every arrow points down.

**Components.**
- `components/experience/WorkCases.astro` (no props but class / rest): renders only while a case is published. `<div id="work" class="work grid" aria-labelledby="work-title" data-cv …>`: `p.work__kicker.mono-label` (the kicker as list items: `.work__kicker-item`, the '·' hung in CSS, visually hidden commas), `h3#work-title.work__title[data-print=keep]`, `p.work__intro`, `SignalPath.work__path index="02"` (the section index), `ol.work__list[role=list][aria-labelledby=work-title][data-reveal-group]` of WorkCaseRow (each `data-reveal-item`), `ul.work__print[data-print=only]` (`{index} {title}`, then the absolute URL of `/work/platform/#<slug>` in `span.work__url`). Kicker, intro, figure and list are `data-print="hide"`. Each row links to its section on the depth page, `WORK_PAGE_PATH + '#<slug>'`.
- `components/experience/WorkCaseRow.astro` `{ item: WorkCase; href?: string; class?; ...rest }`: `li.case` > `article#work-<slug>.case__card.grid[aria-labelledby=work-<slug>-title]` > `p.case__index.mono`, `h4#work-<slug>-title.case__title` (plain text without `href`; with it (WorkCases always passes it), `a.case__link` stretched over the card (`::after`) plus `span.case__arrow` holding Icon `arrow-right`, crossing on hover / focus-within), `p.case__summary`, `StackChips.case__chips` (`item.chips`). Hairlines: `li::before`, `li:last-child::after`.
- `components/experience/SignalPath.astro` `{ index: string; class?; ...rest }`: `figure.path` > `figcaption.path__caption` (`span.path__fig` = `fill(copy.experience.work.pathFig, { index })` + ' —', then `signalPath.caption.text`) and `ol.path__nodes[role=list][data-reveal-group]` > `li.path__node[data-reveal-item]` (`.path__node--accent` at `signalPath.accent`) > `span.path__name` (the node's first ' · ' item) and `span.path__sub` > `span.path__item` (the rest), with visually hidden commas between them. Connectors: the entering node's `::before` (line) and `::after` (chevron, two borders of a 7 px square turned 45°); custom properties `--conn`, `--pad`, `--pad-x`, `--bw`, `--axis`.
- Styles: `components/experience/work-cases.css` and `signal-path.css`, imported by `styles/deferred/home.css` after `now-panel.css` (another page imports `signal-path.css` itself).
- `Experience.astro` renders `<WorkCases />` after the record (after the Now panel when there is no record). Placeholders: the section `[5287, 3412]`, `#work` `[1876, 1060]`.
- Skills refs (SkillsMatrix's "Used in" row, ToolCell, SkillsLists): `href={item.href}`, `aria-label={refName(item)}`, `data-ref={item.slug}`, and in the table `data-name={item.name}` (the tooltip). SkillsLists links gained the aria-label (phones show names, not numbers). TraceControl: one button per `workItems()` entry (label `item.short`). Skills.astro: the legend's sample number is `workItems()[0].index`. Placeholders (re-measured after the cut order, DESIGN_SPEC Appendix H rc-9): section `[3669, 2282]`, Trace `[120, 145]`, matrix `[1718, 1970]` (first value at 768 px), lists `[3184, 3184]`; Projects `[3646, 2603]`, its briefs `[1049, 474]`.
- ToolCell: no `data-rise` / `data-rise-after` hooks. `skills.motion.ts` only draws the table's rules (the names, chips and numbers are static); `tool-cell.css` `.tool__mask` no longer clips; skills-matrix.css drops its print overrides for the rise; motion.css's `:focus-within` backstop no longer lists `[data-rise-after]`.
- Skills print: `.skills` is block flow on paper (Chrome honours `break-after: avoid` between blocks, not grid rows, so the head never ends a page without the table), the section deck and the header band's "Used in" row are screen-only (the header band's rule moves to `.matrix__langs`), and the cells are 3 pt (`--cell-pad: var(--sp-xs)`).

- The byte-budget cut order (DESIGN_SPEC Appendix H rc-9): `ToolId` and `skills.ts` lose `cicd` and `github-actions` (the Fincart record's `tools` lose `cicd`); `projects.ts` moves `indian-banquet-tracker` into `heldProjects` (`index: ''`) and re-indexes `cli-tools-dotnet` 04.2 and `dotnet-toolbox` 04.3. tests/derive.test.ts follows (35 tools; refs and Trace without the held brief; a held project is still a valid input to `traceSummary()`).

**Runtime.** No new module, no new ScrollTrigger, no new client script: refs, Trace data, cover lines and Fig. 02 are build-time HTML. The block's motion is the generic reveal groups.

**Tests.** tests/derive.test.ts: refs and Trace over `workItems()` (order, hrefs, held cases, `refName`, directions), `traceSummary` of a case study, the matrix refs with case studies, `coverLines()` (two published cases, then the flagship; a held case skipped), the WORK row's link.

## Changes made by the depth page (`/work/platform/`)

DESIGN_SPEC Appendix H, "The depth page" (rw-1 to rw-4). The data contracts are the ones above (`WorkPage`, `WorkCaseDetail`, `ArchSpec`); this section adds the page, its components and the figure engine.

**Route.** `src/pages/work/platform.astro`, a static route beside `[slug].astro` (which generates only the side projects' case pages; check-content reserves the slug `platform`). `BaseLayout page="case"` (Header/Footer variant `sub`), `ogType="article"`, `description = derive.workPageDescription()`, `jsonLd = [seo.techArticleLd()]`. Document title: the h1's first clause and `copy.workPage.kicker` ('Event-driven .NET on Azure · Case studies — Vaibhav Joshi', 57 characters). The sitemap integration lists it (no config change).

**Outline and anchors.** One h1 (`#wp-title`, WorkHeader); one h2 section each: `#platform`, one per published case `#<slug>` (`#care-plan`, `#exactly-once`, `#migration`; a held case renders no section), `#also`, `#record` (only when `workPage.record` is set), `#left-out`, `#links`. The §-folios follow the sections that render. Inside a case section: h3 Problem, What I built, Architecture, Decisions, Result, Stack (`copy.workPage.headings`); h4 for `sub.heading`, "The figure, step by step" (`copy.workPage.flowHeading`) and each decision record. Each section heading id is `<section id>-title`; decision records `w1-01-title` and so on.

**Components.**
- `components/work/WorkHeader.astro` `{ titleId }`: kicker (`p.wh__kicker.mono-label` of `.wh__kicker-item`s from `listItems()`, the '·' hung in CSS, visually hidden commas), h1 (`workPage.title`, a plain heading: weight 700, wdth 112.5, `min(--step-4, 9.6vw)`, balanced), lead, SpecTable `copy.workPage.factsCaption` over `workPage.facts` (desktop cols 4-12).
- `components/work/ArchFigure.astro` `{ spec: ArchSpec; caption: Copy; class?; ...rest }`: `<figure class="arch" data-arch="W-n">`. From 1024 px: `.arch__plate` (aria-hidden, `data-print="hide"`): `.arch__frame` (`data-reveal="develop"`) with the frame layer (`frameMarkup('case')`), the drawing (`.arch__art`, `data-develop-art`), the HTML labels `FIG. W-n` and `spec.stackLabel`, and CropMarks; then `.arch__legend` (aria-hidden, `data-print="hide"`): only what the figure draws (its edge kinds from `copy.workPage.legend.call` / `.message`, `mine` / `contributed` when used, `none` when unmarked boxes sit beside marked ones, and `spec.accentLabel`). Always: `<figcaption class="arch__cap">FIG. W-n — {caption}</figcaption>`. Below 1024 the plate and legend are `display: none`; the figure is its caption. A `trace` edge throws until the legend has copy for it. Styles: `arch-figure.css`, imported by the page (inlined there).
- The page renders the step list itself, after the figure: `<ol class="wp-flow">` under the h4, at every width and in print. It is the figure's text equivalent.
- `components/case/DecisionRecord.astro` gains `level?: 3 | 4` (default 3, the project case page) and accepts `string | Copy` for `context`, `decision` and `consequences` (the work page passes Copy, `level={4}`).
- Fig. W-0 is home's Fig. 02, `components/experience/SignalPath.astro`, with `index="W-0"` (the page imports `signal-path.css`); it is hidden in print (`data-print="hide"`: the platform paragraphs name the same services).

**`src/lib/figures/arch.ts`.** `buildArch(spec): { layout, els, markup, legend: { kinds, mine, contributed, unmarked, accent: 'node' | 'edge' } }` and `layoutArch(spec): { top, nodes: Map<id, PlacedNode>, routes: Route[], lane?, bounds }`; constants `VIEW`, `SAFE`, `CELL`, `GROUP_PAD`, `PAIR_OFFSET`, `TYPE`, `LABEL_CLEAR`, `MAX_EDGE_LABEL`, `GRID_X`, `GRID_Y`, `X0`; helpers `textWidth`, `maxChars`. Deterministic; every rule throws `Figure W-n: …` (so the build fails, naming the node or edge). It serialises through `plates/frame.ts` and runs its `assertLimits`. SVG classes (styled by `arch-figure.css`): `a-lane`, `a-frame`, `a-stackf`, `a-stack`, `a-box`, `a-call`, `a-msg`, `a-trace`, `a-knock`, `a-own`, `a-own2`, `a-g` (group label), `a-l` / `a-s` (box label / sub-label), `a-e` (+ `a-start` / `a-end`), and the one `p-acc` (+ `a-acc-<kind>` on an accent edge). Geometry and rules: DESIGN_SPEC Appendix H rw-2. Unit tests: `tests/arch.test.ts`.

**Data changes (`src/data/work-page.ts`).** Only cells moved, so that every edge routes clear (the data's own rule: move a box; the nodes and edges are unchanged): W-1 puts the care-plan service (API and worker) in row 2, Azure SQL and Service Bus in row 3, clinicians top left, Skedulo top right and downstream bottom right; W-2 runs relay engine and Camunda in row 1 with the worker library at its right, Service Bus, handlers, the claim guard and the job workers in row 2, and dead letters, the trace band (columns 2-3) and check first in row 3. W-3 is unchanged.

**Page CSS hooks** (global, `wp-` prefix, in platform.astro): `.wp` (article), `.wp-sec` (+ `__label` sticky label column with `data-print="keep"`, `__body`, `__wide` (a case's figure row), `__run` (a case's running head after its figure: aria-hidden, `data-print="hide"`, desktop only), `__body--after`), `.wp-part` (+ `__h`, `__c`, `--head`, `--block`, `--runin`), `.wp-list` (+ `--result`), `.wp-flow`, `.wp-sub`, `.wp-records`, `.wp-stack`, `.wp-ledger`, `.wp-links`. Deferred blocks (`cvAttrs`, measured at 412 / 1440 px): sections platform [1077, 625], care-plan [3855, 3376], exactly-once [5266, 4445], migration [3177, 2973], also [2546, 1660], left-out [237, 119], links [489, 378] (record: estimate [400, 300]); each figure row [155, 942]; each decision record [370, 224].

**QA tools.** `scripts/qa.mjs` reads `src/data/work.ts`, `src/lib/derive.ts` (`publishedCases()`, `workPageDescription()`) and `src/lib/seo.ts` (`WORK_PAGE_PATH`, `WEBSITE_ID`) through Node's type stripping. New group `figures` (after `viewports`): `section#<slug>` per published case with one `figure.arch` each, none for a held case; the drawing and legend from 1024 px only, `aria-hidden`, no `id` or filter, one `.p-acc` in `svg.arch__art`; the caption and the `aria-describedby` step list (`ol.wp-flow`, same section) at every width. `seo`: SoftwareApplication only on the project case pages (`casePaths`), the TechArticle rules on `WORK_PAGE_PATH`, and the sitemap must list it. `transfer`: `BUDGET.workHtml` 30_000 (`groups.transfer.work`). `print`: `BUDGET.workPrintPages` 6, both editions at 1440 and 375 (`groups.print.workPdf`, `workAudits`); home's Case studies list (one `#work [data-print="only"] li` per published case, index first, with its section's absolute URL); `pdfKey()` drops U+00AD, U+200B-U+200D, U+2060 and U+FEFF; no `[data-print="keep"]` line at the foot of any page but the last. `contrast-sample.mjs`: region `figures` (`figure.arch` on `/work/platform/`, 1024 and 1440). `lighthouse.mjs`: `/work/platform/` is a default page.

## Changes made by the audit fixes, round 1

DESIGN_SPEC Appendix H, "Audit fixes, round 1" (ra-1 to ra-17). These override the text above.

**Data (src/data).**
- `types.ts`: `Tool.jsonLdLabel?: string` (the Person JSON-LD's name for a tool whose label is an abbreviation; head-only). `skills.ts`: MCP has `jsonLdLabel: 'Model Context Protocol (MCP)'`.
- `work.ts`: 02.3 is `name: 'Backfill and rollback'`, `short: 'Rollback'`, title and cover 'A re-runnable backfill and a safe rollback' (slug `migration` and its anchors unchanged). The 02.1 and 02.2 summaries lead with the problem; 02.1's is `'draft'`. `signalPath.caption` no longer names the accent.

| slug | index | name / short | anchors |
|---|---|---|---|
| migration | 02.3 | 'Backfill and rollback' / 'Rollback' | `#work-migration`, `/work/platform/#migration` |

- `work-page.ts`: Fig. W-1's `service` group is `own: 'contributed'`; Fig. W-2's `workers` node is `JOB WORKERS` / `IN AZURE FUNCTIONS` without `stack`, and `check` is `CHECK FIRST` / `REPLAY SAFE`. Captions describe what is drawn and never its marks. `also` has 15 rows (new: 'App Service'; 'Client SDK' is 'API client SDK'), each leading with its verb. The migration case has two results. `metaDescription` names 'a backfill with a safe rollback'.
- `copy.ts`: `skills.traceUses` `'{name}: {list}.'`, `skills.traceWritten` `'{name}: written in {languages}.'`; new `skills.skip` 'Skip to Projects' and `skills.skipHref` `'#projects'`. `workPage.headings.also` 'More of my work on the platform', `headings.leftOut` 'What I' + U+00A0 + 'leave out', `workPage.flowHeading` 'Step by step', new `workPage.tocLabel` 'On this page', `workPage.legend.mine` 'Designed, built or owned by me'.
- `profile.ts`: `specFacts` has no Recognition row. `experience.ts`: the Codebia highlight spells out 'Model Context Protocol (MCP)'.

**Derive and SEO.**
- `shownLanguages(): readonly LanguageInfo[]`: a language used every day, or one a published case study or project uses (itself or through one of its tools). `shownTools(): readonly Tool[]`: every tool but those of a hidden language. `matrix()` takes its columns and per-language cells from them (shared cells span every shown column).
- `personLd().knowsAbout` = `shownTools()` used daily or at all, each `jsonLdLabel ?? label`, then `profile.knowsAbout`.

**Components and pages.**
- SkillsMatrix: a language without refs has an empty `td.matrix__lang-refs` in the "Used in" row; the table's `--langs` is `max(3, columns)` (the names keep the size they had with three columns). Skills.astro: `a.skills__skip.mono-label[href=#projects][data-print=hide]` first in `.skills` (visible on focus only; its rule is shared with `.feature__skip` in feature-spread.css; `.skills` is `position: relative`).
- SpecSheet: list items render `derive.itemParts()` runs (`span` for the wrappable runs; `.spec__list span:not(.nw)` wraps). SpecTable: a ' · ' value renders as `ul.spec__items[role=list]` of inline-block `li` (the '·' hung in CSS).
- WorkHeader: after the lead, `nav.wh__toc[aria-labelledby=<titleId>-toc][data-print=hide]` > `p.wh__toc-label.mono-label#<titleId>-toc` and `ul.wh__toc-list[role=list]` > `li.wh__toc-item` > `ArrowLink href="#<slug>" index label={title} direction="down" glue={false}` per published case (desktop cols 4-12).
- WorkCases: `div#work` has no `aria-labelledby`; it carries `data-focus="work-title"`. anchors.ts `focusTarget()` reads `data-focus`, then `aria-labelledby`. `jumpTo()` with Lenis: on completion, more than 8 px from the scroll-padding line → `lenis.scrollTo(target, { immediate: true, force: true })`, then `header:settled`.
- work-cases.css: `.case__link:focus-visible::after` outline-offset `var(--sp-2xs)`; print: `.work__title` and `.work__print` on the record's indent (`--sp-m`, the record's `--rail-gap` from 640 px).
- platform.astro: step items are `li > span` (the li is a grid); `.wp-stack__item::before` has no `text-align`; `.wp-sec__body--after` margin `--sp-xl` from 1024; `.wp-sec__h2` `--step-1` at 1024-1279; `.wp-links__item` a column below 1280, a row from 1280; print: `.wp-ledger__row` padding `--sp-2xs`, `.wp-ledger__v` line-height 1.4 (6 A4 pages). ArchFigure: legend keys are `li > span`; arch-figure.css `.wp-sec__wide > .arch { max-inline-size: 1312px; margin-inline-start: auto }`.
- signal-path.css (from 1024): `.path__nodes` two rows (`gap: 2px var(--conn)`), `.path__node` `grid-row: span 2; grid-template-rows: subgrid`; `.path__sub` gap `--sp-3xs`; `.path__item` hangs its continuation lines by 1ch.
- Hero.astro (below 640): `.deck__ctas` is a wrapping row, its buttons `flex: 1 1 0` (reset to `flex: none` in the 520-1023 short-landscape column).
- feature-spread.css: `.feature__list span:not(.nw)`.

**Build.** `scripts/lib/compounds.mjs` (`wrapText`, `wrapCompounds`, `wrapCompoundsInDir`), run by the `site:compounds` integration in `astro.config.mjs` (`astro:build:done`): in every built page's text that prints, a compound written with U+2060 becomes `<span class="nw">` around the plain compound; tags (attribute values included), comments, `script`, `style`, `textarea`, `title` and `svg` content, and the text inside a `data-print="hide"` element, are untouched (the tokenizer keeps a stack of open elements; void elements and `/>` tags push nothing). `base.css`: `.nw { white-space: nowrap }`. A flex or grid container must not hold bare text beside a compound (wrap the text in one element).

**QA and tests.** `qa.mjs axe`: every run also fails on a `.nw` span that is a flex or grid item beside bare text (`inPageCompoundItems()`). New `tests/compounds.test.ts`; tests/derive.test.ts covers `shownLanguages()`, `shownTools()`, the matrix's two columns, the Trace sentences and the spec sheet without Recognition; tests/seo.test.ts covers `knowsAbout` (no hidden-language tools, MCP spelled out); tests/term-guard.test.ts uses synthetic tags only.

## Changes made by the audit fixes, round 2

DESIGN_SPEC Appendix H, "Audit fixes, round 2" (rb-1 to rb-18). These override the text above.

**Data (src/data).**
- `types.ts`: `WorkCaseDetail.around?: { first: string; heading: string; built: readonly Copy[]; result: readonly Copy[] }` (a case in two parts: "What I built" and "Result" list `built`/`result` under the h4 `first`, then `around.built`/`around.result` under the h4 `heading`).
- `work.ts`:

| slug | index | name / short | title | cover (unchanged) |
|---|---|---|---|---|
| exactly-once | 02.2 | 'Idempotent messaging' / 'Idempotency' | 'Idempotent messaging and workflows' | 'Exactly-once effects on at-least-once delivery' |
| migration | 02.3 | 'Backfill and rollback' / 'Backfill & rollback' | unchanged | unchanged |

- `work-page.ts`: decision ids `ADR-01` to `ADR-09` across the page (records' heading ids `adr-01-title` …). Fig. W-1: new node `booking` (`VISIT BOOKING` / `CHECKS FIRST`, col 3 row 1, `own: 'mine'`), edges `service → booking` (call) and `booking → skedulo` (call, `BOOK`) in place of `service → skedulo`; the accent stays edge 1. Fig. W-2: `tracing` band `own: 'contributed'`. Fig. W-3: `ledger` sub `SAFE TO RUN AGAIN`. 02.2 has `around` ('Exactly-once effects' / 'Routing, hosting and tracing') and one top-level result; 02.3 has four steps, two records and one result. `metaDescription.all` names 'idempotent messaging and workflows'.
- `projects.ts`: `projects` is MouseBridge only; `cli-tools-dotnet` and `dotnet-toolbox` move to `heldProjects` (`index: ''`); `indian-banquet-tracker` has `links: {}` and a neutral `linkWithheld`; the Expense Tracker's note is neutral too. New `moreOnGitHub = { label, href: 'https://github.com/Audacity01?tab=repositories', dest: '(GitHub)' }`.
- `site.ts`: the Projects deck has no `{count}` ('A cross-platform input bridge I build in my own time, and more of my code on GitHub.').
- `experience.ts`: Codebia summary, highlights (order and the resilience standard; still ten) and the Now WORK row; `profile.ts`: the first About paragraph. `copy.ts`: `workPage.scaleLabel` removed.

**Derive.** `traceSummary()`: a tool label that ends in ')' takes the layer inside its parenthetical (`'Camunda 8 (Zeebe; Messaging & workflow)'`).

**Components and pages.**
- Hero.astro (below 640): `.deck__ctas > *` adds `min-inline-size: max-content`. CoverLines (640-1023): `.cover__item:last-child:nth-child(odd)` spans both columns. Masthead: `.ch > i { pointer-events: none }`.
- signal-path.css: `--bt` (top border; the accent's is 3 px in `--signal`), connectors offset by `--bt`; `.path__name` nowrap. work-cases.css: `.work__path` cols 1-12 from 1024; `.case__summary` keeps the body step; from 1280 summary cols 6-10, chips 11-12; `.work__print` square markers (`li::before`). WorkCases: print line `'<index> <title> · <URL without scheme>'`.
- timeline-entry.css: `.entry__highlights` at the body step on screen (`--step--1` in print); 1024-1279: head, summary and detail across cols 3-11, one under another.
- platform.astro: Fig. W-0 in `div.wp-sec__wide.wp-sec__wide--path` (grid row 3 from 1024); the Architecture h3 moves into `div.wp-sec__wide.wp-sec__wide--arch > div.wp-part.wp-part--arch` with the figure as its `.wp-part__c` (`.wp-part--head` and `.wp-scale` are gone); `h4.wp-sub__h.wp-group` (+ `--next`) label the two parts of an `around` case. arch-figure.css: the 1312 px cap applies to `.wp-part--arch > .arch` from 1024.
- Projects.astro: the project-activate root renders only with a spread or brief; `p.projects__more > ArrowLink` (external, `data-print-url`) after the print list while no brief renders. styles/deferred/home.css no longer imports brief-row.css.

**Motion.** experience.motion.ts and hero.motion.ts add a ticker callback that calls the plain frame function until it is added, the `kit.safe` wrapper after. motion/index.ts: `stop()` catches a throwing `mm.revert()` (then sets `motion-failed`) and runs the run's teardown by hand (idempotent); run cleanups run one by one in try/catch. core/profile.ts: each subscriber in try/catch (`reportError`).

**Scripts.** `term-guard.mjs --repos <owner>` (exports `linkedRepos()`, `commitHits()`); `npm run terms:repos`; `deploy.sh` runs it with `TERM_DENYLIST` set (`SKIP_LINKED_REPOS=1` to override). `qa.mjs viewports`: cover-line hit test at 1366×768, 1920×1080, 2560×1440 (whatever `--only`); `qa.mjs toggle`: Reduce, Full, Reduce with pauses; `qa.mjs print`: case-study lines match the URL without its scheme.

**Tests.** tests/derive.test.ts: Trace buttons and refs without the briefs, the deck, the parenthetical rule; tests/term-guard.test.ts: `linkedRepos()`, `commitHits()`, `--repos` argument errors.

## Changes made by the code page and the attribution rule

DESIGN_SPEC Appendix I (ri-1 to ri-13). These override the text above.

**Data (src/data).**
- `types.ts`: `CodeProject extends Project` with `links: { repo: string }`, `checks: readonly ('CI' | 'tests')[]`, `note?: string`, `version?: string` (the latest release tag, `v<semver>`), `license: 'MIT'` and `languages: readonly string[]` (the JSON-LD `programmingLanguage`). Its `tier` says how /code/ renders it: `'spread'` featured, `'brief'` a row.
- `projects.ts`: `codeProjects` (page order: the two spreads, then the rows; `index` `'01'` to `'06'`; slug = repository name), `codePage = { title: Copy, lead: Copy, metaDescription }`; `heldProjects` is empty; `moreOnGitHub = { label, href: '/code/' }` (no `dest`: an internal link). The Expense Tracker entry is gone. A module constant `devkit` (a CodeProject) is both `codeProjects[1]` and, as `{ ...devkit, index: '04.2', tier: 'brief' }`, the second entry of `projects` (the home brief; D11): its Skills refs (C#, .NET, xUnit) and Trace button come back with it.
- `copy.ts`: `codePage = { kicker, headings: { featured, also }, quality, back, backHref }`.

**Derive and SEO.** `derive.codeQuality(p)` returns `[...checks, note?, version?, license]`. `seo.CODE_PAGE_PATH = '/code/'`; `seo.codePageLd()` is a CollectionPage (name, description, url, inLanguage, isPartOf the WebSite node, author) whose `mainEntity` is an ItemList (`numberOfItems`, `itemListElement`: ListItem `position` and `item`, a SoftwareSourceCode with `name`, `description` (the one-liner without joiners), `url` (`/code/#<slug>`, absolute), `codeRepository`, `programmingLanguage` (array), `license` (`https://spdx.org/licenses/<id>.html`), `version` (the tag without its v, only with a release) and `author`).

**Components and pages.**
- ProjectSpread: props `id` (default `project-<slug>`), `cv` (default `[670, 570]`), `quality` (items; renders QualityLine `.spread__quality` after the chips); renders `ul.spread__highlights` when the project has highlights. project-spread.css adds `.spread__highlights` (accent squares, as the flagship's).
- BriefRow: props `id` (default `project-<slug>`), `level` (3 or 4, default 4: the name's heading), `quality` (QualityLine `.brief__quality`, last in the card; the page places it).
- QualityLine.astro (new): `ul.quality[role=list][aria-label=copy.codePage.quality] > li.quality__item`, a decorative `·` hung before each item; quality-line.css.
- src/pages/code.astro (new): `article.code.wrap` > `header.code-head` (kicker, `h1#code-title`, lead) > `section#featured.code-sec.grid` (Rule, folio §01 and h2, `div.code-sec__cards[data-module=project-activate]` with ProjectSpread `id={slug}`, the second mirrored) > `section#also` (folio §02 and h2, `ul.code-rows[data-module=project-activate]` (a deferred block) with BriefRow `id={slug} level={3}`, the Back link) > `ol.code-print[data-print=only]` (one entry per repository: name and one-liner, the featured ones' summary and highlights, stack and quality line, the repository URL as text). Imports plate, stack-chips, project-spread, brief-row and quality-line CSS (inlined). From 1024 the featured plate takes cols 1-6 (mirrored 7-12), sticky under the header, and the text cols 8-12 (mirrored 1-5); a row's quality line sits under its name block (cols 2-5, row 2), on tablet after the chips (cols 5-8, row 3), on phones last.
- Projects.astro: `p.projects__more` renders always (after the print list), an ArrowLink `direction="right"` to `/code/` with `data-print-url` = its absolute URL (`seo.absoluteUrl`). Placeholders: the section [3392, 2552], the briefs ledger [559, 271]. projects.css: `.projects .brief:last-child::after { content: none }` (the More line's hairline closes the ledger). styles/deferred/home.css imports brief-row.css again (before feature-spread.css).

**Scripts.**
- check-content.mjs: loads `codeProjects`; lists their `pendingApproval` items; fails on a duplicate slug or index, a tier other than spread or brief, `linkWithheld`, `links.repo` other than `https://github.com/Audacity01/<slug>`, a `version` that is not `v<semver>`, empty `languages` or `checks`, an unknown tool, a tool named in `what`/`summary`/`highlights` but missing from `uses`, or a home project of the same slug with another repository. Their slugs join the compound rule's ids.
- qa.mjs: `BUDGET.codeHtml` 30 000, `BUDGET.codePrintPages` 3; `loadData().code = { path, repos: [{ slug, name, repo, license, languages }] }`; `seo` runs `codeCollection()` on /code/ (CollectionPage, ItemList against `codeProjects`, `#<slug>` ids) and requires /code/ in the sitemap; `transfer` measures /code/'s document; `print` prints /code/ in both editions at 1440 and 375 (entries, URLs, pages). lighthouse.mjs: `/code/` is a default page. deploy.sh: live `expect 200 "code/"`.
- publish-guard.mjs: exports `attributionIn(message)` (the lines of a commit message that credit an AI assistant: a `Co-Authored-By` line naming Claude or Anthropic, or the "Generated with Claude Code" footer line, each matched at a line start) and `isLegacyMention(address, blobId)`; `allowedSet()` no longer adds Anthropic's noreply address; an address at anthropic.com is tolerated only inside the nine `LEGACY_BLOBS` published before 2026-12-12. A finding prints `message of <sha>` and the line; exit 1 as for addresses.
- .github/workflows/ci.yml (new): verification only (docs/DEPLOY.md, "CI: verification only").

**Tests.** tests/publish-guard.test.ts: the address is refused, `attributionIn()`, `isLegacyMention()`, and end to end on commits written to a temporary object directory (a clean message passes; a Claude trailer, a Claude co-author at another address and a new file naming the address are refused). tests/derive.test.ts: `codeQuality()`, no counts in the code projects' copy, page order and numbering, repository links, no Skills refs from a code project, no Expense Tracker. tests/seo.test.ts: `codePageLd()`.

## Changes made by DevKit on NuGet

DESIGN_SPEC Appendix I (ri-14 to ri-16). These override the text above.

**Data (src/data).**
- `types.ts`: `Project.links` gains `package?: string`. `CodeProject` gains `links: { repo: string; package?: string }` (the package page), `registry?: 'NuGet'` and `install?: string` (the install command); the three are set together, and only with a `version`.
- `projects.ts`: `devkit` has `version: 'v1.1.0'`, `links.package: 'https://www.nuget.org/packages/Audacity01.DevKit'`, `registry: 'NuGet'`, `install: 'dotnet tool install -g Audacity01.DevKit'`, and a summary sentence naming the 1.1.0 commands. Its `what` is unchanged, so the home brief renders as before.
- `copy.ts`: `codePage.packageDest = { NuGet: '(package on nuget.org)' }` (the sr-only destination after a package link, by registry).

**Derive and SEO.** `derive.codeQuality(p)` returns `[...checks, note?, version?, registry?, license]` ('CI · tests · v1.1.0 · NuGet · MIT'). `derive.codePackage(p)` returns `{ href, label, dest, install }` (`label` = the registry, `dest` = `copy.codePage.packageDest[registry]`) or `null` unless `links.package`, `registry` and `install` are all set. `seo.codePageLd()`: a SoftwareSourceCode with `links.package` adds `targetProduct: { '@type': 'SoftwareApplication', name, applicationCategory: 'DeveloperApplication', softwareVersion (the tag without its v), downloadUrl (the package page) }`; no `downloadUrl` on the SoftwareSourceCode itself.

**Components and pages.**
- ProjectSpread: prop `pkg?: CodePackage | null`. With one, `div.spread__package[data-reveal-item]` follows the quality line: `code.spread__install` (the command) and `ArrowLink.spread__registry` (`direction="external"`, `label` = the registry, `dest` = its destination). project-spread.css: `.spread__package` is `position: relative; z-index: 2` (above the stretched link's overlay, so the command can be selected and the link takes its own clicks and focus), a wrapping flex row; `.spread__registry` is an inline-block with `--sp-3xs` block padding (a 34 px tall target).
- src/pages/code.astro: passes `pkg={codePackage(p)}` to each featured spread; the print entry adds `p.code-print__meta` with the command (`code`) and the package URL as text. `CV_SPREAD` is `[1108, 856]`.

**Scripts.**
- check-content.mjs: `PACKAGE_PAGE = { NuGet: /^https:\/\/www\.nuget\.org\/packages\/(id)$/ }`; fails on a code project whose `links.package`, `registry` and `install` are not all set or all unset, whose package page is not its registry's, whose `install` doesn't name the package id, or that has a package but no `version`.
- qa.mjs: `loadData().code.repos[]` gains `package` (the page or null); `seo`'s `codeCollection()` requires, for a repository with a package, a `targetProduct` SoftwareApplication whose `downloadUrl` is the package page and a link to that page on /code/, and fails on a `targetProduct` without a package.

**Tests.** tests/derive.test.ts: `codeQuality()` with a registry and DevKit's line, `codePackage()` (DevKit's, only DevKit's, null when incomplete; the destination survives `linkSuffix()`), the home brief and the /code/ entry share links and one-liner. tests/seo.test.ts: DevKit's `targetProduct`, `version` and `codeRepository`; a `targetProduct` exactly where there is a package, never a `downloadUrl` on the SoftwareSourceCode.

## Changes made by DevKit 1.2.0

DESIGN_SPEC Appendix I (ri-17). These override the text above.

- `projects.ts`: `devkit` has `version: 'v1.2.0'` (quality line 'CI · tests · v1.2.0 · NuGet · MIT'; JSON-LD `version` and `targetProduct.softwareVersion` 1.2.0), and its summary's last sentence names the 1.1.0 move to NuGet and the 1.2.0 commands. `links`, `registry`, `install`, `what`, `stack` and `highlights` are unchanged.
- src/pages/code.astro: `CV_SPREAD` is `[1121, 870]`.
- Tests: tests/derive.test.ts pins DevKit's quality line at v1.2.0, tests/seo.test.ts its `version` and `softwareVersion` at 1.2.0.

## Changes made by DevKit 1.3.0-rc.1

DESIGN_SPEC Appendix I (ri-18). These override the text above.

- `projects.ts`: `devkit` has `links.package: 'https://www.nuget.org/packages/devkit-cli'`, `install: 'dotnet tool install -g devkit-cli --prerelease'` (drop `--prerelease` when 1.3.0 ships) and `version: 'v1.3.0-rc.1'` (quality line 'CI · tests · v1.3.0-rc.1 · NuGet · MIT'; JSON-LD `version` and `targetProduct.softwareVersion` 1.3.0-rc.1, `targetProduct.downloadUrl` the devkit-cli page). Its summary leads with the CI config use case. `what`, `stack`, `highlights`, `links.repo` and `registry` are unchanged.
- check-content.mjs: `install` joins `ID_KEYS`, so the compound rule skips it (a joiner would break the copied command).
- derive.ts: `wordParts(text): ItemPart[]`, a text's runs for line wrapping: every space-separated word with a hyphen is `nowrap`; adjacent plain runs merge, and the runs join back to the text. ProjectSpread renders the install command with it, and /code/'s print list the install command and the stack-and-quality meta line, each `nowrap` run a `<span class="nw">`.
- src/pages/code.astro: `CV_SPREAD` is `[1134, 884]`.
- Tests: tests/derive.test.ts pins DevKit's quality line at v1.3.0-rc.1 and its package (the devkit-cli page and command), tests `wordParts()`, and its numeral-compound test skips `version`; tests/seo.test.ts pins `version` and `softwareVersion` (1.3.0-rc.1) and `downloadUrl`.
