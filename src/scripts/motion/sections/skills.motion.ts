/**
 * Skills motion (docs/DESIGN_SPEC.md §6.4, Appendix H): Fig. 03 rules itself, and that is all. Skills is the quiet
 * section between §02 (the case studies) and §04 (the MouseBridge demo), so the tool names no longer rise: the
 * table's names, chips and numbers are static from the first frame. One-shot via kit.onEnter (shared
 * IntersectionObserver); no ScrollTriggers. Runs only under full motion, only for a table that is displayed
 * (>= 640 px; the phone lists use the generic reveal group) and wholly below the fold at arming. Reduced motion,
 * no JS and a table already on screen all keep the static final state.
 *
 * - Armed: the inner rules are hidden (.is-ruling sets --rule transparent; the frame lines stay).
 * - On enter: the inner rules are measured and drawn as a temporary aria-hidden overlay, the row lines left to
 *   right, then the column lines top to bottom, 80 ms apart. When they finish, the overlay is removed and the
 *   table's own borders take over at the same positions.
 * - Revert (Motion toggle, breakpoint flip, print): the run cancels every animation; the returned cleanup removes
 *   the overlay and .is-ruling.
 * - Cost (§8): every read (rects) comes before the writes; the overlay lines are Web Animations (kit.hold, made on
 *   entry), so the draw runs on the compositor.
 */
import type { SectionMotion } from '../registry';

const RULING = 'is-ruling';
const RULE = { duration: 0.6, stagger: 0.08, columnsAfter: 0.35 };   // columns start while the last rows draw

interface Line { x: number; y: number; length: number; vertical: boolean }

const skills: SectionMotion = (root, kit) => {
  const { ease } = kit;
  const frame = root.querySelector<HTMLElement>('[data-matrix]');
  const table = frame?.querySelector('table');
  // Read first: a hidden table (phones) or one already in view is left alone.
  if (!frame || !table || frame.getClientRects().length === 0 || !kit.isBelowFold(frame)) return;

  let overlay: HTMLElement | null = null;
  const settle = () => {
    overlay?.remove();
    overlay = null;
    frame.classList.remove(RULING);
  };

  // Write: the armed state (the inner rules hidden until they draw).
  frame.classList.add(RULING);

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
  });

  return settle;
};

export default skills;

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
