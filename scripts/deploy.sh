#!/usr/bin/env bash
# scripts/deploy.sh: publish dist/ to the gh-pages branch behind the verify gate
# (docs/DESIGN_SPEC.md §4.11, §9.3; full procedure in docs/DEPLOY.md).
#
# Usage:  bash scripts/deploy.sh [--dry-run]
#
#   1. Refuses a dirty tree, and refuses unless qa/verify.json says passed: true, dirty: false, sha == HEAD and
#      distHash == a fresh hash of dist/ (so a later build or a stray edit can't ship under an old stamp).
#      The one exception to passed: true is a stamp with passedExceptReview: true (verify --allow-unreviewed, every
#      other step passed), accepted only with ALLOW_UNREVIEWED=1, with a loud warning that lists the unreviewed
#      items; dirty, sha and distHash are checked exactly the same (scripts/lib/verify-stamp.mjs).
#      Refuses when anything it would publish holds an e-mail address other than the allowed ones, or when any
#      commit message reachable from HEAD credits an AI assistant (a Co-Authored-By line naming Claude or Anthropic,
#      or the "Generated with Claude Code" footer: GitHub would list it as a contributor)
#      (scripts/lib/publish-guard.mjs: the author and committer of every commit reachable from HEAD, every commit
#      message, every version of every file, dist/, and the identity of the gh-pages commit it is about to make;
#      that commit's own message is written below and never carries a trailer).
#      Refuses when TERM_DENYLIST is set and scripts/lib/term-guard.mjs finds a private term (or a private reference
#      tag) in the working tree, any commit message, any version of any file, or dist/; without TERM_DENYLIST only
#      the built-in checks run, with a warning (docs/DEPLOY.md, "Private terms"). With TERM_DENYLIST set it also checks
#      the commit metadata of the owner's other public repositories and of every repository dist/ links to
#      (term-guard --repos: read-only GitHub API calls), which refuses too unless SKIP_LINKED_REPOS=1 (loud warning).
#      Also refuses when HEAD isn't on the remote (the footer's build stamp links to that commit).
#   2. Publishes dist/ (+ .nojekyll) to gh-pages through a temporary git worktree, and records the pushed SHA.
#      Commits nothing unless the staged tree is exactly dist/ plus .nojekyll (index.html and 404.html present,
#      same file list, same bytes), so an empty or partial tree can never replace the live site.
#   3. Runs scripts/pages-config.sh, every time (idempotent: Pages source = gh-pages:/).
#   4. Waits (every 10 s, up to PAGES_WAIT_SECS) until the latest Pages build is "built" for that exact SHA.
#   5. Live checks: the CDN serves this build's stamp, the status codes are right, then qa.mjs against production
#      (--external: a link's network error, timeout or 5xx is retried twice; one still timing out is "unknown", a
#      note, and only real failures, such as a 404, fail the deploy).
#
#   --dry-run   run every gate in step 1 (read-only: git fetch, gh auth status) and print the plan; publish nothing.
#
# Environment:
#   TERM_DENYLIST     the owner's private term list, a file OUTSIDE this repository; when set, the term check is
#                     required and must pass (scripts/lib/term-guard.mjs), and so is the linked-repositories check
#   SKIP_LINKED_REPOS=1  publish although the linked-repositories check failed or could not run (loud warning)
#   SKIP_VERIFY=1     publish without a matching verify stamp (loud warning; the clean-tree check still applies)
#   ALLOW_UNREVIEWED=1  accept a stamp that passed everything except the content review (passedExceptReview: true);
#                     loud warning listing the unreviewed items, recorded in the gh-pages commit message
#   DEPLOY_REPO       owner/name                 (default Audacity01/Audacity01.github.io)
#   DEPLOY_REMOTE     git remote                 (default origin)
#   LIVE_URL          site root for live checks  (default https://audacity01.github.io/)
#   PAGES_WAIT_SECS   Pages build wait           (default 600)
#   SKIP_LIVE_QA=1    skip `node scripts/qa.mjs LIVE_URL --external` (the curl checks still run)
#
# Run it as is, never with MSYS_NO_PATHCONV=1: the script clears it (and MSYS2_ARG_CONV_EXCL) itself. With it set,
# Git Bash hands git.exe the worktree path /c/Users/... unconverted, git reads it as C:/c/Users/..., cp writes the
# build to C:/Users/..., and only deletions are staged: an empty gh-pages tree would replace the live site.
set -euo pipefail
unset MSYS_NO_PATHCONV MSYS2_ARG_CONV_EXCL   # pages-config.sh sets its own (it passes no file paths)

