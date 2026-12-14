/**
 * Content model for every `src/data/*.ts` module (docs/DESIGN_SPEC.md §4.4.1).
 * Erasable TypeScript only: Node's type stripping loads these files in scripts and tests.
 */
export type ToolId =
  | 'csharp' | 'python' | 'javascript'
  | 'dotnet' | 'aspnetcore' | 'efcore' | 'xunit' | 'fastapi' | 'pydantic' | 'pyspark'
  | 'app-service' | 'azure-functions' | 'durable-functions' | 'apim'
  | 'service-bus' | 'camunda' | 'bpmn'
  | 'sqlserver' | 'cosmosdb' | 'ai-search' | 'redis' | 'databricks' | 'mongodb'
  | 'app-insights' | 'opentelemetry' | 'app-config' | 'entra-id' | 'key-vault' | 'azure-devops' | 'docker'
  | 'ai-foundry' | 'mcp' | 'llms'
  | 'avalonia' | 'react';
export type LanguageId = 'csharp' | 'python' | 'javascript';
/** Rows of the Skills matrix, in the order of skills.ts `layers`: where a tool sits in a system. 'services' and
 *  'interface' are per language; the others are shared (one cell spanning every language column). */
export type Layer = 'services' | 'compute' | 'messaging' | 'data' | 'platform' | 'ai' | 'interface';
/** 'exploring' (a dashed box and its legend entry) is for a tool the owner is only trying out; no tool is today. */
export type ToolStatus = 'daily' | 'used' | 'exploring';

/** verbatim = owner's own words; derived = rephrased from owner facts; draft = our placeholder copy, owner must approve. */
export type CopyStatus = 'verbatim' | 'derived' | 'draft';
export interface Copy { text: string; status: CopyStatus }

export interface SocialLink {
  id: 'github' | 'linkedin' | 'email';
  label: string;     // visible label, e.g. 'GitHub'
  handle: string;    // visible handle, e.g. '@Audacity01'
  href: string;
  dest: string;      // sr-only destination suffix, e.g. '(GitHub)'
}

export interface Profile {
  name: string; shortName: string; handle: string;
  role: string; tagline: string;
  /** Display form, city level only ('Gurugram, India'). `locality` is the city alone, for the JSON-LD address. */
  location: string; locality: string;
  timeZone: string; tzLabel: string; tzAbbr: string;   // tzAbbr e.g. 'IST'
  email: string;
  about: readonly string[];          // the owner's own lines (résumé, GitHub profile), verbatim: the source facts
  lead: Copy;
  /** The About deck: nav[about].deck in site.ts is this same Copy, so the headline is written once. */
  statement: Copy;
  aboutParagraphs: readonly Copy[];
  /** About SpecSheet rows after Role, Based in and Daily stack (derive.specSheet); ' · ' separates list items. */
  specFacts: readonly (Copy & { label: string })[];
  contactHeadline: Copy; contactLine: Copy;
  /** The current focus as a short phrase: the hero meta strip's status cell (copy.hero.meta.focusPrefix, then this). */
  focus: Copy;
  /** The hero meta strip's stack cell: at most five skills.ts ids, shown by their `short` label (derive.stripTools();
   *  check-content enforces the count and the ids). The hero lead names every one of them (tests/derive.test.ts). */
  stripStack: readonly ToolId[];
  /** Concepts for the Person JSON-LD's knowsAbout, after the tool labels (seo.ts). Head-only: never rendered. */
  knowsAbout: readonly string[];
  photo?: { src: string; alt: string };  // file under src/assets/, e.g. 'portrait.jpg'
  resumeUrl?: string;                    // e.g. '/resume.pdf' (put the PDF in public/)
  availability?: string | null;          // e.g. 'Open to new roles'; null/undefined hides it
}

export interface Tool {
  id: ToolId; label: string;
  /** A compact label for the hero meta strip (profile.stripStack); falls back to `label`. */
  short?: string;
  /** The Person JSON-LD's name for it (knowsAbout), where the label is an abbreviation a reader could take for
   *  something else ('MCP'); falls back to `label`. Head-only: never rendered. */
  jsonLdLabel?: string;
  layer?: Layer;                         // omitted for the three languages (they are column headers)
  language: LanguageId | 'shared';
  status: ToolStatus;
}

