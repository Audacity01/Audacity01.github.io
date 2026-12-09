#!/usr/bin/env bash
# scripts/pages-config.sh: make GitHub Pages serve the gh-pages branch from its root
# (docs/DESIGN_SPEC.md §4.11, §9.3; docs/DEPLOY.md). Idempotent: deploy.sh runs it on every release.
#
# Usage:  bash scripts/pages-config.sh [--dry-run]
#
#   GET  /repos/{repo}/pages
#     404                         -> POST  { build_type: legacy, source: { branch: gh-pages, path: / } }
#     source != gh-pages:/ legacy -> PUT   the same body (e.g. GitHub auto-enabled Pages from main for a
#                                          <user>.github.io repo and serves a Jekyll render of the README)
#     already gh-pages:/          -> nothing to do
#   then reads the settings back and fails unless they match. The body is sent as JSON (--input -).
#
#   --dry-run   do the GET and print the write it would make, without making it.
#
# Environment: DEPLOY_REPO (default Audacity01/Audacity01.github.io), PAGES_BRANCH (gh-pages), PAGES_PATH (/).
# The gh-pages branch must exist before the first POST/PUT (deploy.sh pushes it first).
set -euo pipefail
# Git Bash rewrites arguments that start with "/" into Windows paths: no path conversion here
# (this script passes no file paths to native programs).
export MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*'

REPO="${DEPLOY_REPO:-Audacity01/Audacity01.github.io}"
BRANCH="${PAGES_BRANCH:-gh-pages}"
SRC_PATH="${PAGES_PATH:-/}"
DRY_RUN=0
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=1 ;;
    -h|--help) awk 'NR == 1 { next } /^#/ { sub(/^# ?/, ""); print; next } { exit }' "$0"; exit 0 ;;
    *) echo "pages-config: unknown argument: $arg" >&2; exit 2 ;;
  esac
done

die() { printf 'pages-config: %s\n' "$*" >&2; exit 1; }
command -v gh >/dev/null 2>&1 || die "the GitHub CLI (gh) is required"
gh auth status >/dev/null 2>&1 || die "gh is not authenticated: run gh auth login"

# Prints "<build_type>\t<branch>\t<path>" of the current Pages site; exit 4 when Pages is not enabled.
read_pages() {
  local out err errfile
  errfile="$(mktemp)"
  if out="$(gh api "repos/$REPO/pages" --jq '[.build_type // "legacy", .source.branch // "", .source.path // ""] | @tsv' 2>"$errfile")"; then
    rm -f "$errfile"
    printf '%s\n' "$out"
    return 0
  fi
  err="$(cat "$errfile")"
  rm -f "$errfile"
  case "$out $err" in
    *"HTTP 404"*|*"Not Found"*) return 4 ;;
    *) printf 'pages-config: could not read the Pages settings of %s: %s %s\n' "$REPO" "$err" "$out" >&2; return 1 ;;
  esac
}

# Writes the source with POST or PUT, as a JSON body on stdin.
write_pages() {
  local method="$1"
  if [ "$DRY_RUN" = "1" ]; then
    echo "pages-config: [dry-run] would $method repos/$REPO/pages build_type=legacy source.branch=$BRANCH source.path=$SRC_PATH"
    return 0
  fi
  # A JSON body on stdin, not -f "source[branch]=...": older gh releases (2.20 on this machine) lack nested -f
  # fields and send them as flat keys, which the API rejects. Branch and path need no JSON escaping.
  printf '{"build_type":"legacy","source":{"branch":"%s","path":"%s"}}' "$BRANCH" "$SRC_PATH" \
    | gh api --method "$method" "repos/$REPO/pages" --input - >/dev/null \
    || die "$method repos/$REPO/pages failed (does the $BRANCH branch exist on GitHub?)"
}

set +e
CURRENT="$(read_pages)"
CODE=$?
set -e
case "$CODE" in
  0)
    IFS=$'\t' read -r TYPE CUR_BRANCH CUR_PATH <<<"$CURRENT"
    if [ "$TYPE" = "legacy" ] && [ "$CUR_BRANCH" = "$BRANCH" ] && [ "$CUR_PATH" = "$SRC_PATH" ]; then
      echo "pages-config: $REPO already serves $BRANCH:$SRC_PATH"
      exit 0
    fi
    echo "pages-config: $REPO serves ${TYPE:-?} ${CUR_BRANCH:-?}:${CUR_PATH:-?}; switching to $BRANCH:$SRC_PATH"
    write_pages PUT
    ;;
  4)
    echo "pages-config: Pages is not enabled on $REPO; enabling it from $BRANCH:$SRC_PATH"
    write_pages POST
    ;;
  *)
    exit 1
    ;;
esac

[ "$DRY_RUN" = "1" ] && exit 0

# Read back: the API applies the change synchronously, but allow a few seconds of propagation.
for _ in 1 2 3 4 5 6; do
  if CURRENT="$(read_pages)"; then
    IFS=$'\t' read -r TYPE CUR_BRANCH CUR_PATH <<<"$CURRENT"
    if [ "$TYPE" = "legacy" ] && [ "$CUR_BRANCH" = "$BRANCH" ] && [ "$CUR_PATH" = "$SRC_PATH" ]; then
      echo "pages-config: $REPO now serves $BRANCH:$SRC_PATH"
      exit 0
    fi
  fi
  sleep 5
done
die "the Pages source still reads '${TYPE:-?} ${CUR_BRANCH:-?}:${CUR_PATH:-?}' (expected legacy $BRANCH:$SRC_PATH)"