REPO="${DEPLOY_REPO:-Audacity01/Audacity01.github.io}"
REMOTE="${DEPLOY_REMOTE:-origin}"
LIVE_URL="${LIVE_URL:-https://audacity01.github.io/}"
LIVE_URL="${LIVE_URL%/}/"
WAIT_SECS="${PAGES_WAIT_SECS:-600}"
BRANCH="gh-pages"
DRY_RUN=0

for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=1 ;;
    -h|--help) awk 'NR == 1 { next } /^#/ { sub(/^# ?/, ""); print; next } { exit }' "$0"; exit 0 ;;
    *) echo "deploy: unknown argument: $arg" >&2; exit 2 ;;
  esac
done

say()  { printf '\n\033[1mdeploy:\033[0m %s\n' "$*"; }
warn() { printf '\033[33mdeploy: WARNING: %s\033[0m\n' "$*" >&2; }
die()  { printf '\033[31mdeploy: %s\033[0m\n' "$*" >&2; exit 1; }

# Windows-form (C:/Users/...) under Git Bash (pwd -W), so git.exe and the MSYS tools (cp, touch, rm) resolve every
# path below to the same place whatever the conversion settings; plain pwd elsewhere.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && { pwd -W 2>/dev/null || pwd; })"
cd "$ROOT"
WT="$ROOT/.deploy-worktree"

for cmd in git node gh curl; do
  command -v "$cmd" >/dev/null 2>&1 || die "'$cmd' is required but not on PATH"
done
git rev-parse --is-inside-work-tree >/dev/null 2>&1 || die "not a git repository (see docs/DEPLOY.md, one-time setup)"

# ---------------------------------------------------------------------------------------------------
# 1. Gates
# ---------------------------------------------------------------------------------------------------
say "checking the working tree"
if [ -n "$(git status --porcelain)" ]; then
  git status --short >&2
  die "the working tree is dirty: commit or stash your changes first"
fi
HEAD_SHA="$(git rev-parse HEAD)"
SHORT_SHA="${HEAD_SHA:0:7}"
[ -f dist/index.html ] || die "dist/ is missing: run npm run verify"

# The repository is public and the footer links into its commits: any address but the allowed ones, on a commit or in
# any version of a file, would be published with it, and a co-author trailer that credits an AI assistant would list
# it among the repository's contributors (docs/DEPLOY.md, "The commit identity").
say "checking what would be published for e-mail addresses and AI co-author lines (scripts/lib/publish-guard.mjs)"
node scripts/lib/publish-guard.mjs HEAD --dir dist \
  || die "refusing to publish: an address or an AI co-author line listed above must not be published (docs/DEPLOY.md, \"The commit identity\")"

# Private terms (docs/DEPLOY.md, "Private terms"): the owner's list lives outside the repository and is named by
# TERM_DENYLIST. When it is set the check is required; the script reports only file:line and a masked hint.
if [ -n "${TERM_DENYLIST:-}" ]; then
  say "checking what would be published for private terms (scripts/lib/term-guard.mjs)"
  node scripts/lib/term-guard.mjs --denylist "$TERM_DENYLIST" --history --dist dist \
    || die "refusing to publish: the term check failed (see above; docs/DEPLOY.md, \"Private terms\")"
  # The owner's other public repositories, and every one the site links to: their commits are one click away.
  # Anonymous GitHub API calls are limited to 60 an hour, and one pass over every branch of a dozen repositories takes
  # more than half of them, so without GITHUB_TOKEN or GH_TOKEN the check borrows gh's token (deploy needs gh anyway). The
  # requests stay read-only GETs: the token only raises the rate limit.
  say "checking the commit metadata of ${REPO%%/*}'s public repositories (term-guard --repos)"
  repos_token="${GITHUB_TOKEN:-${GH_TOKEN:-}}"
  [ -n "$repos_token" ] || repos_token="$(gh auth token 2>/dev/null || true)"
  if ! GH_TOKEN="$repos_token" node scripts/lib/term-guard.mjs --denylist "$TERM_DENYLIST" --dist dist --repos "${REPO%%/*}"; then
    if [ "${SKIP_LINKED_REPOS:-}" = "1" ]; then
      warn "SKIP_LINKED_REPOS=1: publishing although the linked-repositories check failed (see above; docs/DEPLOY.md, \"Linked repositories\")"
    else
      die "refusing to publish: a linked repository's commits hold a private term, or the check could not run (see above; docs/DEPLOY.md, \"Linked repositories\")"
    fi
  fi