export type PlateMotif = 'seam' | 'bids' | 'ledger' | 'pipe' | 'pegboard' | 'flow' | 'tree';
export interface Project {
  slug: string;                          // kebab-case, used for #project-<slug> and /work/<slug>/
  index: string;                         // '04.1' (display order = array order)
  name: string;
  short?: string;                        // compact label for Trace buttons/chips; falls back to `name`
  what: string;                          // one-liner: the owner's words, or derived and listed in pendingApproval
  summary?: string;
  highlights?: readonly string[];
  stack: readonly string[];              // display labels, verbatim
  uses: readonly ToolId[];               // drives Skills cross-references and Trace
  /** `package`: the page of its published package (a code project's, /code/ only: CodeProject). */
  links: { repo?: string; releases?: string; live?: string; package?: string };
  /** A neutral note for the owner while the project's link is held back on purpose; never rendered. check-content
   *  lists it. A spread with no link and no case study then renders without a link (ProjectSpread). Restore the
   *  link, then delete this field. */
  linkWithheld?: string;
  tier: 'feature' | 'spread' | 'brief';
  cover: { motif: PlateMotif; seed?: string; image?: string; imageAlt?: string; style?: 'art' | 'image' | 'both' };
  caseStudy?: string;                    // slug in src/data/case-studies; omit = no case-study link
  facts?: readonly { label: string; value: string }[]; // spec list on the feature spread; "Latest release" is appended by derive.projectFacts()
  year?: string;
  status?: 'shipped' | 'active' | 'archived';
  /** Fields we derived (from the public repository or the owner's own lines) that he has not approved yet;
   *  check-content lists them. He deletes an entry once he approves its wording. */
  pendingApproval?: readonly ('name' | 'what' | 'summary' | 'stack' | 'highlights')[];
}

/**
 * A public repository on /code/ (src/pages/code.astro; src/data/projects.ts `codeProjects`). A Project whose tier
 * says how it renders there: 'spread' = featured (ProjectSpread: plate, summary, highlights), 'brief' = a compact
 * row (BriefRow). Its anchor is #<slug>, and the slug is the repository's name (check-content). Every field states
 * only what the repository itself shows (its README, CI workflow, releases and licence); never a test count, which
 * drifts. `uses` feeds check-content's named-tool rule only: a code project creates no Skills ref or Trace button
 * on home (only `projects` do).
 */
export interface CodeProject extends Project {
  /** `package`: the page of the published package on its registry (https://www.nuget.org/packages/<id>), only
   *  once the registry lists it; set with `registry` and `install` (check-content). */
  links: { repo: string; package?: string };
  /** What CI enforces, in the quality line's order: 'CI' (a workflow on every push and pull request), 'tests'. */
  checks: readonly ('CI' | 'tests')[];
  /** A fact the quality line adds after the checks, e.g. 'Azure template validated in CI, not deployed'. */
  note?: string;
  /** The latest GitHub release tag ('v1.0.0'); unset while the repository has no release. Also the JSON-LD version. */
  version?: string;
  /** The registry that publishes the package (links.package): the quality line names it after the release tag, and
   *  it labels the package link on /code/. Set with links.package and install, and only with a release. */
  registry?: 'NuGet';
  /** The command that installs the published package ('dotnet tool install -g <id>'), shown code-formatted on /code/
   *  beside the package link. Set with links.package and registry; it names the package id of links.package. */
  install?: string;
  /** The SPDX id of its licence (SoftwareSourceCode.license, as the spdx.org URL). */
  license: 'MIT';
  /** SoftwareSourceCode.programmingLanguage, main language first. */
  languages: readonly string[];
}

