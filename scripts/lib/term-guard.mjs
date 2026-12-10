#!/usr/bin/env node
/**
 * scripts/lib/term-guard.mjs: no private term may reach the public repository, its history or the built site
 * (docs/DEPLOY.md, "Private terms"). The owner keeps a list of identifying terms OUTSIDE this repository; this script
 * looks for them and reports only where (file:line) and a masked hint of which term (its first two characters and
 * its length): never the term, never the line. The output may be pasted anywhere.
 *
 * Usage:  node scripts/lib/term-guard.mjs [--denylist <file>] [--history] [--dist <dir>]... [--repos <owner>]
 *
 *   --denylist <file>  the term list; default $TERM_DENYLIST. It must resolve outside this repository (the script
 *                      refuses a path inside it, and never reads it). With neither, the term scan is skipped with a
 *                      warning (a public clone still builds); the built-in checks below still run.
 *   --history          also scan every commit message, and every blob of every commit reachable from any ref
 *   --dist <dir>       also scan the text files under <dir> (the built site); HTML is scanned as markup and, for
 *                      the copy-only terms, as the text a visitor reads (tags stripped, alt/title/aria-label/content
 *                      values and JSON-LD kept)
 *   --repos <owner>    also scan the commit metadata (author and committer name and e-mail, and the message) of every
 *                      public repository of GitHub account <owner> (what its profile lists) and every repository of
 *                      <owner> a page under --dist links to, on every branch, through GitHub's public REST API
 *                      (read-only GET requests; GITHUB_TOKEN or GH_TOKEN, if set, only raises the rate limit). A
 *                      linked repository is published with the site in all but name: its history is one click away.
 *                      Needs the denylist; a network or API error is a setup error (exit 2).
 *
 * Always scanned: every tracked file in the working tree and at HEAD, plus untracked files that are not ignored
 * (what `git add -A` would commit). Binary files (a NUL byte in the first 8000 bytes) are skipped, and so are the
 * `integrity` hashes of package-lock.json (random base64, where short words turn up by chance).
 *
 * Term list: one term per line, case-insensitive; '#' starts a comment line.
 *   term         a substring, matched everywhere (files, history blobs, commit messages, dist/)
 *   w:term       a whole word (no letter or digit on either side), everywhere
 *   copy:term    a whole word in visible copy only: src/data/** and the text of built HTML pages
 * Inside a term, a space, '-', '_' or '.' matches any run of those separators, or none. A term of digits (and
 * commas) matches only where no other digit touches it. Text is compared after removing invisible characters (word
 * joiner, soft hyphen, zero-width spaces) and turning no-break spaces into spaces, so a joiner can't split a term.
 *
 * Built-in checks (no list needed) in src/ (not src/lib/plates/), docs/, scripts/, tests/, README.md, dist/ and
 * commit messages: reference tags from private working notes (a capital P, N, Q or R and two digits, as a word) and
 * unresolved confirmation markers. SVG path data (d="...") is skipped: its commands look like tags.
 *
 * Exit 0: clean (one summary line). Exit 1: every finding (masked), then what to do. Exit 2: setup error.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const MAX_REPORT = 200;

/** Invisible characters a term could hide behind; removed before matching (newlines are kept, so lines still count). */
const INVISIBLE = /[\u00AD\u200B-\u200D\u2060\uFEFF]/g;
/** Separators inside a term match any run of separators, or none ('pull request' also finds 'PullRequest'). */
const SEP = '[\\s\\-_.]*';
const ESCAPE = /[.*+?^${}()|[\]\\]/g;

/** Text as it is compared: invisible characters removed, no-break spaces as spaces. */
export function normalize(text) {
  return text.replace(INVISIBLE, '').replace(/\u00A0/g, ' ');
}

/** 'ab…(7)': the first two characters of a term and its length. All a report ever shows of a term. */
export function mask(term) {
  return `${[...term].slice(0, 2).join('')}…(${[...term].length})`;
}

/**
 * Parses a term list. Returns [{ term, scope: 'all' | 'copy', source }] where `source` is a regular expression source
 * without capturing groups. Blank lines and '#' comments are skipped.
 */
