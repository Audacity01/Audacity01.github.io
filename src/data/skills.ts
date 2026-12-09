import type { Tool, Layer, LanguageId } from './types.ts';
export const languages = [
  { id: 'csharp', label: 'C#' }, { id: 'python', label: 'Python' }, { id: 'javascript', label: 'JavaScript' },
] as const satisfies readonly { id: LanguageId; label: string }[];

export const layers = [
  { id: 'interface', label: 'Interface' },
  { id: 'services',  label: 'Services & APIs' },
  { id: 'runtime',   label: 'Runtime & tooling' },
  { id: 'data',      label: 'Data' },
  { id: 'delivery',  label: 'Cloud & delivery' },
  // The résumé's current focus: AI-driven applications at work, so these are used, not 'exploring'.
  { id: 'ai',        label: 'AI (current focus)' },
] as const satisfies readonly { id: Layer; label: string }[];

/*
 * Sources: the résumé (employment and skills) and the GitHub profile (side projects). Statuses are never levels:
 * 'daily' is the core stack of the current job and the lead sentence ("C#, .NET, Python, Azure and SQL Server"),
 * in that order (derive.dailyTools() keeps array order); everything else the owner has worked with is 'used'.
 * Within a layer, array order is the order of the matrix cell. A layer is either all 'shared' or all per-language.
 */
export const tools = [
  { id: 'csharp',     label: 'C#',          language: 'csharp',     status: 'daily' },
  { id: 'dotnet',     label: '.NET',        layer: 'runtime',   language: 'csharp',     status: 'daily' },
  { id: 'python',     label: 'Python',      language: 'python',     status: 'daily' },
  { id: 'azure',      label: 'Azure',       layer: 'delivery',  language: 'shared',     status: 'daily' },
  { id: 'sqlserver',  label: 'SQL Server',  layer: 'data',      language: 'shared',     status: 'daily' },
  { id: 'javascript', label: 'JavaScript',  language: 'javascript', status: 'used' },
  { id: 'avalonia',   label: 'Avalonia',    layer: 'interface', language: 'csharp',     status: 'used' },
  { id: 'react',      label: 'React',       layer: 'interface', language: 'javascript', status: 'used' },
  { id: 'aspnetcore', label: 'ASP.NET Core',layer: 'services',  language: 'csharp',     status: 'used' },
  // Workflows designed in Camunda BPM, run by .NET workers (résumé, Codebia).
  { id: 'camunda',    label: 'Camunda BPM', layer: 'services',  language: 'csharp',     status: 'used' },
  { id: 'fastapi',    label: 'FastAPI',     layer: 'services',  language: 'python',     status: 'used' },
  { id: 'efcore',     label: 'EF Core',     layer: 'runtime',   language: 'csharp',     status: 'used' },
  { id: 'scripting',  label: 'Automation & scripting', layer: 'runtime', language: 'python', status: 'used' },
  { id: 'nodejs',     label: 'Node.js',     layer: 'runtime',   language: 'javascript', status: 'used' },
  // Cosmos DB: the store he migrated a system's data from, to SQL Server (résumé, Codebia).
  { id: 'cosmosdb',   label: 'Azure Cosmos DB',  layer: 'data', language: 'shared', status: 'used' },
  { id: 'ai-search',  label: 'Azure AI Search',  layer: 'data', language: 'shared', status: 'used' },
  { id: 'databricks', label: 'Azure Databricks', layer: 'data', language: 'shared', status: 'used' },
  { id: 'mongodb',    label: 'MongoDB',     layer: 'data',      language: 'shared',     status: 'used' },
  // Azure Functions: Function Apps in .NET and in Python (both at Codebia), so a shared tool.
  { id: 'azure-functions', label: 'Azure Functions',   layer: 'delivery', language: 'shared', status: 'used' },
  { id: 'app-service',     label: 'Azure App Service', layer: 'delivery', language: 'shared', status: 'used' },
  { id: 'cicd',       label: 'CI/CD',       layer: 'delivery',  language: 'shared',     status: 'used' },
  { id: 'docker',     label: 'Docker',      layer: 'delivery',  language: 'shared',     status: 'used' },
  { id: 'github-actions', label: 'GitHub Actions', layer: 'delivery', language: 'shared', status: 'used' },
  { id: 'git',        label: 'Git',         layer: 'delivery',  language: 'shared',     status: 'used' },
  { id: 'ai-foundry', label: 'Azure AI Foundry', layer: 'ai',   language: 'shared',     status: 'used' },
  { id: 'mcp',        label: 'MCP servers', layer: 'ai',        language: 'shared',     status: 'used' },
  { id: 'llms',       label: 'LLMs',        layer: 'ai',        language: 'shared',     status: 'used' },
] as const satisfies readonly Tool[];
