# Deploying

The site is a GitHub Pages **user site**: repository `Audacity01/Audacity01.github.io` (public), served at <https://audacity01.github.io/> from the root path. The procedure follows [`DESIGN_SPEC.md`](DESIGN_SPEC.md) §4.11 and §9.3; when this file and the spec disagree, the spec wins.

- `main` holds the source.
- `gh-pages` holds only the built `dist/` (plus `.nojekyll`), published by `scripts/deploy.sh`.
- GitHub Pages serves `gh-pages:/` with the classic branch build (`build_type: legacy`). `scripts/pages-config.sh` sets that up and keeps it that way.
- There is no CI deploy, by choice: the release gates (QA matrix, contrast, Lighthouse, the private term list) run locally as `npm run verify`, and `deploy.sh` refuses to publish without a passing verify stamp for the exact commit and the exact `dist/` being shipped. GitHub Actions only verifies: `.github/workflows/ci.yml` (see "CI: verification only"). A deploy workflow stays parked in `deploy/github-pages.yml` (see "Optional CI deploy").

## Prerequisites

| Tool | Why |
|---|---|
| Node 24 (`.nvmrc`) and `npm ci` | build, tests and the QA scripts |
| Git (on Windows: Git for Windows, with Git Bash) | source, the `gh-pages` worktree, and the Bash that `deploy.sh` runs in (`npm run deploy` finds it from any shell) |
| GitHub CLI `gh`, logged in (`gh auth login`, `repo` scope) | repository creation, Pages settings and the build wait |
| `curl` | live checks |
| Google Chrome, plus `npx playwright-core install webkit firefox` once | the verify gate (see [`QA.md`](QA.md)) |

## The commit identity

The repository is public, and the footer's build stamp links straight into its commits. Git publishes more than the site: every commit's author and committer e-mail, every commit message, and every version of every file.

- **This repository commits as the GitHub noreply address** (`git config user.email`, set for this repository only), and `deploy.sh`'s gh-pages commits use the same identity.
- **`npm run publish:check`** (`scripts/lib/publish-guard.mjs`) refuses any other address: it lists every e-mail address other than the contact address and GitHub noreply addresses in the commits reachable from `HEAD` (author, committer, message, every text file of every version) and in the identity git will give the next commit, and exits 1. It prints addresses only, never file content.
- **Only the owner is a contributor.** GitHub lists the author of every `Co-Authored-By` trailer on `main` among the repository's contributors, so no commit credits an AI assistant: commit messages carry no `Co-Authored-By` line for Claude or Anthropic and no "Generated with Claude Code" footer, whoever (or whatever tool) writes the commit. `publish:check` refuses both, in every commit message it checks (it prints the commit and the line), and Anthropic's noreply address is no longer an allowed address anywhere; the only exception is the old versions of three files published before 2026-12-12 that name it, listed by blob id in the script. So `deploy.sh` and the pre-push hook refuse such a commit too. Fix an unpushed one with `git commit --amend` (or `git rebase` for an older one); a pushed one needs a history rewrite, which is the owner's decision (below).
- **History:** if it ever fails on a commit that is already in the history, rewriting that history is the owner's decision; nothing in this repository does it for you (for example `git filter-repo --mailmap <file>`, then a force-push; old commits stay reachable on GitHub by their SHA until GitHub Support purges them).

```bash
git config user.email                     # must print the GitHub noreply address (<id>+Audacity01@users.noreply.github.com)
npm run publish:check                     # must print OK
git config core.hooksPath scripts/hooks   # scripts/hooks/pre-push runs the same check on what each push adds
```

The footer's build stamp names the commit, so verify again after any rewrite (`npm run verify`): the SHA changed. `deploy.sh` runs the same check on `HEAD` and `dist/` (and the identity of its gh-pages commit) and refuses to publish while it fails.

## Private terms

The site describes client work without naming the client or its internal systems. The owner keeps a private list of identifying terms (names, internal system and project names, resource and host names, ticket numbers, and vocabulary that would narrow the client down) **outside this repository**, and `scripts/lib/term-guard.mjs` checks that none of them reaches GitHub or the built site.

