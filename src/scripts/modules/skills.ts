/**
 * Skills Trace (docs/DESIGN_SPEC.md §6.4): a lazy module mounted on section#skills when it nears the viewport.
 *
 * Single-select: pressing a case-study or project button sets aria-pressed="true" on it and un-presses the previous
 * one; pressing the active button again, Clear, or Esc inside the control clears the trace. Each button carries its
 * targets as data (TraceControl.astro renders them from derive.traceTargets / derive.traceSummary; no copy.ts in this
 * chunk):
 * - [data-tool] elements (table tools and list items) whose tool is traced get .is-traced, and so does the table
 *   cell holding them; that cell's row header and its language column header get .has-trace (the gutter square);
 * - [data-lang] elements (language column headers and the Languages list items) get .is-traced, so a
 *   languages-only project (LeetCode) still lights C# and Python;
 * - [data-ref] links to the traced case study or project get .is-traced;
 * - the root gets [data-tracing="<slug>"], which swaps every untraced name to --text-3 in CSS (never opacity).
 * The summary sentence is announced on press only (never on clear) and mirrored in the visible readout.
 * Controls are ignored while aria-disabled="true" (the loader removes it after this mount).
 * It also keeps the chip row's data-lenis-prevent to the phone layout, the only one where the row scrolls, and there
 * scrolls the row sideways to show a keyboard-focused chip whole, with its focus ring.
 */
import type { ModuleMount } from '../core/modules';

const TRACED = 'is-traced';
const MARKED = 'has-trace';
/** The chip row layout of TraceControl.astro (its scroll-snap media query). */
const PHONE = '(max-width: 639.98px)';

const words = (value: string | undefined): ReadonlySet<string> => new Set((value ?? '').split(/\s+/).filter(Boolean));

const mount: ModuleMount = (root, env) => {
  const control = root.querySelector<HTMLElement>('[data-trace-control]');
  if (!control) return;
  const readout = control.querySelector<HTMLElement>('[data-trace-readout]');
  const toolEls = [...root.querySelectorAll<HTMLElement>('[data-tool]')];
  const langEls = [...root.querySelectorAll<HTMLElement>('[data-lang]')];
  const refEls = [...root.querySelectorAll<HTMLElement>('[data-ref]')];
  const columnHeads = new Map(
    langEls.filter((el) => el.matches('th')).map((el) => [el.dataset.lang ?? '', el] as const),
  );

  let active: HTMLButtonElement | null = null;
  let lit: Element[] = [];

  const light = (el: Element | null | undefined, cls: string = TRACED) => {
    if (!el) return;
    el.classList.add(cls);
    lit.push(el);
  };
  const unlight = () => {
    for (const el of lit) el.classList.remove(TRACED, MARKED);
    lit = [];
  };

  const trace = (button: HTMLButtonElement) => {
    unlight();
    const slug = button.dataset.traceSlug ?? '';
    const tools = words(button.dataset.traceTools);
    const languages = words(button.dataset.traceLanguages);
    for (const el of toolEls) {
      if (!tools.has(el.dataset.tool ?? '')) continue;
      light(el);
      const cell = el.closest('td');
      if (!cell) continue;                                   // a list item, not a table cell
      light(cell);
      light(cell.parentElement?.querySelector('th[scope="row"]'), MARKED);
      light(columnHeads.get(cell.dataset.cellLang ?? ''), MARKED);   // shared cells have no column header
    }
    for (const el of langEls) {
      if (!languages.has(el.dataset.lang ?? '')) continue;
      light(el);
      if (el.matches('th')) light(el, MARKED);
    }
    for (const el of refEls) if (el.dataset.ref === slug) light(el);
    root.setAttribute('data-tracing', slug);
    if (readout) readout.textContent = button.dataset.traceSummary ?? '';
  };

  const clear = () => {
    if (!active) return;
    active.setAttribute('aria-pressed', 'false');
    active = null;
    unlight();
    root.removeAttribute('data-tracing');
    if (readout) readout.textContent = '';
  };

  control.addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest('button') : null;
    if (!button || !control.contains(button) || button.getAttribute('aria-disabled') === 'true') return;
    if (button.hasAttribute('data-trace-clear')) {
      clear();
      return;
    }
    if (!button.dataset.traceSlug) return;
    if (button === active) {
      clear();
      return;
    }
    active?.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-pressed', 'true');
    active = button;
    trace(button);
    const summary = button.dataset.traceSummary;
    if (summary) env.announce(summary);
  }, { signal: env.signal });

  control.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !active) return;
    event.preventDefault();
    clear();
  }, { signal: env.signal });

  // data-lenis-prevent belongs to the phone chip row (it scrolls sideways). From 640 px the chips wrap and do not
  // scroll, and there the attribute would only make wheeling over the sticky control skip Lenis's smoothing.
  const row = control.querySelector<HTMLElement>('[data-trace-group]');
  const phone = matchMedia(PHONE);
  const syncLenis = () => row?.toggleAttribute('data-lenis-prevent', phone.matches);
  syncLenis();
  phone.addEventListener('change', syncLenis, { signal: env.signal });

  // In the phone row, a chip reached with the keyboard can sit half outside the row (the browser only scrolls a
  // focused element that is wholly hidden). Bring it, and so its ring, inside the content edges: scroll the row
  // sideways only (never the page) to the chip's own snap position (its start on the scroll-padding edge), which
  // the mandatory snap then keeps; the browser clamps the last chips to the end of the row. Pointer focus is left
  // alone, so a tap never moves the chip under the finger.
  row?.addEventListener('focusin', (event) => {
    const chip = event.target;
    if (!phone.matches || !(chip instanceof HTMLElement) || !chip.matches('.trace__btn:focus-visible')) return;
    const style = getComputedStyle(row);
    const view = row.getBoundingClientRect();
    const box = chip.getBoundingClientRect();
    const start = view.left + (parseFloat(style.scrollPaddingLeft) || 0);
    const end = view.right - (parseFloat(style.scrollPaddingRight) || 0);
    if (box.left >= start - 1 && box.right <= end + 1) return;
    row.scrollTo({ left: row.scrollLeft + box.left - start, behavior: 'instant' });
  }, { signal: env.signal });

  // A project number's name tooltip (.ref::after, skills-matrix.css) covers the cells around it, so Esc dismisses
  // it (WCAG 1.4.13) without moving the pointer or focus. It stays hidden until the pointer leaves that number or
  // focus moves on; the next number hovered or focused shows its own again.
  const matrix = root.querySelector<HTMLElement>('[data-matrix]');
  if (matrix) {
    const TIPS_OFF = 'data-tips-off';
    const restore = () => matrix.removeAttribute(TIPS_OFF);
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !matrix.querySelector('.ref:hover, .ref:focus-visible')) return;
      matrix.setAttribute(TIPS_OFF, '');
    }, { signal: env.signal });
    matrix.addEventListener('pointerout', (event) => {
      if (event.target instanceof Element && event.target.closest('.ref')) restore();
    }, { signal: env.signal });
    matrix.addEventListener('focusout', restore, { signal: env.signal });
  }

  return clear;
};

export default mount;
