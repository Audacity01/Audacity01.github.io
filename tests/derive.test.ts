/**
 * Unit tests for src/lib/derive.ts (docs/DESIGN_SPEC.md §4.5). Run with `npm test` (node --test, native type stripping).
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { copy } from '../src/data/copy.ts';
import { displays } from '../src/data/displays.ts';
import { caseStudies } from '../src/data/case-studies/index.ts';
import { now, timeline } from '../src/data/experience.ts';
import { profile } from '../src/data/profile.ts';
import { projects } from '../src/data/projects.ts';
import { nav } from '../src/data/site.ts';
import { tools } from '../src/data/skills.ts';
import {
  coverLines, dailyTools, deckText, duration, exploringTools, externalSuffix, fill, itemParts, latestRelease, linkSuffix,
  listItems, matrix, numberWord, period, periodParts, projectFacts, specSheet, spokenDuration, traceSummary, traceTargets,
  visibleTimeline,
} from '../src/lib/derive.ts';
import type { NowRow, Project, TimelineEntry } from '../src/data/types.ts';

const project = (slug: string): Project => {
  const found = projects.find((p) => p.slug === slug);
  assert.ok(found, `fixture project "${slug}" exists`);
  return found;
};

describe('period()', () => {
  test('formats a closed range with dots', () => {
    assert.equal(period({ start: '2022-01', end: '2024-05' }), '2022.01 — 2024.05');
  });
  test('formats an open range with NOW', () => {
    assert.equal(period({ start: '2024-06', end: 'present' }), '2024.06 — NOW');
  });
  test('returns TBA for placeholder or malformed dates', () => {
    assert.equal(period({ start: 'YYYY-MM', end: 'present' }), copy.common.tba);
    assert.equal(period({ start: '2024-06', end: 'YYYY-MM' }), 'TBA');
    assert.equal(period({ start: '2024-13', end: 'present' }), 'TBA');
    assert.equal(period({ start: '2024-6', end: '2024-07' }), 'TBA');
  });
});

describe('duration()', () => {
  test('counts months inclusively', () => {
    assert.equal(duration({ start: '2024-06', end: '2025-11' }, '2026-12-08'), '1y 6m');
    assert.equal(duration({ start: '2024-01', end: '2024-12' }, '2026-12-08'), '1y');
    assert.equal(duration({ start: '2024-03', end: '2024-03' }, '2026-12-08'), '1m');
  });
  test('rolls over the year boundary', () => {
    assert.equal(duration({ start: '2023-11', end: '2024-02' }, '2026-12-08'), '4m');
    assert.equal(duration({ start: '2022-12', end: '2024-01' }, '2026-12-08'), '1y 2m');
  });
  test('counts present to the build month (string or Date)', () => {
    assert.equal(duration({ start: '2024-06', end: 'present' }, '2025-11-30'), '1y 6m');
    assert.equal(duration({ start: '2024-06', end: 'present' }, new Date(Date.UTC(2025, 10, 15))), '1y 6m');
  });
  test("returns '' for placeholders, malformed or reversed dates (never NaN)", () => {
    assert.equal(duration({ start: 'YYYY-MM', end: 'present' }, '2026-12-08'), '');
    assert.equal(duration({ start: 'YYYY-MM', end: 'YYYY-MM' }, '2026-12-08'), '');
    assert.equal(duration({ start: '2024-06', end: 'YYYY-MM' }, '2026-12-08'), '');
    assert.equal(duration({ start: '2025-01', end: '2024-01' }, '2026-12-08'), '');
    for (const e of timeline) assert.doesNotMatch(`${period(e)} ${duration(e, '2026-12-08')}`, /NaN/);
  });
});

describe('periodParts()', () => {
  test('a closed range: each month with its <time datetime> and its spoken form', () => {
    assert.deepEqual(periodParts({ start: '2023-02', end: '2023-11' }), {
      start: { text: '2023.02', datetime: '2023-02', spoken: 'February 2023' },
      end: { text: '2023.11', datetime: '2023-11', spoken: 'November 2023' },
    });
  });
  test('an open range ends on NOW, with no datetime, spoken as present', () => {
    assert.deepEqual(periodParts({ start: '2024-04', end: 'present' })?.end, { text: 'NOW', spoken: 'present' });
  });
  test('null where period() says TBA, and period() is its visible text', () => {
    assert.equal(periodParts({ start: 'YYYY-MM', end: 'present' }), null);
    assert.equal(periodParts({ start: '2024-06', end: '2024-13' }), null);
    for (const e of timeline) {
      const parts = periodParts(e);
      assert.ok(parts, e.id);
      assert.equal(period(e), `${parts.start.text} — ${parts.end.text}`);
    }
  });
});

describe('spokenDuration()', () => {
  test('duration() in words, singular and plural', () => {
    assert.equal(spokenDuration({ start: '2024-04', end: 'present' }, '2026-12-10'), '2 years 9 months');
    assert.equal(spokenDuration({ start: '2023-02', end: '2023-11' }, '2026-12-10'), '10 months');
    assert.equal(spokenDuration({ start: '2024-01', end: '2024-12' }, '2026-12-10'), '1 year');
    assert.equal(spokenDuration({ start: '2022-12', end: '2024-01' }, '2026-12-10'), '1 year 2 months');
    assert.equal(spokenDuration({ start: '2024-03', end: '2024-03' }, '2026-12-10'), '1 month');
  });
  test("'' wherever duration() is ''", () => {
    assert.equal(spokenDuration({ start: 'YYYY-MM', end: 'present' }, '2026-12-10'), '');
    assert.equal(spokenDuration({ start: '2025-01', end: '2024-01' }, '2026-12-10'), '');
  });
});

describe('numberWord()', () => {
  test('spells 1–12 capitalised', () => {
    assert.equal(numberWord(1), 'One');
    assert.equal(numberWord(7), 'Seven');
    assert.equal(numberWord(12), 'Twelve');
  });
  test('uses digits outside 1–12', () => {
    assert.equal(numberWord(13), '13');
    assert.equal(numberWord(0), '0');
  });
});

describe('deckText()', () => {
  test('resolves {count} to the number of projects in words', () => {
    const deck = nav.find((n) => n.id === 'projects')!.deck.text;
    assert.equal(projects.length, 7);
    assert.equal(deckText(deck), 'Seven projects, from a cross-\u2060platform input bridge to everyday automation scripts.');
  });
  test('leaves decks without tokens unchanged', () => {
    const deck = nav.find((n) => n.id === 'about')!.deck.text;
    assert.equal(deckText(deck), deck);
  });
});

describe('fill()', () => {
  test('replaces every token', () => {
    assert.equal(fill(copy.skills.refName, { name: 'MouseBridge', index: '03.1' }), 'MouseBridge, project 03.1');
  });
  test('throws on a missing value', () => {
    assert.throws(() => fill(copy.skills.refName, { name: 'MouseBridge' }), /\{index\}/);
  });
});

describe('traceSummary() and traceTargets()', () => {
  test('lists layered tools with their layer and language', () => {
    assert.equal(
      traceSummary(project('indian-banquet-tracker')),
      'Indian Banquet Tracker uses React (Interface, JavaScript), FastAPI (Services & APIs, Python) and SQL Server (Data).',
    );
  });
  test('falls back to languages for a languages-only project', () => {
    assert.equal(traceSummary(project('leetcode-csharp-python')), 'LeetCode Solutions is written in C# and Python.');
  });
  test('targets layered tool cells and language headers', () => {
    assert.deepEqual(traceTargets(project('indian-banquet-tracker')), {
      tools: ['react', 'fastapi', 'sqlserver'],
      languages: ['javascript', 'python'],
    });
    assert.deepEqual(traceTargets(project('leetcode-csharp-python')), { tools: [], languages: ['csharp', 'python'] });
  });
  test('never returns an empty list for any project', () => {
    for (const p of projects) assert.match(traceSummary(p), /^.+ (uses|is written in) .+\.$/);
  });
});

describe('visibleTimeline()', () => {
  test('hides placeholders unless asked', () => {
    assert.deepEqual(visibleTimeline({ showPlaceholders: false }), timeline.filter((e) => !('placeholder' in e && e.placeholder)));
    assert.equal(visibleTimeline({ showPlaceholders: true }).length, timeline.length);
  });
  test('the record ships the résumé: two jobs and the degree, none a placeholder', () => {
    const real = visibleTimeline({ showPlaceholders: false });
    assert.deepEqual(real.map((e) => [e.id, e.kind]), [['codebia', 'work'], ['fincart', 'work'], ['bias', 'education']]);
    assert.equal(real.length, timeline.length);
  });
  test('periods and durations of the real entries', () => {
    const at = (id: string) => timeline.find((e) => e.id === id)!;
    assert.equal(period(at('codebia')), '2024.04 — NOW');
    assert.equal(duration(at('codebia'), '2026-12-08'), '2y 9m');
    assert.equal(period(at('fincart')), '2023.02 — 2023.11');
    assert.equal(duration(at('fincart'), '2026-12-08'), '10m');
    assert.equal(duration(at('bias'), '2026-12-08'), '3y 11m');
  });
});

describe('the record (src/data/experience.ts)', () => {
  const entries: readonly TimelineEntry[] = timeline;
  const toolIds = new Set<string>(tools.map((t) => t.id));
  test('highlights are curated sentences: four to six per job, each ending with a full stop', () => {
    for (const e of entries.filter((x) => x.kind === 'work')) {
      const items = e.highlights ?? [];
      assert.ok(items.length >= 4 && items.length <= 6, `${e.id}: ${items.length} highlights`);
      for (const item of items) assert.match(item, /\.$/, item);
    }
  });
  test('every tool is a known skills.ts id', () => {
    for (const e of entries) for (const id of e.tools ?? []) assert.ok(toolIds.has(id), `${e.id}: ${id}`);
  });
  test('no number wraps away from its unit, and nothing private ships', () => {
    const text = entries.flatMap((e) => [e.role, e.org, e.location ?? '', e.summary ?? '', ...(e.highlights ?? [])]).join('\n');
    assert.ok(text.includes('250\u00A0ms'), 'the 250 ms metric keeps its no-break space');
    assert.doesNotMatch(text, /\d [a-z]{1,3}\b/);
    assert.doesNotMatch(text, /\+91|\b\d{10}\b|Enginner/);
  });
});

describe('specSheet()', () => {
  test('Headline (the résumé headline, never labelled as a job title), Based in and Daily stack, then the profile.specFacts rows', () => {
    assert.deepEqual(specSheet(), [
      { label: 'Headline', value: 'Senior Software Engineer' },
      { label: 'Based in', value: 'Gurugram, India · IST (UTC+05:30)' },
      { label: 'Daily stack', value: 'C# · .NET · Python · Azure · SQL Server' },
      { label: 'Azure', value: 'Functions · App Service · AI Search · Databricks · AI Foundry' },
      { label: 'Integrations', value: 'Athena · Skedulo · RingCentral · TripMaster' },
      { label: 'Recognition', value: 'Best Performer and MVP at Codebia' },
    ]);
  });
  test('daily tools follow the lead sentence; nothing is only being explored', () => {
    assert.deepEqual(dailyTools().map((t) => t.id), ['csharp', 'dotnet', 'python', 'azure', 'sqlserver']);
    assert.deepEqual(exploringTools().map((t) => t.id), []);
  });
});

describe('projectFacts() and latestRelease()', () => {
  test('appends Latest release from the case study releases', () => {
    const facts = projectFacts(project('mousebridge'));
    assert.deepEqual(facts.at(-1), { label: copy.projects.latestRelease, value: 'v1.3.1 · 2026-12-01' });
    assert.equal(facts.length, (project('mousebridge').facts?.length ?? 0) + 1);
  });
  test('adds nothing to projects without a case study', () => {
    assert.deepEqual(projectFacts(project('expense-tracker')), []);
  });
  test('latestRelease strips the v from the version', () => {
    assert.deepEqual(latestRelease('mousebridge'), { tag: 'v1.3.1', version: '1.3.1', date: '2026-12-01' });
    assert.equal(latestRelease('no-such-case-study'), null);
  });
});

describe('listItems() and itemParts()', () => {
  const nowrapRuns = (item: string) => itemParts(item).filter((p) => p.nowrap).map((p) => p.text);
  test('splits a list value on its separator', () => {
    assert.deepEqual(listItems('C# · .NET 10 · Avalonia'), ['C#', '.NET 10', 'Avalonia']);
    assert.deepEqual(listItems(specSheet()[2]!.value), dailyTools().map((t) => t.label));
    assert.deepEqual(listItems('a / b', ' / '), ['a', 'b']);
  });
  test('a single value gives one item', () => {
    assert.deepEqual(listItems('Senior Software Engineer'), ['Senior Software Engineer']);
    assert.deepEqual(listItems('v1.3.1'), ['v1.3.1']);
  });
  test('never returns empty items', () => {
    assert.deepEqual(listItems(' · C# ·  · .NET · '), ['C#', '.NET']);
    assert.deepEqual(listItems(''), []);
    assert.deepEqual(listItems(' · '), []);
  });
  test('keeps parentheticals whole and the first word unbreakable', () => {
    assert.deepEqual(itemParts('macOS 12+ (Apple silicon & Intel)'), [
      { text: 'macOS', nowrap: true },
      { text: ' 12+ ', nowrap: false },
      { text: '(Apple silicon & Intel)', nowrap: true },
    ]);
    assert.deepEqual(nowrapRuns('Windows 10 (1809+) / 11 x64'), ['Windows', '(1809+)']);
    assert.deepEqual(nowrapRuns('(Apple silicon & Intel) and more'), ['(Apple silicon & Intel)']);
    assert.deepEqual(nowrapRuns('Build(s) (a (b) c) d'), ['Build(s)', '(a (b) c)']);
    assert.deepEqual(nowrapRuns('macOS (unclosed and more'), ['macOS']);
  });
  test('a one-word item is one unbreakable run', () => {
    assert.deepEqual(itemParts('C#'), [{ text: 'C#', nowrap: true }]);
    assert.deepEqual(itemParts(''), []);
  });
  test('every fact item rejoins from its runs, with each parenthetical inside one unbreakable run', () => {
    const items = projects.flatMap((p) => projectFacts(p)).flatMap((f) => listItems(f.value));
    assert.ok(items.includes('macOS 12+ (Apple silicon & Intel)'));
    for (const item of items) {
      const parts = itemParts(item);
      assert.equal(parts.map((p) => p.text).join(''), item);
      assert.ok(parts.every((p) => p.text !== ''), item);
      for (const [paren] of item.matchAll(/\([^()]*\)/g)) assert.ok(parts.some((p) => p.nowrap && p.text.includes(paren)), `${item}: ${paren}`);
      assert.ok(parts[0]!.nowrap && !/\s/.test(parts[0]!.text.at(-1)!), `${item}: starts with its first word, unbreakable`);
    }
  });
});

describe('matrix()', () => {
  test('shared layers collapse into one cell; language layers get one cell per language', () => {
    const m = matrix();
    assert.deepEqual(m.columns.map((c) => c.id), ['csharp', 'python', 'javascript']);
    const row = (id: string) => m.rows.find((r) => r.layer.id === id)!;
    assert.deepEqual(row('interface').cells.map((c) => c.tools.map((t) => t.id)), [['avalonia'], [], ['react']]);
    assert.deepEqual(row('services').cells.map((c) => c.tools.map((t) => t.id)), [['aspnetcore', 'camunda'], ['fastapi'], []]);
    assert.deepEqual(row('runtime').cells.map((c) => c.tools.map((t) => t.id)), [['dotnet', 'efcore'], ['scripting'], ['nodejs']]);
    assert.deepEqual(row('data').cells.map((c) => [c.language, c.tools.map((t) => t.id)]),
      [['shared', ['sqlserver', 'cosmosdb', 'ai-search', 'databricks', 'mongodb']]]);
    assert.deepEqual(row('delivery').cells.map((c) => [c.language, c.tools.map((t) => t.id)]),
      [['shared', ['azure', 'azure-functions', 'app-service', 'cicd', 'docker', 'github-actions', 'git']]]);
    assert.deepEqual(row('ai').cells.map((c) => [c.language, c.tools.map((t) => t.id)]), [['shared', ['ai-foundry', 'mcp', 'llms']]]);
  });
  test('every layer has a tool, and every tool but the three languages sits in a layer', () => {
    const m = matrix();
    for (const r of m.rows) assert.ok(r.cells.some((c) => c.tools.length > 0), r.layer.id);
    const placed = m.rows.flatMap((r) => r.cells.flatMap((c) => c.tools.map((t) => t.id)));
    assert.equal(placed.length + m.columns.length, tools.length);
  });
  test('refs are the projects that use each tool', () => {
    const dotnet = matrix().rows.flatMap((r) => r.cells.flatMap((c) => c.tools)).find((t) => t.id === 'dotnet')!;
    assert.deepEqual(dotnet.refs.map((p) => p.index), ['03.1', '03.3', '03.4', '03.5']);
    // Expense Tracker (03.3) stores its data in SQL Server through EF Core (its project file), as its summary says.
    const refs = (id: string) => matrix().rows.flatMap((r) => r.cells.flatMap((c) => c.tools)).find((t) => t.id === id)!.refs.map((p) => p.index);
    assert.deepEqual(refs('efcore'), ['03.3']);
    assert.deepEqual(refs('sqlserver'), ['03.2', '03.3']);
  });
});

describe('coverLines()', () => {
  test('builds the flagship line from its data, then Skills and the case study', () => {
    const lines = coverLines();
    assert.deepEqual(lines.map((l) => [l.href, l.index]), [['#project-mousebridge', '03.1'], ['#skills', '02'], ['/work/mousebridge/', 'CS']]);
    assert.equal(lines[0]!.text, 'MouseBridge: one mouse, keyboard and clipboard for a Windows PC and a Mac');
    assert.equal(lines[2]!.text, 'Case study: how MouseBridge works');
    for (const l of lines) assert.doesNotMatch(l.text, /&/, l.text);
  });
});

describe('linkSuffix()', () => {
  test('drops a suffix the label already says', () => {
    assert.equal(linkSuffix('GitHub', ' (GitHub)'), '');
    assert.equal(linkSuffix('Full work history and education are on LinkedIn.', ' (LinkedIn)'), '');
    assert.equal(linkSuffix('Releases on GitHub', ' (GitHub releases)'), '');
  });
  test('keeps a suffix that adds information', () => {
    assert.equal(linkSuffix('Email', ' (opens your email app)'), ' (opens your email app)');
    assert.equal(linkSuffix('Résumé', ' (PDF)'), ' (PDF)');
    assert.equal(linkSuffix('README', ' (GitHub repository)'), ' (GitHub repository)');
    assert.equal(linkSuffix('Daily LeetCode solutions in C# and Python', ' (GitHub)'), ' (GitHub)');
    assert.equal(linkSuffix('Anything', ''), '');
  });
});

describe('copy rules (§2.7)', () => {
  const nowRows: readonly NowRow[] = now.rows;
  const nowTexts = nowRows.flatMap((r) => [...(r.text ? [r.text.text] : []), ...(r.links ?? []).map((l) => l.label)]);
  test('the core-stack sentence is said once, in the hero lead, in the daily tools\' order', () => {
    const stack = /C#, \.NET, Python, Azure and SQL Server/;
    const elsewhere = [...[...profile.aboutParagraphs, ...nav.map((n) => n.deck)].map((c) => c.text), ...nowTexts];
    assert.match(profile.lead.text, stack);
    assert.equal(dailyTools().map((t) => t.label).join(', ').replace(/, (?=[^,]+$)/, ' and '), 'C#, .NET, Python, Azure and SQL Server');
    for (const text of elsewhere) assert.doesNotMatch(text, /C#, \.NET, Python|day job/, text);
  });
  test('the Now ledger follows the deck: work and focus now, then building and practice on the side', () => {
    assert.deepEqual(now.rows.map((r) => r.id), ['work', 'focus', 'building', 'practice']);
    for (const r of now.rows) assert.ok(copy.experience.nowRows[r.id], r.id);
  });
  test('with a real record, the WORK row carries no LinkedIn history link', () => {
    assert.ok(!('links' in now.rows[0]), 'the record below is the work history');
  });
  test('list items are sentences that end with a full stop', () => {
    const items = (projects as readonly Project[]).flatMap((p) => p.highlights ?? []);
    for (const item of items) assert.match(item, /\.$/, item);
  });
  test('numerals stay attached to their compounds: a word joiner follows the hyphen', () => {
    const strings: string[] = [];
    const walk = (v: unknown): void => {
      if (typeof v === 'string') strings.push(v);
      else if (v && typeof v === 'object') for (const x of Object.values(v)) walk(x);
    };
    walk(projects);
    walk(Object.values(caseStudies));
    // A digit, a hyphen, then a letter: where a line can break inside a compound ('16-character').
    for (const text of strings) assert.doesNotMatch(text, /\d-\p{L}/u, text);
    assert.ok(strings.some((t) => t.includes('16-\u2060character')));
  });
  test('measurements never wrap away from their unit, and the laptop is one size everywhere', () => {
    const NBSP = '\u00A0';
    const WJ = '\u2060';
    const summary = project('mousebridge').summary ?? '';
    // 'a 34-inch ultrawide': a compound adjective, hyphenated, with a word joiner after the hyphen like every compound.
    assert.ok(summary.includes(`${displays.ultrawide.diagonalIn}-${WJ}inch ultrawide`), summary);
    assert.ok(summary.includes(`${displays.laptop.diagonalIn}-${WJ}inch laptop`), summary);
    const caption = fill(copy.demo.caption, { uwDiag: 34, uwW: 797, uwH: 333, ltDiag: 13.3, ltW: 286, ltH: 179, seam: 163 });
    assert.ok(caption.includes(`34-${WJ}inch ultrawide`) && caption.includes(`13.3-${WJ}inch laptop`), caption);
    assert.ok(caption.includes(`797${NBSP}×${NBSP}333${NBSP}mm`) && caption.includes(`163${NBSP}mm seam`), caption);
    const context = caseStudies.mousebridge?.decisions.map((d) => d.context).join(' ') ?? '';
    assert.ok(context.includes(`34-${WJ}inch ultrawide`) && context.includes(`13.3-${WJ}inch laptop`), context);
    // Nothing breakable: no plain space before a unit (no-break spaces do it), no hyphen after a digit without its
    // joiner, no U+2011 (Mona Sans has no glyph for it), and no unhyphenated '34 inch'.
    for (const text of [summary, caption, context]) {
      assert.doesNotMatch(text, /\d (inch|mm)\b|\d-(?!\u2060)|\u2011|\d\u00A0inch/, text);
    }
  });
});

describe('externalSuffix()', () => {
  test('prefers the link dest, then known destinations', () => {
    assert.equal(externalSuffix({ href: 'https://github.com/Audacity01', dest: '(GitHub)' }), ' (GitHub)');
    assert.equal(externalSuffix({ href: 'https://github.com/Audacity01/dotnet-toolbox' }), ` ${copy.common.repoDest}`);
    assert.equal(externalSuffix({ href: `mailto:${profile.email}` }), ' (opens your email app)');
    assert.equal(externalSuffix({ href: 'https://www.example.com/x' }), ' (example.com)');
  });
});
