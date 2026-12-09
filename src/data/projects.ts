import { displays } from './displays.ts';
import type { Project } from './types.ts';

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
export const projects = [
  {
    slug: 'mousebridge', index: '03.1', name: 'MouseBridge', tier: 'feature', status: 'shipped', year: '2026',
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
  { slug: 'indian-banquet-tracker', index: '03.2', name: 'Indian Banquet Tracker', tier: 'spread',
    what: 'Full-\u2060stack banquet bidding tracker', stack: ['React', 'FastAPI', 'SQL Server'],
    // Derived from the public README (github.com/Audacity01/indian-banquet-tracker, read 2026-12-09). Owner to approve.
    summary: 'Manages Indian banquet events such as weddings: vendors, their bids and costs, with charts that compare the bids. A React front end talks to a FastAPI and SQLAlchemy back end on SQL Server.',
    pendingApproval: ['summary'],
    uses: ['javascript', 'react', 'python', 'fastapi', 'sqlserver'],
    links: { repo: 'https://github.com/Audacity01/indian-banquet-tracker' }, cover: { motif: 'bids' } },
  { slug: 'expense-tracker', index: '03.3', name: 'Expense Tracker', tier: 'spread',
    // Derived from the public repository (its description, file tree, project file, models, controllers and views;
    // read 2026-12-09). Owner to approve. The display stack adds SQL Server, which the summary names.
    what: 'Transactions filed under income and expense categories', stack: ['ASP.NET Core', 'SQL Server'],
    summary: 'An ASP.NET Core MVC app on .NET 8 that stores its data in SQL Server through Entity Framework Core. It models transactions (an amount, a note and a date) under expense and income categories, and its screens list, add and edit the categories.',
    pendingApproval: ['what', 'summary', 'stack'],
    // Its project file targets net8.0 and references Microsoft.EntityFrameworkCore(.SqlServer): .NET, EF Core and
    // SQL Server are real uses, so the Skills matrix cites 03.3 in those cells too.
    uses: ['csharp', 'dotnet', 'aspnetcore', 'efcore', 'sqlserver'],
    // links.repo (https://github.com/Audacity01/Expense-Tracker) is held back for now: the card renders without a
    // link, and check-content lists the note below for the owner.
    links: {},
    linkWithheld: 'Repository link withheld until the owner fixes an issue in that repository (audit r3-1). Restore links.repo, then delete this field.',
    cover: { motif: 'ledger' } },
  // The brief names are read from each repository's name (its slug, shown under the name in BriefRow), and each
  // `what` from its README and file tree (read 2026-12-09). Owner to approve.
  { slug: 'cli-tools-dotnet', index: '03.4', name: 'CLI Tools', tier: 'brief', pendingApproval: ['name', 'what'],
    what: 'A JSON formatter, a CSV and JSON converter, a Base64 encoder and a text replacer', stack: ['.NET'], uses: ['csharp', 'dotnet'],
    links: { repo: 'https://github.com/Audacity01/cli-tools-dotnet' }, cover: { motif: 'pipe' } },
  { slug: 'dotnet-toolbox', index: '03.5', name: '.NET Toolbox', tier: 'brief', pendingApproval: ['name'],
    what: 'Reusable .NET utility classes and extension methods', stack: ['C#'], uses: ['csharp', 'dotnet'],
    links: { repo: 'https://github.com/Audacity01/dotnet-toolbox' }, cover: { motif: 'pegboard' } },
  { slug: 'python-scripts', index: '03.6', name: 'Python Scripts', tier: 'brief', pendingApproval: ['name', 'what'],
    what: 'Standalone scripts, from a file organizer to a port scanner', stack: ['Python'], uses: ['python', 'scripting'],
    links: { repo: 'https://github.com/Audacity01/python-scripts' }, cover: { motif: 'flow' } },
  { slug: 'leetcode-csharp-python', index: '03.7', name: 'LeetCode Solutions', tier: 'brief', pendingApproval: ['name', 'what'],
    what: 'Problems solved in both C# and Python, organized by topic and difficulty', stack: ['C#', 'Python'], uses: ['csharp', 'python'],
    links: { repo: 'https://github.com/Audacity01/leetcode-csharp-python' }, cover: { motif: 'tree' } },
] as const satisfies readonly Project[];
