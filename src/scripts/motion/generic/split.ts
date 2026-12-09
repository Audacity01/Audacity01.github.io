/**
 * data-split="lines" (docs/DESIGN_SPEC.md §4.8, §7.5): masked line rise, below the fold only.
 * SplitText re-splits on resize and font swaps (autoSplit); each split holds its new lines below their masks
 * (kit.hold, armed lazily as the element nears the viewport), and a re-split after entry carries the rise over (its
 * new lines are held at once, eager, and resume at the time already elapsed). The split is reverted once the rise
 * completes. aria: 'auto' on headings only ('none' on paragraphs). Never on
 * elements containing links or buttons (they would lose their semantics), and at most 4 per page.
 *
 * Cost (§8): SplitText is its own chunk, loaded (and registered) only when a page has an eligible [data-split]
 * element, so its evaluation never lengthens the runtime's start-up task (and without its unused Intl.Segmenter,
 * see importSplitText). The rise is a held Web Animation, not a
 * GSAP tween: no per-line style read while splitting, and the lines rise on the compositor. The returned promise
 * settles once every split task is queued; motion/index.ts awaits it (and the queue) before html.motion-ready.
 */
import type { SplitText as SplitTextClass } from 'gsap/SplitText';
import { devWarn } from '../../core/env';
import type { MotionKit } from '../registry';

const MAX_PER_PAGE = 4;
const RISE = { from: 'translateY(105%)', stagger: 0.09, duration: 0.9 };   // --stagger-line, --dur-reveal

type SplitTextType = typeof SplitTextClass;
let load: Promise<SplitTextType> | null = null;

export function initSplits(kit: MotionKit): Promise<void> {
  const all = [...document.querySelectorAll<HTMLElement>('[data-split="lines"]')];
  if (all.length > MAX_PER_PAGE) devWarn(`[motion] ${all.length} [data-split] elements; only the first ${MAX_PER_PAGE} animate.`);
  const targets = all.slice(0, MAX_PER_PAGE).filter((el) => {
    if (!el.querySelector('a, button')) return true;
    devWarn('[motion] [data-split] on an element containing links or buttons is ignored:', el);
    return false;
  });
  if (targets.length === 0) return Promise.resolve();
  load ??= importSplitText().then((SplitText) => {
    kit.gsap.registerPlugin(SplitText);
    return SplitText;
  });
  // One task per element: splitting measures every line, the heaviest step of the init.
  return load.then(kit.safe((SplitText: SplitTextType) => {
    for (const el of targets) kit.defer(() => { if (kit.isBelowFold(el)) splitLines(el, kit, SplitText); });
  })).then(
    () => undefined,
    (error: unknown) => { devWarn('[motion] SplitText failed to load; [data-split] text stays static:', error); },
  );
}

/**
 * SplitText's module builds an Intl.Segmenter as it evaluates, for character splits only (it is never used for the
 * line splits here), and a page's first Segmenter loads ICU break data: about 25 ms of main-thread CPU, a 100 ms
 * task on a 4x-throttled phone (§8). The constructor is hidden from Intl while the chunk loads and evaluates, and
 * put back right after, so SplitText falls back to its regex character split (never reached by type 'lines'). No
 * code on this site uses Intl.Segmenter. If the property cannot be removed, SplitText simply pays the cost.
 */
async function importSplitText(): Promise<SplitTextType> {
  const intl = Intl as unknown as Record<string, unknown>;
  const segmenter = Object.getOwnPropertyDescriptor(intl, 'Segmenter');
  const hidden = segmenter?.configurable === true && Reflect.deleteProperty(intl, 'Segmenter');
  try {
    return (await import('gsap/SplitText')).SplitText;
  } finally {
    if (hidden && segmenter && !Object.hasOwn(intl, 'Segmenter')) Object.defineProperty(intl, 'Segmenter', segmenter);
  }
}

function splitLines(el: HTMLElement, kit: MotionKit, SplitText: SplitTextType): void {
  let enteredAt: number | null = null;                       // performance.now() of the rise's start (after its delay)
  let current: SplitTextClass | null = null;
  let play: ((delay?: number) => Promise<void>) | null = null;
  let generation = 0;
  let done = false;
  const rise = (split: SplitTextClass, mine: number, delay: number) => {
    void play?.(delay).then(() => {
      if (mine !== generation || done) return;               // a re-split took over
      done = true;
      split.kill();
      split.revert();
    });
  };
  SplitText.create(el, {
    type: 'lines',
    mask: 'lines',
    aria: /^H[1-6]$/.test(el.tagName) ? 'auto' : 'none',
    autoSplit: true,
    onSplit: kit.safe((self: SplitTextClass) => {
      const mine = ++generation;
      current = self;
      play = kit.hold(self.lines, [{ transform: RISE.from }, { transform: 'none' }], {
        duration: RISE.duration, ease: kit.ease.settle, stagger: RISE.stagger, eager: enteredAt !== null,
      });
      // Re-split after entry (resize, font swap): the new lines resume where the old ones were.
      if (enteredAt !== null) rise(self, mine, (enteredAt - performance.now()) / 1000);
    }),
  });
  kit.onEnter(el, (delay) => {
    enteredAt = performance.now() + delay * 1000;
    if (current) rise(current, generation, delay);
  });
}
