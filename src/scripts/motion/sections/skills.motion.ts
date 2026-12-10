/**
 * Skills motion (docs/DESIGN_SPEC.md §6.4): Fig. 03 rules itself, then its tool names rise. One-shot via kit.onEnter
 * (shared IntersectionObserver); no ScrollTriggers. Runs only under full motion, only for a table that is displayed
 * (>= 640 px; the phone lists use the generic reveal group) and wholly below the fold at arming. Reduced motion,
 * no JS and a table already on screen all keep the static final state.
 *
 * - Armed: the inner rules are hidden (.is-ruling sets --rule transparent; the frame lines stay), the tool names
 *   sit below their masks (yPercent 105) and their chips and project numbers are transparent.
 * - On enter: the inner rules are measured and drawn as a temporary aria-hidden overlay, the row lines left to
 *   right, then the column lines top to bottom, 80 ms apart; meanwhile the names mask-rise in a grid stagger from
 *   the top-left (40 ms, 500 ms cap) with their chips and numbers fading in behind them. When the rules finish,
 *   the overlay is removed and the table's own borders take over at the same positions.
 * - Revert (Motion toggle, breakpoint flip, print): the run cancels every animation; the returned cleanup removes
 *   the overlay and .is-ruling.
 * - Cost (§8): every read (rects, grid positions) comes before the armed state's writes. Every animation is a Web
 *   Animation (kit.hold: the names and followers armed lazily, once the table nears the viewport; the overlay lines
 *   eagerly, as they are drawn on entry), so nothing reads a style and the whole choreography runs on the
 *   compositor. A name that was never armed (the table jumped to) is simply final; the rules still draw.
 */
import type { SectionMotion } from '../registry';

const RULING = 'is-ruling';
const RULE = { duration: 0.6, stagger: 0.08, columnsAfter: 0.35 };   // columns start while the last rows draw
const RISE = { duration: 0.9, start: 0.15, each: 0.04, cap: 0.5 };   // --stagger-cell, capped at 500 ms
const FOLLOW = { duration: 0.5, after: 0.25 };

interface Line { x: number; y: number; length: number; vertical: boolean }

const skills: SectionMotion = (root, kit) => {
  const { ease } = kit;
  const frame = root.querySelector<HTMLElement>('[data-matrix]');
  const table = frame?.querySelector('table');
  // Read first: a hidden table (phones) or one already in view is left alone.
  if (!frame || !table || frame.getClientRects().length === 0 || !kit.isBelowFold(frame)) return;

  const names = [...table.querySelectorAll<HTMLElement>('[data-rise]')];
  const delays = gridDelays(names);
  const followers = [...table.querySelectorAll<HTMLElement>('[data-rise-after]')];
  const followDelays = followers.map((el) => {
    const name = el.closest('[data-tool]')?.querySelector<HTMLElement>('[data-rise]');
    const i = name ? names.indexOf(name) : -1;
    return (i >= 0 ? delays[i] ?? 0 : 0) + FOLLOW.after;
  });

  let overlay: HTMLElement | null = null;
  const settle = () => {
    overlay?.remove();
    overlay = null;
    frame.classList.remove(RULING);
  };

  // Write: the armed state. The names and followers are held Web Animations (no style reads, no inline styles);
  // a function stagger gives each target its own offset (seconds): the grid wave.
  frame.classList.add(RULING);
  const rise = kit.hold(names, [{ transform: 'translateY(105%)' }, { transform: 'none' }], {
    duration: RISE.duration, ease: ease.settle, stagger: (i) => delays[i] ?? 0,
  });
  const follow = kit.hold(followers, [{ opacity: 0 }, { opacity: 1 }], {
    duration: FOLLOW.duration, ease: ease.snap, stagger: (i) => followDelays[i] ?? 0,
  });

  kit.onEnter(frame, (delay) => {
    const lines = measure(frame, table);                    // read
    overlay = draw(frame, lines);                            // write
    const children = [...overlay.children];
    const rows = children.filter((_, i) => !lines[i]?.vertical);
    const columns = children.filter((_, i) => lines[i]?.vertical);
    const at = Math.max(0, (rows.length - 1) * RULE.stagger + RULE.columnsAfter);
    const timing = { duration: RULE.duration, ease: ease.glide, stagger: RULE.stagger, eager: true };   // made on entry
    const drawRows = kit.hold(rows, [{ transform: 'scaleX(0)' }, { transform: 'none' }], timing);
    const drawColumns = kit.hold(columns, [{ transform: 'scaleY(0)' }, { transform: 'none' }], timing);
    void Promise.all([drawRows(delay), drawColumns(delay + at)]).then(settle);
    void rise(delay + RISE.start);
    void follow(delay + RISE.start);
  });

  return settle;
};

