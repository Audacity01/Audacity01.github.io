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
 *
 * Client work (src/data/work.ts, src/data/work-page.ts; DESIGN_SPEC Appendix H): case-study slugs and indexes are
 * unique across case studies and projects, every published case has its section on /work/platform/, the page's
 * description names no held case, held cases and held projects are listed for the owner, and the figure specs keep
 * their basic rules (one-word ids, known edge ends, one valid accent, no digits in a label).
 *
 * The public repositories on /code/ (projects.ts codeProjects; DESIGN_SPEC Appendix I): their pendingApproval items
 * are listed like the projects', and the build fails on a code project without its repository link (or with a link
 * held back: /code/ links only public repositories), whose slug is not its repository's name (the anchor each GitHub
 * homepage points to), a slug or index used twice, a tier other than spread or brief, a release tag that is not
 * v<semver>, no language, an unknown tool, a tool its copy names but its uses lack, a home project of the same slug
 * that links another repository, or a published package that is incomplete (links.package, registry and install go
 * together, with a release), whose page is not its registry's, or whose install command doesn't name it. Last, the
 * private term
 * check (scripts/lib/term-guard.mjs, docs/DEPLOY.md "Private terms") runs on the working tree: its built-in checks
 * always, the owner's term list too when TERM_DENYLIST names one.
 */
import { spawnSync } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { join, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DATA = join(ROOT, 'src', 'data');
const color = process.stdout.isTTY && !process.env.NO_COLOR;
const yellow = (s) => (color ? `\x1b[33m${s}\x1b[0m` : s);
const red = (s) => (color ? `\x1b[31m${s}\x1b[0m` : s);

const load = async (file) => import(pathToFileURL(join(DATA, file)).href);
const [{ profile }, { site, nav }, { tools }, { projects, heldProjects, codeProjects }, { timeline }, { caseStudies }, { workCases }, { workPage }] = await Promise.all(
  ['profile.ts', 'site.ts', 'skills.ts', 'projects.ts', 'experience.ts', 'case-studies/index.ts', 'work.ts', 'work-page.ts'].map(load),
);

const warnings = [];   // [level, where, what]
const errors = [];
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const SEMVER_TAG = /^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
/** A code project's package page, by registry (CodeProject.registry); group 1 is the package id. */
const PACKAGE_PAGE = { NuGet: /^https:\/\/www\.nuget\.org\/packages\/([A-Za-z0-9_.-]+)$/ };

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
for (const p of heldProjects ?? []) warnings.push(['owner', `projects.ts heldProjects "${p.slug}"`, p.linkWithheld ?? 'held back: not rendered']);
for (const p of codeProjects) {
  for (const field of p.pendingApproval ?? []) {
    const value = Array.isArray(p[field]) ? p[field].join(' | ') : p[field];
    warnings.push(['approve', `projects.ts codeProjects "${p.slug}" ${field}`, `derived, owner to approve: ${value}`]);
  }
}
for (const c of workCases) if (c.hold) warnings.push(['owner', `work.ts "${c.slug}" hold`, c.hold]);
if (!workPage.reviewed) warnings.push(['review', 'work-page.ts', 'reviewed: false (owner to check every line and set reviewed: true; npm run verify fails until then)']);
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
  // TimelineEntry.astro renders at most ten: curate rather than let the eleventh disappear.
  if ((e.highlights?.length ?? 0) > 10) errors.push(`${where}: ${e.highlights.length} highlights; keep the strongest ten or fewer.`);
  const printed = e.print?.highlights;
  if (printed !== undefined && !(Number.isInteger(printed) && printed >= 1 && printed <= (e.highlights?.length ?? 0))) {
    errors.push(`${where}: print.highlights ${printed} is not between 1 and its ${e.highlights?.length ?? 0} highlights.`);
  }
}

