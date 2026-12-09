/**
 * src/lib/derive.ts: pure functions that turn `src/data` into what components render (docs/DESIGN_SPEC.md §4.5).
 *
 * Rules (§4.4): no DOM, no `import.meta.env`, no `astro:*` imports, explicit `.ts` extensions, so
 * `node --test` and the build scripts load this file through Node's type stripping. Anything that depends
 * on the environment (dev vs production, the build date) is passed in as an argument.
 */
import { caseStudies } from '../data/case-studies/index.ts';
import { copy } from '../data/copy.ts';
import { timeline } from '../data/experience.ts';
import { profile } from '../data/profile.ts';
import { projects } from '../data/projects.ts';
import { nav, site, socials } from '../data/site.ts';
import { languages, layers, tools } from '../data/skills.ts';
import type { LanguageId, Project, TimelineEntry, Tool, ToolId } from '../data/types.ts';

export type LanguageInfo = (typeof languages)[number];
export type LayerInfo = (typeof layers)[number];
/** A tool plus the projects whose `uses` include it (Skills cross-references). */
export type ToolWithRefs = Tool & { refs: readonly Project[] };
/** `language: 'shared'` marks the single colspan=3 cell of a shared layer. */
export interface MatrixCell { language: LanguageId | 'shared'; tools: readonly ToolWithRefs[] }
export interface MatrixRow { layer: LayerInfo; cells: readonly MatrixCell[] }
export interface Matrix { columns: readonly LanguageInfo[]; rows: readonly MatrixRow[] }
export interface Fact { label: string; value: string }
export interface TraceTargets { tools: readonly ToolId[]; languages: readonly LanguageId[] }
export interface LatestRelease { tag: string; version: string; date: string }
/** One of the hero's cover lines: an in-page (#...) or page link with a mono index. */
export interface CoverLine { href: string; index: string; text: string }

const allTools: readonly Tool[] = tools;
const allProjects: readonly Project[] = projects;
const toolById = new Map<ToolId, Tool>(allTools.map((t) => [t.id, t]));
const layerLabel = new Map<string, string>(layers.map((l) => [l.id, l.label]));
const languageLabel = new Map<string, string>(languages.map((l) => [l.id, l.label]));
/** "A, B and C" in the site locale (en_IN), so list conjunctions never live in code. */
const list = new Intl.ListFormat(site.locale.replace('_', '-'), { style: 'long', type: 'conjunction' });
/** A real timeline month: 'YYYY-MM'. Anything else (e.g. the 'YYYY-MM' placeholder) is invalid. */
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
/** 'April 2024' for '2024-04', in the site locale (en_IN), for screen readers (periodParts()). */
const spokenMonth = new Intl.DateTimeFormat(site.locale.replace('_', '-'), { month: 'long', year: 'numeric', timeZone: 'UTC' });
const NUMBER_WORDS = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];

const isLanguage = (id: ToolId): id is LanguageId => languageLabel.has(id);
const usesTool = (id: ToolId) => (p: Project) => p.uses.includes(id);

/** Projects whose `uses` include the tool, in page order. */
export function toolRefs(id: ToolId): readonly Project[] {
  return allProjects.filter(usesTool(id));
}

/** Projects written in that language (they head the matrix columns). */
export function languageRefs(id: LanguageId): readonly Project[] {
  return allProjects.filter(usesTool(id));
}

/**
 * The Skills matrix (§6.4): languages as columns, layers as rows. A layer whose tools are all `shared`
 * becomes one colspan=3 cell; any other layer gets one cell per language (possibly empty).
 */
export function matrix(): Matrix {
  const rows = layers.map((layer): MatrixRow => {
    const inLayer = allTools.filter((t) => t.layer === layer.id);
    const shared = inLayer.filter((t) => t.language === 'shared');
    if (shared.length > 0 && shared.length !== inLayer.length) {
      throw new Error(`derive.matrix(): layer "${layer.id}" mixes shared and language-specific tools (src/data/skills.ts).`);
    }
    const withRefs = (t: Tool): ToolWithRefs => ({ ...t, refs: toolRefs(t.id) });
    const cells: MatrixCell[] = shared.length > 0
      ? [{ language: 'shared', tools: shared.map(withRefs) }]
      : languages.map((l) => ({ language: l.id, tools: inLayer.filter((t) => t.language === l.id).map(withRefs) }));
    return { layer, cells };
  });
  return { columns: languages, rows };
}

