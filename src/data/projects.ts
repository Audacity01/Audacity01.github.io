import { displays } from './displays.ts';
import type { CodeProject, Copy, Project } from './types.ts';

/** '34-\u2060inch': a display's diagonal from displays.ts as the compound adjective it is ('a 34-inch ultrawide'). A
 *  word joiner (\u2060) follows the hyphen, as in every compound below, so the number never wraps away from its
 *  unit (Mona Sans has no U+2011). */
const inches = (d: { diagonalIn: number }) => `${d.diagonalIn}-\u2060inch`;

/*
 * Compounds ('16-\u2060character', 'Full-\u2060stack', 'Wi-\u2060Fi'): a word joiner (U+2060) follows the hyphen, so a
 * line never breaks inside the compound. Mona Sans has no non-breaking hyphen (U+2011), and the joiner draws nothing.
 * scripts/check-content.mjs fails on a letter-hyphen-letter compound without it.
 *
 * `pendingApproval` lists fields we derived (from the public repositories or the owner's own lines);
 * scripts/check-content.mjs lists them for the owner until he approves the wording and deletes the entry.
 * Every skills.ts tool that a project's what, summary or highlights names must be in its `uses` (check-content).
 */
/**
 * DevKit, featured on /code/ (codeProjects, 02) and, measured within the home page's budgets (DESIGN_SPEC Appendix I,
 * D11), the home page's one brief (04.2, `projects`): one entry, so the two never drift apart.
 */
const devkit = {
  slug: 'devkit', index: '02', name: 'DevKit', tier: 'spread',
  what: 'One .NET command-\u2060line tool for JSON, CSV, Base64, checksums, URLs and a safe find-\u2060and-\u2060replace',
  summary: 'With 1.3, now in pre-\u2060release, I made it a tool for appsettings.json in CI. On a pull request, config check reads comments and trailing commas as .NET does and annotates a duplicate key or a misspelt environment override. At deploy time, config substitute, a drop-\u2060in for the archived microsoft/variable-\u2060substitution action on JSON files, sets existing keys from environment variables, keeps comments and never prints a value. The JSON, CSV, Base64 and checksum commands it started with remain.',
  highlights: [
    'Safe by default: replace lists its matches until -\u2060-\u2060apply, keeps each file’s encoding, byte-\u2060order mark and line endings, and writes through a temporary file, so an interrupted run never truncates one.',
    'Native AOT without reflection: JSON goes through a source-\u2060generated serializer context, the AOT analyzers fail the build on trimming problems, and CI publishes and runs a native binary on every push.',
  ],
  pendingApproval: ['what', 'summary', 'highlights'],
  stack: ['.NET 10', 'Native AOT'],
  uses: ['csharp', 'dotnet', 'xunit'],
  // On nuget.org as devkit-cli since v1.3.0-rc.1 (2026-12-18, published by the release workflow; v1.1.0 and v1.2.0
  // were Audacity01.DevKit): /code/ shows the install command and the package link, and the quality line names NuGet.
  // Home's brief renders none of them.
  links: { repo: 'https://github.com/Audacity01/devkit', package: 'https://www.nuget.org/packages/devkit-cli' },
  cover: { motif: 'pipe' },
  checks: ['CI', 'tests'], version: 'v1.3.0-rc.1', registry: 'NuGet', license: 'MIT', languages: ['C#'],
  // 1.3.0-rc.1 is a pre-release, which NuGet installs only when asked. When 1.3.0 ships (planned 2027-01-12), drop
  // --prerelease here and 'now in pre-release' from the summary, and set version to v1.3.0.
  install: 'dotnet tool install -g devkit-cli --prerelease',
} as const satisfies CodeProject;

