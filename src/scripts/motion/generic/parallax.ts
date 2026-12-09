/**
 * data-parallax="<amount>" on a plate's art layer (docs/DESIGN_SPEC.md §4.8, §6.5.4): yPercent from -amount to
 * +amount (0.04 = ±4%) across the parent's pass through the viewport ('top bottom' to 'bottom top'). Only where
 * kit.parallax holds (fine pointer, >= 1024 px, capability not low); one ScrollTrigger per element, so keep it to the
 * §4.8 budget (spreads and the optional feature image plate: at most 3). The parent is the trigger and must clip the
 * layer.
 *
 * The parallax element only translates, and it must never carry [data-develop-art] too: GSAP owns its inline
 * transform, and a held develop scale on the same element would be folded into it and kept for good. The art that
 * develops is the layer's content (Plate.astro).
 *
 * Writes happen in the GSAP ticker (requestAnimationFrame), never in a scroll event: each ScrollTrigger only stores
 * its progress (onUpdate, onRefresh), and one ticker callback applies yPercent through a quickSetter where the
 * progress changed. A transform written inside ScrollTrigger's synchronous scroll handler is a scroll-linked
 * positioning effect, which Firefox warns about in the console (and its async scrolling then lags by a frame).
 * The returned cleanup removes the ticker callback and the inline transform; the run's revert kills the triggers.
 */
import type { MotionKit } from '../registry';

const DEFAULT_AMOUNT = 0.04;

interface Layer { el: HTMLElement; percent: number; set: (value: number) => void; progress: number; applied: number }

export function initParallax(kit: MotionKit): (() => void) | undefined {
  if (!kit.parallax) return undefined;
  const { gsap, ScrollTrigger } = kit;
  // Reads first: each quickSetter parses its element's transform once, and each trigger measures its parent.
  const layers: Layer[] = [...document.querySelectorAll<HTMLElement>('[data-parallax]')].map((el) => {
    const amount = Number.parseFloat(el.dataset.parallax ?? '');
    const percent = (Number.isFinite(amount) && amount > 0 ? amount : DEFAULT_AMOUNT) * 100;
    return { el, percent, set: gsap.quickSetter(el, 'yPercent') as (value: number) => void, progress: 0, applied: Number.NaN };
  });
  if (layers.length === 0) return undefined;
  for (const layer of layers) {
    const store = (self: { progress: number }) => { layer.progress = self.progress; };
    ScrollTrigger.create({ trigger: layer.el.parentElement ?? layer.el, start: 'top bottom', end: 'bottom top', onUpdate: store, onRefresh: store });
  }
  const tick = kit.safe(() => {
    for (const layer of layers) {
      if (layer.progress === layer.applied) continue;
      layer.applied = layer.progress;
      layer.set(layer.percent * (2 * layer.progress - 1));
    }
  });
  gsap.ticker.add(tick);                                 // the first write lands in the next frame, before it paints
  // Inline styles only: GSAP's cache keeps the last yPercent, which the next run's first write replaces. (clearProps
  // would re-read the computed transform, and under reduced motion motion.css turns that removal into a 0.01 ms
  // transition still showing the old offset, so GSAP would cache it as a pixel offset and add it to every later write.)
  return () => {
    gsap.ticker.remove(tick);
    for (const { el } of layers) for (const prop of ['transform', 'translate', 'rotate', 'scale']) el.style.removeProperty(prop);
  };
}