export default skills;

/**
 * Grid stagger from the top-left: each name waits (row + column) steps, 40 ms a step, scaled down so the whole
 * wave stays within 500 ms. Columns are the language columns; tools side by side in a shared cell count as
 * successive columns.
 */
function gridDelays(names: readonly HTMLElement[]): number[] {
  const steps = names.map((name) => {
    const cell = name.closest('td');
    const row = cell?.parentElement instanceof HTMLTableRowElement ? cell.parentElement.sectionRowIndex : 0;
    const tool = name.closest('[data-tool]');
    const within = tool?.parentElement ? [...tool.parentElement.children].indexOf(tool) : 0;
    return row + (cell?.cellIndex ?? 0) + Math.max(0, within);
  });
  const first = Math.min(...steps);
  const last = Math.max(...steps);
  const span = Math.max(1, last - first);
  const each = Math.min(RISE.each, RISE.cap / span);
  return steps.map((step) => (step - first) * each);
}

/**
 * The inner rules, in frame coordinates: a row line above every body row after the first (the table's width), and
 * column lines along the start edge of every cell after a row's first, merged where cells stack.
 */
function measure(frame: HTMLElement, table: HTMLTableElement): Line[] {
  const origin = frame.getBoundingClientRect();
  const box = table.getBoundingClientRect();
  const lines: Line[] = [];
  const bodyRows = table.tBodies[0] ? [...table.tBodies[0].rows] : [];
  for (const row of bodyRows.slice(1)) {
    lines.push({ x: box.left - origin.left, y: row.getBoundingClientRect().top - origin.top, length: box.width, vertical: false });
  }
  const segments = new Map<number, Array<{ top: number; bottom: number }>>();
  for (const row of table.rows) {
    for (const cell of [...row.cells].slice(1)) {
      const r = cell.getBoundingClientRect();
      const x = Math.round((r.left - origin.left) * 2) / 2;
      const list = segments.get(x) ?? [];
      list.push({ top: r.top - origin.top, bottom: r.bottom - origin.top });
      segments.set(x, list);
    }
  }
  for (const [x, list] of [...segments].sort((a, b) => a[0] - b[0])) {
    list.sort((a, b) => a.top - b.top);
    let run = list[0];
    for (const seg of list.slice(1)) {
      if (run && seg.top - run.bottom <= 1) run.bottom = Math.max(run.bottom, seg.bottom);
      else {
        if (run) lines.push({ x, y: run.top, length: run.bottom - run.top, vertical: true });
        run = seg;
      }
    }
    if (run) lines.push({ x, y: run.top, length: run.bottom - run.top, vertical: true });
  }
  return lines;
}

/** The temporary overlay: one 1 px --line element per rule, scaled open from its start edge (an eager kit.hold
 *  collapses it before the first frame and leaves it drawn when it finishes). */
function draw(frame: HTMLElement, lines: readonly Line[]): HTMLElement {
  const overlay = document.createElement('div');
  overlay.setAttribute('aria-hidden', 'true');
  overlay.setAttribute('data-matrix-draw', '');            // hidden in print (SkillsMatrix.astro)
  overlay.style.cssText = 'position:absolute;inset:0;pointer-events:none;';
  for (const line of lines) {
    const el = document.createElement('div');
    el.style.cssText = [
      'position:absolute',
      `left:${line.x}px`,
      `top:${line.y}px`,
      `width:${line.vertical ? 1 : line.length}px`,
      `height:${line.vertical ? line.length : 1}px`,
      'background:var(--line)',
      'transform-origin:0 0',
    ].join(';');
    overlay.append(el);
  }
  frame.append(overlay);
  return overlay;
}