- **The list never enters the repository.** The script refuses a list whose path resolves inside the repository (it does not even read it). Point to it with the environment variable `TERM_DENYLIST` (or `--denylist <file>`); a Git Bash path such as `/c/Users/...` works too.
- **What it scans:** every tracked file in the working tree and at `HEAD`, untracked files that are not ignored (what `git add -A` would commit); with `--history`, every commit message and every version of every file reachable from any ref; with `--dist <dir>`, the built site (HTML as markup, and as the text a visitor reads for the copy-only terms).
- **What it prints:** only where (`file:line`, or the commit for a message) and a masked hint of which term (its first two characters and its length). Never the term, never the line, so the output may be pasted anywhere.
- **Built-in checks** run with or without the list: reference tags from private working notes and unresolved confirmation markers, in `src/`, `docs/`, `scripts/`, `tests/`, `README.md`, the built site and commit messages.
- **List syntax** (one term per line, case-insensitive, `#` comments): `term` matches as a substring everywhere; `w:term` as a whole word everywhere; `copy:term` as a whole word in visible copy only (`src/data/**` and the text of built pages), for words that are fine in code but never in copy. Inside a term, a space, `-`, `_` or `.` matches any run of those separators, or none. Invisible characters (word joiners, soft hyphens) are removed before matching.

Where it runs:

| When | Command | Without `TERM_DENYLIST` |
|---|---|---|
| By hand, any time | `TERM_DENYLIST=<file> npm run terms:check` (working tree, `HEAD` and history) | a warning; built-in checks only |
| Every build | `npm run content:check` (the `prebuild` step) runs it on the working tree | the same |
| Every push | `scripts/hooks/pre-push` (once enabled: `git config core.hooksPath scripts/hooks`) runs it with `--history` | skipped |
| Every deploy | `deploy.sh` runs it with `--history --dist dist` and refuses to publish on any finding | a warning; built-in checks only |
| Every deploy, and by hand | `deploy.sh` (and `TERM_DENYLIST=<file> npm run terms:repos`) runs it with `--repos Audacity01`: see "Linked repositories" | skipped |

On a finding: reword the copy so the term is gone (never quote the term in a commit message, comment or issue), commit, and check again. A finding in an old commit needs a history rewrite before anything is pushed, which is the owner's decision (see "The commit identity").

## Linked repositories

A repository the site links to, or that the GitHub profile lists, is published with the site in all but name: its commit history (author and committer e-mail, messages) is one click away, and this repository's guards never see it. So `term-guard.mjs --repos <owner>` reads the commit metadata of every public repository of that account, and of every one of its repositories a built page links to, on every branch (GitHub's public REST API, read-only requests; set `GITHUB_TOKEN` or `GH_TOKEN` only to raise the rate limit), and checks author, committer and message against the private list. It prints `repo <name> commit <sha> author|committer|message` and the masked hint, never the text.

- `deploy.sh` runs it whenever `TERM_DENYLIST` is set and refuses to publish on a finding, or when the check can't run (no network, an API error). Anonymous API calls are limited to 60 an hour, and one pass over every branch of a dozen repositories takes more than half of them, so without `GITHUB_TOKEN` or `GH_TOKEN` it passes `gh`'s token (`gh auth token`) to the check: the requests stay read-only. `SKIP_LINKED_REPOS=1` publishes anyway, with a loud warning: for a deploy that removes a link while the owner fixes that repository.
- A finding is fixed in that repository, not here, and only by the owner (it needs a GitHub write): rewrite its history to the noreply or personal identity (`git filter-repo --mailmap`, then a force-push), or make it private, or delete and recreate it; then ask GitHub Support to purge the cached commits, because old SHAs and their `.patch` URLs stay reachable after a force-push. Until then, keep the site from linking it: a held project's repository link is withheld (`projects.ts` `linkWithheld`), so it can't return by accident.

## One-time setup

From the project root in Git Bash, before the first release, after "The commit identity" above. The project is already a local git repository on `main` with its history committed; it only needs its GitHub repository and remote:

```bash
git status --porcelain     # must print nothing
npm run publish:check      # must print OK: the push below publishes the whole history
gh repo create Audacity01.github.io --public --source=. --remote=origin --description "Personal portfolio" --push
```

