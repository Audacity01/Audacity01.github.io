#!/usr/bin/env node
/**
 * scripts/lib/publish-guard.mjs: nothing a push or a deploy publishes may carry an e-mail address other than the
 * allowed ones, or a commit message that credits an AI assistant as a co-author (docs/DEPLOY.md, "The commit
 * identity"; DESIGN_SPEC.md §9.3, Appendix I). The site publishes one contact address; git publishes more than the
 * site: every commit's author and committer, every commit message, and every version of every file in the history,
 * all browsable on GitHub (the footer's build stamp links straight to them). GitHub also lists the author of every
 * Co-Authored-By trailer on the default branch as a contributor of the repository, and the owner's rule is that
 * only he appears there.
 *
 * Usage:  node scripts/lib/publish-guard.mjs [<rev>...] [--dir <path>]... [--no-identity]
 *
 *   <rev>...       what would be pushed, as `git rev-list` arguments (default HEAD); `<sha> ^<remote sha>` checks
 *                  only the commits a push adds (scripts/hooks/pre-push)
 *   --dir <path>   also scan the text files under <path> (deploy.sh: dist/, the gh-pages tree)
 *   --no-identity  skip the identity check of the next commit (the pre-push hook: nothing is committed then)
 *
 * Checks, for every commit reachable from the revs: its author and committer e-mail, every address in its message,
 * every AI attribution line in its message (attributionIn(): a Co-Authored-By line that names Claude or Anthropic,
 * or the "Generated with Claude Code" footer), and every address in every text blob of its tree (each blob read
 * once). Then the identity git will give the next commit (`git var GIT_AUTHOR_IDENT` and `GIT_COMMITTER_IDENT`:
 * deploy.sh's gh-pages commit).
 *
 * Allowed addresses: the site's contact address (profile.email, src/data/profile.ts), GitHub's noreply addresses
 * (<id>+<user>@users.noreply.github.com), addresses at the domains reserved for examples (example.com, .org, .net;
 * the .example, .test, .invalid and .localhost TLDs), and any address in PUBLISH_ALLOWED_EMAILS (comma-separated).
 * Matching ignores case. Anthropic's noreply address is not allowed anywhere (it was, as the trailer's, until
 * 2026-12-12); the only exception is the address at anthropic.com inside the old versions of three files that were
 * published before that day (LEGACY_BLOBS, by blob id: they can't change without a history rewrite), so a new
 * version of any file that names it is refused. Binary blobs (a NUL byte in the first 8000 bytes, as git decides)
 * are skipped. An address split across markup (the demo's <wbr>) is not seen: the data in the tree is, and that is
 * where every address of the site comes from.
 *
 * Exit 0: clean (one summary line). Exit 1: every finding, then what to do. Exit 2: setup error.
 * The findings never print a file's content, only the addresses and the attribution lines of commit messages, so
 * the output may be pasted anywhere.
 */
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const NOREPLY = /^[A-Za-z0-9._%+-]+@users\.noreply\.github\.com$/i;
/** Domains reserved for documentation and tests (RFC 2606, RFC 6761): never anyone's mailbox. */
const RESERVED = /(?:^|\.)example\.(?:com|net|org)$|\.(?:example|test|invalid|localhost)$/i;
/** An address at Anthropic's domain: refused like any other, except inside LEGACY_BLOBS. */
const ANTHROPIC = /@anthropic\.com$/i;
/**
 * The versions of docs/CONTRACTS.md, scripts/lib/publish-guard.mjs and tests/publish-guard.test.ts published before
 * 2026-12-12, when the guard still allowed Anthropic's noreply address (as a commit trailer's). Each names that
 * address; they stay in the published history, so the address at anthropic.com is tolerated inside these exact
 * blobs, and nowhere else. Never add to this list: a new blob that names the address is a finding.
 */
const LEGACY_BLOBS = new Set([
  '35b42260b9bd9f37de443966607bcfce0a90a0b6', '6f6cec937c1da6b604a8f65d610f1271d1603f4a', '6fdd0c4e202e29bab09c20dba0780440b22848f8',
  '70815474f054ccf9c6eb81fc5a7e7e75a8a74bbe', '997ca7e953656add520d1ab0ad87ff6518816d10',   // docs/CONTRACTS.md
  '120d9030661d5418796219e2068f5da0309551b5', '9e720d446a92edc3c07dda7b5f819f0ca957f02f',   // scripts/lib/publish-guard.mjs
  '4d7f4b675815d047fa3621b7ba2099003ec1d008', '647888c56bf076c5f1cfc146dd0c4a106d1d5735',   // tests/publish-guard.test.ts
]);
/**
 * AI attribution in a commit message, line by line: a Co-Authored-By trailer (any case, any spacing around the
 * colon) whose name or address names Claude or Anthropic, and the "Generated with Claude Code" footer line (plain
 * or as a Markdown link, after any symbol such as an emoji). Both are matched at the start of a line, so a sentence
 * that only mentions them is not a finding. GitHub turns a co-author trailer into a listed contributor.
 */
