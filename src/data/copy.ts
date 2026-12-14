import type { Copy } from './types.ts';
export const copy = {
  common: {
    resume: 'Résumé', resumePdf: 'Résumé (PDF)', resumeDest: '(PDF)',
    skipToContent: 'Skip to content', backToTop: 'Back to top',
    none: 'None', tba: 'TBA', repoDest: '(GitHub repository)', github: 'GitHub',
  },
  header: {
    navLabel: 'Primary', logotypeHome: 'Vaibhav Joshi, back to top', logotypeSub: 'Vaibhav Joshi, home',
    index: 'Index', closeIndex: 'Close index', indexDialogLabel: 'Site index',
  },
  toggles: { edition: 'Light edition', motion: 'Reduce motion', on: 'On', off: 'Off', system: 'System setting' },
  hero: {
    /** The primary CTA's target is data too: the Case studies block in §02 Experience (#work, under the record). The
     *  secondary CTA goes to #contact. */
    ctas: { primary: 'See my work', primaryHref: '#work', secondary: 'Get in touch' },
    /** The status cell reads `{focusPrefix} {profile.focus}`: 'Focused on serverless reliability' (CSS uppercases it). */
    meta: { portfolio: 'Portfolio', focusPrefix: 'Focused on' },
    /** derive.coverLines() builds the three lines: the first two published case studies (their `cover` lines,
     *  src/data/work.ts), then the flagship, whose index, name and `what` come from projects.ts (`what` starts
     *  lower-case after the colon), so its pitch is worded once. `caseStudy` names the flagship's case page where a
     *  link to it needs a label (src/data/work-page.ts links); 'CS' is that page's own index, as in its FIG. CS-n. */
    coverLines: {
      flagship: '{name}: {what}',
      caseStudy: { index: 'CS', text: 'Case study: how {name} works' },
    },
    scroll: 'Scroll',
    /** Masthead line readout while --spec > 0; hero.ts and hero.motion.ts read it from data-hero-readout. */
    readout: 'wdth {wdth} · wght {wght} · {px}px',
  },
  typeSpecs: {
    label: 'Type specs', description: 'Shows the measured glyph boxes behind the name. Visual only.',
    /** Per-letter label in the spec view. */
    letterLabel: '{char} · {adv}em',
    /** The inspector's DevTools chip. {cap}, {min}, {max} are filled at build; {char}, {adv} by inspector.ts.
     *  inspector.ts splits it on ' · ' into nowrap segments, so keep that separator. */
    inspectorChip: 'span.ch · {char} · {adv}em × {cap}em · wght {min}–{max}',
  },
  about: {
    portraitCaption: 'Portrait',
    /** PortraitPlate's caption while no profile.photo is set (the plate then shows the monogram). */
    monogramCaption: 'Monogram',
    /** `headline` labels profile.role in About's spec sheet: the résumé's headline, not the title of one job (the
     *  record in §02 has each job's own title). `role` labels the owner's role on a case-study page (CaseHeader). */
    specLabels: { headline: 'Headline', role: 'Role', basedIn: 'Based in', daily: 'Daily stack' },
  },
  skills: {
    legend: { daily: 'Used every day', exploring: 'Exploring', refs: 'Case study (§02) or project (§04) number' },
    caption: 'Languages × layers. Each cell lists the tools I use at that layer, and the case studies and projects that use them.',
    languagesHeading: 'Languages', traceLabel: 'Trace the work', clear: 'Clear', usedIn: 'Used in',
    /** Accessible name of the Clear button: it starts with the visible word (WCAG 2.5.3). */
    clearName: 'Clear trace',
    daily: 'Daily',   // the DAILY chip; Chip's CSS uppercases it
    /** A ref's accessible name (derive.refName()): 'Care-plan service, case study 02.1', 'MouseBridge, project 04.1'.
     *  {kind} is refKinds[WorkItem.kind]. */
    refName: '{name}, {kind} {index}',
    refKinds: { work: 'case study', project: 'project' },
    /** Trace's readout and announcement. The name leads and the verb stays out of it, so a plural name ('Exactly-once
     *  effects') reads as well as a singular one. */
    traceUses: '{name}: {list}.', traceWritten: '{name}: written in {languages}.',
    /** A link before the table and the lists that skips their many refs, to §04 (visible on focus only). */
    skip: 'Skip to Projects', skipHref: '#projects',
  },
  projects: {
    flagshipTag: 'Flagship', briefsHeading: 'Also in the workshop', skipDemo: 'Skip interactive demo',
    readCase: 'Read the case study', releases: 'Releases on GitHub', latestRelease: 'Latest release',
    osJoin: ' + ',            // joins the displays.ts OS names in the flagship kicker: WINDOWS + MACOS
    imageFigSuffix: 'b',      // the flagship's cover-image plate is Fig. 04.1b
  },
  demo: {
    label: 'MouseBridge demo: one pointer across a Windows ultrawide and a Mac laptop',
    roleDescription: 'interactive diagram',
    /** Input-neutral: true for touch (drag or tap) and for a mouse. The keyboard list lives in helpKeys. */
    help: 'Use the buttons below, or move the pointer across the seam: it crosses only where the screens meet.',
    /** Keyboard instructions for the focused diagram. */
    helpKeys: 'With the diagram focused, use the arrow keys (Shift for larger steps). Press 1 or 2 to jump to a screen and Home to bring the pointer back to Windows.',
    /** Each hyphenated compound carries a word joiner (U+2060) after its hyphen, so it never breaks across lines
     *  (Mona Sans has no U+2011). */
    wakeHelp: 'As the pointer heads for the seam, the Mac’s Wi-\u2060Fi mark lights up: MouseBridge wakes the other computer’s Wi-\u2060Fi before the pointer arrives.',
    seam: 'Seam',
    controlsLabel: 'Demo controls',
    buttons: { cross: 'Cross to Mac', back: 'Cross back', above: 'Try above the laptop', replay: 'Replay' },
    copyLabel: 'Copy', paste: 'Cmd+V', keys: 'Keys', clipboard: 'Clipboard', wake: 'Wake',
    /** Status readout templates (CSS uppercases them). */
    status: { active: 'Active', edge: 'Edge · no display at y {y} mm', screen: '{active} · {os}', coords: 'x {x} y {y} mm' },
    messages: {
      crossedToMac: 'Crossed to the Mac, {mm} millimeters down its left edge.',
      crossedBack: 'Crossed back to Windows at {mm} millimeters.',
      blocked: 'Blocked: no screen beyond this edge at {mm} millimeters. The screens meet between {y0} and {y1} millimeters.',
      onWindows: 'Pointer on Windows.', onMac: 'Pointer on the Mac.', recalled: 'Pointer back on Windows.',
      replaying: 'Replaying the crossing.',
      copied: 'Email address copied. Cross to the Mac to paste it there.', pasted: 'Pasted on the Mac.',
      /** A keyboard push against an outer edge, said once per push. */
      wall: 'No screen beyond this edge.',
    },
    yourTurn: 'Your turn: move across the seam.',
    /** The stage's position line (visually hidden, not live; part of its description): {os} from displays.ts,
     *  {x} and {y} whole millimetres from the top-left corner of the pointer's screen. */
    where: 'Pointer on {os}, {x} by {y} millimeters from the screen’s top left.',
    /** Every measurement stays on one line: no-break spaces (\u00A0) join a number to '×' and 'mm', and the compound
     *  adjective '34-inch' has a word joiner (\u2060) after its hyphen, as every compound (Mona Sans has no U+2011). */
    caption: 'Two displays at true physical scale: a {uwDiag}-\u2060inch ultrawide ({uwW}\u00A0×\u00A0{uwH}\u00A0mm) and a {ltDiag}-\u2060inch laptop ({ltW}\u00A0×\u00A0{ltH}\u00A0mm). The pointer crosses only along the {seam}\u00A0mm seam where they meet.',
  },
  experience: {
    groupHeadings: { work: 'Work', education: 'Education' },
    tags: { work: 'Work', education: 'Edu' }, now: 'Now',
    /** Row labels of the Now ledger (NowPanel; CSS uppercases them), in the order of the section deck. */
    nowRows: { work: 'Work', focus: 'Focus', building: 'Building' },
    /**
     * The Case studies block (§02, under the record; WorkCases.astro, src/data/work.ts). `nowLink` labels the Now WORK
     * row's link to #work; `pathFig` labels the platform's shape, Fig. 02 ({index} = the section index; the depth
     * page passes 'W-0').
     */
    work: {
      heading: 'Case studies',
      kicker: 'Client work at Codebia · anonymized',
      intro: { status: 'derived', text: 'Pieces of the healthcare platform I work on, without client or internal names: the problem, what I built, the trade-\u2060offs and the result. Numbers marked as platform scale are the whole team’s.' } as Copy,
      pathFig: 'FIG. {index}',
      nowLink: 'Case studies from this work',
    },
    /** The accessible name of an entry's tool list (TimelineEntry: the list has no visible heading). */
    toolsLabel: 'Tools',
    /** What a screen reader hears for an entry's period and duration (derive.periodParts(), derive.spokenDuration()):
     *  'April 2024 to present', '2 years 9 months'. The visible '2024.04 — NOW' and '2y 9m' are aria-hidden. */
    spoken: { to: 'to', present: 'present', year: 'year', years: 'years', month: 'month', months: 'months' },
  },
  contact: {
    copyEmail: 'Copy email',
    columns: { elsewhere: 'Elsewhere', basedIn: 'Based in', resume: 'Résumé (PDF)' },
  },
  clipboard: {
    label: 'Copy', srLabel: 'Copy email address', copied: 'Copied',
    announce: 'Email address copied to clipboard',
    /** On failure the button shows and announces `failPrefix` + the hint: `fallback` ({key} = Cmd or Ctrl) for a
     *  keyboard, `fallbackTouch` where the primary pointer is coarse (clipboard.ts reads (pointer: coarse)). */
    failPrefix: 'Couldn’t copy:', fallback: 'Press {key}+C to copy.',
    fallbackTouch: 'Press and hold the address, then choose Copy.',
  },
  footer: {
    colophon: { status: 'derived', text: 'Set in Mona Sans and JetBrains Mono. Built with Astro, GSAP and Lenis. Hosted on GitHub Pages.' } as Copy,
    build: 'Build', sections: 'Sections', elsewhere: 'Elsewhere', settings: 'Settings',
    /** Accessible name of the build stamp's commit link; it contains the visible sha (WCAG 2.5.3). */
    buildLink: 'Build {sha} on GitHub',
    swatches: [{ name: 'Ink', hex: '#0A0A0B' }, { name: 'Paper', hex: '#F2F0EA' }, { name: 'Signal', hex: '#FF5B22' }],
  },
  notFound: {
    title: 'Page not found',
    h1: 'This route didn’t compile.',
    body: { status: 'draft', text: 'The page you’re looking for doesn’t exist. The pointer crossed an edge with no screen on the other side.' } as Copy,
    pathFallback: 'this page', primary: 'Back to the home page', secondary: 'See my work', secondaryHref: '/#work',
  },
  caseStudy: {
    kicker: 'Case study', back: 'Back to all projects',
    headings: { overview: 'Overview', howItWorks: 'How it works', decisions: 'Decision records', shortcuts: 'Shortcuts', releases: 'Release log', links: 'Links' },
    adr: { context: 'Context', decision: 'Decision', consequences: 'Consequences' },
    /** Header fact label for CaseStudy.source (where the code is, and what the public repository holds). */
    source: 'Source',
    specCaption: 'MouseBridge at a glance', shortcutCaption: 'Keyboard shortcuts',
    shortcutCols: { windows: 'Windows', mac: 'Mac', action: 'Action' },
  },
  /**
   * /work/platform/, the case studies in depth (src/data/work-page.ts). Not rendered until the page ships: the strings
   * are its contract. `headings` are the h2 (platform, also, record, leftOut, links) and h3 (a case's parts) labels;
   * `legend` describes the architecture figures' line kinds and ownership markers (the accent's line comes from each
   * figure's own accentLabel).
   */
  workPage: {
    kicker: 'Case studies', back: 'Back to Experience', backHref: '/#work',
    headings: {
      platform: 'The platform', problem: 'Problem', built: 'What I built', architecture: 'Architecture',
      decisions: 'Decisions', result: 'Result', stack: 'Stack', also: 'More of my work on the platform', record: 'My record, rounded',
      // A no-break space ties 'I' to 'leave', so a narrow label column never ends a line on 'I'.
      leftOut: 'What I\u00A0leave out', links: 'Links',
    },
    /** The heading of each figure's step list: the list stands without the drawing (phones, print, screen readers). */
    flowHeading: 'Step by step',
    /** The header's in-page index of the case studies: its visible mono label, which names the nav landmark. */
    tocLabel: 'On this page',
    factsCaption: 'Case studies at a glance',
    recordCaption: 'My own output, rounded (not the team’s)',
    legend: {
      call: 'Call (HTTP, SQL, job)', message: 'Service Bus message', mine: 'Designed, built or owned by me',
      contributed: 'Contributed to', none: 'No mark: the platform’s, or another system',
    },
  },
  /**
   * /code/, the public repositories (src/pages/code.astro; its h1, lead and meta description are projects.ts
   * `codePage`). `headings` are the two h2s; `quality` names each repository's quality line (CI · tests · release ·
   * licence) for screen readers. `packageDest`, by registry: the sr-only destination after a package link, whose
   * visible label is the registry's name (CodeProject.registry, e.g. 'NuGet').
   */
  codePage: {
    kicker: 'Code · Public repositories',
    headings: { featured: 'Featured', also: 'Also on GitHub' },
    quality: 'Quality',
    packageDest: { NuGet: '(package on nuget.org)' },
    back: 'Back to Side projects', backHref: '/#projects',
  },
} as const;
