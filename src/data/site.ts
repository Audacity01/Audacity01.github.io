import { profile } from './profile.ts';
import type { NavItem, SocialLink } from './types.ts';
export const site = {
  url: 'https://audacity01.github.io',
  /** At most 60 characters (search titles): who, the headline, and the core stack. */
  title: 'Vaibhav Joshi — Senior Software Engineer, C#, .NET and Azure',
  /** At most 160 characters (search snippets): who, where, and the event-driven Azure stack the hero leads with. */
  description: 'Vaibhav Joshi, senior software engineer in Gurugram, India. Event-driven C# and .NET 8 on Azure: App Service, Functions, Service Bus, Azure SQL, Camunda 8.',
  lang: 'en', locale: 'en_IN',
  ogImage: '/og.png',
  ogImageAlt: 'Vaibhav Joshi, Senior Software Engineer: portfolio at audacity01.github.io',
  themeColor: { ink: '#0A0A0B', paper: '#F2F0EA' },
} as const;

export const socials = [
  { id: 'github',   label: 'GitHub',   handle: '@Audacity01', href: 'https://github.com/Audacity01', dest: '(GitHub)' },
  { id: 'linkedin', label: 'LinkedIn', handle: 'vaibhav-joshi-363881241', href: 'https://linkedin.com/in/vaibhav-joshi-363881241', dest: '(LinkedIn)' },
  { id: 'email',    label: 'Email',    handle: profile.email, href: `mailto:${profile.email}`, dest: '(opens your email app)' },
] as const satisfies readonly SocialLink[];

/**
 * The sections, in page order (index.astro renders them in this order; the folios, figure numbers and project
 * indexes follow it). Experience comes second: employer, dates and the work itself are one scroll after About.
 */
export const nav = [
  // The About deck is the owner's statement (profile.ts), not a second sentence about him.
  { id: 'about',      index: '01', label: 'About',      folio: 'Profile',        deck: profile.statement },
  // In section order: the Now ledger (WORK, FOCUS, BUILDING), the record, then the Case studies block (#work).
  { id: 'experience', index: '02', label: 'Experience', folio: 'Record',         deck: { status: 'derived', text: 'What I work on now, my roles and education, and case studies from my client work.' } },
  // Describes Fig. 03 (src/data/skills.ts and the `uses` of the case studies and projects). True at every width:
  // phones list their names, wider screens their numbers.
  { id: 'skills',     index: '03', label: 'Skills',     folio: 'Toolkit',        deck: { status: 'derived', text: 'Where each tool sits in a system, and which case studies and side projects use it.' } },
  { id: 'projects',   index: '04', label: 'Projects',   folio: 'Side projects',  deck: { status: 'derived', text: '{count} side projects of my own, from a cross-\u2060platform input bridge to .NET command-\u2060line tools.' } },
  // Not rendered (Contact has no SectionShell deck): it mirrors profile.contactLine.
  { id: 'contact',    index: '05', label: 'Contact',    folio: 'Correspondence', deck: { status: 'draft', text: 'Write to me about a backend role, or a system on Azure that has to stay reliable.' } },
] as const satisfies readonly NavItem[];