/** What Trace highlights for a project: the cells of its layered tools and the column headers of its languages. */
export function traceTargets(project: Project): TraceTargets {
  return {
    tools: project.uses.filter((id) => toolById.get(id)?.layer !== undefined),
    languages: project.uses.filter(isLanguage),
  };
}

/**
 * The sentence Trace announces (§6.4). Layered tools in `uses` order:
 * "Indian Banquet Tracker uses React (Interface, JavaScript), FastAPI (Services & APIs, Python) and SQL Server (Data)."
 * Projects that use only languages: "LeetCode Solutions is written in C# and Python."
 */
export function traceSummary(project: Project): string {
  const targets = traceTargets(project);
  if (targets.tools.length > 0) {
    const items = targets.tools.map((id) => {
      const tool = toolById.get(id)!;
      const where = [layerLabel.get(tool.layer!), tool.language === 'shared' ? undefined : languageLabel.get(tool.language)];
      return `${tool.label} (${where.filter(Boolean).join(', ')})`;
    });
    return fill(copy.skills.traceUses, { name: project.name, list: list.format(items) });
  }
  if (targets.languages.length > 0) {
    const names = targets.languages.map((id) => languageLabel.get(id)!);
    return fill(copy.skills.traceWritten, { name: project.name, languages: list.format(names) });
  }
  throw new Error(`derive.traceSummary(): project "${project.slug}" uses no known tool or language (src/data/projects.ts).`);
}

/**
 * Timeline entries to render. Placeholders show only when `showPlaceholders` is true; Astro callers pass
 * `import.meta.env.DEV || import.meta.env.PUBLIC_SHOW_PLACEHOLDERS === '1'`.
 */
export function visibleTimeline({ showPlaceholders }: { showPlaceholders: boolean }): readonly TimelineEntry[] {
  const entries: readonly TimelineEntry[] = timeline;
  return showPlaceholders ? entries : entries.filter((e) => !e.placeholder);
}

/** '2024.06 — NOW' or '2022.01 — 2024.05'; `copy.common.tba` when a date isn't a real 'YYYY-MM'. */
export function period(e: Pick<TimelineEntry, 'start' | 'end'>): string {
  const parts = periodParts(e);
  return parts ? `${parts.start.text} — ${parts.end.text}` : copy.common.tba;
}

/** One end of a period: the visible text ('2024.04', 'NOW'), the `<time datetime>` value ('2024-04'; none for the
 *  open end) and what a screen reader hears instead of the text ('April 2024', 'present'). */
export interface PeriodPoint { text: string; datetime?: string; spoken: string }

/**
 * period() as parts, for TimelineEntry's markup: each month in a <time datetime>, the visible text aria-hidden and
 * the spoken form beside it ('April 2024 to present'). Null when period() would say `copy.common.tba`.
 */
export function periodParts(e: Pick<TimelineEntry, 'start' | 'end'>): { start: PeriodPoint; end: PeriodPoint } | null {
  const present = e.end === 'present';
  if (!MONTH.test(e.start) || (!present && !MONTH.test(e.end))) return null;
  const point = (month: string): PeriodPoint => ({
    text: month.replace('-', '.'),
    datetime: month,
    spoken: spokenMonth.format(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1)),
  });
  return {
    start: point(e.start),
    end: present ? { text: copy.experience.now.toUpperCase(), spoken: copy.experience.spoken.present } : point(e.end),
  };
}

/** Whole years and remaining months of an entry, counted inclusively (duration()); null for an invalid or reversed
 *  date. */
function durationParts(e: Pick<TimelineEntry, 'start' | 'end'>, buildDate: string | Date): { years: number; months: number } | null {
  const end = e.end === 'present'
    ? (typeof buildDate === 'string' ? buildDate : buildDate.toISOString()).slice(0, 7)
    : e.end;
  if (!MONTH.test(e.start) || !MONTH.test(end)) return null;
  const index = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7));
  const months = index(end) - index(e.start) + 1;
  if (months < 1) return null;
  return { years: Math.floor(months / 12), months: months % 12 };
}

/**
 * Inclusive length of an entry, e.g. '1y 6m' (2024-06 to 2025-11), '2y', '7m'. `end: 'present'` counts to the
 * build month (`buildDate`: 'YYYY-MM-DD' or a Date). Returns '' for any invalid or reversed date, never 'NaN'.
 */
