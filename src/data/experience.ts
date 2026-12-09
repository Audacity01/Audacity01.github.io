import { projects } from './projects.ts';
import type { NowBlock, NowLink, TimelineEntry } from './types.ts';

/**
 * The record, from the owner's résumé: two jobs and the degree, newest first within each group. Titles, names and
 * dates as in the résumé (its abbreviated, misspelt junior title written out); the healthcare client is never
 * named. Summaries are first person (the current role's in the present tense); highlights are curated (outcome first,
 * at most six), in the past tense as in the résumé, and end with a full stop;
 * `tools` are the tools the résumé names for that role (ids from skills.ts). No orgUrl: none is verified.
 * A no-break space (\u00A0) keeps a number on the line of its unit, and a word joiner (\u2060) after a compound's
 * hyphen ('US-\u2060based') keeps the compound on one line (check-content fails without it).
 */
export const timeline = [
  { id: 'codebia', kind: 'work', role: 'Software Engineer', org: 'Codebia Pvt Ltd', location: 'Remote',
    start: '2024-04', end: 'present',
    summary: 'I build backend systems for a US-\u2060based healthcare client. I started offshore as a Software Development Engineer on its .NET and Azure services and was promoted to the onshore team, where I now work as a Data Integrations / Backend Engineer.',
    highlights: [
      'Brought search response times below 250\u00A0ms by implementing Azure AI Search.',
      'Led the data migration from Azure Cosmos DB to SQL Server, improving data consistency, query efficiency and maintainability.',
      'Designed and built complex business workflows in Camunda BPM, run by .NET workers.',
      'Built Python Azure Function Apps for data integration pipelines, working with Azure Databricks and third-\u2060party platforms such as Athena, Skedulo, RingCentral and TripMaster.',
      'Recognized as Best Performer and MVP, and received director-\u2060level appreciation within three months of joining the onshore team.',
    ],
    tools: ['dotnet', 'python', 'app-service', 'azure-functions', 'ai-search', 'cosmosdb', 'sqlserver', 'efcore', 'camunda', 'databricks', 'ai-foundry', 'mcp', 'llms'] },
  { id: 'fincart', kind: 'work', role: 'Junior Software Engineer', org: 'Fincart Financial Planners', location: 'Noida',
    start: '2023-02', end: '2023-11',
    summary: 'I worked closely with the CTO in an agile team on the backend of a financial-\u2060planning platform, from requirement analysis to production support.',
    highlights: [
      'Reduced system response times by optimizing complex SQL queries, indexing and transactions.',
      'Designed and maintained the SQL Server 2019 database architecture, with the stored procedures, triggers and functions behind the platform’s transactional systems.',
      'Built serverless, event-\u2060driven business workflows on Azure Functions.',
      'Integrated third-\u2060party financial and KYC APIs, and led CRM customization with Gmail and Facebook Graph API integrations.',
      'Set up CI/CD pipelines and DevOps automation that shortened release cycles.',
      'Received “Excellence” performance ratings for three consecutive months.',
    ],
    tools: ['sqlserver', 'azure-functions', 'cicd'] },
  { id: 'bias', kind: 'education', role: 'B.Tech, Electronics and Communications', org: 'Birla Institute of Applied Sciences',
    start: '2019-08', end: '2023-06' },
] as const satisfies readonly TimelineEntry[];

/** Whether the record above has a real (non-placeholder) entry: then the page shows it, and the WORK row of the Now
 *  ledger needs no link to the history elsewhere. */
const hasRecord = (timeline as readonly TimelineEntry[]).some((e) => !e.placeholder);

/** The work history on LinkedIn: the WORK row's link while the timeline holds no real entry. */
export const historyFallback = { label: 'Full work history and education are on LinkedIn.', href: 'https://linkedin.com/in/vaibhav-joshi-363881241', dest: '(LinkedIn)' } as const satisfies NowLink;

export const practice = [
  { label: 'LeetCode solutions in C# and Python, by topic and difficulty', href: 'https://github.com/Audacity01/leetcode-csharp-python', dest: '(GitHub)' },
] as const satisfies readonly NowLink[];

const flagship = projects[0];

/**
 * The Now ledger that opens §04, before the record. Its rows follow the section deck: what I work on now (WORK,
 * FOCUS), then on the side (BUILDING, PRACTICE). Row labels are copy.experience.nowRows. The core stack is not
 * repeated here: the hero lead (profile.lead) says it once, and About says how I work.
 */
export const now = {
  heading: 'Now',
  rows: [
    // From the résumé: the onshore Data Integrations / Backend role at Codebia (the record below has the details).
    { id: 'work', text: { status: 'derived', text: 'Backend and data integrations at Codebia Pvt Ltd, on the onshore team for a US-\u2060based healthcare client.' },
      ...(hasRecord ? {} : { links: [historyFallback] }) },
    // The résumé's "Currently focused on AI-driven application development".
    { id: 'focus', text: { status: 'derived', text: 'AI-\u2060driven applications with Azure AI Foundry, MCP servers and multiple LLMs.' } },
    // Derived from the flagship project and its release log (four releases, 2026-11-19 to 2026-12-01).
    { id: 'building', links: [{ index: flagship.index, label: `${flagship.name}, with new releases for Windows and macOS`, href: `#project-${flagship.slug}` }] },
    { id: 'practice', links: practice },
  ],
} as const satisfies NowBlock;
