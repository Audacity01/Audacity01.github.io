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
import { codeProjects, heldProjects, projects } from '../src/data/projects.ts';
import { nav } from '../src/data/site.ts';
import { tools } from '../src/data/skills.ts';
import { workPage } from '../src/data/work-page.ts';
import { signalPath, workCases } from '../src/data/work.ts';
import {
  anchorDirection, codePackage, codeQuality, wordParts, coverLines, dailyTools, deckText, duration, exploringTools, externalSuffix, fill, itemParts,
  languageRefs, latestRelease, linkSuffix, listItems, matrix, numberWord, period, periodParts, projectFacts, publishedCases,
  refName, sectionOf, shownLanguages, shownTools, specSheet, spokenDuration, stripTools, toolRefs, traceSummary, traceTargets, visibleTimeline,
  workItems, workPageDescription,
} from '../src/lib/derive.ts';
import { WORK_PAGE_PATH } from '../src/lib/seo.ts';
import type { CodeProject, NowRow, Project, TimelineEntry, WorkCase } from '../src/data/types.ts';

/** A project by slug: on home, held, or a code project on /code/ (each is a valid input to the pure helpers). */
const project = (slug: string): Project => {
  const found = [...projects, ...heldProjects, ...codeProjects].find((p) => p.slug === slug);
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
    assert.equal(projects.length, 2);
    assert.equal(deckText('{count} of them.'), 'Two of them.');
  });
  test('the Projects deck names the flagship and the More on GitHub line, with no count', () => {
    const deck = nav.find((n) => n.id === 'projects')!.deck.text;
    assert.equal(deckText(deck), 'A cross-\u2060platform input bridge I build in my own time, and more of my code on GitHub.');
  });
  test('leaves decks without tokens unchanged', () => {
    const deck = nav.find((n) => n.id === 'about')!.deck.text;
    assert.equal(deckText(deck), deck);
  });
});

describe('fill()', () => {
  test('replaces every token', () => {
    assert.equal(fill(copy.skills.refName, { name: 'MouseBridge', kind: copy.skills.refKinds.project, index: '04.1' }), 'MouseBridge, project 04.1');
  });
  test('throws on a missing value', () => {
    assert.throws(() => fill(copy.skills.refName, { name: 'MouseBridge', kind: 'project' }), /\{index\}/);
  });
});