export function duration(e: Pick<TimelineEntry, 'start' | 'end'>, buildDate: string | Date): string {
  const parts = durationParts(e, buildDate);
  if (!parts) return '';
  return [parts.years ? `${parts.years}y` : '', parts.months ? `${parts.months}m` : ''].filter(Boolean).join(' ');
}

/** duration() in words, for screen readers: '1 year 6 months', '2 years', '1 month' (copy.experience.spoken). */
export function spokenDuration(e: Pick<TimelineEntry, 'start' | 'end'>, buildDate: string | Date): string {
  const parts = durationParts(e, buildDate);
  if (!parts) return '';
  const words = copy.experience.spoken;
  const unit = (n: number, one: string, many: string) => (n ? `${n} ${n === 1 ? one : many}` : '');
  return [unit(parts.years, words.year, words.years), unit(parts.months, words.month, words.months)].filter(Boolean).join(' ');
}

/** 7 gives 'Seven'. Capitalised words for 1–12, digits otherwise. */
export function numberWord(n: number): string {
  return Number.isInteger(n) && n >= 1 && n <= NUMBER_WORDS.length ? NUMBER_WORDS[n - 1]! : String(n);
}

/** Resolves the only deck token, `{count}` (= numberWord(projects.length)), in a nav deck (§4.4.3). */
export function deckText(text: string): string {
  return text.replaceAll('{count}', numberWord(allProjects.length));
}

/** Fills `{name}` tokens in a copy.ts template. Throws on a token without a value, so typos fail the build. */
export function fill(template: string, vars: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => {
    if (!Object.hasOwn(vars, key)) throw new Error(`derive.fill(): no value for {${key}} in "${template}".`);
    return String(vars[key]);
  });
}

/** Tools used every day, in data order: C# · .NET · Python · Azure · SQL Server. */
export function dailyTools(): readonly Tool[] {
  return allTools.filter((t) => t.status === 'daily');
}

/** Tools the owner is only trying out, in data order. None today: the résumé's AI work is current, not exploring. */
export function exploringTools(): readonly Tool[] {
  return allTools.filter((t) => t.status === 'exploring');
}

/**
 * About SpecSheet rows (§6.3): Headline · Based in · Daily stack, then each profile.specFacts row (Azure, Integrations,
 * Recognition). How I work and the side projects are About's paragraphs; the employers, the current focus and the
 * practice are §04's Now ledger and record.
 */
export function specSheet(): readonly Fact[] {
  const labels = copy.about.specLabels;
  return [
    { label: labels.headline, value: profile.role },
    { label: labels.basedIn, value: `${profile.location} · ${profile.tzLabel}` },
    { label: labels.daily, value: dailyTools().map((t) => t.label).join(' · ') },
    ...profile.specFacts.map((f) => ({ label: f.label, value: f.text })),
  ];
}

/**
 * The hero's cover lines (§6.2.2), from copy.hero.coverLines: the flagship project, built from its own data so its
 * pitch is worded once ('MouseBridge: one mouse, keyboard and clipboard for a Windows PC and a Mac'; `what` starts
 * lower-case after the colon), §02 Skills, and the flagship's case study (index 'CS', as in its FIG. CS-n).
 */
export function coverLines(): readonly CoverLine[] {
  const lines = copy.hero.coverLines;
  const flagship = allProjects.find((p) => p.tier === 'feature');
  const skills = nav.find((n) => n.id === 'skills');
  if (!flagship || !skills) throw new Error('derive.coverLines(): no feature-tier project (projects.ts) or no "skills" nav item (site.ts).');
  const what = flagship.what.charAt(0).toLowerCase() + flagship.what.slice(1);
  return [
    { href: `#project-${flagship.slug}`, index: flagship.index, text: fill(lines.flagship, { name: flagship.name, what }) },
    { href: `#${skills.id}`, index: skills.index, text: lines.skills },
    ...(flagship.caseStudy
      ? [{ href: `/work/${flagship.caseStudy}/`, index: lines.caseStudy.index, text: fill(lines.caseStudy.text, { name: flagship.name }) }]
      : []),
  ];
}

/** Newest release of a case study (releases are newest first), or null. `version` is the tag without 'v'. */
export function latestRelease(slug: string): LatestRelease | null {
  const release = caseStudies[slug]?.releases[0];
  return release ? { tag: release.tag, version: release.tag.replace(/^v/, ''), date: release.date } : null;
}