export const projects = [
  {
    slug: 'mousebridge', index: '04.1', name: 'MouseBridge', tier: 'feature', status: 'shipped', year: '2026',
    // The one pitch: the hero's cover line is built from it (derive.coverLines()); the case study's oneLiner adds
    // the physical-size clause. Derived from the owner's one-liner and the first sentence of his summary, which also
    // names the clipboard.
    what: 'One mouse, keyboard and clipboard for a Windows PC and a Mac',
    pendingApproval: ['what', 'highlights'],
    summary: `Push the pointer off the edge of one screen and it continues on the other computer, with keyboard and clipboard following it. Screens are laid out at their real physical size, so the pointer crosses exactly where the displays meet on your desk, even between a ${inches(displays.ultrawide)} ultrawide and a ${inches(displays.laptop)} laptop.`,
    // List items: full sentences with a full stop. Derived from the case study's ADR-03 and ADR-04 (and the README and
    // release notes they come from); the facts below already give the stack, platforms, security and privacy.
    highlights: [
      'Self-\u2060updates are signed and opt-\u2060in: nothing installs until the user chooses “Update now”, and the signature and SHA-\u2060256 checksum are verified first.',
      'Since v1.3.1 it wakes the other computer’s Wi-\u2060Fi as the pointer heads for the seam, so the first movement after a quiet stretch doesn’t stall.',
    ],
    stack: ['.NET 10', 'Avalonia'], uses: ['csharp', 'dotnet', 'avalonia'],
    links: { releases: 'https://github.com/Audacity01/mousebridge-releases' },
    cover: { motif: 'seam' }, caseStudy: 'mousebridge',
    facts: [
      { label: 'Stack', value: 'C# · .NET 10 · Avalonia' },
      { label: 'Platforms', value: 'Windows 10 (1809+) / 11 x64 · macOS 12+ (Apple silicon & Intel)' },
      { label: 'Security', value: 'Shared 16-\u2060character key · encrypted · local network only' },
      { label: 'Privacy', value: 'No account · no cloud · no telemetry' },
      // 'Latest release' is NOT stored here: derive.projectFacts() appends it from caseStudies.mousebridge.releases[0].
    ],
  },
  // The one brief (DESIGN_SPEC Appendix I, D11): DevKit, as on /code/, with its home index.
  { ...devkit, index: '04.2', tier: 'brief' },
] as const satisfies readonly Project[];

/**
 * The last line of §04 (on screen and on paper), after the flagship and the DevKit brief: the line that replaced the
 * briefs in the home page's byte-budget cut order (DESIGN_SPEC Appendix H rb-16) now links /code/, the page of the
 * public repositories (`codeProjects` below; DESIGN_SPEC Appendix I), and paper prints that page's absolute URL. The
 * label stays within the 62 characters of the line it replaced, and doesn't name DevKit again.
 */
export const moreOnGitHub = {
  label: 'More code: a full-\u2060stack app, an Azure-\u2060ready blog and more.',
  href: '/code/',
} as const;

/**
 * Projects held back from the page: not rendered anywhere (no row, no Skills ref, no print entry); check-content
 * lists each for the owner. To restore one, give it an index, move it into `projects` above, and delete the note.
 * Empty since the public repositories moved to /code/ (`codeProjects`), 2026-12-12.
 */
export const heldProjects = [] as const satisfies readonly Project[];

/**
 * /code/ (src/pages/code.astro), the page of the public repositories: its h1, lead and meta description (head-only).
 * The interface strings (headings, Back link) are copy.codePage.
 */
export const codePage = {
  title: { text: 'Code on GitHub', status: 'draft' } as Copy,
  lead: { text: 'Side projects and practice code I keep public. Every repository runs its tests in CI and explains its design decisions in its README.', status: 'draft' } as Copy,
  metaDescription: 'Public code by Vaibhav Joshi: a FastAPI and React app, a .NET 10 command-line tool, a hardened ASP.NET Core blog and more, each with CI and tests.',
} as const;

/*
 * The public repositories on /code/, in page order: the featured two (tier 'spread', with plates) first, then the
 * compact rows (tier 'brief'). Each is the repository as it was published on 2026-12-12, after the GitHub upgrade:
 * every fact comes from its README, its CI workflow, its releases and its licence (read 2026-12-12), and nothing is a
 * count that drifts (tests, problems). The slug is the repository's name (its anchor, /code/#<slug>, is the GitHub
 * homepage of the repository). Wording derived for the owner: `pendingApproval` lists it (check-content). A code
 * project creates no Skills ref, Trace button or home print entry; only `projects` above do.
 */
