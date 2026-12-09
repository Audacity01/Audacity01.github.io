/**
 * Deferred rendering (docs/DESIGN_SPEC.md §8, base.css): blocks below the fold carry data-cv
 * (content-visibility: auto), so the first render covers only the header and the hero.
 *
 * After load, releaseDeferred() renders them one at a time, one block per idle period in document order: it
 * removes data-cv and lays the block out at once, so each block's first render is its own short task instead of
 * one long task later (a layout query, find-in-page or the browser's own page-content extraction would otherwise
 * render every skipped block in a single task). Blocks nest (src/lib/cv.ts): a section's own release lays out its
 * frame with its inner blocks still at their placeholder sizes, and each inner block follows as its own task, so no
 * single release is a long task. A block without inner blocks is laid out in one task, so a heavy one is split by
 * nesting blocks in it (cvAttrs on its heavy parts). Everything is then laid out for real before the motion runtime
 * measures anything (motion/index.ts awaits the same promise): no ScrollTrigger or from-state ever sees a placeholder
 * height (§4.8).
 * releaseNow() does the rest at once, for an in-page jump that must land exactly (anchors.ts). Released blocks stay
 * released. Without JS, data-cv simply stays.
 *
 * While the masthead compiles (a page with a masthead, html.mast-compile, not yet html.mast-done) a block is
 * released only in genuine idle time: requestIdleCallback without a timeout, so the release never takes a frame
 * from the compile. On a device whose compile frames fill the frame budget there is no idle time, and the release
 * waits for mast-done; on a fast one it uses the time left between compile frames. That matters in Chrome, whose
 * page-content extraction runs about 1 s after `load`, inside the compile, and lays out every block still deferred
 * in one long task (a single 60 ms task on a fast desktop, about 4x that on a phone; the TBT budget, §8). Elsewhere
 * (and after mast-done) a block waits at most IDLE_TIMEOUT for an idle period. Without requestIdleCallback (Safari)
 * the release polls until the compile ends. The head script sets mast-compile on every page, but only the home page
 * has a masthead (and hero.ts to set mast-done), so on any other page the compile never holds the release back; and
 * nowhere does it hold it back for more than COMPILE_WAIT_MAX. The decisions live in ./deferred-policy.ts.
 */
import { nextWait, type MastState } from './deferred-policy';

const html = document.documentElement;
let masthead: boolean | undefined;
const mast = (): MastState => ({
  masthead: (masthead ??= document.querySelector('#top .ch, .mast-line') !== null),
  compile: html.classList.contains('mast-compile'),
  done: html.classList.contains('mast-done'),
});

let start = 0;   // performance.now() when releaseDeferred() began: the compile wait is capped from here
const idle = (fn: () => void) => {
  const wait = nextWait({ idleCallback: 'requestIdleCallback' in window, state: mast(), waited: performance.now() - start });
  if (wait.kind === 'idle') requestIdleCallback(() => fn(), wait.timeout === undefined ? {} : { timeout: wait.timeout });
  else if (wait.kind === 'poll') setTimeout(() => idle(fn), wait.ms);
  else setTimeout(fn, 0);
};

let queue: HTMLElement[] | null = null;
let released: Promise<void> | null = null;
let settle: () => void = () => {};

/** Releases every deferred block (once per page view); resolves when the last one has been laid out. */
export function releaseDeferred(): Promise<void> {
  if (released) return released;
  start = performance.now();
  queue = [...document.querySelectorAll<HTMLElement>('[data-cv]')];
  released = new Promise((resolve) => { settle = resolve; });
  const next = () => {
    const block = queue?.shift();
    if (!block) { settle(); return; }
    block.removeAttribute('data-cv');
    void block.offsetHeight;   // lay the block out now, inside this idle task, not in the next frame
    idle(next);
  };
  idle(next);
  return released;
}

/** Releases whatever is still deferred, synchronously: positions below are exact once this returns. */
export function releaseNow(): void {
  const rest = queue ?? [...document.querySelectorAll<HTMLElement>('[data-cv]')];
  if (rest.length === 0) return;
  for (const block of rest.splice(0)) block.removeAttribute('data-cv');
  released ??= Promise.resolve();
  settle();
}