export interface TimelineEntry {
  id: string;
  kind: 'work' | 'education';
  role: string;                          // job title or qualification
  org: string;
  orgUrl?: string;
  location?: string;
  start: string;                         // 'YYYY-MM' (placeholders may hold the literal 'YYYY-MM')
  end: string;                           // 'YYYY-MM' or 'present'
  summary?: string;
  highlights?: readonly string[];
  /** The printed CV's cut of this entry (its 3-page budget): `summary: false` leaves the summary off paper, and
   *  `highlights: n` keeps the first n highlights (the rest are data-print="hide"). Unset: everything prints. */
  print?: { summary?: false; highlights?: number };
  tools?: readonly ToolId[];
  placeholder?: boolean;                 // true = not real yet; hidden in production builds
}
/** A link in a Now row. `index` is an optional mono prefix (e.g. '04.1'). An in-page link's arrow is derived
 *  (derive.anchorDirection(): up or down, from the nav order of the Now panel's section and of the target's). */
export interface NowLink { label: string; href: string; dest?: string; index?: string }
/**
 * One row of the Now ledger (§02 Experience). The row label is copy.experience.nowRows[id]; the content is `text` (a
 * phrase or a sentence) and/or links. NowPanel adds the résumé to the WORK row when profile.resumeUrl is set.
 */
export interface NowRow { id: 'work' | 'focus' | 'building'; text?: Copy; links?: readonly NowLink[] }
export interface NowBlock { heading: string; rows: readonly NowRow[] }

/** deck.text may contain tokens resolved by derive.deckText(): only `{count}` (= numberWord(projects.length)). */
export interface NavItem { id: 'about' | 'skills' | 'projects' | 'experience' | 'contact'; index: string; label: string; folio: string; deck: Copy }

export interface CaseStudy {
  slug: string;
  /** false = build warning "owner to review", and `npm run verify` fails (the content gate) until the owner sets true. */
  reviewed: boolean;
  oneLiner: string;                      // header lead and meta description
  /** Header ROLE fact; hidden while its status is 'draft' (an unconfirmed owner fact never ships). */
  role: Copy;
  /** Header SOURCE fact: where the code is, or what the public repository holds. Only what the repository shows. */
  source?: Copy;
  /** Caption of Fig. CS-1: what the plate draws. Must not repeat `oneLiner`. */
  figCaption: Copy;
  overview: readonly Copy[];
  /**
   * Owner-only, in his own words (status 'verbatim'; check-content fails on any other status): why he built it,
   * and what was hard. Each renders, only when set, as paragraphs in Overview after `overview`, before the spec
   * table, with no heading of its own. Never written for the owner: leave unset until he supplies the text.
   */
  motivation?: readonly Copy[];
  challenges?: readonly Copy[];
  /** Paragraphs under the "How it works" demo on the case page (§6.11 item 4). */
  howItWorks: readonly Copy[];
  facts: readonly { label: string; value: string }[];
  decisions: readonly { id: string; title: string; context: string; decision: string; consequences: string }[];
  shortcuts?: readonly { windows: string; mac: string; action: string }[];
  releases: readonly { tag: string; date: string; summary: string }[];   // newest first (check-content enforces)
  links: readonly { label: string; href: string; dest: string }[];
  sources: readonly string[];            // public URLs every fact was taken from
  /** Feeds the SoftwareApplication JSON-LD; softwareVersion is derived from releases[0]. */
  software: { operatingSystem: string; applicationCategory: string; downloadUrl: string };
}

// ---- Client work: the case studies (src/data/work.ts) and their depth page (src/data/work-page.ts) -----------------

/**
 * Fig. 02 on home (the Case studies block) and Fig. W-0 on /work/platform/: the platform's shape as an ordered row of
 * labelled nodes, in reading order. Nodes are stored in normal case (CSS uppercases them, so screen readers don't
 * spell them out as acronyms) and carry no digits. `accent` is the zero-based index of the one accent node.
 */
export interface SignalPathSpec { nodes: readonly string[]; accent: number; caption: Copy }

/**
 * One case study from the owner's client work. `slug` gives the anchors: #work-<slug> (its row on home) and
 * /work/platform/#<slug> (its section on the depth page). `index` is its number in §02 ('02.1'). `name` names it in
 * Skills refs ('{name}, case study {index}'); `short` labels its Trace button. `chips` are display labels; `uses`
 * drives the Skills refs and Trace, as a project's does. A case with `hold` renders nowhere (rows, cover lines,
 * Skills refs, Trace, the depth page), and check-content lists the note for the owner; the note is neutral text.
 */
