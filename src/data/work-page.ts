import { copy } from './copy.ts';
import { profile } from './profile.ts';
import { socials } from './site.ts';
import type { ArchSpec, Copy, Profile, WorkPage } from './types.ts';
/*
 * /work/platform/: the case studies of src/data/work.ts in depth (one section each, same slugs), with the platform
 * around them. Source: the owner's cleared work facts (kept outside this repository), reviewed 2026-12-10.
 * Never add the client's name, internal names, volumes, tuning values, versions in figures or month-level dates.
 *
 * Status: 'derived' copy restates those facts; 'draft' copy is our engineering explanation of a fact (a decision's
 * context or consequence, a problem statement), which the owner must approve or rewrite. `reviewed` stays false until
 * he has checked every line: the build warns, and `npm run verify` fails, until then.
 *
 * Figures: only boxes and edges the facts state; ownership marks only where the facts say he built, designed or owns
 * the part. Labels are upper case, without digits or hyphenated compounds; versions go in the stack label (HTML).
 * The cells are placed so every edge has a clear orthogonal route and every edge label a clear place:
 * src/lib/figures/arch.ts draws the figures and fails the build on any overlap, crossing or overflow (move a box).
 */
const d = (text: string): Copy => ({ status: 'derived', text });
const draft = (text: string): Copy => ({ status: 'draft', text });

const carePlanFigure = {
  id: 'W-1',
  nodes: [
    { id: 'clinicians', label: 'CLINICIANS', sub: 'EDITING ONE PLAN', col: 1, row: 1 },
    // Primary engineer on the service, not its sole builder: the hollow mark (contributed to).
    { id: 'service', label: 'CARE PLAN SERVICE', col: 2, row: 2, colSpan: 2, group: true, own: 'contributed' },
    { id: 'api', label: 'CARE PLAN API', sub: 'ASP.NET CORE', col: 2, row: 2 },
    { id: 'worker', label: 'FUNCTIONS WORKER', sub: 'TIMER TRIGGERS', col: 3, row: 2 },
    // The integration that books visits from care plans: built and owned by him (the filled mark). It is drawn on the
    // service's path to Skedulo, not inside the service: the facts don't say where it runs.
    { id: 'booking', label: 'VISIT BOOKING', sub: 'CHECKS FIRST', col: 3, row: 1, own: 'mine' },
    { id: 'skedulo', label: 'SKEDULO', sub: 'FIELD SCHEDULING', col: 4, row: 1 },
    { id: 'sql', label: 'AZURE SQL', sub: 'ROWVERSION', col: 2, row: 3 },
    { id: 'bus', label: 'SERVICE BUS', sub: 'TOPICS AND QUEUES', col: 3, row: 3 },
    { id: 'downstream', label: 'DOWNSTREAM', sub: 'OTHER SYSTEMS', col: 4, row: 3 },
  ],
  edges: [
    { from: 'clinicians', to: 'api', kind: 'call', label: 'EDIT' },
    { from: 'api', to: 'clinicians', kind: 'call', label: 'CONFLICT' },
    { from: 'api', to: 'sql', kind: 'call', label: 'IF UNCHANGED' },
    { from: 'service', to: 'booking', kind: 'call' },
    { from: 'booking', to: 'skedulo', kind: 'call', label: 'BOOK' },
    { from: 'service', to: 'bus', kind: 'message', label: 'EVENTS' },
    { from: 'bus', to: 'downstream', kind: 'message' },
  ],
  accent: { edge: 1 },
  accentLabel: 'Signal: a stale edit, caught (HTTP 412)',
  stackLabel: 'C# · .NET 8 · ASP.NET CORE · AZURE FUNCTIONS · AZURE SQL · EF CORE',
} as const satisfies ArchSpec;

