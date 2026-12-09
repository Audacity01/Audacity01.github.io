import { profile } from './profile.ts';
import { nav } from './site.ts';
export const STEPS = [75, 100, 112.5, 125] as const;
export const fittedLines = {
  'mast-1':     { text: 'VAIBHAV', wght: 800, steps: STEPS, chars: true },
  'mast-2':     { text: 'JOSHI',   wght: 800, steps: STEPS, chars: true },
  'flagship':   { text: 'MOUSEBRIDGE', wght: 800, steps: STEPS, chars: false },
  'email':      { text: profile.email, wght: 700, steps: STEPS, chars: false },
  '404':        { text: '404', wght: 800, steps: STEPS, chars: false, static: true },
  'logo':       { text: 'VAIBHAV JOSHI', wght: 700, steps: [100], chars: false },
  ...Object.fromEntries(nav.map((n) => [`h2-${n.id}`, { text: n.label, wght: 700, steps: [112.5], chars: false }])),
} as const;
