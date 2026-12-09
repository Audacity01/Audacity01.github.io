/**
 * scripts/deploy.mjs: `npm run deploy` from any shell (docs/DEPLOY.md). Runs scripts/deploy.sh in Bash from the
 * project root, passing its arguments through (`npm run deploy -- --dry-run`) and exiting with its exit code.
 *
 * npm runs package scripts through cmd.exe on Windows, even when started from Git Bash or PowerShell, and there a
 * bare `bash` resolves to System32\bash.exe: WSL, which has neither this checkout's git nor Windows paths. So on
 * Windows this runs Git for Windows' own bin\bash.exe, found by walking up from `git --exec-path`
 * (<Git>\mingw64\libexec\git-core) to the folder that holds bin\bash.exe, else in the usual install folders
 * (Program Files, the per-user Programs folder). A bash under the Windows folder (System32, WindowsApps) is never
 * used. Elsewhere it runs `bash` from PATH. No dependencies.
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = 'scripts/deploy.sh';   // relative, forward slashes: deploy.sh finds the root from its own path

/** Git for Windows' bin\bash.exe, plus every path tried (for the error message). */
function findGitBash() {
  const tried = [];
  try {
    const execPath = execFileSync('git', ['--exec-path'], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true,
    }).trim();
    for (let dir = resolve(execPath); ; dir = dirname(dir)) {
      tried.push(join(dir, 'bin', 'bash.exe'));
      if (dirname(dir) === dir) break;
    }
  } catch {
    // git is not on PATH: the install folders below still apply.
  }
  const env = process.env;
  for (const base of [env.ProgramW6432, env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'Programs')]) {
    if (base) tried.push(join(base, 'Git', 'bin', 'bash.exe'));
  }
  const windows = resolve(env.SystemRoot ?? env.windir ?? 'C:\\Windows').toLowerCase() + sep;
  const usable = (p) => !p.toLowerCase().startsWith(windows) && !/[\\/]windowsapps[\\/]/i.test(p) && existsSync(p);
  return { bash: tried.find(usable), tried: [...new Set(tried)] };
}

let bash = 'bash';
if (process.platform === 'win32') {
  const { bash: found, tried } = findGitBash();
  if (!found) {
    console.error([
      "deploy: Git for Windows' bash.exe was not found. Looked in:",
      ...tried.map((p) => `  ${p}`),
      'Install Git for Windows (https://git-scm.com/download/win), or run `bash scripts/deploy.sh` from Git Bash.',
      "WSL's bash (System32) cannot run deploy.sh: it needs this checkout's git and Windows paths.",
    ].join('\n'));
    process.exit(1);
  }
  bash = found;
}

const child = spawn(bash, [SCRIPT, ...process.argv.slice(2)], { cwd: ROOT, stdio: 'inherit' });
// Ctrl+C reaches bash too: let deploy.sh's EXIT trap remove its worktree, then leave with its exit code.
for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.on(signal, () => {});
child.on('error', (error) => {
  console.error(`deploy: could not start ${bash}: ${error.message}`);
  process.exit(1);
});
child.on('exit', (code) => process.exit(code ?? 1));