const toolIds = new Set(tools.map((t) => t.id));
/** [tool, label pattern], longest label first (toolsNamed() consumes each match). */
const TOOL_LABELS = [...tools]
  .sort((a, b) => b.label.length - a.label.length)
  .map((t) => [t, new RegExp(`(?<![\\p{L}\\p{N}])${t.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'gu')]);
for (const field of ['slug', 'index']) {
  const counts = new Map();
  for (const p of [...workCases, ...projects]) counts.set(p[field], (counts.get(p[field]) ?? 0) + 1);
  for (const [value, n] of counts) if (n > 1) errors.push(`work.ts and projects.ts: ${field} "${value}" is used ${n} times.`);
}

// The hero meta strip (derive.stripTools()): at most five known tools, each once.
if (profile.stripStack.length > 5) errors.push(`profile.ts stripStack: ${profile.stripStack.length} tools; the meta strip holds five at most.`);
for (const id of profile.stripStack) if (!toolIds.has(id)) errors.push(`profile.ts stripStack: unknown tool "${id}" (src/data/skills.ts).`);
if (new Set(profile.stripStack).size !== profile.stripStack.length) errors.push('profile.ts stripStack: a tool is listed twice.');

// Case studies (work.ts): their tools, and the tools their title and summary name, as for projects.
for (const c of workCases) {
  const where = `work.ts "${c.slug}"`;
  for (const id of c.uses) if (!toolIds.has(id)) errors.push(`${where}: uses unknown tool "${id}" (src/data/skills.ts).`);
  for (const [field, text] of [['title', c.title.text], ['summary', c.summary.text]]) {
    for (const [id, label] of toolsNamed(text)) if (!c.uses.includes(id)) errors.push(`${where}: ${field} names ${label}, but uses lacks "${id}".`);
  }
  if (!/^[a-z]+(?:-[a-z]+)*$/.test(c.slug)) errors.push(`${where}: slug must be kebab-case (it gives #work-<slug> and /work/platform/#<slug>).`);
}
// /work/platform/ is a static route: a case-study page of that slug ([slug].astro) would be shadowed.
if (Object.keys(caseStudies).includes('platform')) errors.push('case-studies: the slug "platform" is reserved for /work/platform/.');

// /work/platform/ (work-page.ts): one section per published case, in work.ts order; nothing for an unknown case.
{
  const published = workCases.filter((c) => !c.hold).map((c) => c.slug);
  const detailed = workPage.details.map((x) => x.slug);
  for (const slug of detailed) if (!workCases.some((c) => c.slug === slug)) errors.push(`work-page.ts: details "${slug}" has no case in work.ts.`);
  for (const slug of published) if (!detailed.includes(slug)) errors.push(`work-page.ts: the published case "${slug}" has no details section.`);
  const order = detailed.filter((slug) => published.includes(slug));
  if (order.join() !== published.join()) errors.push(`work-page.ts: details are not in work.ts order (${order.join(', ')}).`);
  if (workPage.ownerNote && workPage.ownerNote.status !== 'verbatim') errors.push(`work-page.ts: ownerNote has status "${workPage.ownerNote.status}": only the owner writes it, in his own words (status 'verbatim').`);
  // The description in use (derive.workPageDescription()) must not name a held case, by its name or its short name.
  const held = workCases.filter((c) => c.hold);
  const description = (held.length ? workPage.metaDescription.held : workPage.metaDescription.all).toLowerCase();
  const plain = (t) => t.replace(/\u2060/g, '').toLowerCase();
  for (const c of held) {
    for (const name of [c.name, c.short]) if (description.includes(plain(name))) errors.push(`work-page.ts metaDescription: names the held case "${c.slug}" ("${plain(name)}").`);
  }
  for (const [key, text] of Object.entries(workPage.metaDescription)) {
    if (text.length > 160) errors.push(`work-page.ts metaDescription.${key}: ${text.length} characters (at most 160).`);
  }
  // Figure specs: the basic rules (the figure builder asserts the geometry).
  for (const x of workPage.details) {
    const spec = x.figure.spec;
    const where = `work-page.ts "${x.slug}" figure ${spec.id}`;
    const ids = new Set();
    for (const n of spec.nodes) {
      if (!/^[a-z]+$/.test(n.id)) errors.push(`${where}: node id "${n.id}" must be one lower-case word.`);
      if (ids.has(n.id)) errors.push(`${where}: node id "${n.id}" is used twice.`);
      ids.add(n.id);
      for (const text of [n.label, n.sub ?? '']) {
        if (/[0-9]/.test(text)) errors.push(`${where}: "${text}" has a digit (figure labels never do).`);
        if (/[A-Za-z]-[A-Za-z]/.test(text) ||text !== text.toUpperCase()) errors.push(`${where}: "${text}" must be upper case, without hyphenated compounds.`);
      }
    }
    spec.edges.forEach((e, i) => {
      for (const end of [e.from, e.to]) if (!ids.has(end)) errors.push(`${where}: edge ${i} ends at unknown node "${end}".`);
      if (e.label && (/[0-9]/.test(e.label) ||e.label.length > 12)) errors.push(`${where}: edge ${i} label "${e.label}" has a digit or is longer than 12 characters.`);
    });
    if ('node' in spec.accent ? !ids.has(spec.accent.node) : !(spec.accent.edge >= 0 && spec.accent.edge < spec.edges.length)) {
      errors.push(`${where}: the accent names no node or edge of the figure.`);
    }
  }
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

// The public repositories on /code/ (codeProjects): a public repository link each, named by the slug.
{
  const REPO = 'https://github.com/Audacity01/';
  const seenSlug = new Set();
  const seenIndex = new Set();
  for (const p of codeProjects) {
    const where = `projects.ts codeProjects "${p.slug}"`;
    if (seenSlug.has(p.slug)) errors.push(`${where}: the slug is used twice.`);
    if (seenIndex.has(p.index)) errors.push(`${where}: index "${p.index}" is used twice.`);
    seenSlug.add(p.slug);
    seenIndex.add(p.index);
    if (p.tier !== 'spread' && p.tier !== 'brief') errors.push(`${where}: tier "${p.tier}" (spread = featured, brief = a row).`);
    if (p.linkWithheld) errors.push(`${where}: linkWithheld: /code/ lists public repositories only; leave a repository off until it is public.`);
    if (p.links.repo !== `${REPO}${p.slug}`) errors.push(`${where}: links.repo "${p.links.repo}" is not ${REPO}${p.slug} (the slug is the repository's name: /code/#<slug> is its GitHub homepage).`);
    if (p.version !== undefined && !SEMVER_TAG.test(p.version)) errors.push(`${where}: version "${p.version}" is not a v<semver> release tag.`);
    // A published package: its page, its registry and its install command go together, and only with a release.
    const pkg = [p.links.package, p.registry, p.install];
    if (pkg.some(Boolean) && !pkg.every(Boolean)) errors.push(`${where}: links.package, registry and install are set together (a published package), or none of them.`);
    if (p.links.package) {
      const id = PACKAGE_PAGE[p.registry]?.exec(p.links.package)?.[1];
      if (!id) errors.push(`${where}: links.package "${p.links.package}" is not a package page on ${p.registry ?? 'its registry'} (${Object.keys(PACKAGE_PAGE).join(', ')}).`);
      else if (!p.install?.split(/\s+/).includes(id)) errors.push(`${where}: install "${p.install}" doesn't name the package ${id} of links.package.`);
      if (!p.version) errors.push(`${where}: a published package needs the release it came from (version).`);
    }
    if (!p.languages?.length) errors.push(`${where}: languages is empty (the JSON-LD programmingLanguage).`);
    if (!p.checks?.length) errors.push(`${where}: checks is empty (the quality line starts with what CI enforces).`);
    for (const id of p.uses) if (!toolIds.has(id)) errors.push(`${where}: uses unknown tool "${id}" (src/data/skills.ts).`);
    for (const field of p.pendingApproval ?? []) {
      if (!p[field]) errors.push(`${where}: pendingApproval lists "${field}", but the project has no ${field}.`);
    }
    for (const [field, texts] of [['what', [p.what]], ['summary', [p.summary ?? '']], ['highlights', p.highlights ?? []]]) {
      for (const [id, label] of texts.flatMap((text) => [...toolsNamed(text)])) {
        if (!p.uses.includes(id)) errors.push(`${where}: ${field} names ${label}, but uses lacks "${id}".`);
      }
    }
    // A home project of the same slug is the same repository (the home brief of a repository /code/ features).
    const home = projects.find((h) => h.slug === p.slug);
    if (home && home.links.repo !== p.links.repo) errors.push(`${where}: the home project "${p.slug}" links another repository (${home.links.repo ?? 'none'}).`);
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
// A code project's install command is an identifier too: it is copied into a terminal, where a joiner would break
// the package id ('devkit-cli'), so the page keeps its hyphenated words whole instead (derive.wordParts()).
const PLAIN = new Set([site.title, site.description, site.ogImageAlt, profile.role, profile.name, profile.handle]);
const ID_KEYS = new Set(['id', 'slug', 'href', 'url', 'src', 'image', 'downloadUrl', 'handle', 'uses', 'icon', 'stripStack', 'install']);
/** Head-only values (JSON-LD and meta tags), never rendered as page text: no joiners there. */
const HEAD_ONLY = new Set(['knowsAbout', 'metaDescription']);
const IDS = new Set([...tools.map((t) => t.id), ...projects.map((p) => p.slug), ...(heldProjects ?? []).map((p) => p.slug), ...codeProjects.map((p) => p.slug), ...workCases.map((c) => c.slug), ...Object.keys(caseStudies), ...timeline.map((e) => e.id)]);
const ADDRESS = /^(?:https?:|mailto:|tel:|\/|#)/;
const walked = new WeakSet();
for (const [file, mod] of modules) {
  for (const [name, value] of Object.entries(mod)) findCompounds(value, `${file} ${name}`, name);
}

// Private terms and reference tags (scripts/lib/term-guard.mjs) in the working tree. It reads TERM_DENYLIST itself;
// without it, only its built-in checks run (listed below as an info item).
{
  const guard = spawnSync(process.execPath, [join(ROOT, 'scripts', 'lib', 'term-guard.mjs')], { cwd: ROOT, encoding: 'utf8', env: process.env });
  if (guard.status !== 0) errors.push(`private terms (scripts/lib/term-guard.mjs, docs/DEPLOY.md "Private terms"):\n${(guard.stderr || guard.stdout || '').trim()}`);
  if (!process.env.TERM_DENYLIST) warnings.push(['info', 'TERM_DENYLIST', 'not set: the private term scan is skipped (built-in checks only; docs/DEPLOY.md "Private terms")']);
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
console.log(`content: OK (${projects.length} projects, ${codeProjects.length} code projects, ${workCases.length} client case studies, ${timeline.length} timeline entries, ${Object.keys(caseStudies).length} project case studies)`);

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
  if (HEAD_ONLY.has(key)) return;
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