export function parseDenylist(text) {
  const terms = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = /^(w|copy):(.*)$/i.exec(line);
    const kind = m ? m[1].toLowerCase() : 'sub';
    const term = normalize(m ? m[2].trim() : line);
    if (!term) continue;
    const parts = term.split(/[\s\-_.]+/).filter(Boolean).map((p) => p.replace(ESCAPE, '\\$&'));
    if (parts.length === 0) continue;
    const body = parts.join(SEP);
    let source;
    if (/^[\d,]+$/.test(term)) source = `(?<![\\p{N}.,])${body}(?!\\p{N})`;
    else if (kind === 'sub') source = body;
    else source = `(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`;
    terms.push({ term, scope: kind === 'copy' ? 'copy' : 'all', source });
  }
  return terms;
}

/** One case-insensitive regular expression per scope; capture group i + 1 is term i of that scope. */
export function compile(terms) {
  const build = (list) => (list.length ? { list, re: new RegExp(list.map((t) => `(${t.source})`).join('|'), 'giu') } : null);
  return { all: build(terms.filter((t) => t.scope === 'all')), copy: build(terms.filter((t) => t.scope === 'copy')) };
}

/** 1-based line of a character index. */
function lineAt(text, index) {
  let line = 1;
  for (let i = text.indexOf('\n'); i !== -1 && i < index; i = text.indexOf('\n', i + 1)) line++;
  return line;
}

/** Every match of a compiled scope in `text`, as { line, hint }. */
export function termHits(text, compiled) {
  if (!compiled) return [];
  const hits = [];
  const norm = normalize(text);
  compiled.re.lastIndex = 0;
  for (const m of norm.matchAll(compiled.re)) {
    const i = m.findIndex((g, k) => k > 0 && g !== undefined);
    hits.push({ line: lineAt(norm, m.index), hint: mask(compiled.list[i - 1].term) });
  }
  return hits;
}

// ---- Built-in checks ----------------------------------------------------------------------------------------------

/** Reference tags from private working notes, and confirmation markers (assembled here so this file never matches). */
const NOTE_TAG = /(?<![\p{L}\p{N}])[PNQR]\d{2}(?![\p{L}\p{N}])/gu;
const MARKER = new RegExp(`\\{${'confirm'}`, 'giu');
/** Paths the built-in checks cover (repository-relative, '/' separated). */
export function builtinScope(path) {
  if (path.startsWith('src/lib/plates/')) return false;
  return /^(src|docs|scripts|tests)\//.test(path) || path === 'README.md' || path.startsWith('dist:');
}
/** SVG path data, blanked (same length, newlines kept): a curve command and its first coordinate can look like a tag. */
const PATH_DATA = /\sd="[^"]*"/g;
const blank = (s) => s.replace(/[^\n]/g, ' ');

/** Built-in findings in `text`, as { line, hint }. */
export function builtinHits(text) {
  const norm = normalize(text).replace(PATH_DATA, blank);
  const hits = [];
  for (const m of norm.matchAll(NOTE_TAG)) hits.push({ line: lineAt(norm, m.index), hint: `private reference tag ${mask(m[0])}` });
  for (const m of norm.matchAll(MARKER)) hits.push({ line: lineAt(norm, m.index), hint: 'unresolved confirmation marker' });
  return hits;
}

// ---- HTML: the text a visitor reads ---------------------------------------------------------------------------------

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
  return ENTITIES[e.toLowerCase()] ?? m;
});
const SPOKEN_ATTRS = /\s(?:alt|title|aria-label|aria-description|placeholder|content|data-name)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;

/** The visible (and spoken) text of an HTML document, line for line: markup, scripts and styles blanked; the
 *  values of alt, title, aria-label, content and data-name, and JSON-LD, kept. */
export function visibleText(html) {
  return decode(html
    .replace(/<!--[\s\S]*?-->/g, blank)
    .replace(/<(script|style|template)\b([^>]*)>([\s\S]*?)<\/\1\s*>/gi, (m, tag, attrs, body) => (
      tag.toLowerCase() === 'script' && /application\/ld\+json/i.test(attrs) ? `${blank(`<${tag}${attrs}>`)}${body}${blank(`</${tag}>`)}` : blank(m)
    ))
    .replace(/<[^>]*>/g, (tag) => {
      const said = [...tag.matchAll(SPOKEN_ATTRS)].map((m) => m[1] ?? m[2]).join(' ');
      const lines = (tag.match(/\n/g) ?? []).join('');
      return ` ${said} ${lines}`;
    }));
}

// ---- Files and git ----------------------------------------------------------------------------------------------------

