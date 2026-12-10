import type { Profile } from './types.ts';
/*
 * Sources: the owner's résumé (role, location, e-mail, employment, education, skills), his public GitHub profile
 * (side projects, desktop apps) and, for the client work, the owner's cleared work facts (kept outside this
 * repository), reviewed 2026-12-10. City only: no street address or phone number is ever published. The client is
 * only ever "a US-based healthcare client": never its name, its internal systems or its volumes.
 */
export const profile = {
  name: 'Vaibhav Joshi',
  shortName: 'Vaibhav',
  handle: 'Audacity01',
  role: 'Senior Software Engineer',
  /** The hero's second line: the first thing said about the work, after the title. */
  tagline: 'Event-\u2060driven .NET 8 on Azure',
  location: 'Gurugram, India',
  locality: 'Gurugram',
  timeZone: 'Asia/Kolkata',
  tzLabel: 'IST (UTC+05:30)',
  tzAbbr: 'IST',
  email: 'vaibhav.joshi224152@gmail.com',
  about: [
    // Résumé, profile and current focus (verbatim). As in all visible copy, a compound's hyphen is followed by a word
    // joiner (\u2060, invisible), so it never breaks across lines (check-content).
    'Backend-\u2060focused Software Engineer experienced in developing enterprise applications and scalable backend systems using .NET, Azure, SQL, and Python.',
    'Skilled in designing reliable services, optimizing databases, building cloud-\u2060based serverless solutions, and integrating third-\u2060party platforms.',
    'Experienced across the full software development lifecycle, with a strong focus on performance, maintainability, and production reliability.',
    'Strong ability to analyze and understand complex business workflows, translating business requirements into scalable technical solutions.',
    'Known for rapid debugging, production issue resolution, and reliable support during releases and post-\u2060release stabilization.',
    'Currently focused on AI-\u2060driven application development, leveraging: Azure AI Foundry; Model Context Protocol (MCP) servers; Multiple Large Language Models (LLMs).',
    // GitHub profile's About Me ("Working with…", "Building…", "Practicing…"), in the third person. Its "Currently
    // exploring AI/ML and DevOps" and "Based in India" are superseded by the résumé: AI is his current work, CI/CD
    // pipelines and DevOps automation are experience (Fincart), and the place is Gurugram.
    'Works with C#, .NET, ASP.NET Core and SQL Server daily',
    'Builds cross-\u2060platform desktop apps with .NET and Avalonia',
    'Builds side projects in Python for automation and scripting',
    'Practices DSA in both C# and Python',
  ],
  /** The service list lives here (the hero) and nowhere else: it names every profile.stripStack tool, and no About
   *  paragraph, deck or Now row repeats it (tests/derive.test.ts). "Microservices" is the client work's own word. */
  lead: { status: 'derived', text: 'I build and run event-\u2060driven C# and .NET 8 microservices on Azure for a US-\u2060based healthcare client: App Service APIs, Azure Functions, Service Bus, Azure SQL and Camunda 8 job workers.' },
  /** The About deck: site.ts's nav[about].deck is this object, so the headline is written once. A design goal (pattern
   *  level), not an unconditional guarantee. */
  statement: { status: 'derived', text: 'I design event-\u2060driven backends on Azure to stay correct when a message arrives twice.' },
  /** Where I work and what I own, then how the work goes. Hidden in print: the record says the same things. The side
   *  projects are §04's deck; the employers' details and the current focus are §02's (the Now ledger and the record). */
  aboutParagraphs: [
    { status: 'derived', text: 'Since April 2024 I have worked at Codebia on an event-\u2060driven care-\u2060coordination platform on Azure for a US-\u2060based healthcare client. I have been the primary engineer on its production care-\u2060plan service for more than two years, and I own reliability for its workflow-\u2060heavy serverless parts.' },
    { status: 'derived', text: 'Most of that work is making distributed parts agree: handlers that are safe to run twice on at-\u2060least-\u2060once delivery, retries with backoff before anything dead-\u2060letters, and distributed tracing that follows a request across Service Bus, HTTP and SQL. C# and .NET 8 come first for me, Python second; I also build Python integrations with an EHR and a field-\u2060scheduling platform.' },
  ],
  /** Recruiter-facing rows of the About spec sheet, after Headline (role, above), Based in and Daily stack. The
   *  recognition is said once, in the record's Codebia highlights (the résumé's own words). */
  specFacts: [
    { label: 'Azure platform', status: 'derived', text: 'Durable Functions · Cosmos DB · AI Search · API Management · App Configuration · Key Vault · Entra ID · Application Insights · Azure DevOps' },
    { label: 'Workflow', status: 'derived', text: 'BPMN 2.0 · DMN · message correlation · incident management in Operate · job workers in Azure Functions' },
    { label: 'Reliability', status: 'derived', text: 'Idempotency · retries, backoff and dead-\u2060lettering · distributed tracing (OpenTelemetry) · incident response and root-\u2060cause analysis' },
    { label: 'Healthcare', status: 'derived', text: 'athenahealth EHR · Skedulo scheduling · clinical documents · PHI-\u2060safe logging · HIPAA-\u2060aware engineering' },
  ],
  contactHeadline: { status: 'draft', text: 'Hiring for backend or Azure work?' },
  contactLine: { status: 'draft', text: 'Write to me about a backend role, or a system on Azure that has to stay reliable.' },
  /** The hero meta strip's status cell: "Focused on serverless reliability" (CSS uppercases it). */
  focus: { status: 'derived', text: 'serverless reliability' },
  /** The meta strip's stack: .NET 8 · App Service · Functions · Service Bus · Camunda 8 (each tool's `short`). */
  stripStack: ['dotnet', 'app-service', 'azure-functions', 'service-bus', 'camunda'],
  /** Person JSON-LD only (seo.ts appends these concepts to the tool labels); never rendered. */
  knowsAbout: [
    'Event-driven architecture', 'Microservices', 'Idempotency and at-least-once delivery', 'Retry, backoff and dead-letter design',
    'Distributed tracing', 'Workflow orchestration', 'Optimistic concurrency', 'CQRS read models',
    'Feature flags and progressive rollout', 'Passwordless authentication with managed identity',
    'API-led connectivity and canonical data models', 'Data migration and rollback', 'Incident response and root-cause analysis',
    'Healthcare integration (EHR, scheduling, clinical documents)', 'HIPAA-aware engineering',
  ],
  photo: undefined,
  resumeUrl: undefined,
  availability: null,
} as const satisfies Profile;