Nothing else is configured by hand: the first `deploy.sh` run creates `gh-pages` and configures Pages itself. GitHub may auto-enable Pages from `main` for a `<user>.github.io` repository and serve a Jekyll render of the README for a minute; the first deploy replaces that.

## Every release, including the first

```bash
git status --porcelain     # must print nothing: commit first
npm run publish:check      # must print OK (the pre-push hook runs it too, once enabled)
npm run terms:check        # with TERM_DENYLIST set (see "Private terms"): must print OK
git push origin main       # the footer's build stamp links to this commit
npm run verify             # must pass: writes qa/verify.json { sha, dirty: false, distHash, passed: true }
bash scripts/deploy.sh     # publish, configure Pages, wait for the build, check the live site
```

`npm run deploy` does the same from any shell, Git Bash, PowerShell or cmd (`npm run deploy -- --dry-run` passes the flag on). npm runs scripts through cmd.exe on Windows, where a bare `bash` is WSL's `System32\bash.exe`, so `npm run deploy` goes through `scripts/deploy.mjs`: it starts Git for Windows' own `bin\bash.exe` (found from `git --exec-path`, else the usual install folders, never a System32 or WindowsApps bash), runs `deploy.sh` from the project root and exits with its exit code. Elsewhere it runs `bash`.

**Run `deploy.sh` as it is: never with `MSYS_NO_PATHCONV=1`.** It needs no path-conversion setting and clears `MSYS_NO_PATHCONV` and `MSYS2_ARG_CONV_EXCL` itself, so a value exported in your shell does no harm. (With the variable set, an earlier version handed git.exe the worktree path `/c/Users/...` unconverted; git read it as `C:/c/Users/...` while `cp` wrote the build to `C:/Users/...`, only deletions were staged, and the push would have replaced the live site with an empty tree.) `scripts/pages-config.sh` sets its own rules.

`npm run verify` takes about 20 minutes (build, unit tests, the QA matrix, contrast sampling and Lighthouse; see [`QA.md`](QA.md)). Don't edit or rebuild between `verify` and `deploy`: the stamp covers one commit and one `dist/`.

**Content gate.** Before it builds anything, `verify` checks that every case study in `src/data/case-studies/` has `reviewed: true` and no `draft` copy (an unconfirmed owner fact, such as the MouseBridge role, must never ship). Otherwise it fails at once, naming the file: the owner must review it, confirm or replace each draft, and set `reviewed: true`. `npm run build` and `npm run content:check` only warn about the same items, so the site keeps building while the owner reviews. To iterate on everything else before the review, run `node scripts/verify.mjs --allow-unreviewed`: it continues past the gate but records `unreviewed: true` and `passed: false`, exactly like `--allow-dirty`, so `deploy.sh` refuses that stamp by default.

**Publishing before the review: the explicit path** (2026-12-10, DESIGN_SPEC Appendix G rf-13). When the owner decides the site may go live before a case study is reviewed, there is one deliberate route, and it is never the default:

```bash
node scripts/verify.mjs --allow-unreviewed   # every other step must run and pass on a clean tree
ALLOW_UNREVIEWED=1 bash scripts/deploy.sh    # or: ALLOW_UNREVIEWED=1 npm run deploy
```

- `verify --allow-unreviewed` still writes `passed: false`. Only when the content gate is the one failure (a clean tree, nothing skipped, build, tests, QA, contrast and Lighthouse all passing) does it also write `passedExceptReview: true` and the content gate's findings in `unreviewedItems`, and print `PASSED EXCEPT REVIEW` with the list. It still exits 1.
- `deploy.sh` accepts that stamp **only** when `ALLOW_UNREVIEWED=1` is in its environment. Without it, it refuses and names the unreviewed items and the variable. With it, it prints a loud warning listing every unreviewed item, records them in the gh-pages commit message (`Published with ALLOW_UNREVIEWED=1 …`), and repeats the list after the deploy.
- Every other stamp check still applies: `dirty: false`, `sha` equal to `HEAD`, and `distHash` equal to a fresh hash of `dist/`. A stamp from a failed or skipped step never qualifies, with or without the variable.
- `ALLOW_UNREVIEWED=1` changes nothing for a stamp that passed in full, and `SKIP_VERIFY=1` (no stamp at all) is unchanged.
- Afterwards the owner reviews the items, sets `reviewed: true`, commits, and the normal `npm run verify` and `deploy.sh` replace the build.