/** The separator list values carry in data ('C# · .NET 10 · Avalonia'). Components render the items as a list and
 *  draw the separator in CSS, so it never starts or ends a line and screen readers get separate items. */
export const LIST_SEP = ' · ';

/** A list value's items: 'C# · .NET 10 · Avalonia' gives ['C#', '.NET 10', 'Avalonia']; a single value gives one
 *  item. Items are trimmed and empty ones dropped. */
export function listItems(value: string, sep = LIST_SEP): string[] {
  return value.split(sep).map((item) => item.trim()).filter(Boolean);
}

/** A run of a list item; a `nowrap` run never breaks inside. */
export interface ItemPart { text: string; nowrap: boolean }

/**
 * An item's runs for line wrapping (an item from listItems()). Its first word and every parenthetical are `nowrap`,
 * so the CSS separator before the item stays glued to it and '(Apple silicon & Intel)' never splits; the rest may
 * wrap at its own spaces. 'macOS 12+ (Apple silicon & Intel)' gives 'macOS' (nowrap), ' 12+ ', '(Apple silicon &
 * Intel)' (nowrap). Adjacent runs of the same kind merge; joined, the runs are the item.
 */
export function itemParts(item: string): ItemPart[] {
  const firstSpace = item.search(/\s/);
  const nowrap: boolean[] = new Array<boolean>(item.length).fill(false).fill(true, 0, firstSpace < 0 ? item.length : firstSpace);
  const open: number[] = [];
  for (let i = 0; i < item.length; i++) {
    if (item[i] === '(') open.push(i);
    else if (item[i] === ')' && open.length > 0) nowrap.fill(true, open.pop(), i + 1);   // unmatched '(' stays breakable
  }
  const parts: ItemPart[] = [];
  for (let i = 0; i < item.length; i++) {
    const last = parts.at(-1);
    if (last?.nowrap === nowrap[i]) last.text += item[i];
    else parts.push({ text: item[i]!, nowrap: nowrap[i]! });
  }
  return parts;
}

/** A project's spec list plus the derived "Latest release" row (e.g. 'v1.3.1 · 2026-12-01') when it has releases. */
export function projectFacts(p: Project): readonly Fact[] {
  const latest = p.caseStudy ? latestRelease(p.caseStudy) : null;
  return [
    ...(p.facts ?? []),
    ...(latest ? [{ label: copy.projects.latestRelease, value: `${latest.tag} · ${latest.date}` }] : []),
  ];
}

/** Site names a destination suffix can carry: the socials' labels except e-mail ('GitHub', 'LinkedIn'). */
const SITE_NAMES = socials.filter((s) => s.id !== 'email').map((s) => s.label.toLowerCase());
const words = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/**
 * The sr-only destination suffix a link keeps after its visible label (`suffix` as given, e.g. ' (LinkedIn)'), or ''
 * when the label already names the destination: the suffix only repeats the label ('GitHub' + '(GitHub)'), or it
 * names a site that the label names too ('… are on LinkedIn.' + '(LinkedIn)', 'Releases on GitHub' +
 * '(GitHub releases)'). Suffixes that add information stay: '(opens your email app)', '(PDF)', and
 * '(GitHub repository)' after 'README'.
 */
export function linkSuffix(label: string, suffix: string): string {
  const said = words(suffix);
  if (said.length === 0) return '';
  const labelWords = words(label);
  if (said.join(' ') === labelWords.join(' ')) return '';
  return said.some((w) => SITE_NAMES.includes(w) && labelWords.includes(w)) ? '' : suffix;
}

/**
 * The sr-only destination suffix for an external link, with a leading space so it can follow the visible text:
 * the link's own `dest`, else the e-mail destination for mailto:, else copy.common.repoDest for GitHub URLs,
 * else the host name in parentheses.
 */
export function externalSuffix(link: { href: string; dest?: string }): string {
  if (link.dest) return ` ${link.dest}`;
  if (link.href.startsWith('mailto:')) return ` ${socials.find((s) => s.id === 'email')!.dest}`;
  const host = new URL(link.href).hostname.replace(/^www\./, '');
  return host === 'github.com' ? ` ${copy.common.repoDest}` : ` (${host})`;
}