export interface WorkCase {
  slug: string; index: string;
  name: string; short: string;
  title: Copy; cover: Copy; summary: Copy;
  chips: readonly string[]; uses: readonly ToolId[];
  hold?: string;
}

/**
 * A box of an architecture figure on /work/platform/, on a 4-column x 3-row cell grid. Ids are one lower-case word.
 * Labels are upper case and carry no digits. `own`: the ownership marker (none = the platform's, or another system).
 */
export interface ArchNode {
  id: string; label: string; sub?: string;
  col: 1 | 2 | 3 | 4; row: 1 | 2 | 3; colSpan?: number; rowSpan?: number; half?: 'top' | 'bottom';
  /** Offset copies behind the box: only for an exact count stated in the facts. */
  stack?: number;
  own?: 'mine' | 'contributed';
  /** A frame around the cells it spans (its children's cells); the label sits inside its top left. */
  group?: boolean;
  /** A labelled band across the columns it spans, with no edges. */
  band?: boolean;
}
/** An edge between two nodes, by id: call = solid, message = dashed (Service Bus), trace = dotted. */
export interface ArchEdge { from: string; to: string; kind: 'call' | 'message' | 'trace'; label?: string }
export interface ArchSpec {
  id: string; nodes: readonly ArchNode[]; edges: readonly ArchEdge[];
  /** The one accent element: a node by id, or an edge by its index in `edges`. */
  accent: { node: string } | { edge: number };
  accentLabel: string;
  /** The mono stack label under the figure (HTML: versions are allowed there, never in the SVG). */
  stackLabel: string;
}
/** A case study in depth: one h2 section of /work/platform/, with the same slug as its WorkCase. */
export interface WorkCaseDetail {
  slug: string; kicker: string; role: Copy;
  problem: readonly Copy[]; built: readonly Copy[];
  /** A case whose work has two parts: "What I built" and "Result" then list `built` and `result` under the heading
   *  `first` (h4), and this part's own `built` and `result` under `heading` (h4), in that order. */
  around?: { first: string; heading: string; built: readonly Copy[]; result: readonly Copy[] };
  /** An optional h4 sub-block after "What I built". */
  sub?: { heading: string; body: Copy };
  /** The figure: its visible caption, the always-visible flow list ("Step by step") and the drawing. The caption
   *  and the list stand on their own: below 1024 px, in print and for screen readers there is no drawing, so neither
   *  refers to its marks (no 'left', 'right', 'signal box'); the legend beside the drawing names the accent. */
  figure: { caption: Copy; flow: readonly Copy[]; spec: ArchSpec };
  decisions: readonly { id: string; title: string; context: Copy; decision: Copy; consequences: Copy }[];
  result: readonly Copy[];
  /** Display labels, verbatim (' · ' joins them on the page). */
  stack: readonly string[];
}
/** /work/platform/, the case studies in depth (src/data/work-page.ts). */
export interface WorkPage {
  /** false = build warning "owner to review", and `npm run verify` fails (the content gate) until the owner sets true. */
  reviewed: boolean;
  kicker: string; title: Copy; lead: Copy;
  /** The meta description (and the TechArticle's), naming published cases only: `all` when no case is held,
   *  otherwise `held` (derive.workPageDescription()). Head-only. */
  metaDescription: { all: string; held: string };
  facts: readonly { label: string; value: string }[];
  platform: readonly Copy[];
  details: readonly WorkCaseDetail[];
  also: readonly { label: string; text: Copy }[];
  /** The owner's own output, rounded. Unset until he clears personal metrics for publication. */
  record?: readonly { label: string; value: string }[];
  leftOut: Copy;
  /** Owner only, in his own words (status 'verbatim'; check-content fails on any other status). Unset by default. */
  ownerNote?: Copy;
  /** The Links section, in order. `dest` marks an external link (its sr-only destination). */
  links: readonly { label: string; href: string; dest?: string }[];
}