export const codeProjects = [
  {
    slug: 'indian-banquet-tracker', index: '01', name: 'Indian Banquet Tracker', tier: 'spread',
    what: 'Vendor bids, costs and budgets for Indian banquet events',
    summary: 'A full-\u2060stack app I started in March 2026 and hardened in December 2026: vendors bid on each event, an accepted bid becomes a cost, and analytics compare each event’s budget with its estimated and actual spend. FastAPI and SQLAlchemy on SQL Server behind a React dashboard, run as a local demo with no sign-\u2060in.',
    highlights: [
      'The business rules live in one tested service layer: an accepted bid owns exactly one cost, and a paid cost never changes as a side effect of editing its bid or its vendor.',
      'One command, docker compose up, starts SQL Server 2022, applies the migrations, seeds demo data and serves the API and the web app; CI runs that same stack end to end.',
    ],
    pendingApproval: ['what', 'summary', 'highlights'],
    stack: ['React', 'FastAPI', 'SQL Server', 'Docker'],
    // Telemetry ships too: OpenTelemetry, exported to Application Insights when its connection string is set.
    uses: ['javascript', 'react', 'python', 'fastapi', 'sqlserver', 'docker', 'opentelemetry', 'app-insights'],
    links: { repo: 'https://github.com/Audacity01/indian-banquet-tracker' },
    cover: { motif: 'bids' },
    checks: ['CI', 'tests'], version: 'v1.0.0', license: 'MIT', languages: ['Python', 'JavaScript'],
  },
  devkit,
  {
    slug: 'aspnetcore-mvc-blog', index: '03', name: 'ASP.NET Core MVC Blog', tier: 'brief',
    what: 'A tutorial-\u2060born blog I hardened and made ready for Azure, with a test for every security fix',
    pendingApproval: ['name', 'what'],
    // Two labels: a third no longer fits the row's plate label.
    stack: ['ASP.NET Core', 'Bicep'],
    uses: ['csharp', 'dotnet', 'aspnetcore', 'efcore', 'sqlserver', 'docker', 'opentelemetry', 'app-insights', 'entra-id', 'key-vault', 'app-service'],
    links: { repo: 'https://github.com/Audacity01/aspnetcore-mvc-blog' },
    cover: { motif: 'ledger' },
    // The Bicep template is built and linted in CI and has never been deployed (the README says so).
    checks: ['CI', 'tests'], note: 'Azure template validated in CI, not deployed', version: 'v1.0.0', license: 'MIT', languages: ['C#'],
  },
  {
    slug: 'dotnet-toolbox', index: '04', name: 'DotnetToolbox', tier: 'brief',
    what: 'A small, tested .NET 10 library of the helpers the base class library doesn’t already provide',
    pendingApproval: ['what'],
    stack: ['.NET 10'],
    uses: ['csharp', 'dotnet', 'xunit'],
    links: { repo: 'https://github.com/Audacity01/dotnet-toolbox' },
    cover: { motif: 'pegboard' },
    // No release yet, and not on NuGet: no version, no package claim.
    checks: ['CI', 'tests'], license: 'MIT', languages: ['C#'],
  },
  {
    slug: 'leetcode-csharp-python', index: '05', name: 'LeetCode in C# and Python', tier: 'brief',
    what: 'Solutions side by side, by topic, each with its approach, complexity and tests in both languages',
    pendingApproval: ['what'],
    stack: ['C#', 'Python'],
    uses: ['csharp', 'python', 'dotnet', 'xunit'],
    links: { repo: 'https://github.com/Audacity01/leetcode-csharp-python' },
    cover: { motif: 'tree' },
    checks: ['CI', 'tests'], license: 'MIT', languages: ['C#', 'Python'],
  },
  {
    slug: 'python-scripts', index: '06', name: 'Python Scripts', tier: 'brief',
    what: 'Twenty standard-\u2060library command-\u2060line utilities, tested on Linux and Windows',
    pendingApproval: ['name', 'what'],
    stack: ['Python'],
    uses: ['python'],
    links: { repo: 'https://github.com/Audacity01/python-scripts' },
    cover: { motif: 'flow' },
    checks: ['CI', 'tests'], license: 'MIT', languages: ['Python'],
  },
] as const satisfies readonly CodeProject[];
