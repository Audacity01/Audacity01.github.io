/**
 * The single polite announcer (docs/DESIGN_SPEC.md §5.13), writing to LiveRegion.astro's
 * <div id="announcer" aria-live="polite" aria-atomic="true">.
 * - At most one message per 750 ms; while throttled, only the latest message is kept.
 * - The same message again within 2 s is dropped.
 * - The text is cleared 3 s after it was spoken.
 * Call it only from press, keyboard or selection handlers: never on hover or autoplay.
 */
const GAP = 750;
const DEDUPE = 2000;
const CLEAR = 3000;
/** Delay before re-writing identical text, so assistive tech sees a change rather than a no-op mutation. */
const REWRITE = 100;

let lastText = '';
let lastAt = -Infinity;
let pending: string | null = null;
let gapTimer = 0;
let clearTimer = 0;

export function announce(message: string): void {
  const text = message.trim();
  if (!text) return;
  if (text === lastText && performance.now() - lastAt < DEDUPE) return;
  pending = text;
  if (gapTimer) return;                     // a flush is already scheduled; it will speak the latest message
  const wait = lastAt + GAP - performance.now();
  if (wait > 0) gapTimer = window.setTimeout(flush, wait);
  else flush();
}

function flush(): void {
  gapTimer = 0;
  const text = pending;
  pending = null;
  const region = document.getElementById('announcer');
  if (!text || !region) return;
  if (text === lastText && performance.now() - lastAt < DEDUPE) return;
  lastText = text;
  lastAt = performance.now();
  window.clearTimeout(clearTimer);
  if (region.textContent === text) {
    region.textContent = '';
    window.setTimeout(() => { region.textContent = text; }, REWRITE);
  } else {
    region.textContent = text;
  }
  clearTimer = window.setTimeout(() => { region.textContent = ''; }, CLEAR);
}
