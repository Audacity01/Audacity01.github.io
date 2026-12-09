import { profile } from './profile.ts';
import type { NavItem, SocialLink } from './types.ts';
export const site = {
  url: 'https://audacity01.github.io',
  title: 'Vaibhav Joshi — Senior Software Engineer',
  /** At most 160 characters (search snippets): who, where, and the résumé's core stack and focus. */
  description: 'Vaibhav Joshi, senior software engineer in Gurugram, India. Backend services on .NET, Azure and SQL Server, Python data integrations and AI applications.',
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

export const nav = [
  // The About deck is the owner's statement (profile.ts), not a second sentence about him.
  { id: 'about',      index: '01', label: 'About',      folio: 'Profile',        deck: profile.statement },
  // True at every width: phones list the project names, wider screens their numbers.
  // Describes Fig. 02 (src/data/skills.ts and the projects' `uses`).
  { id: 'skills',     index: '02', label: 'Skills',     folio: 'Toolkit',        deck: { status: 'derived', text: 'Where each tool sits in a system, and which of my projects use it.' } },
  { id: 'projects',   index: '03', label: 'Projects',   folio: 'Selected work',  deck: { status: 'derived', text: '{count} projects, from a cross-\u2060platform input bridge to everyday automation scripts.' } },
  // In section order: the Now ledger (WORK, FOCUS; then BUILDING, PRACTICE on the side), then the record.
  { id: 'experience', index: '04', label: 'Experience', folio: 'Record',         deck: { status: 'derived', text: 'What I work on now and on the side, then my roles and education.' } },
  // Not rendered (Contact has no SectionShell deck): it mirrors profile.contactLine.
  { id: 'contact',    index: '05', label: 'Contact',    folio: 'Correspondence', deck: { status: 'draft', text: 'Write to me about a role, a project or a problem to solve.' } },
] as const satisfies readonly NavItem[];