const ATTRIBUTION = [
  /^\s*co-authored-by\s*:.*\b(?:claude|anthropic)\b/i,
  /^[^\p{L}\p{N}]*generated\s+with\s+\[?\s*claude\s+code\b/iu,
];

export function allowedSet(contact, extra = '') {
  return new Set([contact, ...extra.split(',')].map((a) => a.trim().toLowerCase()).filter(Boolean));
}

/** The lines of a commit message that credit an AI assistant (see ATTRIBUTION), trimmed, in message order. */
export function attributionIn(message) {
  return String(message ?? '').split(/\r?\n/).filter((line) => ATTRIBUTION.some((re) => re.test(line))).map((line) => line.trim());
}

/** True when an address found in a blob is tolerated there: the address at anthropic.com in a LEGACY_BLOBS blob. */
export function isLegacyMention(address, blobId) {
  return LEGACY_BLOBS.has(blobId) && ANTHROPIC.test(address);
}

/** True when `address` may be published: an allowed one, a GitHub noreply one, or one at a reserved example domain. */
export function isAllowed(address, allowed) {
  const domain = address.slice(address.lastIndexOf('@') + 1);
  return allowed.has(address.toLowerCase()) || NOREPLY.test(address) || RESERVED.test(domain);
}

/** The distinct e-mail addresses in `text` that may not be published. */
export function disallowedIn(text, allowed) {
  return [...new Set(text.match(EMAIL) ?? [])].filter((a) => !isAllowed(a, allowed));
}

/** git decides a blob is binary when its first 8000 bytes hold a NUL. */
export function isBinary(buf) {
  return buf.subarray(0, 8000).includes(0);
}

function git(args, input) {
  const r = spawnSync('git', args, { cwd: ROOT, input, maxBuffer: 1 << 30 });
  if (r.status !== 0) {
    process.stderr.write(`publish-guard: git ${args.join(' ')} failed: ${r.stderr?.toString().trim()}\n`);
    process.exit(2);
  }
  return r.stdout;
}

/** Every text blob reachable from `revs`, once each, with one path it has (for the report). */
function* blobs(revs) {
  const paths = new Map();
  for (const line of git(['rev-list', '--objects', ...revs, '--']).toString().split('\n')) {
    const [id, ...name] = line.split(' ');
    if (id && !paths.has(id)) paths.set(id, name.join(' '));
  }
  const ids = [...paths.keys()];
  if (ids.length === 0) return;
  const checks = git(['cat-file', '--batch-check=%(objecttype) %(objectname)'], ids.join('\n') + '\n').toString().split('\n');
  const blobIds = checks.filter((l) => l.startsWith('blob ')).map((l) => l.slice(5));
  if (blobIds.length === 0) return;
  const out = git(['cat-file', '--batch'], blobIds.join('\n') + '\n');
  let at = 0;
  while (at < out.length) {
    const eol = out.indexOf(0x0a, at);
    const [id, , size] = out.subarray(at, eol).toString().split(' ');
    const start = eol + 1;
    const end = start + Number(size);
    yield { id, path: paths.get(id) ?? '', data: out.subarray(start, end) };
    at = end + 1;   // the newline after each object
  }
}

function* files(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* files(path);
    else if (entry.isFile()) yield path;
  }
}