else
  warn "TERM_DENYLIST is not set: the private term check is skipped (built-in checks only; docs/DEPLOY.md, \"Private terms\")"
  node scripts/lib/term-guard.mjs --history --dist dist \
    || die "refusing to publish: the built-in term check failed (see above)"
fi

say "checking the verify stamp (qa/verify.json)"
FRESH_HASH="$(node scripts/verify.mjs --print-dist-hash)" || die "could not hash dist/"
STAMP_MODE=""        # passed | unreviewed (ALLOW_UNREVIEWED=1) | skipped (SKIP_VERIFY=1)
UNREVIEWED_ITEMS=""  # one item per line, only in unreviewed mode
if [ "${SKIP_VERIFY:-}" = "1" ]; then
  STAMP_MODE="skipped"
  warn "##############################################################"
  warn "SKIP_VERIFY=1: publishing WITHOUT a passing verify stamp."
  warn "Nothing guarantees this build passed QA, contrast or Lighthouse."
  warn "##############################################################"
else
  [ -f qa/verify.json ] || die "qa/verify.json is missing: run npm run verify"
  # passed: true, or (only with ALLOW_UNREVIEWED=1) passedExceptReview: true; dirty, sha and distHash always.
  # Prints the mode on its first line, then the unreviewed items; the reasons for a refusal go to stderr.
  STAMP="$(node scripts/lib/verify-stamp.mjs qa/verify.json "$HEAD_SHA" "$FRESH_HASH" "${ALLOW_UNREVIEWED:-0}")" \
    || die "the verify stamp does not cover this build: run npm run verify (or SKIP_VERIFY=1, see docs/DEPLOY.md)"
  STAMP_MODE="$(printf '%s\n' "$STAMP" | head -n 1)"
  case "$STAMP_MODE" in
    passed)
      echo "verify stamp ok: $SHORT_SHA, distHash ${FRESH_HASH:0:12}..."
      if [ "${ALLOW_UNREVIEWED:-}" = "1" ]; then
        echo "(ALLOW_UNREVIEWED=1 changes nothing here: the stamp passed in full, content review included)"
      fi
      ;;
    unreviewed)
      UNREVIEWED_ITEMS="$(printf '%s\n' "$STAMP" | tail -n +2 | sed '/^$/d')"
      warn "##############################################################"
      warn "ALLOW_UNREVIEWED=1: publishing content the owner has NOT reviewed."
      warn "verify passed every other step for this exact commit and dist/"
      warn "(passedExceptReview: true); only the content gate failed."
      warn "Unreviewed ($(printf '%s\n' "$UNREVIEWED_ITEMS" | grep -c .)):"
      while IFS= read -r item; do warn "  - $item"; done <<<"$UNREVIEWED_ITEMS"
      warn "They $([ "$DRY_RUN" = "1" ] && echo 'would go' || echo 'go') live unconfirmed. Have them reviewed, then verify and deploy again."
      warn "##############################################################"
      echo "verify stamp ok except the content review: $SHORT_SHA, distHash ${FRESH_HASH:0:12}..."
      ;;
    *) die "unexpected output from scripts/lib/verify-stamp.mjs: '$STAMP_MODE'" ;;
  esac
fi

