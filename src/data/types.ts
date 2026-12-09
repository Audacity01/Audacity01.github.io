/**
 * Content model for every `src/data/*.ts` module (docs/DESIGN_SPEC.md §4.4.1).
 * Erasable TypeScript only: Node's type stripping loads these files in scripts and tests.
 */
export type ToolId =
  | 'csharp' | 'python' | 'javascript'
  | 'dotnet' | 'efcore' | 'aspnetcore' | 'camunda' | 'avalonia' | 'react' | 'fastapi' | 'nodejs' | 'scripting'
  | 'sqlserver' | 'cosmosdb' | 'ai-search' | 'databricks' | 'mongodb'
  | 'azure' | 'azure-functions' | 'app-service' | 'cicd' | 'docker' | 'github-actions' | 'git'
  | 'ai-foundry' | 'mcp' | 'llms';
export type LanguageId = 'csharp' | 'python' | 'javascript';
export type Layer = 'interface' | 'services' | 'runtime' | 'data' | 'delivery' | 'ai';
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
  photo?: { src: string; alt: string };  // file under src/assets/, e.g. 'portrait.jpg'
  resumeUrl?: string;                    // e.g. '/resume.pdf' (put the PDF in public/)
  availability?: string | null;          // e.g. 'Open to new roles'; null/undefined hides it
}

export interface Tool {
  id: ToolId; label: string;
  layer?: Layer;                         // omitted for the three languages (they are column headers)
  language: LanguageId | 'shared';
  status: ToolStatus;
}

export type PlateMotif = 'seam' | 'bids' | 'ledger' | 'pipe' | 'pegboard' | 'flow' | 'tree';
export interface Project {
  slug: string;                          // kebab-case, used for #project-<slug> and /work/<slug>/
  index: string;                         // '03.1' (display order = array order)
  name: string;
  short?: string;                        // compact label for Trace buttons/chips; falls back to `name`
  what: string;                          // one-liner: the owner's words, or derived and listed in pendingApproval
  summary?: string;
  highlights?: readonly string[];
  stack: readonly string[];              // display labels, verbatim
  uses: readonly ToolId[];               // drives Skills cross-references and Trace
  links: { repo?: string; releases?: string; live?: string };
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
  tools?: readonly ToolId[];
  placeholder?: boolean;                 // true = not real yet; hidden in production builds
}
/** A link in a Now row. `index` is an optional mono prefix (e.g. '03.1'); in-page links (#...) point up (the Now panel
 *  sits in §04, below its targets). */
export interface NowLink { label: string; href: string; dest?: string; index?: string }
/**
 * One row of the Now ledger (§04). The row label is copy.experience.nowRows[id]; the content is `text` (a phrase or
 * a sentence) and/or links. NowPanel adds the résumé to the WORK row when profile.resumeUrl is set.
 */
export interface NowRow { id: 'work' | 'focus' | 'building' | 'practice'; text?: Copy; links?: readonly NowLink[] }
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