async function main(argv) {
  const revs = [];
  const dirs = [];
  let identity = true;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--dir') dirs.push(argv[++i] ?? '');
    else if (argv[i] === '--no-identity') identity = false;
    else if (argv[i] === '-h' || argv[i] === '--help') {
      console.log('Usage: node scripts/lib/publish-guard.mjs [<rev>...] [--dir <path>]... [--no-identity]');
      return 0;
    } else revs.push(argv[i]);
  }
  if (revs.length === 0) revs.push('HEAD');

  const { profile } = await import(pathToFileURL(join(ROOT, 'src', 'data', 'profile.ts')).href);
  const allowed = allowedSet(profile.email, process.env.PUBLISH_ALLOWED_EMAILS ?? '');
  /** address -> list of places it was found */
  const found = new Map();
  const note = (address, where) => {
    const list = found.get(address) ?? [];
    if (list.length < 5) list.push(where);
    else if (list.length === 5) list.push('…');
    found.set(address, list);
  };

  /** commit -> its AI attribution lines (attributionIn) */
  const credited = new Map();

  // 1. Commit metadata and messages. %x00 separates the fields, %x01 the commits (a message may hold anything).
  const log = git(['log', '--format=%h%x00%ae%x00%ce%x00%B%x01', ...revs, '--']).toString();
  let commits = 0;
  for (const record of log.split('\x01')) {
    const [sha, author, committer, message] = record.replace(/^\n/, '').split('\x00');
    if (!sha) continue;
    commits++;
    if (author && !isAllowed(author, allowed)) note(author, `author of ${sha}`);
    if (committer && !isAllowed(committer, allowed)) note(committer, `committer of ${sha}`);
    for (const a of disallowedIn(message ?? '', allowed)) note(a, `message of ${sha}`);
    const lines = attributionIn(message);
    if (lines.length) credited.set(sha, lines);
  }

  // 2. Every text blob of every commit's tree.
  let scanned = 0;
  for (const blob of blobs(revs)) {
    if (isBinary(blob.data)) continue;
    scanned++;
    for (const a of disallowedIn(blob.data.toString('utf8'), allowed)) {
      if (!isLegacyMention(a, blob.id)) note(a, `${blob.path} (blob ${blob.id.slice(0, 7)})`);
    }
  }

  // 3. Directories (deploy.sh: dist/).
  for (const dir of dirs) {
    const abs = join(ROOT, dir);
    if (!dir || !statSync(abs, { throwIfNoEntry: false })?.isDirectory()) {
      process.stderr.write(`publish-guard: --dir ${dir || '(missing)'} is not a directory\n`);
      return 2;
    }
    for (const file of files(abs)) {
      const data = readFileSync(file);
      if (isBinary(data)) continue;
      for (const a of disallowedIn(data.toString('utf8'), allowed)) note(a, relative(ROOT, file).replaceAll('\\', '/'));
    }
  }

  // 4. The identity of the next commit.
  if (identity) {
    for (const v of ['GIT_AUTHOR_IDENT', 'GIT_COMMITTER_IDENT']) {
      const ident = git(['var', v]).toString();
      const address = /<([^>]*)>/.exec(ident)?.[1] ?? '';
      if (!isAllowed(address, allowed)) note(address || '(none)', `${v} (the next commit: git config user.email)`);
    }
  }

  const where = `${commits} commit(s), ${scanned} text blob(s)${dirs.length ? `, ${dirs.join(', ')}` : ''}`;
  if (found.size === 0 && credited.size === 0) {
    console.log(`publish-guard: OK (${where}): no e-mail address but ${[...allowed].join(', ')}, GitHub noreply addresses and reserved example domains; no AI co-author line`);
    return 0;
  }
  if (found.size) {
    process.stderr.write(`publish-guard: refusing: ${found.size} e-mail address(es) that must not be published (${where}):\n`);
    for (const [address, places] of found) process.stderr.write(`  ${address}\n    ${places.join('\n    ')}\n`);
  }
  if (credited.size) {
    process.stderr.write(`publish-guard: refusing: ${credited.size} commit message(s) credit an AI assistant (GitHub would list it as a contributor):\n`);
    for (const [sha, lines] of credited) process.stderr.write(`  message of ${sha}\n    ${lines.join('\n    ')}\n`);
  }
  process.stderr.write([
    'Fix (docs/DEPLOY.md, "The commit identity"):',
    '  - identity: git config user.email <the contact address, or <id>+Audacity01@users.noreply.github.com>',
    '  - an unpushed commit message: reword it without the line (git commit --amend, or git rebase for older ones)',
    '  - history:  rewrite it before anything is pushed (an orphan squash of the current tree, or git filter-repo',
    '              --mailmap / --replace-text / --message-callback), then delete local branches that still hold the',
    '              old commits; a pushed commit needs the owner\'s decision (a force-push)',
    '  - anything else: remove the address from the file, commit, and check again',
    '',
  ].join('\n'));
  return 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exit(await main(process.argv.slice(2)));
}
