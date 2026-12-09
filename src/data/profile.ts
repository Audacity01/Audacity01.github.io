import type { Profile } from './types.ts';
/*
 * Sources: the owner's résumé (role, location, e-mail, employment, education, skills) and his public GitHub profile
 * (side projects, desktop apps, practice). City only: no street address or phone number is ever published.
 */
export const profile = {
  name: 'Vaibhav Joshi',
  shortName: 'Vaibhav',
  handle: 'Audacity01',
  role: 'Senior Software Engineer',
  tagline: 'Backend and AI on .NET and Azure',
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
  /** The core-stack sentence lives here (the hero) and nowhere else: About and Now each add something new. */
  lead: { status: 'derived', text: 'I build backend services, serverless workflows and data integrations with C#, .NET, Python, Azure and SQL Server, and I tune the databases behind them.' },
  /** The About deck: site.ts's nav[about].deck is this object, so the headline is written once. From the résumé's
   *  "translating business requirements into scalable technical solutions" and its focus on production reliability. */
  statement: { status: 'derived', text: 'I turn complex business workflows into reliable backend systems.' },
  /** How I work (the résumé's profile), then what I build outside work (the GitHub profile and src/data/projects.ts).
   *  The employers, the record and the current focus are §04's (the Now ledger and the timeline): not here. */
  aboutParagraphs: [
    { status: 'derived', text: 'I start by understanding the business workflow, then turn it into services and data pipelines built for performance and maintainability. I stay with them in production too, debugging issues fast and stabilizing each release.' },
    { status: 'derived', text: 'Outside work I build my own software, mostly in C# and .NET: cross-\u2060platform desktop apps with Avalonia, command-\u2060line tools and a utility library. In Python I write scripts for automation and everyday tasks.' },
  ],
  /** Recruiter-facing rows of the About spec sheet, after Headline (role, above), Based in and Daily stack. */
  specFacts: [
    { label: 'Azure', status: 'derived', text: 'Functions · App Service · AI Search · Databricks · AI Foundry' },
    { label: 'Integrations', status: 'verbatim', text: 'Athena · Skedulo · RingCentral · TripMaster' },
    { label: 'Recognition', status: 'derived', text: 'Best Performer and MVP at Codebia' },
  ],
  contactHeadline: { status: 'draft', text: 'Have something worth building?' },
  contactLine: { status: 'draft', text: 'Write to me about a role, a project or a problem to solve.' },
  /** The résumé's "Currently focused on AI-driven application development", for the hero meta strip. */
  focus: { status: 'derived', text: 'AI applications' },
  photo: undefined,
  resumeUrl: undefined,
  availability: null,
} as const satisfies Profile;