### What `deploy.sh` does

1. **Gates (refuses on any):**
   - the working tree is dirty (`git status --porcelain` non-empty; the gitignored `qa/` and `dist/` don't count);
   - `qa/verify.json` is missing, or doesn't say `passed: true` and `dirty: false`, or its `sha` isn't `git rev-parse HEAD`, or its `distHash` differs from a fresh hash of `dist/` (sorted relative paths plus the SHA-256 of each file, computed by `node scripts/verify.mjs --print-dist-hash`). So a later `npm run build` or a stray edit can't ship under an old stamp, and neither can an unreviewed case study (`passed` is never true then), unless `ALLOW_UNREVIEWED=1` is set and the stamp says `passedExceptReview: true` (see "Publishing before the review" above; the `dirty`, `sha` and `distHash` checks still apply). The check is `node scripts/lib/verify-stamp.mjs`, which prints each reason for a refusal;
   - an e-mail address other than the contact address (or a GitHub noreply address) in what it would publish, or a commit message that credits an AI assistant (a `Co-Authored-By` line naming Claude or Anthropic, or the "Generated with Claude Code" footer): `node scripts/lib/publish-guard.mjs HEAD --dir dist` checks the author, committer and message of every commit reachable from `HEAD`, every text file of every version, every text file in `dist/`, and the identity git will give the gh-pages commit (`git config user.email`; see "The commit identity");
   - a private term or a private reference tag in what it would publish: `node scripts/lib/term-guard.mjs --history --dist dist`, with the owner's list when `TERM_DENYLIST` is set (then required); without it, the built-in checks only and a warning (see "Private terms");
   - no `origin` remote, `gh` not logged in, or `HEAD` not pushed to the remote.
2. **Publish:** checks out `gh-pages` (or creates it as an orphan branch the first time) in a temporary worktree, `.deploy-worktree/`, replaces its contents with `dist/` and `.nojekyll`, commits (`deploy: <sha7> <UTC time>`, with the source commit and distHash in the body) and pushes. Line-ending conversion is off for these commits, so the published bytes are exactly `dist/`. If `gh-pages` already holds this exact build, nothing is pushed. The pushed `gh-pages` SHA is recorded, and the worktree is always removed, even on failure.

   Git gets Windows-form paths (`pwd -W` under Git Bash), and before anything is committed the script checks what it is about to publish. It stops, with nothing pushed, unless git's worktree is the folder it copies into, and the staged tree is exactly `dist/` plus `.nojekyll`: `index.html`, `404.html` and `.nojekyll` staged, the same file list and count as `dist/` (a mismatch prints the missing and extra paths), and the staged `index.html` and `404.html` byte-identical to `dist/`'s. Files are added with `--force`, so no global or `info/exclude` ignore rule can drop part of the build.
3. **Configure Pages:** runs `bash scripts/pages-config.sh`, every time (see below).
4. **Wait for the build:** polls `GET /repos/Audacity01/Audacity01.github.io/pages/builds/latest` every 10 s for up to 10 minutes, until `status == "built"` **and** `commit ==` the pushed `gh-pages` SHA. A build of any other commit (for example `main`) never satisfies the wait. An `errored` build of that commit stops with GitHub's message. If no build of the commit has started after a minute, it requests one, once (`POST …/pages/builds`).
5. **Live checks:**
   - waits until <https://audacity01.github.io/> shows this build's stamp (the 7-character SHA in the footer, never `-dirty`), fetched with a cache-busting query so the CDN can't hand back the previous HTML;
   - expects `200` for `/`, `/sitemap-index.xml`, `/robots.txt`, `/og.png`, `/work/mousebridge/` and `/code/`, and `404` for `/does-not-exist/`. Each request is retried twice on a transient error; each check prints `ok` or `FAIL` with the status it got, and a network error (DNS, refused connection, timeout) counts as `000` and fails that check without stopping the others. Any failure stops the deploy after all seven have run;
   - runs the full QA against production: `node scripts/qa.mjs https://audacity01.github.io/ --external`, and stops on its exit code (non-zero on any failure). With `--external` every external link is fetched once and its result cached; a network error, a timeout or a 5xx is retried twice (1 s, then 3 s later), so a single transient failure of GitHub or another host doesn't turn a healthy deploy red. A link that still times out, a 429 and LinkedIn's 999 (it answers bots that way) count as **unknown**: printed as a note and recorded in `qa/report.json` (`groups.links.notes`), never a failure. A 404, a 410, any other status of 400 or more, a 5xx that persists and a network error that persists (DNS, refused connection) fail.

   A failure here means the site **is** deployed but broken: fix, commit, verify and deploy again (or roll back, below).

Afterwards, re-run Lighthouse against production: `node scripts/lighthouse.mjs https://audacity01.github.io/`, and read the live transfer margin (below).

### The live transfer margin

The verify gate measures the before-`load` transfer (≤ 135 KB since 2026-12-10, DESIGN_SPEC §8) against `astro preview`, which gzips at level 6. GitHub Pages applies its own compression to the same files, so the live wire size differs a little from the local one, either way. After every deploy, read the live number:

```bash
node scripts/qa.mjs https://audacity01.github.io/ --checks=transfer
```

It prints `before load: <total> (budget 135.0 KB, margin <left>)` and records `groups.transfer.beforeLoad.margin` in `qa/report.json`; a negative margin is a failure. A margin of a few hundred bytes locally can be gone live: keep the local margin comfortable rather than near zero. (The merged résumé build measured 128.2 KB locally, a 6.8 KB margin.)

### Options

```bash
bash scripts/deploy.sh --dry-run    # every gate of step 1 (read-only: git fetch, gh auth status), then print the plan
npm run deploy -- --dry-run         # the same, from any shell (Git Bash, PowerShell, cmd)
ALLOW_UNREVIEWED=1 bash scripts/deploy.sh --dry-run   # the same for a passedExceptReview stamp: the warning, then the plan
```

The plan's first line says which stamp would ship the build: one that passed in full, one that passed everything except the content review (`ALLOW_UNREVIEWED=1`, with the number of unreviewed items, which the warning above it lists), or none (`SKIP_VERIFY=1`).

| Variable | Default | Effect |
|---|---|---|
| `TERM_DENYLIST` | | The owner's private term list (a file outside the repository). When set, the term check is required and a finding stops the deploy; unset, only the built-in checks run, with a warning. |
| `SKIP_VERIFY=1` | | Publish without a matching verify stamp. Prints a loud warning; the clean-tree and pushed-HEAD checks still apply. For emergencies only (for example Lighthouse unreachable): nothing then guarantees the build passed QA. |
| `ALLOW_UNREVIEWED=1` | | Accept a stamp with `passedExceptReview: true` (verify `--allow-unreviewed`, every other step passed). Prints a loud warning listing the unreviewed items and records them in the gh-pages commit message; `dirty`, `sha` and `distHash` are still checked. Only for an owner's decision to publish before the review (see "Publishing before the review"). No effect on a stamp that passed in full. |
| `SKIP_LIVE_QA=1` | | Skip the production `qa.mjs` run in step 5 (the stamp and status checks still run). |
| `PAGES_WAIT_SECS` | `600` | How long step 4 waits for the Pages build. |
| `LIVE_URL` | `https://audacity01.github.io/` | Site root for step 5. |
| `DEPLOY_REPO`, `DEPLOY_REMOTE` | `Audacity01/Audacity01.github.io`, `origin` | Repository and remote. |

## `scripts/pages-config.sh`

Idempotent, run by every deploy, and runnable on its own for troubleshooting:

```bash
bash scripts/pages-config.sh            # make Pages serve gh-pages:/
bash scripts/pages-config.sh --dry-run  # read the settings and print the change it would make
```

1. `GET /repos/Audacity01/Audacity01.github.io/pages`.
2. `404` (Pages not enabled): `POST` with `build_type: legacy`, `source: { branch: gh-pages, path: / }`.
3. Enabled but serving anything else (for example `main:/`, or a GitHub Actions build): `PUT` with the same body.
4. Already `gh-pages:/`: nothing to do.
5. Reads the settings back and fails unless they match.

The `gh-pages` branch must exist before it can be selected, which is why `deploy.sh` pushes before configuring. The script sends the Pages source as a JSON body on stdin (`gh api --input -`), which works with older `gh` releases (2.20 on this machine) that lack nested `-f "key[sub]=..."` fields, and keeps Git Bash from rewriting the `/` path.

## Live verification by hand

```bash
curl -s -o /dev/null -w "%{http_code}\n" https://audacity01.github.io/                  # 200
curl -s -o /dev/null -w "%{http_code}\n" https://audacity01.github.io/does-not-exist/   # 404
curl -s -o /dev/null -w "%{http_code}\n" https://audacity01.github.io/sitemap-index.xml # 200
node scripts/qa.mjs https://audacity01.github.io/ --external                             # full QA against production
node scripts/qa.mjs https://audacity01.github.io/ --checks=transfer                      # the live before-load margin
node scripts/lighthouse.mjs https://audacity01.github.io/                               # budgets on production
```

## Rolling back

Preferred, with the full gate: check out the last good commit, verify it and deploy it. `gh-pages` gets a new commit with the old content; nothing is force-pushed.

```bash
git switch --detach <good-commit>     # a commit already on origin
npm ci && npm run verify
bash scripts/deploy.sh
git switch main
```

Emergency only (minutes matter, no gate): point `gh-pages` back at its previous commit. Run `bash scripts/deploy.sh` normally once the fix is in.

```bash
git fetch origin gh-pages
git log --oneline origin/gh-pages -5                     # pick the last good deploy commit
git push --force-with-lease=gh-pages origin <good-deploy-sha>:gh-pages
```

## CI: verification only

`.github/workflows/ci.yml` runs on every push and pull request to `main`, on `ubuntu-latest` with Node from `.nvmrc`, and verifies; it never deploys and uploads nothing:

1. `npm ci`;
2. `npm run content:check`, with `TERM_DENYLIST` unset on purpose (the owner's list never leaves his machine): the term check runs its built-in rules and says the list was skipped;
3. `npm test`;
4. `npm run build`, the build as designed: `fonts` and `content:check` (`prebuild`), then `astro check` and `astro build`;
5. a check that the build changed no tracked file: `npm run fonts` only writes when something changed, so a commit that left the font subsets, metrics or fallback faces out of date fails here instead of being regenerated silently.

The job has `contents: read` only, checks out without persisting the token, pins the actions to their major versions (`actions/checkout@v7`, `actions/setup-node@v7`), and is linted with actionlint (`docker run --rm -v "$PWD:/repo" --workdir /repo rhysd/actionlint:latest`). A red run blocks nothing by itself: `npm run verify` and `deploy.sh` remain the release gate.

## Optional CI deploy

`deploy/github-pages.yml` runs the same gate on GitHub Actions: `npm ci`, the WebKit and Firefox engines, `npm run verify` (Chrome is preinstalled on `ubuntu-latest`), uploads `qa/` as an artefact, and deploys `dist/` with `actions/deploy-pages` only if verify passed. To switch:

1. Make sure the token has the `workflow` scope (`gh auth refresh -h github.com -s workflow`; it is needed to push any workflow file, `ci.yml` included).
2. `mkdir -p .github/workflows && git mv deploy/github-pages.yml .github/workflows/deploy.yml`, commit and push.
3. Set the Pages source to GitHub Actions: `gh api --method PUT repos/Audacity01/Audacity01.github.io/pages -f build_type=workflow`.

From then on a push to `main` deploys. Don't run `scripts/deploy.sh` or `scripts/pages-config.sh` again unless you mean to switch back: they reset the source to `gh-pages:/`.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `publish-guard: refusing: … e-mail address(es) that must not be published` | The listed address is on a commit (author, committer or message), in some version of a file, in `dist/`, or is your `git config user.email`. See "The commit identity": set the noreply identity, rewrite the history (an owner decision), or remove the address from the file and commit. Re-check with `npm run publish:check`. |
| `publish-guard: refusing: … commit message(s) credit an AI assistant` | The listed commit's message has a `Co-Authored-By` line for Claude or Anthropic, or the "Generated with Claude Code" footer. Reword it without the line: `git commit --amend` for the last commit, `git rebase -i` (reword) for an older unpushed one. A pushed commit needs a history rewrite, which is the owner's decision. See "The commit identity". |
| `term-guard: refusing: … finding(s)` | A term from the private list (or a reference tag or confirmation marker) is in the listed file and line, commit message, or built page; the hint shows its first two characters and length. Reword and commit; a finding in an old commit needs a history rewrite (an owner decision). See "Private terms". |
| `term-guard: refusing a denylist inside the repository` | The list must live outside the repository: move it, and point `TERM_DENYLIST` at the new place. Never commit it. |
| `the working tree is dirty` | Commit or stash. A build that regenerated fonts, metrics or fallback CSS means those generated files changed: commit them, then verify again. |
| verify: `src/data/case-studies/<slug>.ts is not reviewed` | The content gate. Only the owner can clear it: check every line of that case study, confirm or replace each draft it lists (for example `role`), set `reviewed: true`, commit, and verify again. `--allow-unreviewed` lets verify run on; its stamp deploys only through the explicit path, `ALLOW_UNREVIEWED=1` (see "Publishing before the review"). |
| `the verify stamp does not cover this build` | The listed reason says which field differs. Usually a new commit or a rebuild after verify: run `npm run verify` again. |
| `passed is false: every step passed except the content review …` | The stamp is `passedExceptReview: true` and `ALLOW_UNREVIEWED` is not set. Either have the owner review the listed items (then verify and deploy normally), or, only if the owner has decided to publish them unreviewed, re-run with `ALLOW_UNREVIEWED=1`. |
| `passedExceptReview is true but the stamp names no unreviewed item` | An inconsistent or hand-edited stamp; it is never accepted. Run `npm run verify` again. |
| `HEAD … is not on origin` | `git push origin main` (or the current branch). |
| `FAIL  000  …` in the live checks | No HTTP response (DNS, refused connection or timeout) after two retries. Check the network and `LIVE_URL`, then re-run `bash scripts/deploy.sh` (it republishes nothing and re-checks). |
| `timed out … waiting for a Pages build` | Check the repository's Settings, Pages and the Actions tab (`pages-build-deployment`). Re-running `bash scripts/deploy.sh` is safe: it pushes nothing new and waits again. |
| `the Pages build … failed` | Usually a file GitHub can't serve, or a Jekyll error if `.nojekyll` went missing (deploy.sh always writes it). |
| `the live site does not show build …` | The CDN can lag a few minutes after a build; re-run deploy.sh (it republishes nothing and re-checks). If the footer stamp was removed from the markup, restore it: the gate relies on it. |
| Live QA fails, local QA passed | Compare `qa/report.json` with the local run: typically an external link (`--external` is only used live: a 404/410, or a 5xx or network error that outlasted both retries) or a production-only header. The live transfer can also differ from the local one (GitHub Pages compresses with its own settings): see "The live transfer margin". |
| `note … external link status unknown (timeout)` in the live QA | Not a failure: the host kept timing out through both retries (or answered 429, or LinkedIn's 999). Open the link by hand; re-run the QA if it keeps happening. |
| Git Bash mangles a path argument | Prefix that command with `MSYS_NO_PATHCONV=1`. Never `deploy.sh`: it needs no such setting and clears it itself (see "Every release"). |
| `refusing to publish: … staged gh-pages tree …` or `… differs from dist/…` | The staged-tree guard found that the commit would not be exactly `dist/` plus `.nojekyll`; nothing was pushed and the live site is unchanged. The listed `missing:` / `extra:` paths say what differed. Usually `dist/` changed during the run, or something removed files from the worktree: rebuild with `npm run verify` and deploy again. |
| `git did not create the worktree at …` | git and the shell resolved `.deploy-worktree/` to different folders (path conversion); nothing was published. `deploy.sh` already clears the MSYS path settings, so check that it runs in Git for Windows' Bash with its own git (`npm run deploy` picks that Bash), not another MSYS2 or Cygwin shell. |
| `npm run deploy` prints a WSL error, or `Git for Windows' bash.exe was not found` | Install Git for Windows, or run `bash scripts/deploy.sh` from Git Bash. `scripts/deploy.mjs` lists the folders it searched; it never uses WSL's `bash.exe`, which cannot run the script. |
