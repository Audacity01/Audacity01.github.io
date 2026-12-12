import type { Tool, Layer, LanguageId } from './types.ts';
export const languages = [
  { id: 'csharp', label: 'C#' }, { id: 'python', label: 'Python' }, { id: 'javascript', label: 'JavaScript' },
] as const satisfies readonly { id: LanguageId; label: string }[];

/** Where a tool sits in a system, top to bottom. 'services' and 'interface' are per language; the rest are shared.
 *  A trailing parenthetical renders on a line of its own under the label (SkillsMatrix .matrix__note). */
export const layers = [
  { id: 'services',  label: 'Services & runtime' },
  { id: 'compute',   label: 'Azure compute' },
  { id: 'messaging', label: 'Messaging & workflow' },
  { id: 'data',      label: 'Data' },
  { id: 'platform',  label: 'Platform & delivery' },
  { id: 'ai',        label: 'AI' },
  { id: 'interface', label: 'Interface (side projects)' },
] as const satisfies readonly { id: Layer; label: string }[];

/*
 * Sources: the résumé (employment and skills), the GitHub profile (side projects) and the owner's cleared work facts
 * (kept outside this repository), reviewed 2026-12-10. Statuses are never levels: 'daily' is what the current client
 * work uses every day, and it comes first, in the order of the About spec sheet's Daily stack row
 * (derive.dailyTools() keeps array order); everything else the owner has worked with is 'used'. Within a layer,
 * array order is the order of the matrix cell. A layer is either all 'shared' or all per-language. `short` is the
 * hero meta strip's label (profile.stripStack).
 * A language that is not used every day shows only while a published case study or project uses it or one of its
 * tools (derive.shownLanguages()): JavaScript and React return only with a home project that uses them (the Indian
 * Banquet Tracker is on /code/, projects.ts codeProjects, which creates no Skills ref).
 */
export const tools = [
  // ---- Daily ----
  { id: 'csharp',          label: 'C#',                     language: 'csharp',     status: 'daily' },
  { id: 'dotnet',          label: '.NET',          short: '.NET 8',      layer: 'services',  language: 'csharp', status: 'daily' },
  { id: 'aspnetcore',      label: 'ASP.NET Core',           layer: 'services',  language: 'csharp', status: 'daily' },
  { id: 'app-service',     label: 'Azure App Service', short: 'App Service', layer: 'compute', language: 'shared', status: 'daily' },
  // Function apps in .NET and in Python, so a shared tool.
  { id: 'azure-functions', label: 'Azure Functions',   short: 'Functions',   layer: 'compute', language: 'shared', status: 'daily' },
  { id: 'service-bus',     label: 'Azure Service Bus', short: 'Service Bus', layer: 'messaging', language: 'shared', status: 'daily' },
  { id: 'sqlserver',       label: 'Azure SQL / SQL Server', short: 'Azure SQL', layer: 'data', language: 'shared', status: 'daily' },
  // Camunda 8 job workers in .NET (the workflow engine is Zeebe).
  { id: 'camunda',         label: 'Camunda 8 (Zeebe)', short: 'Camunda 8',   layer: 'messaging', language: 'shared', status: 'daily' },
  { id: 'python',          label: 'Python',                 language: 'python',     status: 'daily' },
  // ---- Used ----
  { id: 'efcore',          label: 'EF Core',                layer: 'services',  language: 'csharp', status: 'used' },
  { id: 'xunit',           label: 'xUnit',                  layer: 'services',  language: 'csharp', status: 'used' },
  { id: 'fastapi',         label: 'FastAPI',                layer: 'services',  language: 'python', status: 'used' },
  { id: 'pydantic',        label: 'Pydantic',               layer: 'services',  language: 'python', status: 'used' },
  { id: 'pyspark',         label: 'PySpark',                layer: 'services',  language: 'python', status: 'used' },
  { id: 'javascript',      label: 'JavaScript',             language: 'javascript', status: 'used' },
  { id: 'durable-functions', label: 'Durable Functions',    layer: 'compute',   language: 'shared', status: 'used' },
  { id: 'apim',            label: 'API Management',         layer: 'compute',   language: 'shared', status: 'used' },
  // Worked with in the job workers; the process models themselves are not claimed.
  { id: 'bpmn',            label: 'BPMN and DMN',           layer: 'messaging', language: 'shared', status: 'used' },
  { id: 'cosmosdb',        label: 'Azure Cosmos DB',        layer: 'data',      language: 'shared', status: 'used' },
  { id: 'ai-search',       label: 'Azure AI Search',        layer: 'data',      language: 'shared', status: 'used' },
  { id: 'redis',           label: 'Azure Cache for Redis',  layer: 'data',      language: 'shared', status: 'used' },
  { id: 'databricks',      label: 'Azure Databricks and Delta Lake', layer: 'data', language: 'shared', status: 'used' },
  { id: 'mongodb',         label: 'MongoDB',                layer: 'data',      language: 'shared', status: 'used' },
  { id: 'app-insights',    label: 'Application Insights and KQL', layer: 'platform', language: 'shared', status: 'used' },
  { id: 'opentelemetry',   label: 'OpenTelemetry',          layer: 'platform',  language: 'shared', status: 'used' },
  { id: 'app-config',      label: 'App Configuration and feature flags', layer: 'platform', language: 'shared', status: 'used' },
  { id: 'entra-id',        label: 'Entra ID and managed identity', layer: 'platform', language: 'shared', status: 'used' },
  { id: 'key-vault',       label: 'Key Vault',              layer: 'platform',  language: 'shared', status: 'used' },
  { id: 'azure-devops',    label: 'Azure DevOps Pipelines', layer: 'platform',  language: 'shared', status: 'used' },
  { id: 'docker',          label: 'Docker',                 layer: 'platform',  language: 'shared', status: 'used' },
  { id: 'ai-foundry',      label: 'Azure AI Foundry',       layer: 'ai',        language: 'shared', status: 'used' },
  { id: 'mcp',             label: 'MCP',                    layer: 'ai',        language: 'shared', status: 'used', jsonLdLabel: 'Model Context Protocol (MCP)' },
  { id: 'llms',            label: 'LLM agents and evaluation', layer: 'ai',     language: 'shared', status: 'used' },
  { id: 'avalonia',        label: 'Avalonia',               layer: 'interface', language: 'csharp',     status: 'used' },
  { id: 'react',           label: 'React',                  layer: 'interface', language: 'javascript', status: 'used' },
] as const satisfies readonly Tool[];