const exactlyOnceFigure = {
  id: 'W-2',
  nodes: [
    { id: 'relay', label: 'RELAY ENGINE', sub: 'DECLARATIVE', col: 1, row: 1, own: 'mine' },
    { id: 'camunda', label: 'CAMUNDA · ZEEBE', sub: 'BPMN · DMN', col: 2, row: 1 },
    { id: 'library', label: 'WORKER LIBRARY', sub: 'SHARED .NET', col: 4, row: 1, own: 'mine' },
    { id: 'bus', label: 'SERVICE BUS', sub: 'TOPICS AND QUEUES', col: 1, row: 2 },
    { id: 'handlers', label: 'HANDLERS', col: 2, row: 2 },
    { id: 'guard', label: 'CLAIM GUARD', sub: 'REDIS · ATOMIC', col: 3, row: 2, own: 'mine' },
    // The library runs job workers inside Azure Functions, in the facts' own words. Which apps host them is not
    // drawn: the facts never tie the library's workers to the five Function apps of the re-architecture.
    { id: 'workers', label: 'JOB WORKERS', sub: 'IN AZURE FUNCTIONS', col: 4, row: 2 },
    { id: 'dlq', label: 'DEAD LETTERS', sub: 'AFTER RETRIES', col: 1, row: 3 },
    // The platform's tracing, which he restored across five Function apps after a migration: contributed to.
    { id: 'tracing', label: 'ONE TRACE: SERVICE BUS, HTTP, SQL', sub: 'OPENTELEMETRY · APPLICATION INSIGHTS', col: 2, row: 3, colSpan: 2, band: true, own: 'contributed' },
    { id: 'check', label: 'CHECK FIRST', sub: 'REPLAY SAFE', col: 4, row: 3, own: 'mine' },
  ],
  edges: [
    { from: 'bus', to: 'handlers', kind: 'message', label: 'DELIVER' },
    { from: 'handlers', to: 'bus', kind: 'message', label: 'ABANDON' },
    { from: 'bus', to: 'dlq', kind: 'message' },
    { from: 'handlers', to: 'guard', kind: 'call', label: 'CLAIM' },
    { from: 'bus', to: 'relay', kind: 'message' },
    { from: 'relay', to: 'camunda', kind: 'call', label: 'CORRELATE' },
    { from: 'library', to: 'workers', kind: 'call', label: 'RUNS' },
    { from: 'workers', to: 'check', kind: 'call' },
  ],
  accent: { node: 'guard' },
  accentLabel: 'Signal: the Redis claim guard',
  stackLabel: 'C# · .NET 8 · AZURE FUNCTIONS · SERVICE BUS · CAMUNDA 8 · REDIS',
} as const satisfies ArchSpec;

const migrationFigure = {
  id: 'W-3',
  nodes: [
    { id: 'warehouse', label: 'WAREHOUSE DATA', col: 1, row: 1 },
    { id: 'ledger', label: 'ROLLBACK LEDGER', sub: 'SAFE TO RUN AGAIN', col: 1, row: 2, own: 'mine' },
    { id: 'cosmos', label: 'COSMOS DB', sub: 'DOMAIN EVENTS', col: 1, row: 3 },
    { id: 'backfill', label: 'BACKFILL', col: 2, row: 1, rowSpan: 3, group: true, own: 'mine' },
    { id: 'stage', label: 'STAGE IN PAGES', col: 2, row: 1 },
    { id: 'process', label: 'PROCESS', sub: 'EACH PAGE', col: 2, row: 2 },
    { id: 'replay', label: 'REPLAY EVENTS', sub: 'CONTROLLED RATE', col: 2, row: 3 },
    { id: 'rollback', label: 'ROLLBACK', col: 3, row: 1, rowSpan: 3, group: true, own: 'mine' },
    { id: 'interlocks', label: 'INTERLOCKS', sub: 'FROM A MANIFEST', col: 3, row: 1 },
    { id: 'checks', label: 'CONFLICT CHECKS', sub: 'LIVE DATA', col: 3, row: 2 },
    { id: 'deletes', label: 'ORDERED DELETES', sub: 'ONE TRANSACTION', col: 3, row: 3 },
    { id: 'sqldbs', label: 'AZURE SQL', sub: 'SIX DATABASES', col: 4, row: 1, stack: 6 },
    { id: 'workflow', label: 'WORKFLOW', sub: 'ENGINE INSTANCES', col: 4, row: 2 },
    { id: 'events', label: 'COSMOS EVENTS', col: 4, row: 3, half: 'top' },
    { id: 'search', label: 'SEARCH INDEXES', col: 4, row: 3, half: 'bottom' },
  ],
  edges: [
    { from: 'warehouse', to: 'stage', kind: 'call' },
    { from: 'stage', to: 'process', kind: 'call' },
    { from: 'process', to: 'replay', kind: 'call' },
    { from: 'replay', to: 'cosmos', kind: 'call', label: 'WRITE' },
    { from: 'backfill', to: 'ledger', kind: 'call' },
    { from: 'rollback', to: 'sqldbs', kind: 'call' },
    { from: 'rollback', to: 'workflow', kind: 'call' },
    { from: 'rollback', to: 'events', kind: 'call' },
    { from: 'rollback', to: 'search', kind: 'call' },
  ],
  accent: { node: 'checks' },
  accentLabel: 'Signal: live-\u2060data conflict checks',
  stackLabel: '.NET · DURABLE FUNCTIONS · AZURE SQL · COSMOS DB',
} as const satisfies ArchSpec;

