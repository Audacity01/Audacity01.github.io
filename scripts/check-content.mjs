#!/usr/bin/env node
/**
 * scripts/check-content.mjs: content gate run on `prebuild` (docs/DESIGN_SPEC.md §4.5).
 * Loads src/data through Node's type stripping, prints a warning table of everything that still needs the
 * owner (placeholders, draft copy, unreviewed case studies, the owner-only case-study fields still unset, derived
 * project fields awaiting his approval, project links held back, missing photo/résumé) and fails the build on
 * content that would ship broken: among the checks, every skills.ts tool a project's copy names must be in its
 * `uses`, and every letter-hyphen-letter compound in visible copy needs a word joiner (U+2060) after its hyphen.
 * Placeholder timeline entries are exempt from the date rules by design.
 *
 * Unreviewed case studies and their draft copy only warn here (the site still builds while the owner reviews);
 * the release gate, `npm run verify`, fails on them (§9.2).
 */
import { readdir } from 'node:fs/promises';
import { join, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DATA = join(ROOT, 'src', 'data');
const color = process.stdout.isTTY && !process.env.NO_COLOR;
const yellow = (s) => (color ? `\x1b[33m${s}\x1b[0m` : s);
const red = (s) => (color ? `\x1b[31m${s}\x1b[0m` : s);

const load = async (file) => import(pathToFileURL(join(DATA, file)).href);
const [{ profile }, { site, nav }, { tools }, { projects }, { timeline }, { caseStudies }] = await Promise.all(
  ['profile.ts', 'site.ts', 'skills.ts', 'projects.ts', 'experience.ts', 'case-studies/index.ts'].map(load),
);

const warnings = [];   // [level, where, what]
const errors = [];
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const SEMVER_TAG = /^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

// ---- Warnings: what the owner still has to supply or approve ------------------------------------------

for (const e of timeline) {
  if (e.placeholder) warnings.push(['placeholder', `experience.ts timeline "${e.id}"`, `${e.role} @ ${e.org}`]);
}

const dataFiles = (await readdir(DATA, { recursive: true }))
  .map((f) => f.split(sep).join('/'))
  .filter((f) => f.endsWith('.ts') && !f.startsWith('generated/'))
  // A barrel (index.ts) last, so a value it re-exports is reported under the file that defines it.
  .sort((a, b) => (a.endsWith('/index.ts') - b.endsWith('/index.ts')) || (a < b ? -1 : a > b ? 1 : 0));
const seen = new WeakSet();
const modules = [];    // [file, module], in report order (the compound rule below walks them again)
for (const file of dataFiles) {
  const mod = await load(file);
  modules.push([file, mod]);
  for (const [name, value] of Object.entries(mod)) findDrafts(value, `${file} ${name}`);
}

/** Case-study fields only the owner can write, in his own words (§6.11): never drafted for him. */
const OWNER_FIELDS = {
  motivation: 'owner to write why he built it',
  challenges: 'owner to write what was hard',
};
for (const [slug, cs] of Object.entries(caseStudies)) {
  if (!cs.reviewed) warnings.push(['review', `case-studies/${slug}.ts`, 'reviewed: false (owner to check every fact and set reviewed: true; npm run verify fails until then)']);
  for (const [field, what] of Object.entries(OWNER_FIELDS)) {
    if (!cs[field]?.length) warnings.push(['owner', `case-studies/${slug}.ts ${field}`, `not set: ${what}, in his own words (status 'verbatim'; shown in Overview)`]);
  }
}
// Project fields we derived (from the public repositories or the owner's own lines): shown, but the owner still has
// to approve the wording (then he deletes the field from the project's pendingApproval).
for (const p of projects) {
  for (const field of p.pendingApproval ?? []) {
    const value = Array.isArray(p[field]) ? p[field].join(' | ') : p[field];
    warnings.push(['approve', `projects.ts "${p.slug}" ${field}`, `derived, owner to approve: ${value}`]);
  }
  // A link held back on purpose: the card renders without it until the owner restores it.
  if (p.linkWithheld) warnings.push(['owner', `projects.ts "${p.slug}" links`, p.linkWithheld]);
}
if (!profile.photo) warnings.push(['info', 'profile.ts photo', 'not set: About shows the monogram plate']);
if (!profile.resumeUrl) warnings.push(['info', 'profile.ts resumeUrl', 'not set: résumé links are hidden']);

// ---- Errors: content that must not ship ---------------------------------------------------------------

for (const e of timeline.filter((entry) => !entry.placeholder)) {
  const where = `experience.ts timeline "${e.id}"`;
  const text = Object.values(e).filter((v) => typeof v === 'string').concat(e.highlights ?? []).join('\n');
  for (const marker of ['replace in src/data', 'YYYY', 'TBA']) {
    if (text.includes(marker)) errors.push(`${where}: contains "${marker}" but is not marked placeholder: true.`);
  }
  if (!MONTH.test(e.start)) errors.push(`${where}: start "${e.start}" is not YYYY-MM.`);
  if (e.end !== 'present' && !MONTH.test(e.end)) errors.push(`${where}: end "${e.end}" is not YYYY-MM or 'present'.`);
  if (MONTH.test(e.start) && MONTH.test(e.end) && e.end < e.start) errors.push(`${where}: end ${e.end} is before start ${e.start}.`);
  for (const id of e.tools ?? []) if (!tools.some((t) => t.id === id)) errors.push(`${where}: unknown tool "${id}".`);
  // TimelineEntry.astro renders at most six: curate rather than let the seventh disappear.
  if ((e.highlights?.length ?? 0) > 6) errors.push(`${where}: ${e.highlights.length} highlights; keep the strongest six or fewer.`);
}

const toolIds = new Set(tools.map((t) => t.id));
/** [tool, label pattern], longest label first (toolsNamed() consumes each match). */
const TOOL_LABELS = [...tools]
  .sort((a, b) => b.label.length - a.label.length)
  .map((t) => [t, new RegExp(`(?<![\\p{L}\\p{N}])${t.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'gu')]);
for (const field of ['slug', 'index']) {
  const counts = new Map();
  for (const p of projects) counts.set(p[field], (counts.get(p[field]) ?? 0) + 1);
  for (const [value, n] of counts) if (n > 1) errors.push(`projects.ts: ${field} "${value}" is used ${n} times.`);
}
for (const p of projects) {
  const where = `projects.ts "${p.slug}"`;
  for (const id of p.uses) if (!toolIds.has(id)) errors.push(`${where}: uses unknown tool "${id}" (src/data/skills.ts).`);
  if (p.caseStudy && !caseStudies[p.caseStudy]) errors.push(`${where}: caseStudy "${p.caseStudy}" is missing from src/data/case-studies/index.ts.`);
  // linkWithheld (a note for the owner, listed above) stands in for a link held back on purpose.
  if (!p.links.repo && !p.links.releases && !p.linkWithheld) errors.push(`${where}: needs links.repo or links.releases.`);
  for (const field of p.pendingApproval ?? []) {
    if (!p[field]) errors.push(`${where}: pendingApproval lists "${field}", but the project has no ${field}.`);
  }
  // The Skills matrix cross-references and Trace read `uses`, so a tool the card names must be in it.
  for (const [field, texts] of [['what', [p.what]], ['summary', [p.summary ?? '']], ['highlights', p.highlights ?? []]]) {
    for (const [id, label] of texts.flatMap((text) => [...toolsNamed(text)])) {
      if (!p.uses.includes(id)) errors.push(`${where}: ${field} names ${label}, but uses lacks "${id}" (the Skills matrix and Trace read uses).`);
    }
  }
}

for (const n of nav) {
  for (const [token] of n.deck.text.matchAll(/\{[^}]*\}/g)) {
    if (token !== '{count}') errors.push(`site.ts nav "${n.id}" deck: unknown token ${token} (only {count} is resolved).`);
  }
}

for (const [slug, cs] of Object.entries(caseStudies)) {
  const where = `case-studies/${slug}.ts`;
  if (cs.slug !== slug) errors.push(`${where}: slug "${cs.slug}" doesn't match its key "${slug}".`);
  for (const field of Object.keys(OWNER_FIELDS)) {
    (cs[field] ?? []).forEach((c, i) => {
      if (c.status !== 'verbatim') errors.push(`${where}: ${field}[${i}] has status "${c.status}": only the owner writes it, in his own words (status 'verbatim').`);
    });
  }
  if (cs.figCaption?.text === cs.oneLiner) errors.push(`${where}: figCaption repeats oneLiner (the lead and meta description); describe what Fig. CS-1 draws.`);
  cs.releases.forEach((r, i) => {
    if (!SEMVER_TAG.test(r.tag)) errors.push(`${where}: release tag "${r.tag}" is not v<semver>.`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date)) errors.push(`${where}: release ${r.tag} date "${r.date}" is not YYYY-MM-DD.`);
    const next = cs.releases[i + 1];
    if (next && next.date > r.date) errors.push(`${where}: releases must be newest first (${next.tag} ${next.date} is after ${r.tag} ${r.date}).`);
  });
}

// Compounds ('Wi-Fi', 'cross-platform'): Mona Sans has no non-breaking hyphen (U+2011), so visible copy writes a word
// joiner after the hyphen ('Wi-\u2060Fi') and the compound never breaks across lines. Exempt: head-only metadata
// (it feeds <title>, meta tags, JSON-LD and the OG image), addresses, identifiers and placeholder timeline entries.
const PLAIN = new Set([site.title, site.description, site.ogImageAlt, profile.role, profile.name, profile.handle]);
const ID_KEYS = new Set(['id', 'slug', 'href', 'url', 'src', 'image', 'downloadUrl', 'handle', 'uses', 'icon']);
const IDS = new Set([...tools.map((t) => t.id), ...projects.map((p) => p.slug), ...Object.keys(caseStudies), ...timeline.map((e) => e.id)]);
const ADDRESS = /^(?:https?:|mailto:|tel:|\/|#)/;
const walked = new WeakSet();
for (const [file, mod] of modules) {
  for (const [name, value] of Object.entries(mod)) findCompounds(value, `${file} ${name}`, name);
}

// ---- Report --------------------------------------------------------------------------------------------

if (warnings.length) {
  const w = [Math.max(...warnings.map((r) => r[0].length)), Math.max(...warnings.map((r) => r[1].length))];
  console.log(yellow(`content: ${warnings.length} item(s) for the owner (warnings, not failures):`));
  for (const [level, where, what] of warnings) console.log(yellow(`  ${level.padEnd(w[0])}  ${where.padEnd(w[1])}  ${what}`));
}
if (errors.length) {
  for (const e of errors) console.error(red(`content: error: ${e}`));
  process.exit(1);
}
console.log(`content: OK (${projects.length} projects, ${timeline.length} timeline entries, ${Object.keys(caseStudies).length} case studies)`);

/** Records every Copy-shaped value ({ text, status: 'draft' }) reachable from a data export. */
function findDrafts(value, path) {
  if (value === null || typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  if (value.status === 'draft' && typeof value.text === 'string') {
    warnings.push(['draft', path, value.text]);
    return;
  }
  for (const [k, v] of Object.entries(value)) findDrafts(v, Array.isArray(value) ? `${path}[${k}]` : `${path}.${k}`);
}

/**
 * The skills.ts tools a text names, as id => label. Longest labels match first and are consumed, so '.NET' inside
 * 'ASP.NET Core' counts once; a label matches only between non-alphanumeric boundaries ('Git' never in 'GitHub').
 */
function toolsNamed(text) {
  const named = new Map();
  let rest = text;
  for (const [tool, re] of TOOL_LABELS) rest = rest.replace(re, () => (named.set(tool.id, tool.label), '\u0000'));
  return named;
}

/** Errors on every letter-hyphen-letter compound without a word joiner after its hyphen, in any string reachable
 *  from a data export (see the exemptions above). `key` is the property (or, for an array item, the array's). */
function findCompounds(value, path, key) {
  if (typeof value === 'string') {
    if (ID_KEYS.has(key) || PLAIN.has(value) || IDS.has(value) || ADDRESS.test(value)) return;
    for (const [word] of value.matchAll(/[\p{L}\p{N}]*\p{L}-\p{L}[\p{L}\p{N}\u2060-]*/gu)) {
      errors.push(`${path}: "${word}" needs a word joiner after its hyphen ('-\\u2060' in the source) so it never breaks across lines.`);
    }
    return;
  }
  if (value === null || typeof value !== 'object' || walked.has(value) || value.placeholder === true) return;
  walked.add(value);
  const list = Array.isArray(value);
  for (const [k, v] of Object.entries(value)) findCompounds(v, list ? `${path}[${k}]` : `${path}.${k}`, list ? key : k);
}