export const isBinary = (buf) => buf.subarray(0, 8000).includes(0);
const gitBlobId = (buf) => createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex');
/** package-lock.json's integrity values are random base64: short words occur in them by chance. */
const stripNoise = (path, text) => (path.endsWith('package-lock.json') ? text.replace(/"integrity":\s*"[^"]*"/g, (m) => blank(m)) : text);

function git(args, input) {
  const r = spawnSync('git', args, { cwd: ROOT, input, maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${r.stderr?.toString().trim()}`);
  return r.stdout;
}

/** Contents of the given blob ids (git cat-file --batch), as [id, Buffer]. */
function* catBlobs(ids) {
  if (ids.length === 0) return;
  const out = git(['cat-file', '--batch'], ids.join('\n') + '\n');
  let at = 0;
  while (at < out.length) {
    const eol = out.indexOf(0x0a, at);
    const [id, type, size] = out.subarray(at, eol).toString().split(' ');
    const start = eol + 1;
    const end = start + Number(size);
    if (type === 'blob') yield [id, out.subarray(start, end)];
    at = end + 1;
  }
}

function* walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else if (entry.isFile()) yield path;
  }
}

/** A Git Bash path (/c/Users/...) as Windows sees it (C:/Users/...). */
const fromMsys = (p) => (process.platform === 'win32' && /^\/[a-z]\//i.test(p) ? `${p[1]}:${p.slice(2)}` : p);
const caseFold = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);

/** True when `path` (resolved, symlinks followed) is inside the repository root `root`. */
export function isInside(root, path) {
  const rel = relative(caseFold(root), caseFold(path));
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

// ---- Other repositories: commit metadata (--repos) -------------------------------------------------------------------

/** The names of `owner`'s repositories that `html` links to (https://github.com/<owner>/<repo>), in order, once each. */
export function linkedRepos(html, owner) {
  const re = new RegExp(`https?://github\\.com/${owner.replace(ESCAPE, '\\$&')}/([A-Za-z0-9._-]+)`, 'gi');
  const names = [];
  for (const m of html.matchAll(re)) {
    const name = m[1].replace(/\.git$/i, '');
    if (!names.some((n) => n.toLowerCase() === name.toLowerCase())) names.push(name);
  }
  return names;
}

/**
 * Private terms in commit metadata. `commits`: [{ repo, sha, author: { name, email }, committer: { name, email },
 * message }]. Returns [{ where, hint }] ('repo <name> commit <sha7> author', masked hint), never the text.
 */
export function commitHits(commits, compiled) {
  const out = [];
  for (const c of commits) {
    const fields = [
      ['author', `${c.author?.name ?? ''} <${c.author?.email ?? ''}>`],
      ['committer', `${c.committer?.name ?? ''} <${c.committer?.email ?? ''}>`],
      ['message', c.message ?? ''],
    ];
    for (const [field, text] of fields) {
      for (const h of termHits(text, compiled)) out.push({ where: `repo ${c.repo} commit ${String(c.sha).slice(0, 7)} ${field}`, hint: h.hint });
    }
  }
  return out;
}

const API = 'https://api.github.com';
/** Every page of a GitHub REST list (100 a page). Read-only. */
async function githubList(path, token) {
  const items = [];
  for (let page = 1; page <= 50; page++) {
    const sep = path.includes('?') ? '&' : '?';
    const res = await fetch(`${API}${path}${sep}per_page=100&page=${page}`, {
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'term-guard', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    });
    if (!res.ok) throw new Error(`GitHub API ${res.status} ${res.statusText} for ${path}`);
    const batch = await res.json();
    items.push(...batch);
    if (batch.length < 100) break;
  }
  return items;
}

/** The commits of every branch of `owner`'s public repositories and of `linked` (names), each commit once per repo. */
async function repoCommits(owner, linked, token) {
  const names = [...linked];
  for (const r of await githubList(`/users/${encodeURIComponent(owner)}/repos?type=owner`, token)) {
    if (!r.private && !names.some((n) => n.toLowerCase() === String(r.name).toLowerCase())) names.push(r.name);
  }
  const commits = [];
  for (const repo of names) {
    const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
    const seen = new Set();
    for (const branch of await githubList(`${base}/branches`, token)) {
      for (const c of await githubList(`${base}/commits?sha=${encodeURIComponent(branch.name)}`, token)) {
        if (seen.has(c.sha)) continue;
        seen.add(c.sha);
        commits.push({ repo, sha: c.sha, author: c.commit?.author, committer: c.commit?.committer, message: c.commit?.message });
      }
    }
  }
  return { repos: names.length, commits };
}

// ---- Main --------------------------------------------------------------------------------------------------------------

export async function main(argv, env = process.env) {
  let denylist = '';
  let history = false;
  let reposOwner = '';
  const dists = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--denylist') denylist = argv[++i] ?? '';
    else if (a === '--history') history = true;
    else if (a === '--dist') dists.push(argv[++i] ?? '');
    else if (a === '--repos') reposOwner = argv[++i] ?? '';
    else if (a === '-h' || a === '--help') {
      console.log('Usage: node scripts/lib/term-guard.mjs [--denylist <file outside the repo>] [--history] [--dist <dir>]... [--repos <owner>]');
      return 0;
    } else {
      console.error(`term-guard: unknown argument: ${a}`);
      return 2;
    }
  }
  denylist = fromMsys(denylist || env.TERM_DENYLIST || '');
  if (reposOwner !== '' && !/^[A-Za-z0-9-]+$/.test(reposOwner)) {
    console.error('term-guard: --repos needs a GitHub account name');
    return 2;
  }
  if (reposOwner && !denylist) {
    console.error('term-guard: --repos needs the denylist (--denylist or TERM_DENYLIST)');
    return 2;
  }

  let compiled = { all: null, copy: null };
  let termCount = 0;
  if (!denylist) {
    console.warn('term-guard: WARNING: no denylist (--denylist or TERM_DENYLIST): the private term scan is skipped; built-in checks only.');
  } else {
    let real;
    try {
      real = realpathSync(resolve(denylist));
    } catch {
      console.error('term-guard: the denylist file was not found (check --denylist / TERM_DENYLIST)');
      return 2;
    }
    if (isInside(realpathSync(ROOT), real)) {
      console.error('term-guard: refusing a denylist inside the repository: keep it outside, never commit it (docs/DEPLOY.md, "Private terms")');
      return 2;
    }
    const terms = parseDenylist(readFileSync(real, 'utf8'));
    if (terms.length === 0) {
      console.error('term-guard: the denylist holds no terms');
      return 2;
    }
    compiled = compile(terms);
    termCount = terms.length;
  }

  const findings = [];
  const note = (where, hits) => { for (const h of hits) findings.push(`${where}:${h.line}  ${h.hint}`); };
  /** Scans one text file of the repository (a working-tree file or a blob), by its repository path. */
  const scanRepoText = (where, path, buf) => {
    if (isBinary(buf)) return false;
    const text = stripNoise(path, buf.toString('utf8'));
    note(where, termHits(text, compiled.all));
    if (path.startsWith('src/data/')) note(where, termHits(text, compiled.copy));
    if (builtinScope(path)) note(where, builtinHits(text));
    return true;
  };
  const counts = { tree: 0, head: 0, blobs: 0, messages: 0, dist: 0, repos: 0, repoCommits: 0 };
  const linked = [];

  try {
    git(['rev-parse', '--is-inside-work-tree']);
  } catch {
    console.error('term-guard: not a git repository');
    return 2;
  }
  const hasHead = spawnSync('git', ['rev-parse', '--verify', '--quiet', 'HEAD'], { cwd: ROOT }).status === 0;

  // 1. The working tree: tracked files, and untracked ones that are not ignored.
  const seen = new Set();
  const listed = git(['ls-files', '-z', '--cached', '--others', '--exclude-standard']).toString().split('\0').filter(Boolean);
  for (const path of new Set(listed)) {
    let buf;
    try {
      buf = readFileSync(join(ROOT, path));
    } catch {
      continue;   // tracked but deleted in the working tree
    }
    seen.add(gitBlobId(buf));
    if (scanRepoText(path, path, buf)) counts.tree++;
  }

  // 2. HEAD (what is committed but differs from the working tree), or with --history every blob of every commit.
  if (hasHead) {
    const paths = new Map();
    if (history) {
      for (const line of git(['rev-list', '--objects', '--all']).toString().split('\n')) {
        const [id, ...name] = line.split(' ');
        if (id && name.length && !paths.has(id)) paths.set(id, name.join(' '));
      }
    } else {
      for (const entry of git(['ls-tree', '-r', '-z', 'HEAD']).toString().split('\0').filter(Boolean)) {
        const [meta, path] = entry.split('\t');
        const [, type, id] = meta.split(' ');
        if (type === 'blob' && !paths.has(id)) paths.set(id, path);
      }
    }
    const ids = [...paths.keys()].filter((id) => !seen.has(id));
    const blobIds = history
      ? git(['cat-file', '--batch-check=%(objecttype) %(objectname)'], ids.join('\n') + '\n').toString().split('\n')
        .filter((l) => l.startsWith('blob ')).map((l) => l.slice(5))
      : ids;
    for (const [id, buf] of catBlobs(blobIds)) {
      const path = paths.get(id) ?? '';
      if (scanRepoText(`${history ? 'history' : 'HEAD'}:${path}@${id.slice(0, 7)}`, path, buf)) counts[history ? 'blobs' : 'head']++;
    }

    // 3. Commit messages.
    if (history) {
      const log = git(['log', '--all', '--format=%h%x00%B%x01']).toString();
      for (const record of log.split('\x01')) {
        const [sha, message] = record.replace(/^\n/, '').split('\x00');
        if (!sha) continue;
        counts.messages++;
        note(`commit ${sha} message`, [...termHits(message ?? '', compiled.all), ...builtinHits(message ?? '')]);
      }
    }
  }

  // 4. The built site.
  for (const dir of dists) {
    const abs = resolve(ROOT, dir);
    if (!dir || !statSync(abs, { throwIfNoEntry: false })?.isDirectory()) {
      console.error(`term-guard: --dist ${dir || '(missing)'} is not a directory`);
      return 2;
    }
    for (const file of walk(abs)) {
      const buf = readFileSync(file);
      if (isBinary(buf)) continue;
      counts.dist++;
      const where = relative(ROOT, file).replaceAll('\\', '/');
      const text = buf.toString('utf8');
      note(where, termHits(text, compiled.all));
      if (/\.html?$/i.test(file)) note(`${where} (visible text)`, termHits(visibleText(text), compiled.copy));
      note(where, builtinHits(text));
      if (reposOwner && /\.html?$/i.test(file)) for (const name of linkedRepos(text, reposOwner)) if (!linked.includes(name)) linked.push(name);
    }
  }

  // 5. Other repositories: the commit metadata of the owner's public repositories and of the ones the site links to.
  if (reposOwner) {
    try {
      const { repos, commits } = await repoCommits(reposOwner, linked, env.GITHUB_TOKEN || env.GH_TOKEN || '');
      counts.repos = repos;
      counts.repoCommits = commits.length;
      for (const f of commitHits(commits, compiled.all)) findings.push(`${f.where}  ${f.hint}`);
    } catch (error) {
      console.error(`term-guard: --repos ${reposOwner}: ${error instanceof Error ? error.message : error}`);
      return 2;
    }
  }

  const scanned = [
    `${counts.tree} working-tree file(s)`,
    hasHead && !history ? `${counts.head} other HEAD blob(s)` : '',
    history ? `${counts.blobs} other history blob(s), ${counts.messages} commit message(s)` : '',
    dists.length ? `${counts.dist} file(s) in ${dists.join(', ')}` : '',
    reposOwner ? `${counts.repoCommits} commit(s) in ${counts.repos} repositor${counts.repos === 1 ? 'y' : 'ies'} of ${reposOwner}` : '',
  ].filter(Boolean).join(', ');
  if (findings.length === 0) {
    console.log(`term-guard: OK (${termCount ? `${termCount} private term(s)` : 'built-in checks only'}; ${scanned})`);
    return 0;
  }
  console.error(`term-guard: refusing: ${findings.length} finding(s) (${scanned}). Each shows where, and a masked hint of the term:`);
  for (const f of findings.slice(0, MAX_REPORT)) console.error(`  ${f}`);
  if (findings.length > MAX_REPORT) console.error(`  ... and ${findings.length - MAX_REPORT} more`);
  console.error([
    'Fix: reword the copy so the term is gone (never quote the term in a commit message, comment or issue), commit,',
    'and check again. A hit in history needs a history rewrite before anything is pushed: an owner decision.',
    'A hit in another repository\'s commits (repo ... commit ...) needs that repository\'s history rewritten, or the',
    'repository made private, and GitHub Support asked to purge the old commits: an owner decision (docs/DEPLOY.md).',
  ].join('\n'));
  return 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exit(await main(process.argv.slice(2)));
}