const resumeUrl = (profile as Profile).resumeUrl;
const social = (id: 'github' | 'linkedin' | 'email') => socials.find((s) => s.id === id)!;

export const workPage = {
  reviewed: false,
  kicker: 'Case studies · Codebia Pvt Ltd · 2024 to now',
  title: d('Event-\u2060driven .NET on Azure, for a US-\u2060based healthcare client'),
  lead: d('Since April 2024 I have worked on an event-\u2060driven care-\u2060coordination platform on Azure for a US-\u2060based healthcare client. Each case study below covers one piece of it: the problem, what I built, the decisions behind it and the result. The client, its systems and its volumes stay unnamed.'),
  metaDescription: {
    all: 'Three anonymized case studies of event-driven .NET 8 on Azure: a care-plan service, idempotent messaging and workflows, and a backfill with a safe rollback.',
    held: 'Two anonymized case studies from an event-driven .NET 8 platform on Azure: a care-plan service built for concurrent edits, and a backfill with a safe rollback.',
  },
  facts: [
    { label: 'Employer', value: 'Codebia Pvt Ltd' },
    { label: 'Client', value: 'A US-\u2060based healthcare client, not named' },
    { label: 'My role', value: 'Backend and cloud engineering · primary engineer on a production care-\u2060plan service' },
    { label: 'Platform', value: 'ASP.NET Core Web APIs on App Service · Azure Functions (isolated worker) · Service Bus · Azure SQL · Camunda 8' },
    { label: 'Platform scale, team-\u2060wide', value: 'About 20 .NET 8 repositories · about 40 BPMN processes and 40 DMN tables · 250+ job workers · about 14 Python Function apps' },
  ],
  platform: [
    d('ASP.NET Core Web APIs run on Azure App Service alongside Azure Functions apps on the isolated worker. They communicate over Service Bus topics and queues and persist to Azure SQL through EF Core, with Cosmos DB, Azure AI Search and Redis alongside. APIs are published through API Management. App Configuration with feature flags, Key Vault, Microsoft Entra ID with managed identity, and Application Insights and Azure Monitor with OpenTelemetry run beside them.'),
    d('Delivery runs on multi-\u2060stage Azure DevOps YAML pipelines built from shared templates, with dependency (SCA) and dynamic (DAST) security scanning and promotion through five environments.'),
  ],
  details: [
    {
      slug: 'care-plan', kicker: '02.1 · Case study',
      role: d('Primary engineer, more than two years; built and owned its visit-\u2060booking integration'),
      problem: [
        d('Several clinicians edit the same care plan. Plans change on a schedule through reassessments and recurring reviews, and changes have to book clinician visits in a field-\u2060scheduling platform and reach other systems.'),
      ],
      built: [
        d('Core care-\u2060plan lifecycle steps as REST APIs and timer-\u2060triggered Azure Functions: care goals, reassessments, condition-\u2060driven updates and recurring scheduled reviews.'),
        d('Optimistic concurrency across the multi-\u2060user workflow: SQL Server rowversion with EF Core, and HTTP 412 on conflict.'),
        d('The integration that books clinician visits in Skedulo from care plans, including two-\u2060clinician visits with dependent timing, reschedules, cancellations and deallocation. It checks for existing bookings first.'),
        d('Care-\u2060plan lifecycle events on Service Bus topics and queues for downstream systems, and queue-\u2060triggered Azure Functions that process them.'),
        d('Safe progressive rollouts through custom App Configuration feature filters, per site and per user, with service configuration read through managed identity.'),
        d('Centralized exception handling, structured logging to Application Insights, audit logging of user changes, and throttled outbound queue calls that protect a downstream API.'),
        d('A repository layer, and a 120-\u2060file restructure that I led, which removed about 1,000 net lines from the solution.'),
      ],
      figure: {
        caption: d('The care-\u2060plan service: an ASP.NET Core API and an Azure Functions worker around Azure SQL and Service Bus, with a concurrency check across the workflow: a stale edit gets HTTP 412 Precondition Failed instead of overwriting newer work.'),
        flow: [
          d('A clinician’s edit reaches the care-\u2060plan API, an ASP.NET Core Web API.'),
          d('EF Core writes to Azure SQL only if the row’s rowversion still matches.'),
          d('If another clinician saved first, the API answers HTTP 412, so the stale edit is caught instead of silently overwriting the newer one.'),
          d('The visit-\u2060booking integration books visits in Skedulo from care plans, after a check for an existing booking.'),
          d('Lifecycle steps publish events to Service Bus topics and queues for downstream systems; queue-\u2060triggered Functions process them, and timer-\u2060triggered Functions run recurring scheduled reviews.'),
          d('Feature filters in App Configuration turn changes on per site and per user, and structured and audit logs go to Application Insights.'),
        ],
        spec: carePlanFigure,
      },
      // The decision records are numbered across the page (ADR-01 to ADR-09), one log for the platform, as the
      // MouseBridge case study numbers its own.
      decisions: [
        {
          id: 'ADR-01', title: 'Catch conflicts, don’t lock',
          context: draft('Several clinicians can edit the same care plan; without a check, the last write silently wins.'),
          decision: d('A rowversion column checked by EF Core across the care-\u2060plan workflow; a stale write gets HTTP 412.'),
          consequences: draft('Conflicting edits reach the person instead of disappearing. A client that gets 412 has to re-\u2060read the plan and try again.'),
        },
        {
          id: 'ADR-02', title: 'Check before booking',
          context: draft('Visits are booked from care-\u2060plan changes, and a request can repeat.'),
          decision: d('Look up existing bookings in Skedulo before creating one.'),
          consequences: draft('A repeat doesn’t create a second visit. Each booking costs one extra read.'),
        },
        {
          id: 'ADR-03', title: 'Roll out per site and per user',
          context: draft('Changes to a clinical workflow need a controlled rollout.'),
          decision: d('Custom App Configuration feature filters that turn a change on per site or per user.'),
          consequences: draft('A change can reach one site or one user first, and be switched off without a deploy. The cost: flags have to be cleaned up after a rollout, and two code paths run until they are.'),
        },
      ],
      result: [
        d('Concurrent clinician edits are caught instead of silently overwritten.'),
        d('Visit booking checks for existing bookings first, so it doesn’t create duplicates.'),
        d('About 1,000 net lines removed in a 120-\u2060file restructure.'),
        d('I am the service’s top contributor by commits (about a quarter of them) and the author of about 30% of its current service code.'),
      ],
      stack: ['C#', '.NET 8', 'ASP.NET Core Web API', 'Azure Functions (timer and queue triggers)', 'Azure Service Bus', 'Azure SQL', 'EF Core', 'App Configuration', 'Application Insights', 'Skedulo API'],
    },
    {
      slug: 'exactly-once', kicker: '02.2 · Case study',
      role: d('Designed the idempotency layer; led the resilience standard; built the relay engine; owner of the shared worker library'),
      problem: [
        d('Service Bus and Camunda 8 both deliver at least once, so every handler and job worker has to be safe to run twice: a redelivery must not create a second record, upload or notification. Around that, about 60 hand-\u2060written handlers each turned one event into one workflow message, and one serverless host held about 200 functions, mostly Camunda workers.'),
      ],
      // Two parts, each under its own heading in "What I built" and "Result": the exactly-once effects (`built`,
      // `result`), then the routing, hosting and tracing around them (`around`).
      built: [
        d('An atomic Redis claim guard in front of Service Bus handlers, and replay-\u2060safe check-\u2060before-\u2060write patterns in 37 Camunda 8 job workers.'),
        d('A platform-\u2060wide resilience standard, which I led: centrally configured HTTP timeouts and Service Bus retry in a shared NuGet library, EF Core SQL retry strategies, and abandon-\u2060with-\u2060backoff handling instead of premature dead-\u2060lettering, across about 150 workflow workers and about 40 Service Bus consumers.'),
      ],
      around: {
        first: 'Exactly-\u2060once effects',
        heading: 'Routing, hosting and tracing',
        built: [
          d('A declarative relay engine that turns Service Bus events into correlated Camunda messages. It replaced about 60 duplicated handlers, with parity tests guaranteeing identical payloads.'),
          d('A re-\u2060architecture of the workflow host into five domain-\u2060aligned Azure Function apps, with a shared hosting library and independent multi-\u2060stage Azure DevOps pipelines.'),
          d('End-\u2060to-\u2060end distributed tracing (Service Bus, HTTP and SQL dependencies) restored across five Azure Function apps after an OpenTelemetry migration, exported to Azure Monitor and Application Insights.'),
          d('Workflow-\u2060instance tracking that links every Camunda process start and message to business entities and distributed-\u2060trace IDs through Service Bus and SQL, without logging patient data.'),
        ],
        result: [
          d('About 60 handlers became one engine, with parity tests guaranteeing identical payloads.'),
          d('One host of about 200 functions became five Function apps with independent pipelines.'),
          d('Six library releases fixed defects that had caused duplicate job runs, lost workflow variables and unnecessary incidents.'),
        ],
      },
      sub: {
        heading: 'Underneath: the worker library',
        body: d('I took ownership of a shared .NET library that runs Camunda 8 (Zeebe) job workers inside Azure Functions and is used by about a dozen backend services. Over 6 releases I fixed concurrency, shutdown, retry, token-\u2060refresh and packaging defects that were causing duplicate job runs, lost workflow variables and unnecessary incidents. I built a test suite of about 900 test methods (about 1,500 cases), multi-\u2060targeted the library to .NET 8 and .NET 10 with API-\u2060compatibility checks gating every release, and added an incident-\u2060recovery API so recovery services can retry failed workflow jobs and resolve incidents automatically.'),
      },
      figure: {
        caption: d('Where delivery can repeat, and the guard at each place: Service Bus handlers claim each message atomically in Redis, and 37 Camunda job workers check before they write. A failed call abandons its message with backoff before anything dead-\u2060letters.'),
        flow: [
          d('A domain event arrives on a Service Bus topic or queue. Delivery is at least once, so the same message can arrive twice.'),
          draft('The handler claims the message atomically in Redis; a second delivery finds the claim and does no work.'),
          d('The relay engine turns Service Bus events into correlated Camunda messages, from a declarative mapping instead of a hand-\u2060written handler.'),
          d('The shared worker library runs Camunda job workers inside Azure Functions.'),
          d('Each of 37 Camunda job workers checks whether its effect already exists before it writes a record, an upload or a notification.'),
          d('When a call fails, the handler abandons the message with backoff; only a message whose retries run out is dead-\u2060lettered.'),
          d('OpenTelemetry carries one trace across Service Bus, HTTP and SQL into Application Insights.'),
        ],
        spec: exactlyOnceFigure,
      },
      // The exactly-once records first, then the ones about the platform around them: the order of the two parts.
      decisions: [
        {
          id: 'ADR-04', title: 'Two guards for two hazards',
          context: draft('A redelivered message can repeat work, and a retried job can follow an attempt that already wrote its result.'),
          decision: d('An atomic Redis claim in front of Service Bus handlers, and replay-\u2060safe check-\u2060before-\u2060write patterns in 37 Camunda job workers.'),
          consequences: draft('Redelivery stops duplicating records, uploads and notifications. Redis sits on the message path, and each worker’s check depends on what it writes, so it is written per worker.'),
        },
        {
          id: 'ADR-05', title: 'Back off before dead-\u2060lettering',
          context: draft('A transient downstream failure shouldn’t end a message’s life.'),
          decision: d('Abandon with backoff, and dead-\u2060letter only after the retries run out; timeouts and retries are configured centrally in a shared NuGet library.'),
          consequences: draft('Transient failures get another try, and the dead-\u2060letter queue holds what needs a person. The cost is slower failure for a message that will never succeed.'),
        },
        {
          id: 'ADR-06', title: 'Mappings as data, not handlers',
          context: draft('About 60 handlers each turned one Service Bus event into one Camunda message, with the same parse, correlate and publish steps copied into each.'),
          decision: d('One relay engine driven by declarative mappings, with parity tests that guarantee identical payloads.'),
          consequences: draft('A new route is a mapping, not a class. The trade-\u2060off is one engine on every hop’s path, so a bug there is a bug everywhere; the parity tests are what make that acceptable.'),
        },
        {
          id: 'ADR-07', title: 'Split by domain, share the host',
          context: d('One serverless host held about 200 functions, mostly Camunda workers.'),
          decision: d('Five domain-\u2060aligned Function apps on a shared hosting library, each with its own multi-\u2060stage pipeline.'),
          consequences: draft('Each domain builds and deploys on its own, and the common hosting code lives in one library, so the split didn’t fork it. The cost: five apps and five pipelines to deploy and watch instead of one, and the shared library has to stay compatible with all of them.'),
        },
      ],
      result: [
        d('Duplicate records, uploads and notifications are prevented on redelivery.'),
      ],
      stack: ['C#', '.NET 8 and .NET 10', 'Azure Functions (isolated worker)', 'Azure Service Bus', 'Camunda 8 (Zeebe)', 'Azure Cache for Redis', 'EF Core', 'Azure SQL', 'OpenTelemetry', 'Application Insights', 'Azure DevOps YAML pipelines', 'NuGet', 'xUnit'],
    },
    {
      slug: 'migration', kicker: '02.3 · Case study', role: d('Designed the backfill; built the rollback'),
      problem: [
        draft('Moving data between stores is the part of a migration that is hardest to take back. A backfill that replays history may need to run more than once, and rolling a migration back means removing what it wrote from several stores without deleting through live data.'),
      ],
      // Each fact is said once: the two bullets carry the numbers; the caption, the steps, the records and the result
      // point back to them.
      built: [
        d('An Azure Durable Functions backfill that stages warehouse data in pages, processes it, and replays contract-\u2060identical domain events into Cosmos DB at a controlled rate, with a rollback ledger for safe re-\u2060runs.'),
        d('A safe, cross-\u2060database rollback for a large data migration. It spans 6 Azure SQL databases plus workflow-\u2060engine instances, Cosmos DB events and search indexes, and it uses dependency-\u2060ordered deletes in one transaction, 22 live-\u2060data conflict checks and manifest-\u2060based safety interlocks.'),
      ],
      figure: {
        caption: d('Two separate pieces of work: a backfill that writes forward into Cosmos DB, and a rollback that takes a migration back out of every store it spans, after checking the live data.'),
        flow: [
          d('The backfill, an Azure Durable Functions orchestration, stages warehouse data in pages and processes each page.'),
          d('It replays the domain events into Cosmos DB, with its ledger beside it, so a run can be repeated safely.'),
          d('Separately, the rollback checks its interlocks and the live data before it deletes anything.'),
          d('It deletes in dependency order, in one transaction, across the SQL databases, the workflow-\u2060engine instances, the Cosmos DB events and the search indexes.'),
        ],
        spec: migrationFigure,
      },
      decisions: [
        {
          id: 'ADR-08', title: 'Make the backfill safe to repeat',
          context: draft('A backfill that replays events may have to run again, into a store that other work also uses.'),
          decision: d('A rollback ledger alongside the replay, and contract-\u2060identical events replayed at a controlled rate.'),
          consequences: draft('A re-\u2060run doesn’t depend on remembering what the last run wrote, and the write load stays steady. The costs: one more store to keep correct, and a slower backfill.'),
        },
        {
          id: 'ADR-09', title: 'Look at live data before deleting',
          context: draft('Rolling back a migration means deleting rows, events and index entries that live work may have touched since.'),
          decision: d('Gate the rollback on 22 live-\u2060data conflict checks and manifest-\u2060based safety interlocks, and delete in dependency order, in one transaction.'),
          consequences: draft('More checks to maintain, in exchange for a rollback that looks at live data first.'),
        },
      ],
      result: [
        d('The rollback passed 58 of 58 test scenarios, and the backfill is safe to re-\u2060run.'),
      ],
      stack: ['.NET', 'Azure Durable Functions', 'Azure SQL', 'Azure Cosmos DB', 'search indexes'],
    },
  ],
  also: [
    { label: 'Python integrations', text: d('About 14 Python Azure Function apps form the platform’s API-\u2060led integration layer (platform scale, team-\u2060wide): system, process and experience APIs behind API Management, joined by Service Bus messaging and a shared canonical data model. I contributed to 8 of them, including clinical-\u2060document upload to the EHR across the system and process APIs.') },
    { label: 'EHR reconciliation', text: d('Built a production Azure Databricks job (PySpark and Spark SQL) that reconciles EHR document records against warehouse data, corrects them through the athenahealth API, and records every action in Delta Lake audit and error tables.') },
    { label: 'Domain events', text: d('Built an event-\u2060driven “patient updated” publisher on Azure Functions and Service Bus topics, with a standard event envelope and property-\u2060based subscription routing, and wrote its event contract into the organization’s OpenAPI event-\u2060schema catalog.') },
    { label: 'API client SDK', text: d('Top contributor to a typed .NET client SDK (NuGet) for calling downstream healthcare APIs through API Management, with Polly retries and cached tokens.') },
    { label: 'Search', text: d('Built an event-\u2060driven Azure AI Search indexing service on .NET Azure Functions and Service Bus that keeps a dozen-\u2060plus work-\u2060queue indexes current for the clinical UI, as CQRS-\u2060style search projections.') },
    { label: 'Integrity', text: d('Built a reusable .NET data-\u2060integrity library (streaming SHA-\u2060256 hashing, deterministic canonical JSON, constant-\u2060time verification) and integrated it where clinical documents and API payloads leave the platform.') },
    { label: 'Performance', text: d('Removed hot-\u2060path anti-\u2060patterns across the platform: connection pooling and token caching in the shared HTTP layer, cached Service Bus senders, and rewritten non-\u2060sargable EF Core queries.') },
    { label: 'Monitoring', text: d('Created a scheduled synthetic-\u2060monitoring suite: a timer-\u2060triggered Azure Function that runs about 10 end-\u2060to-\u2060end clinical workflows across services every day.') },
    { label: 'Runtime', text: d('Migrated an Azure Functions workload from the in-\u2060process model to the .NET 8 isolated worker.') },
    { label: 'App Service', text: d('Containerized and deployed a service to a network-\u2060isolated Azure App Service, and diagnosed a connectivity issue with in-\u2060container network probes.') },
    { label: 'Camunda workers', text: d('Implemented Camunda 8 job workers for escalation and event-\u2060publishing steps, including a reusable worker that about 70 BPMN tasks use to emit domain events to Service Bus.') },
    { label: 'Incident tooling', text: d('Wrote read-\u2060only incident tooling: a keyless (Entra ID) Service Bus dead-\u2060letter peeker and an always-\u2060rollback SQL runner, so live state can be inspected without any risk of changing it.') },
    { label: 'Pipelines', text: d('Set up multi-\u2060stage Azure DevOps YAML pipelines for Python Azure Functions, built on shared templates: build, dependency (SCA) scanning, branch-\u2060gated releases, and a dynamic (DAST) security scan driven by the API’s OpenAPI spec.') },
    { label: 'Passwordless access', text: d('Moved a document-\u2060processing service’s Azure Cosmos DB (MongoDB vCore) access to passwordless Entra ID managed identity.') },
    { label: 'AI tooling', text: d('Designed and built an agentic AI assistant (Python, FastAPI) on Azure AI Foundry that plans multi-\u2060step, read-\u2060only calls across about a dozen Model Context Protocol (MCP) tool servers behind API Management. Every request runs with the signed-\u2060in user’s own permissions, and every hop passes through fail-\u2060closed PII redaction.') },
  ],
  leftOut: d('The client, its internal systems, its other vendors, its volumes and its security setup stay out of these case studies on purpose. Numbers marked as platform scale are the whole team’s; every other number describes my own work, rounded.'),
  links: [
    { label: copy.hero.coverLines.caseStudy.text.replace('{name}', 'MouseBridge'), href: '/work/mousebridge/' },
    { label: social('github').label, href: social('github').href, dest: social('github').dest },
    { label: social('linkedin').label, href: social('linkedin').href, dest: social('linkedin').dest },
    { label: social('email').label, href: social('email').href, dest: social('email').dest },
    ...(resumeUrl ? [{ label: copy.common.resumePdf, href: resumeUrl, dest: copy.common.resumeDest }] : []),
  ],
} as const satisfies WorkPage;
