import type { SignalPathSpec, WorkCase } from './types.ts';
/*
 * Case studies from the owner's client work: the Case studies block in §02 Experience, and /work/platform/
 * (src/data/work-page.ts). Source: the owner's cleared work facts (kept outside this repository), reviewed
 * 2026-12-10. Never add the client's name, internal names, volumes, tuning values or month-level dates.
 * A case with `hold` renders nowhere (rows, cover lines, Skills refs, Trace, the page); check-content lists it.
 * Array order is display order; `index` is the case's number in §02.
 */
export const workCases = [
  {
    slug: 'care-plan', index: '02.1', name: 'Care-\u2060plan service', short: 'Care plans',
    title: { status: 'derived', text: 'A care-\u2060plan service built for concurrent edits' },
    cover: { status: 'derived', text: 'Care-\u2060plan service: concurrent edits caught, not overwritten' },
    summary: { status: 'derived', text: 'Primary engineer for more than two years on a production care-\u2060plan service: an ASP.NET Core API and an Azure Functions worker app. Optimistic concurrency catches concurrent clinician edits instead of silently overwriting them, and the Skedulo visit-\u2060booking integration checks for existing bookings first, so it doesn’t create duplicates.' },
    chips: ['ASP.NET Core', 'Azure Functions', 'Service Bus', 'Azure SQL', 'EF Core'],
    uses: ['csharp', 'dotnet', 'aspnetcore', 'efcore', 'azure-functions', 'service-bus', 'sqlserver', 'app-config', 'app-insights', 'entra-id'],
  },
  {
    slug: 'exactly-once', index: '02.2', name: 'Exactly-\u2060once effects', short: 'Exactly-\u2060once',
    title: { status: 'derived', text: 'Exactly-\u2060once effects on at-\u2060least-\u2060once delivery' },
    cover: { status: 'derived', text: 'Exactly-\u2060once effects on at-\u2060least-\u2060once delivery' },
    summary: { status: 'derived', text: 'A Redis claim guard on Service Bus handlers and replay-\u2060safe writes in 37 Camunda 8 job workers stop redelivery from duplicating records, uploads and notifications. Around it, one declarative relay engine replaced about 60 handlers, and a host of about 200 functions became five Function apps.' },
    chips: ['Service Bus', 'Camunda 8', 'Azure Functions', 'Redis', 'OpenTelemetry'],
    uses: ['csharp', 'dotnet', 'azure-functions', 'service-bus', 'camunda', 'bpmn', 'redis', 'efcore', 'sqlserver', 'opentelemetry', 'app-insights', 'azure-devops', 'xunit'],
  },
  {
    slug: 'migration', index: '02.3', name: 'Migration rollback', short: 'Rollback',
    title: { status: 'derived', text: 'Data migration with a way back' },
    cover: { status: 'derived', text: 'Data migration with a way back' },
    summary: { status: 'derived', text: 'An Azure Durable Functions backfill that replays contract-\u2060identical domain events into Cosmos DB at a controlled rate, with a rollback ledger for safe re-\u2060runs; and a cross-\u2060database rollback across 6 Azure SQL databases, workflow-\u2060engine instances, Cosmos DB events and search indexes that passed 58 of 58 test scenarios.' },
    chips: ['Durable Functions', 'Azure SQL', 'Cosmos DB'],
    // The rollback's "search indexes" are not mapped to a search service: the facts don't name one.
    uses: ['csharp', 'dotnet', 'durable-functions', 'azure-functions', 'sqlserver', 'cosmosdb'],
  },
] as const satisfies readonly WorkCase[];

/**
 * Fig. 02 (the Case studies block) and Fig. W-0 (/work/platform/): the platform's shape, a logical shape in reading
 * order, not a map. Only components and relationships the facts state; nothing in front of API Management. Node 2,
 * Service Bus, is the accent. The caption's FIG. label comes from the component (copy.experience.work.pathFig).
 */
export const signalPath = {
  nodes: [
    'API Management',
    'App Service · ASP.NET Core APIs',
    'Service Bus · topics and queues',
    'Azure Functions · Camunda job workers',
    'Azure SQL · Cosmos DB · AI Search · Redis',
  ],
  accent: 2,
  caption: { status: 'derived', text: 'The platform’s shape, in reading order: a logical shape, not a map. Service Bus, the signal box, carries the messages between the APIs and the workers. Platform scale, team-\u2060wide: about 20 .NET 8 repositories; about 40 BPMN processes and 40 DMN tables run by 250+ job workers; about 14 Python Function apps.' },
} as const satisfies SignalPathSpec;