describe('traceSummary() and traceTargets()', () => {
  test('lists layered tools with their layer (no parenthetical) and language', () => {
    assert.equal(
      traceSummary({ ...project('indian-banquet-tracker'), uses: ['javascript', 'react', 'python', 'fastapi', 'sqlserver'] }),
      'Indian Banquet Tracker: React (Interface, JavaScript), FastAPI (Services & runtime, Python) and Azure SQL / SQL Server (Data).',
    );
  });
  test('falls back to languages for a languages-only project', () => {
    const languagesOnly: Project = { ...project('dotnet-toolbox'), uses: ['csharp', 'python'] };
    assert.equal(traceSummary(languagesOnly), 'DotnetToolbox: written in C# and Python.');
    assert.deepEqual(traceTargets(languagesOnly), { tools: [], languages: ['csharp', 'python'] });
  });
  test('targets layered tool cells and language headers', () => {
    assert.deepEqual(traceTargets({ ...project('indian-banquet-tracker'), uses: ['javascript', 'react', 'python', 'fastapi', 'sqlserver'] }), {
      tools: ['react', 'fastapi', 'sqlserver'],
      languages: ['javascript', 'python'],
    });
  });
  test('never returns an empty list for any project or published case study', () => {
    for (const p of projects) assert.match(traceSummary(p), /^.+: (written in )?.+\.$/);
    for (const item of workItems()) assert.match(traceSummary(item), /^.+: .+\.$/, item.slug);
    // The name leads and no verb agrees with it, so a plural name reads right ('Exactly-once effects: …').
    for (const item of workItems()) assert.doesNotMatch(traceSummary(item), /\b(uses|is written)\b/, item.slug);
  });
  test('a label with its own parenthetical takes the layer inside it, never a second pair', () => {
    const idem = workItems().find((i) => i.slug === 'exactly-once')!;
    assert.match(traceSummary(idem), /Camunda 8 \(Zeebe; Messaging & workflow\)/);
    for (const item of workItems()) assert.doesNotMatch(traceSummary(item), /\) \(/, item.slug);
  });
  test('a case study traces its layered tools like a project', () => {
    const care = workItems().find((i) => i.slug === 'care-plan')!;
    assert.match(traceSummary(care), /^Care-\u2060plan service: \.NET \(Services & runtime, C#\), ASP\.NET Core \(Services & runtime, C#\), /);
    assert.deepEqual(traceTargets(care).languages, ['csharp']);
    assert.ok(traceTargets(care).tools.includes('service-bus'));
  });
});

describe('Skills refs and Trace over workItems()', () => {
  test('refs are the published case studies, then the projects, that use a tool', () => {
    // Only home projects cite: DevKit, the one brief (04.2). The repositories only on /code/ cite nothing.
    assert.deepEqual(toolRefs('dotnet').map((i) => i.index), ['02.1', '02.2', '02.3', '04.1', '04.2']);
    assert.deepEqual(toolRefs('service-bus').map((i) => i.href), ['#work-care-plan', '#work-exactly-once']);
    // React and Python have no home project or published case study today (the banquet tracker is on /code/ only).
    assert.deepEqual(toolRefs('react'), []);
    assert.deepEqual(languageRefs('python'), []);
    assert.deepEqual(toolRefs('avalonia').map((i) => i.href), ['#project-mousebridge']);
  });
  test('a held case study cites nothing and traces nothing', () => {
    const items = workItems();
    for (const c of (workCases as readonly WorkCase[]).filter((x) => x.hold)) {
      assert.ok(!items.some((i) => i.slug === c.slug), c.slug);
    }
    assert.deepEqual(items.filter((i) => i.kind === 'work').map((i) => i.slug), publishedCases().map((c) => c.slug));
  });
  test('a ref is named by what it is, case study or project, and its number', () => {
    const [care] = workItems();
    assert.equal(refName(care!), 'Care-\u2060plan service, case study 02.1');
    assert.equal(refName(workItems().find((i) => i.slug === 'mousebridge')!), 'MouseBridge, project 04.1');
  });
  test('Trace: one button per published case study, then per project, in page order', () => {
    assert.deepEqual(workItems().map((i) => i.short), ['Care plans', 'Idempotency', 'Backfill & rollback', 'MouseBridge', 'DevKit']);
  });
  test('case-study refs point up from §03, project refs down', () => {
    for (const item of workItems()) assert.equal(anchorDirection('skills', item.href), item.kind === 'work' ? 'up' : 'down', item.slug);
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
  test('highlights are curated sentences: four to ten per job, each ending with a full stop', () => {
    for (const e of entries.filter((x) => x.kind === 'work')) {
      const items = e.highlights ?? [];
      assert.ok(items.length >= 4 && items.length <= 10, `${e.id}: ${items.length} highlights`);
      for (const item of items) assert.match(item, /\.$/, item);
      const printed = e.print?.highlights;
      if (printed !== undefined) assert.ok(printed >= 1 && printed <= items.length, `${e.id}: print.highlights`);
    }
  });
  test('the résumé claims stay in the record, in the résumé’s words', () => {
    const codebia = (entries.find((e) => e.id === 'codebia')?.highlights ?? []).join('\n');
    for (const claim of ['below 250\u00A0ms by implementing Azure AI Search', 'Led the data migration from Azure Cosmos DB to SQL Server',
      'business workflows in Camunda BPM, integrated with .NET workers', 'Best Performer and MVP', 'director-\u2060level appreciation']) {
      assert.ok(codebia.includes(claim), claim);
    }
  });
  test('client work: no named client, no off-site vendors, "production" only for the three cleared items', () => {
    const items = entries.flatMap((e) => [e.summary ?? '', ...(e.highlights ?? [])]);
    assert.doesNotMatch(items.join(' '), /RingCentral|TripMaster/);
    for (const item of items.filter((x) => /\bproduction\b/i.test(x))) {
      assert.match(item, /production \.NET 8 care-\u2060plan service|production hotfix|production Azure Databricks job|production support/, item);
    }
  });
  test('every tool is a known skills.ts id', () => {
    for (const e of entries) for (const id of e.tools ?? []) assert.ok(toolIds.has(id), `${e.id}: ${id}`);
  });
  test('no number wraps away from its unit, and nothing private ships', () => {
    const text = entries.flatMap((e) => [e.role, e.org, e.location ?? '', e.summary ?? '', ...(e.highlights ?? [])]).join('\n');
    assert.ok(text.includes('250\u00A0ms'), 'the 250 ms metric keeps its no-break space');
    assert.doesNotMatch(text, /\d (ms|s|min|h|mm|px|kb|mb|gb|tb)\b/i);
    assert.doesNotMatch(text, /\+91|\b\d{10}\b|Enginner/);
  });
});

describe('specSheet()', () => {
  test('Headline (the résumé headline, never labelled as a job title), Based in and Daily stack, then the profile.specFacts rows', () => {
    assert.deepEqual(specSheet().map((f) => f.label), ['Headline', 'Based in', 'Daily stack', 'Azure platform', 'Workflow', 'Reliability', 'Healthcare']);
    assert.deepEqual(specSheet().slice(0, 3), [
      { label: 'Headline', value: 'Senior Software Engineer' },
      { label: 'Based in', value: 'Gurugram, India · IST (UTC+05:30)' },
      // Off the printed CV: the printed Skills table marks the same tools DAILY.
      { label: 'Daily stack', value: 'C# · .NET · ASP.NET Core · Azure App Service · Azure Functions · Azure Service Bus · Azure SQL / SQL Server · Camunda 8 (Zeebe) · Python', print: false },
    ]);
    assert.deepEqual(specSheet().filter((f) => f.print === false).map((f) => f.label), ['Daily stack']);
    // The recognition is said once, in the record's Codebia highlights (the résumé's words).
    for (const f of specSheet()) assert.doesNotMatch(f.value, /Best Performer|MVP/, f.label);
    for (const f of specSheet()) assert.doesNotMatch(f.value, /RingCentral|TripMaster|Camunda BPM/, f.label);
  });
  test('daily tools: the client work’s everyday stack, in data order; nothing is only being explored', () => {
    assert.deepEqual(dailyTools().map((t) => t.id), ['csharp', 'dotnet', 'aspnetcore', 'app-service', 'azure-functions', 'service-bus', 'sqlserver', 'camunda', 'python']);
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
    assert.deepEqual(projectFacts(project('devkit')), []);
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
    // JavaScript (with React) is shown only while a published project uses it: the one that does is held.
    assert.deepEqual(m.columns.map((c) => c.id), ['csharp', 'python']);
    assert.deepEqual(m.rows.map((r) => r.layer.id), ['services', 'compute', 'messaging', 'data', 'platform', 'ai', 'interface']);
    const row = (id: string) => m.rows.find((r) => r.layer.id === id)!;
    const shared = (id: string) => row(id).cells.map((c) => [c.language, c.tools.map((t) => t.id)]);
    assert.deepEqual(row('services').cells.map((c) => c.tools.map((t) => t.id)), [['dotnet', 'aspnetcore', 'efcore', 'xunit'], ['fastapi', 'pydantic', 'pyspark']]);
    assert.deepEqual(shared('compute'), [['shared', ['app-service', 'azure-functions', 'durable-functions', 'apim']]]);
    assert.deepEqual(shared('messaging'), [['shared', ['service-bus', 'camunda', 'bpmn']]]);
    assert.deepEqual(shared('data'), [['shared', ['sqlserver', 'cosmosdb', 'ai-search', 'redis', 'databricks', 'mongodb']]]);
    assert.deepEqual(shared('platform'), [['shared', ['app-insights', 'opentelemetry', 'app-config', 'entra-id', 'key-vault', 'azure-devops', 'docker']]]);
    assert.deepEqual(shared('ai'), [['shared', ['ai-foundry', 'mcp', 'llms']]]);
    assert.deepEqual(row('interface').cells.map((c) => c.tools.map((t) => t.id)), [['avalonia'], []]);
  });
  test('the tool set: no umbrella or unevidenced cells', () => {
    const ids = tools.map((t) => t.id as string);
    // 'cicd' and 'github-actions': the first step of the byte-budget cut order (DESIGN_SPEC Appendix H rc-9).
    for (const gone of ['azure', 'scripting', 'nodejs', 'git', 'cicd', 'github-actions']) assert.ok(!ids.includes(gone), gone);
    assert.equal(tools.length, 35);
    for (const label of tools.map((t) => t.label as string)) assert.doesNotMatch(label, /Node\.js|MCP servers|Camunda BPM/, label);
  });
  test('every layer has a tool, and every shown tool but the languages sits in a layer', () => {
    const m = matrix();
    for (const r of m.rows) assert.ok(r.cells.some((c) => c.tools.length > 0), r.layer.id);
    const placed = m.rows.flatMap((r) => r.cells.flatMap((c) => c.tools.map((t) => t.id)));
    assert.equal(placed.length + m.columns.length, shownTools().length);
  });
  test('a language shows when it is used every day or a published case study or project uses it or its tools', () => {
    assert.deepEqual(shownLanguages().map((l) => l.id), ['csharp', 'python']);
    assert.deepEqual(tools.filter((t) => !shownTools().includes(t)).map((t) => t.id), ['javascript', 'react']);
    // Python is daily with no case study or project in it: its column stays, its 'Used in' cell is empty.
    assert.deepEqual(languageRefs('python'), []);
  });
  test('refs are the case studies and projects that use each tool', () => {
    const dotnet = matrix().rows.flatMap((r) => r.cells.flatMap((c) => c.tools)).find((t) => t.id === 'dotnet')!;
    assert.deepEqual(dotnet.refs.map((p) => p.index), ['02.1', '02.2', '02.3', '04.1', '04.2']);
    const refs = (id: string) => matrix().rows.flatMap((r) => r.cells.flatMap((c) => c.tools)).find((t) => t.id === id)!.refs.map((p) => p.index);
    assert.deepEqual(refs('efcore'), ['02.1', '02.2']);
    assert.deepEqual(refs('sqlserver'), ['02.1', '02.2', '02.3']);
    assert.deepEqual(refs('durable-functions'), ['02.3']);
    assert.deepEqual(refs('ai-search'), []);
  });
});

describe('coverLines()', () => {
  test('the first two published case studies, then the flagship built from its data', () => {
    const lines = coverLines();
    assert.deepEqual(lines.map((l) => [l.href, l.index]), [['#work-care-plan', '02.1'], ['#work-exactly-once', '02.2'], ['#project-mousebridge', '04.1']]);
    assert.equal(lines[0]!.text, 'Care-\u2060plan service: concurrent edits caught, not overwritten');
    assert.equal(lines[2]!.text, 'MouseBridge: one mouse, keyboard and clipboard for a Windows PC and a Mac');
    for (const l of lines) assert.doesNotMatch(l.text, /&/, l.text);
    for (const l of lines) assert.equal(anchorDirection('experience', l.href), 'down', l.href);
  });
  test('a held case study is skipped: the next published one takes its line', () => {
    const published = publishedCases();
    const lines = coverLines();
    assert.deepEqual(lines.slice(0, -1).map((l) => l.href), published.slice(0, 2).map((c) => `#work-${c.slug}`));
    assert.equal(lines.at(-1)!.href, '#project-mousebridge');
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
  test('the hero lead names every strip tool, and no About paragraph, deck or Now row repeats the lead’s service list', () => {
    const lead = profile.lead.text;
    for (const t of stripTools()) assert.ok(lead.includes(t.short ?? t.label), `the lead names ${t.short ?? t.label}`);
    const services = /App Service APIs, Azure Functions, Service Bus|Azure Functions, Service Bus, Azure SQL/;
    assert.match(lead, services);
    const elsewhere = [...[...profile.aboutParagraphs, ...nav.map((n) => n.deck)].map((c) => c.text), ...nowTexts];
    for (const text of elsewhere) assert.doesNotMatch(text, services, text);
  });
  test('the Now ledger follows the deck: work and focus now, then building on the side', () => {
    assert.deepEqual(now.rows.map((r) => r.id), ['work', 'focus', 'building']);
    assert.deepEqual(Object.keys(copy.experience.nowRows), ['work', 'focus', 'building']);
    for (const r of now.rows) assert.ok(copy.experience.nowRows[r.id], r.id);
  });
  test('the WORK row names an activity, never a fourth job title', () => {
    const work = now.rows.find((r) => r.id === 'work')?.text?.text ?? '';
    assert.match(work, /^Backend and cloud engineering at Codebia/);
    assert.doesNotMatch(work, /\bengineer\b/i);
  });
  test('with a real record, the WORK row links down to the case studies, not to a LinkedIn history', () => {
    const links = nowRows.find((r) => r.id === 'work')?.links ?? [];
    assert.deepEqual(links.map((l) => [l.label, l.href]), publishedCases().length ? [[copy.experience.work.nowLink, '#work']] : []);
    for (const l of links) assert.equal(anchorDirection('experience', l.href), 'down');
  });
  test('list items are sentences that end with a full stop', () => {
    const items = (projects as readonly Project[]).flatMap((p) => p.highlights ?? []);
    for (const item of items) assert.match(item, /\.$/, item);
  });
  test('numerals stay attached to their compounds: a word joiner follows the hyphen', () => {
    const strings: string[] = [];
    // A release tag ('v1.3.0-rc.1') is an identifier, also the JSON-LD version, so it takes no joiner: the quality
    // line shows it as one inline-block item, and paper as a no-wrap span (derive.wordParts()).
    const walk = (v: unknown, key = ''): void => {
      if (typeof v === 'string') { if (key !== 'version') strings.push(v); }
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, Array.isArray(v) ? key : k);
    };
    walk(projects);
    walk(Object.values(caseStudies));
    walk(workCases);
    walk(signalPath);
    walk({ ...workPage, metaDescription: undefined });   // the meta description is head-only text
    // A digit, a hyphen, then a letter: where a line can break inside a compound ('16-character').
    for (const text of strings) assert.doesNotMatch(text, /\d-\p{L}/u, text);
    assert.ok(strings.some((t) => t.includes('16-\u2060character')));
    assert.ok(strings.some((t) => t.includes('120-\u2060file')));
    assert.ok(strings.some((t) => t.includes('SHA-\u2060256')));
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

describe('stripTools()', () => {
  test('the hero meta strip: .NET 8 · App Service · Functions · Service Bus · Camunda 8, every one daily', () => {
    assert.deepEqual(stripTools().map((t) => t.short ?? t.label), ['.NET 8', 'App Service', 'Functions', 'Service Bus', 'Camunda 8']);
    assert.ok(stripTools().length <= 5);
    for (const t of stripTools()) assert.equal(t.status, 'daily', t.id);
  });
});

describe('sectionOf() and anchorDirection()', () => {
  test('maps fragments to their nav section', () => {
    assert.equal(sectionOf('#work'), 'experience');
    assert.equal(sectionOf('#work-care-plan'), 'experience');
    assert.equal(sectionOf('#project-mousebridge'), 'projects');
    assert.equal(sectionOf('/#experience'), 'experience');
    assert.equal(sectionOf('#skills'), 'skills');
    assert.equal(sectionOf('#top'), null);
    assert.throws(() => sectionOf('#nowhere'), /names no section/);
    assert.throws(() => sectionOf('https://example.com/'), /not an in-page link/);
  });
  test('down to the same or a later section, up to an earlier one', () => {
    assert.equal(anchorDirection('experience', '#project-mousebridge'), 'down');
    assert.equal(anchorDirection('experience', '#work'), 'down');
    assert.equal(anchorDirection('skills', '#work-care-plan'), 'up');
    assert.equal(anchorDirection('skills', '#project-mousebridge'), 'down');
    assert.equal(anchorDirection('contact', '#top'), 'up');
  });
  test('the Now panel’s BUILDING link points down to the flagship', () => {
    const building = now.rows.find((r) => r.id === 'building')!;
    for (const link of building.links ?? []) assert.equal(anchorDirection('experience', link.href), 'down');
  });
});

describe('client work: publishedCases(), workItems(), workPageDescription()', () => {
  const cases: readonly WorkCase[] = workCases;
  test('three case studies, 02.1 to 02.3, none held', () => {
    assert.deepEqual(cases.map((c) => [c.slug, c.index]), [['care-plan', '02.1'], ['exactly-once', '02.2'], ['migration', '02.3']]);
    assert.deepEqual(publishedCases().map((c) => c.slug), cases.filter((c) => !c.hold).map((c) => c.slug));
  });
  test('workItems: published cases, then projects, each with its in-page href', () => {
    const items = workItems();
    assert.deepEqual(items.map((i) => i.index), [...publishedCases().map((c) => c.index), ...projects.map((p) => p.index)]);
    assert.equal(items[0]!.href, '#work-care-plan');
    assert.equal(items.at(-1)!.href, `#project-${projects.at(-1)!.slug}`);
    for (const i of items) assert.ok(i.short.length > 0 && i.uses.length > 0, i.slug);
  });
  test('the depth page has a section per published case, in order, and a description naming published cases only', () => {
    assert.deepEqual(workPage.details.map((x) => x.slug), publishedCases().map((c) => c.slug));
    assert.equal(workPageDescription(), cases.some((c) => c.hold) ? workPage.metaDescription.held : workPage.metaDescription.all);
    for (const d of Object.values(workPage.metaDescription)) assert.ok(d.length <= 160, d);
  });
  test('Fig. 02: no digits in the nodes, the accent on Service Bus, nothing in front of API Management', () => {
    for (const n of signalPath.nodes) assert.doesNotMatch(n, /\d/, n);
    assert.match(signalPath.nodes[signalPath.accent]!, /^Service Bus/);
    assert.equal(signalPath.nodes[0], 'API Management');
  });
  test('client-work copy stays inside the publication rules', () => {
    const strings: string[] = [];
    const walk = (v: unknown): void => {
      if (typeof v === 'string') strings.push(v);
      else if (v && typeof v === 'object') for (const x of Object.values(v)) walk(x);
    };
    walk(workCases);
    walk(workPage);
    walk(signalPath);
    walk(profile);
    walk(now);
    const text = strings.join('\n');
    // The two vendors the site no longer names; the owner's private term check covers the rest (docs/DEPLOY.md).
    assert.doesNotMatch(text, /RingCentral|TripMaster/);
    // No ticket-like or internal reference IDs in visible copy.
    assert.doesNotMatch(text, /\b[A-Z]{2,}-[0-9]{3,}\b|#[0-9]{4,}/);
  });
  test('"production" only for the cleared items: the care-plan service and the Databricks job', () => {
    const strings: string[] = [];
    const walk = (v: unknown): void => {
      if (typeof v === 'string') strings.push(v);
      else if (v && typeof v === 'object') for (const x of Object.values(v)) walk(x);
    };
    walk(workCases);
    walk(workPage);
    walk(signalPath);
    for (const text of strings.filter((x) => /\bproduction\b/i.test(x))) {
      for (const m of text.matchAll(/\bproduction\b/gi)) {
        assert.match(text.slice(m.index), /^production (care-\u2060plan service|Azure Databricks job)/i, text);
      }
    }
  });
});

describe('links: in-page on home, root-relative elsewhere, every path with its trailing slash', () => {
  test('home links are in-page fragments: the hero CTA, the cover lines, the Now rows, the Skills refs and Trace', () => {
    assert.equal(copy.hero.ctas.primaryHref, '#work');
    const hrefs = [
      copy.hero.ctas.primaryHref,
      ...coverLines().map((l) => l.href),
      ...(now.rows as readonly NowRow[]).flatMap((r) => (r.links ?? []).map((l) => l.href)).filter((h) => !/^[a-z]+:/i.test(h)),
      ...workItems().map((i) => i.href),
    ];
    for (const href of hrefs) assert.match(href, /^#[a-z][a-z0-9-]*$/, href);
  });
  test('the 404 page and the depth page link home as /#id', () => {
    assert.equal(copy.notFound.secondaryHref, '/#work');
    assert.equal(copy.workPage.backHref, '/#work');
    assert.equal(sectionOf(copy.notFound.secondaryHref), 'experience');
  });
  test('internal paths end in a slash: the depth page, its links and the rows that point to it', () => {
    assert.equal(WORK_PAGE_PATH, '/work/platform/');
    const internal = workPage.links.map((l) => l.href).filter((h) => h.startsWith('/'));
    assert.ok(internal.length > 0);
    for (const href of internal) assert.match(href, /^\/(?:[a-z0-9-]+\/)*(?:#[a-z][a-z0-9-]*)?$/, href);
    // Each published case's section on the depth page is its slug (the rows link to WORK_PAGE_PATH#<slug>).
    for (const c of publishedCases()) assert.ok(workPage.details.some((d) => d.slug === c.slug), c.slug);
  });
});

describe('codeQuality() and codeProjects (/code/)', () => {
  const code: readonly CodeProject[] = codeProjects;
  const home: readonly Project[] = projects;
  test('what CI enforces, then the note, the release tag and the licence, in that order', () => {
    assert.deepEqual(codeQuality({ checks: ['CI', 'tests'], version: 'v1.0.0', license: 'MIT' }), ['CI', 'tests', 'v1.0.0', 'MIT']);
    assert.deepEqual(
      codeQuality({ checks: ['CI', 'tests'], note: 'Azure template validated in CI, not deployed', version: 'v1.0.0', license: 'MIT' }),
      ['CI', 'tests', 'Azure template validated in CI, not deployed', 'v1.0.0', 'MIT'],
    );
    assert.deepEqual(codeQuality({ checks: ['CI', 'tests'], license: 'MIT' }), ['CI', 'tests', 'MIT']);
  });
  test('a published package: its registry follows the release tag', () => {
    assert.deepEqual(codeQuality({ checks: ['CI', 'tests'], version: 'v1.1.0', registry: 'NuGet', license: 'MIT' }), ['CI', 'tests', 'v1.1.0', 'NuGet', 'MIT']);
    const devkit = code.find((p) => p.slug === 'devkit');
    assert.ok(devkit);
    assert.deepEqual(codeQuality(devkit), ['CI', 'tests', 'v1.3.0-rc.1', 'NuGet', 'MIT']);
  });
  test('codePackage(): the install command and the package link, labelled with the registry, or null', () => {
    const devkit = code.find((p) => p.slug === 'devkit');
    assert.ok(devkit);
    assert.deepEqual(codePackage(devkit), {
      href: 'https://www.nuget.org/packages/devkit-cli',
      label: 'NuGet',
      dest: '(package on nuget.org)',
      install: 'dotnet tool install -g devkit-cli --prerelease',
    });
    // The link keeps its destination after the visible label (linkSuffix() drops neither word).
    assert.equal(linkSuffix('NuGet', ' (package on nuget.org)'), ' (package on nuget.org)');
    // Only DevKit is published; an incomplete package renders nothing.
    assert.deepEqual(code.filter((p) => codePackage(p)).map((p) => p.slug), ['devkit']);
    assert.equal(codePackage({ links: { repo: 'https://github.com/Audacity01/devkit', package: 'https://www.nuget.org/packages/X' }, registry: 'NuGet' }), null);
  });
  test('wordParts(): a command or a meta line breaks only at its spaces, never inside a hyphenated word', () => {
    assert.deepEqual(wordParts('C# · v1.3.0-rc.1 · MIT'), [
      { text: 'C# · ', nowrap: false },
      { text: 'v1.3.0-rc.1', nowrap: true },
      { text: ' · MIT', nowrap: false },
    ]);
    assert.deepEqual(wordParts('dotnet tool install -g devkit-cli --prerelease'), [
      { text: 'dotnet tool install ', nowrap: false },
      { text: '-g', nowrap: true },
      { text: ' ', nowrap: false },
      { text: 'devkit-cli', nowrap: true },
      { text: ' ', nowrap: false },
      { text: '--prerelease', nowrap: true },
    ]);
    assert.deepEqual(wordParts('dotnet tool install x'), [{ text: 'dotnet tool install x', nowrap: false }]);
    // Joined, the runs are the command itself: no joiner or other invisible character reaches the clipboard.
    for (const { install } of code) {
      if (!install) continue;
      assert.equal(wordParts(install).map((r) => r.text).join(''), install);
      assert.ok(!install.includes(String.fromCharCode(0x2060)), install);
    }
  });
  test('the home brief is the /code/ entry: same repository, package and release', () => {
    const brief = home.find((p) => p.slug === 'devkit');
    const featured = code.find((p) => p.slug === 'devkit');
    assert.ok(brief && featured);
    assert.deepEqual(brief.links, featured.links);
    assert.equal(brief.what, featured.what);
  });
  test('no quality line or one-liner states a count of tests or problems (counts drift)', () => {
    for (const p of code) {
      for (const text of [...codeQuality(p), p.what, p.summary ?? '', ...(p.highlights ?? [])]) {
        assert.doesNotMatch(text, /\b\d+\s+(?:unit\s+|integration\s+)?(?:tests?|problems?|solutions?)\b/i, `${p.slug}: ${text}`);
      }
    }
  });
  test('the featured repositories come first, numbered in page order', () => {
    const tiers = code.map((p) => p.tier);
    assert.deepEqual(tiers, [...tiers].sort((a, b) => (a === b ? 0 : a === 'spread' ? -1 : 1)));
    assert.deepEqual(code.map((p) => p.index), code.map((_, i) => String(i + 1).padStart(2, '0')));
  });
  test('each links its own repository, named by its slug (the anchor its GitHub homepage points to)', () => {
    for (const p of code) assert.equal(p.links.repo, `https://github.com/Audacity01/${p.slug}`);
  });
  test('a code project creates no Skills ref or Trace button unless it is also on home', () => {
    const refs = new Set(workItems().map((w) => w.slug));
    for (const p of code) assert.equal(refs.has(p.slug), home.some((h) => h.slug === p.slug), p.slug);
  });
  test('the private Expense Tracker is gone from the data', () => {
    const everything: readonly Project[] = [...home, ...heldProjects, ...code];
    assert.ok(!everything.some((p) => p.slug === 'expense-tracker'));
  });
});