say "checking the remote and GitHub access"
git remote get-url "$REMOTE" >/dev/null 2>&1 || die "no git remote '$REMOTE' (see docs/DEPLOY.md, one-time setup)"
gh auth status >/dev/null 2>&1 || die "gh is not authenticated: run gh auth login"
git fetch --quiet --prune "$REMOTE" || die "git fetch $REMOTE failed"
if [ -z "$(git branch --remotes --contains "$HEAD_SHA" --list "$REMOTE/*")" ]; then
  die "HEAD $SHORT_SHA is not on $REMOTE: push your source first (git push $REMOTE HEAD); the build stamp links to it"
fi
REMOTE_HAS_PAGES=0
if git ls-remote --exit-code --heads "$REMOTE" "$BRANCH" >/dev/null 2>&1; then REMOTE_HAS_PAGES=1; fi

if [ "$DRY_RUN" = "1" ]; then
  say "dry run: every gate passed. Would now:"
  case "$STAMP_MODE" in
    passed)     echo "  - ship build $SHORT_SHA under a verify stamp that passed in full (content review included)" ;;
    unreviewed) echo "  - ship build $SHORT_SHA with UNREVIEWED content (ALLOW_UNREVIEWED=1; verify passed every other step): $(printf '%s\n' "$UNREVIEWED_ITEMS" | grep -c .) item(s), listed above, also recorded in the gh-pages commit message" ;;
    skipped)    echo "  - ship build $SHORT_SHA WITHOUT a verify stamp (SKIP_VERIFY=1)" ;;
  esac
  echo "  - publish dist/ ($(find dist -type f | wc -l | tr -d ' ') files) + .nojekyll to $REMOTE/$BRANCH ($([ "$REMOTE_HAS_PAGES" = 1 ] && echo "new commit on the existing branch" || echo "first, orphan commit"))"
  echo "  - run scripts/pages-config.sh (Pages source $BRANCH:/ on $REPO)"
  echo "  - wait up to ${WAIT_SECS}s for a Pages build of the pushed commit"
  echo "  - check $LIVE_URL serves build $SHORT_SHA, then run the live QA"
  exit 0
fi

# ---------------------------------------------------------------------------------------------------
# 2. Publish dist/ to gh-pages through a temporary worktree
# ---------------------------------------------------------------------------------------------------
cleanup() {
  git worktree remove --force "$WT" >/dev/null 2>&1 || true
  rm -rf "$WT"
  git worktree prune >/dev/null 2>&1 || true
}
trap cleanup EXIT
cleanup   # a stale worktree from an interrupted run

# Line endings and safe-crlf must never touch the published bytes (this machine sets core.autocrlf=true).
wtgit() { git -C "$WT" -c core.autocrlf=false -c core.safecrlf=false "$@"; }

say "publishing dist/ to $REMOTE/$BRANCH"
if [ "$REMOTE_HAS_PAGES" = "1" ]; then
  git fetch --quiet "$REMOTE" "+refs/heads/$BRANCH:refs/remotes/$REMOTE/$BRANCH"
  git worktree add --force -B "$BRANCH" "$WT" "$REMOTE/$BRANCH" >/dev/null
else
  git branch -D "$BRANCH" >/dev/null 2>&1 || true
  git worktree add --force --detach "$WT" HEAD >/dev/null
  wtgit checkout --quiet --orphan "$BRANCH"
fi
# git and this shell must see the same directory: git's worktree link file is where cp is about to write.
[ -f "$WT/.git" ] || die "git did not create the worktree at $WT (path conversion?): nothing was published"
wtgit rm -r --quiet --force --ignore-unmatch . >/dev/null
wtgit clean -fdxq
cp -R dist/. "$WT"/
touch "$WT/.nojekyll"
wtgit add --all --force   # --force: no global or info/exclude ignore rule may drop a file of the build

# Staged-tree guards: the commit must hold exactly dist/ plus .nojekyll, byte for byte, or nothing is published.
EXPECTED="$( { (cd dist && find . -type f | sed 's|^\./||'); echo .nojekyll; } | LC_ALL=C sort -u)"
STAGED="$(wtgit -c core.quotepath=false ls-files --cached | LC_ALL=C sort)"
EXPECTED_N="$(printf '%s\n' "$EXPECTED" | grep -c . || true)"
STAGED_N="$(printf '%s\n' "$STAGED" | grep -c . || true)"
for f in index.html 404.html .nojekyll; do
  wtgit cat-file -e ":$f" 2>/dev/null \
    || die "refusing to publish: $f is not in the staged gh-pages tree ($STAGED_N files staged, $EXPECTED_N expected); nothing was pushed"
done
if [ "$STAGED_N" != "$EXPECTED_N" ] || [ "$STAGED" != "$EXPECTED" ]; then
  diff <(printf '%s\n' "$EXPECTED") <(printf '%s\n' "$STAGED") | grep '^[<>]' | head -20 \
    | sed 's/^</  missing:/; s/^>/  extra:  /' >&2 || true
  die "refusing to publish: the staged gh-pages tree ($STAGED_N files) is not dist/ plus .nojekyll ($EXPECTED_N); nothing was pushed"
fi
for f in index.html 404.html; do
  [ "$(wtgit rev-parse ":$f")" = "$(git hash-object --no-filters "dist/$f")" ] \
    || die "refusing to publish: the staged $f differs from dist/$f; nothing was pushed"
done
echo "staged tree ok: $STAGED_N files (dist/ plus .nojekyll)"
NOTHING_NEW=0
if [ "$REMOTE_HAS_PAGES" = "1" ] && wtgit diff --cached --quiet; then
  NOTHING_NEW=1
  echo "gh-pages already holds exactly this build; nothing to push"
else
  # An unreviewed-content deploy says so in the gh-pages history.
  UNREVIEWED_MSG=()
  if [ "$STAMP_MODE" = "unreviewed" ]; then
    UNREVIEWED_MSG=(-m "Published with ALLOW_UNREVIEWED=1: verify passed every step except the content review. Unreviewed:
$(printf '%s\n' "$UNREVIEWED_ITEMS" | sed 's/^/- /')")
  fi
  wtgit commit --quiet --no-verify \
    -m "deploy: $SHORT_SHA $(date -u +%Y-%m-%dT%H:%M:%SZ)" \
    -m "Built from https://github.com/$REPO/commit/$HEAD_SHA (distHash $FRESH_HASH)." \
    ${UNREVIEWED_MSG[@]+"${UNREVIEWED_MSG[@]}"}
  wtgit push --quiet "$REMOTE" "$BRANCH:$BRANCH" || die "git push $REMOTE $BRANCH failed (nothing changed on the live site)"
fi
PUSHED_SHA="$(wtgit rev-parse HEAD)"
echo "gh-pages is at $PUSHED_SHA"
cleanup
trap - EXIT

# ---------------------------------------------------------------------------------------------------
# 3. Pages configuration (idempotent, every time)
# ---------------------------------------------------------------------------------------------------
say "configuring GitHub Pages"
DEPLOY_REPO="$REPO" bash "$ROOT/scripts/pages-config.sh" || die "pages-config.sh failed; gh-pages is pushed ($PUSHED_SHA). Fix and re-run: bash scripts/pages-config.sh"

# ---------------------------------------------------------------------------------------------------
# 4. Wait for a Pages build of the pushed commit (a build of any other commit never counts)
# ---------------------------------------------------------------------------------------------------
say "waiting for the Pages build of ${PUSHED_SHA:0:7} (up to ${WAIT_SECS}s)"
START=$SECONDS
REQUESTED=0
while :; do
  LINE="$(gh api "repos/$REPO/pages/builds/latest" --jq '[.status // "", .commit // "", (.error.message // "")] | @tsv' 2>/dev/null || true)"
  STATUS="" COMMIT="" ERROR=""
  if [ -n "$LINE" ]; then IFS=$'\t' read -r STATUS COMMIT ERROR <<<"$LINE"; fi
  if [ "$COMMIT" = "$PUSHED_SHA" ]; then
    [ "$STATUS" = "built" ] && break
    [ "$STATUS" = "errored" ] && die "the Pages build of ${PUSHED_SHA:0:7} failed: ${ERROR:-no message} (see the repo's Pages settings)"
  fi
  ELAPSED=$((SECONDS - START))
  # Configured just now, or the push didn't trigger a build: ask for one, once.
  if [ "$REQUESTED" = "0" ] && [ "$ELAPSED" -ge 60 ] && [ "$COMMIT" != "$PUSHED_SHA" ]; then
    gh api --method POST "repos/$REPO/pages/builds" >/dev/null 2>&1 && echo "requested a Pages build" || true
    REQUESTED=1
  fi
  [ "$ELAPSED" -ge "$WAIT_SECS" ] && die "timed out after ${WAIT_SECS}s: latest Pages build is '${STATUS:-none}' for ${COMMIT:0:7} (want built for ${PUSHED_SHA:0:7})"
  printf '  %3ss  latest build: %s %s\n' "$ELAPSED" "${STATUS:-none}" "${COMMIT:0:7}"
  sleep 10
done
echo "Pages built ${PUSHED_SHA:0:7}"

# ---------------------------------------------------------------------------------------------------
# 5. Live verification
# ---------------------------------------------------------------------------------------------------
say "live checks on $LIVE_URL"
# The CDN may still hold the previous HTML for a moment: wait until the page shows this build's stamp.
for i in $(seq 1 30); do
  BODY="$(curl -fsSL --max-time 20 "${LIVE_URL}?deploy=${SHORT_SHA}-$i" || true)"
  case "$BODY" in *"$SHORT_SHA"*) break ;; esac
  [ "$i" = 30 ] && die "the live site does not show build $SHORT_SHA after 5 minutes (CDN cache, or the footer stamp is missing)"
  sleep 10
done
case "$BODY" in *"$SHORT_SHA-dirty"*) die "the live build stamp says $SHORT_SHA-dirty" ;; esac
echo "live build stamp: $SHORT_SHA"

FAILED=0
expect() {   # expect <status> <path>
  local got
  # `|| true`: under set -e a curl network error (DNS, refused, timeout) would otherwise end the script silently
  # inside this substitution. -w still prints 000 then, so the check is reported and the next one runs.
  got="$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 --retry 2 --retry-connrefused "${LIVE_URL}$2" || true)"
  got="${got:-000}"
  if [ "$got" = "$1" ]; then
    echo "  ok    $got  ${LIVE_URL}$2"
  else
    echo "  FAIL  $got  ${LIVE_URL}$2 (expected $1$([ "$got" = 000 ] && echo '; no HTTP response: network error'))" >&2
    FAILED=1
  fi
}
expect 200 ""
expect 404 "does-not-exist/"
expect 200 "sitemap-index.xml"
expect 200 "robots.txt"
expect 200 "og.png"
expect 200 "work/mousebridge/"
expect 200 "code/"
[ "$FAILED" = "0" ] || die "live status checks failed (the site IS deployed: fix and redeploy)"

if [ "${SKIP_LIVE_QA:-}" = "1" ]; then
  warn "SKIP_LIVE_QA=1: skipping node scripts/qa.mjs against production"
else
  say "full QA against production"
  # qa.mjs exits 1 on any failure and 2 on a setup error; both stop the deploy here. External links are retried
  # (1 s, then 3 s) on a network error, a timeout or a 5xx; a link that still times out, a 429 or LinkedIn's 999 is
  # reported as unknown (a note in qa/report.json), not a failure. The live transfer margin is printed by its
  # transfer group (GitHub Pages compresses with its own settings; see docs/DEPLOY.md).
  node scripts/qa.mjs "$LIVE_URL" --external || die "live QA failed (the site IS deployed): see qa/report.json"
fi

say "deployed $SHORT_SHA to $LIVE_URL (gh-pages ${PUSHED_SHA:0:7})"
if [ "$STAMP_MODE" = "unreviewed" ]; then
  warn "this build is live with UNREVIEWED content (ALLOW_UNREVIEWED=1):"
  while IFS= read -r item; do warn "  - $item"; done <<<"$UNREVIEWED_ITEMS"
fi
echo "Next: re-run Lighthouse against production: node scripts/lighthouse.mjs $LIVE_URL"
[ "$NOTHING_NEW" = "1" ] && echo "(gh-pages content was unchanged; the existing build was re-verified)"
exit 0
