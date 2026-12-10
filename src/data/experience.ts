import { copy } from './copy.ts';
import { projects } from './projects.ts';
import type { NowBlock, NowLink, TimelineEntry, WorkCase } from './types.ts';
import { workCases } from './work.ts';

/**
 * The record: two jobs and the degree, newest first within each group. Titles, names and dates as in the owner's
 * résumé (its abbreviated, misspelt junior title written out); the healthcare client is never named. Sources: the
 * résumé, and for the client work the owner's cleared work facts (kept outside this repository), reviewed
 * 2026-12-10. The résumé's own claims keep its wording. Summaries are first person (the current role's in the present
 * tense); highlights are curated, outcome first, in the past tense as in the résumé, and end with a full stop;
 * `tools` are the tools that role used (ids from skills.ts). No orgUrl: none is verified.
 * A no-break space (\u00A0) keeps a number on the line of its unit, and a word joiner (\u2060) after a compound's
 * hyphen ('US-\u2060based') keeps the compound on one line (check-content fails without it).
 */
export const timeline = [
  { id: 'codebia', kind: 'work', role: 'Software Engineer', org: 'Codebia Pvt Ltd', location: 'Remote',
    start: '2024-04', end: 'present',
    // The hero lead names the client; the record refers back to it ('the healthcare client'), so the first screens
    // don't repeat the same positioning sentence.
    summary: 'I build .NET 8 microservices for the healthcare client’s event-\u2060driven care-\u2060coordination platform on Azure. I started offshore as a Software Development Engineer on its .NET and Azure services and was promoted to the onshore team, where I now work as a Data Integrations / Backend Engineer.',
    // Scope and ownership first, then the recognition (said only here), then the rest of the work.
    highlights: [
      'Primary engineer for more than two years on a production .NET 8 care-\u2060plan service (ASP.NET Core Web API and Azure Functions): added optimistic concurrency so concurrent clinician edits are caught, not overwritten, and a Skedulo visit-\u2060booking integration that checks for existing bookings first.',
      // The résumé's own claim, in its words.
      'Recognized as Best Performer and MVP, and received director-\u2060level appreciation within three months of joining the onshore team.',
      'Led a platform-\u2060wide resilience standard (central HTTP timeouts and Service Bus retry in a shared NuGet library, EF Core SQL retries, abandon-\u2060with-\u2060backoff before dead-\u2060lettering) across about 150 workflow workers and about 40 Service Bus consumers.',
      'Made Service Bus handlers and 37 Camunda 8 job workers safe to run twice, so redelivery doesn’t duplicate records, uploads or notifications.',
      'Re-\u2060architected a serverless workflow host of about 200 functions into five domain-\u2060aligned Azure Function apps, and replaced about 60 duplicated event-\u2060to-\u2060workflow handlers with one declarative relay engine.',
      // The résumé's Camunda BPM claim in its words, then the library that runs those workers.
      'Designed and implemented business workflows in Camunda BPM, integrated with .NET workers, and took ownership of the shared library that runs Camunda 8 job workers inside Azure Functions for about a dozen services: its 6 releases fixed the defects behind duplicate job runs and lost workflow variables.',
      // The résumé's own claims, in its words.
      'Led the data migration from Azure Cosmos DB to SQL Server, improving data consistency, query efficiency and maintainability.',
      'Brought search response times below 250\u00A0ms by implementing Azure AI Search.',
      'Led the root-\u2060cause analysis and a same-\u2060day production hotfix for a silent failure in an event-\u2060driven pipeline on Azure Functions and Service Bus, then rebuilt the affected messages from Application Insights telemetry and replayed them idempotently, with zero duplicates.',
      'Built Python Azure Functions integrations with athenahealth and Skedulo, a production Azure Databricks job that reconciles EHR document records, and an agentic AI assistant on Azure AI Foundry that plans read-\u2060only calls across about a dozen Model Context Protocol (MCP) tool servers.',
    ],
    tools: ['dotnet', 'aspnetcore', 'app-service', 'azure-functions', 'service-bus', 'sqlserver', 'efcore', 'camunda', 'redis', 'cosmosdb', 'ai-search', 'app-insights', 'python', 'databricks', 'ai-foundry', 'mcp'] },
  { id: 'fincart', kind: 'work', role: 'Junior Software Engineer', org: 'Fincart Financial Planners', location: 'Noida',
    start: '2023-02', end: '2023-11',
    summary: 'I worked closely with the CTO in an agile team on the backend of a financial-\u2060planning platform, from requirement analysis to production support.',
    highlights: [
      'Built serverless, event-\u2060driven business workflows on Azure Functions.',
      'Reduced system response times by optimizing complex SQL queries, indexing and transactions.',
      'Designed and maintained the SQL Server 2019 database architecture, with the T-\u2060SQL stored procedures, triggers and functions behind the platform’s transactional systems.',
      'Integrated third-\u2060party financial and KYC APIs, and led CRM customization with Gmail and Facebook Graph API integrations.',
      'Set up CI/CD pipelines and DevOps automation that shortened release cycles.',
      'Received “Excellence” performance ratings for three consecutive months.',
    ],
    // On paper the highlights carry the role: the summary stays on screen only (the 3-page CV budget).
    print: { summary: false },
    tools: ['sqlserver', 'azure-functions'] },
  { id: 'bias', kind: 'education', role: 'B.Tech, Electronics and Communications', org: 'Birla Institute of Applied Sciences',
    start: '2019-08', end: '2023-06' },
] as const satisfies readonly TimelineEntry[];

/** Whether the record above has a real (non-placeholder) entry: then the page shows it, and the WORK row of the Now
 *  ledger needs no link to the history elsewhere. */
const hasRecord = (timeline as readonly TimelineEntry[]).some((e) => !e.placeholder);

/** The work history on LinkedIn: the WORK row's link while the timeline holds no real entry. */
export const historyFallback = { label: 'Full work history and education are on LinkedIn.', href: 'https://linkedin.com/in/vaibhav-joshi-363881241', dest: '(LinkedIn)' } as const satisfies NowLink;

const flagship = projects[0];

/** The WORK row's link down to the Case studies block under the record (#work), while a case study is published
 *  (a held case renders nowhere). */
const caseStudies: readonly NowLink[] = (workCases as readonly WorkCase[]).some((c) => !c.hold)
  ? [{ label: copy.experience.work.nowLink, href: '#work' }]
  : [];

/**
 * The Now ledger that opens §02 Experience, before the record: what I work on now (WORK, FOCUS), then on the side
 * (BUILDING). Row labels are copy.experience.nowRows. The service list is not repeated here: the hero lead
 * (profile.lead) says it once. WORK names an activity, not a job title: the record below has the titles. Its link
 * goes down to the case studies from that work (#work, under the record).
 */
export const now = {
  heading: 'Now',
  rows: [
    { id: 'work', text: { status: 'derived', text: 'Backend and cloud engineering at Codebia Pvt Ltd, on the onshore team.' },
      links: [...(hasRecord ? [] : [historyFallback]), ...caseStudies] },
    // MCP is spelled out here and in the record's highlight: the Now ledger doesn't print, the highlight does.
    { id: 'focus', text: { status: 'derived', text: 'Reliability for workflow-\u2060heavy serverless systems, and agentic AI tooling on Azure AI Foundry with the Model Context Protocol (MCP).' } },
    // Derived from the flagship project and its release log (four releases, 2026-11-19 to 2026-12-01).
    { id: 'building', links: [{ index: flagship.index, label: `${flagship.name}, with new releases for Windows and macOS`, href: `#project-${flagship.slug}` }] },
  ],
} as const satisfies NowBlock;
