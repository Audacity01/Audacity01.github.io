/**
 * §02 Record motion (docs/DESIGN_SPEC.md §6.7, §4.8). Runs only under the full profile; reduced motion, no JS and
 * print keep the static markup: every row visible, the carriage on the first entry.
 *
 * No visible entries (the v1 production state): there is no [data-record], so this returns before doing anything.
 *
 * 1. One-shot reveals through kit.onEnter (below the fold only, never re-hidden): the group headings lift, each
 *    row's rule draws left to right, then the row's text fade-lifts with a 60 ms stagger (capped by kit.stagger)
 *    in on-screen order; the rail draws down from the first group heading (where it starts) and the carriage
 *    fades in on the first entry.
 * 2. The carriage: ONE ScrollTrigger (the §4.8 budget for U7), only with two or more entries. Its centre follows
 *    the viewport centre line between the first and the last entry's period line (translateY only), and the
 *    entry nearest to it becomes .is-current (period --text, accent tick). 'step' devices (coarse pointer with
 *    unknown capability, §4.7.6) glide it from entry to entry instead of scrubbing every frame.
 *    The scrub writes in the GSAP ticker (requestAnimationFrame), never in a scroll event, as generic/parallax.ts
 *    does: the ScrollTrigger only stores its progress (onUpdate, onRefresh), and one ticker callback moves the
 *    carriage through a quickSetter and sets .is-current when the progress changed. A transform written inside
 *    ScrollTrigger's synchronous scroll handler (a scrubbed tween) is a scroll-linked positioning effect, which
 *    Firefox warns about in the console (and its async scrolling then lags by a frame).
 * Everything GSAP made is reverted with the run; the returned cleanup removes the ticker callback and the
 * carriage's inline transform and restores the server state (.is-current on the first entry), so the section
 * survives a Motion toggle, a fine/lg flip or print and can run again.
 */
import type { SectionMotion } from '../registry';

const LIFT = 12;              // px, the fade-lift distance (§3.4)
const ITEM_STAGGER = 0.06;    // s, --stagger-item
const RULE = 0.7;             // s, row rule draw
const TEXT_AT = 0.18;         // s into the rule draw when the text starts
const TEXT = 0.5;             // s, text fade-lift
const RAIL = 0.9;             // s, rail draw (--dur-reveal)
const STEP = 0.4;             // s, carriage glide in step mode
const CURRENT = 'is-current';

const experience: SectionMotion = (root, kit) => {
  const record = root.querySelector<HTMLElement>('[data-record]');
  const rail = record?.querySelector<HTMLElement>('[data-rail]');
  const line = rail?.querySelector<HTMLElement>('[data-rail-line]');
  const carriage = rail?.querySelector<HTMLElement>('[data-carriage]');
  const entries = record ? [...record.querySelectorAll<HTMLElement>('[data-entry]')] : [];
  if (!record || !rail || !line || !carriage || entries.length === 0) return;

  const { gsap, ease } = kit;
  const initial = Math.max(0, entries.findIndex((entry) => entry.classList.contains(CURRENT)));
  let current = initial;
  const setCurrent = (index: number) => {
    if (index === current) return;
    entries[current]?.classList.remove(CURRENT);
    entries[index]?.classList.add(CURRENT);
    current = index;
  };

  // ---- 1. Reveals: read every rect first, then write. Every from-state is a held Web Animation (kit.hold,
  //         kit.lift): no style reads, no inline motion state, the reveals run on the compositor (§8). ----
  const allHeadings = [...record.querySelectorAll<HTMLElement>('[data-record-heading]')];
  const headings = allHeadings.filter((el) => kit.isBelowFold(el));
  const rows = entries.filter((entry) => kit.isBelowFold(entry));
  // The rail (and the carriage) reveal with the first group heading, where the rail starts, and only while that
  // heading has never been revealed: the observer marks the element it fires for, so a re-run (Motion toggle,
  // fine/lg flip) never re-hides them.
  const railHead = headings[0] !== undefined && headings[0] === allHeadings[0] ? headings[0] : null;

  const rules = rows.map((row) => row.querySelector<HTMLElement>('[data-entry-rule]'));
  const rowParts = rows.map((row) => [...row.querySelectorAll<HTMLElement>('[data-entry-part]')]);
  // Reading order on screen: top to bottom, then left to right (the period leads although the h4 comes first).
  // Measured now, with the other reads, so no reveal reads layout mid-scroll.
  const ordered = rowParts.map((parts) => parts
    .map((part) => ({ part, box: part.getBoundingClientRect() }))
    .sort((a, b) => Math.round(a.box.top - b.box.top) || a.box.left - b.box.left)
    .map(({ part }) => part));

  // ---- Write ----
  for (const heading of headings) {
    const lift = kit.lift([heading], { y: LIFT, duration: TEXT, ease: ease.snap });
    kit.onEnter(heading, (delay) => { void lift(delay); });
  }

  const origins: HTMLElement[] = [];                         // inline transform-origins this run set (restored)
  rows.forEach((row, i) => {
    const rule = rules[i] ?? null;
    const parts = ordered[i] ?? [];
    if (rule) {
      rule.style.transformOrigin = '0% 50%';
      origins.push(rule);
    }
    const draw = rule ? kit.hold([rule], [{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: RULE, ease: ease.glide }) : null;
    const lift = kit.lift(parts, { y: LIFT, duration: TEXT, ease: ease.snap, stagger: kit.stagger(ITEM_STAGGER, parts.length) });
    kit.onEnter(row, (delay) => {
      void draw?.(delay);
      void lift(delay + (rule ? TEXT_AT : 0));
    });
  });

  if (railHead) {
    line.style.transformOrigin = '50% 0%';
    origins.push(line);
    const draw = kit.hold([line], [{ transform: 'scaleY(0)' }, { transform: 'none' }], { duration: RAIL, ease: ease.glide });
    const show = kit.hold([carriage], [{ opacity: 0 }, { opacity: 1 }], { duration: TEXT, ease: ease.snap });
    kit.onEnter(railHead, (delay) => {
      void draw(delay);
      void show(delay + RULE * 0.5);
    });
  }

  const restore = () => {
    setCurrent(initial);
    for (const el of origins) el.style.removeProperty('transform-origin');
  };
  if (entries.length < 2) return restore;

  // ---- 2. Carriage: one ScrollTrigger ----
  // anchors[i]: entry i's period line (its tick), from the rail's top; offsets[i]: the carriage's translateY there
  // (0 for the first entry, where CSS rests it). Layout reads only: offsetTop ignores the carriage's transform.
  const ticks = entries.map((entry) => entry.querySelector<HTMLElement>('[data-entry-tick]') ?? entry);
  let anchors: number[] = [];
  let offsets: number[] = [];
  const measure = () => {
    const top = rail.getBoundingClientRect().top;
    const rest = carriage.offsetTop + carriage.offsetHeight / 2;
    anchors = ticks.map((tick) => tick.getBoundingClientRect().top + 0.5 - top);
    offsets = anchors.map((anchor) => anchor - rest);
  };
  const first = () => anchors[0] ?? 0;
  const last = () => anchors[anchors.length - 1] ?? 0;
  const nearest = (progress: number) => {
    const y = first() + progress * (last() - first());
    let best = 0;
    anchors.forEach((anchor, i) => { if (Math.abs(anchor - y) < Math.abs(anchors[best]! - y)) best = i; });
    return best;
  };
  const offset = (index: number) => offsets[index] ?? 0;
  measure();

  const trigger = {
    trigger: rail,
    start: () => { measure(); return `top+=${first()} center`; },
    end: () => `top+=${last()} center`,
    invalidateOnRefresh: true,
  };

  if (kit.scrubMode === 'scrub') {
    // Reads first: the quickSetter parses the carriage's transform once.
    const setY = gsap.quickSetter(carriage, 'y', 'px') as (value: number) => void;
    let progress = 0;
    let applied = Number.NaN;                                // NaN: write on the next frame whatever the progress
    kit.ScrollTrigger.create({
      ...trigger,
      onUpdate: (self) => { progress = self.progress; },
      // A refresh re-measures the offsets (start()), so the same progress may need a new position.
      onRefresh: (self) => { progress = self.progress; applied = Number.NaN; },
    });
    const write = () => {
      if (progress === applied) return;
      applied = progress;
      setY(offset(0) + progress * (offset(offsets.length - 1) - offset(0)));
      setCurrent(nearest(progress));
    };
    // gsap.ticker.add() ticks at once, synchronously, when the ticker was asleep (no tween ran for about two
    // seconds: a Motion toggle pressed Reduce, then Full again). That first call runs inside this section's own
    // context, where a kit.safe wrapper must never run (registry.ts: it nests the run's context in the section's,
    // and the next revert overflows the stack). So the ticker calls the plain function until this mount returns.
    const safeWrite = kit.safe(write);
    let mounted = false;
    const tick = () => { (mounted ? safeWrite : write)(); };
    gsap.ticker.add(tick);                                   // the first write lands in the next frame, before it paints
    mounted = true;
    // Inline styles only, as generic/parallax.ts: GSAP's cache keeps the last y, which the next run's first write
    // replaces (clearProps would re-read the computed transform mid-transition under reduced motion).
    return () => {
      gsap.ticker.remove(tick);
      for (const prop of ['transform', 'translate', 'rotate', 'scale']) carriage.style.removeProperty(prop);
      restore();
    };
  } else {
    gsap.set(carriage, { y: offset(0) });
    const glideTo = (progress: number) => {
      const index = nearest(progress);
      if (index === current) return;
      setCurrent(index);
      gsap.to(carriage, { y: offset(index), duration: STEP, ease: ease.snap, overwrite: 'auto' });
    };
    const settleAt = (progress: number) => {
      const index = nearest(progress);
      setCurrent(index);
      gsap.set(carriage, { y: offset(index) });
    };
    const glide = kit.safe(glideTo);
    const settle = kit.safe(settleAt);
    // ScrollTrigger.create() refreshes, and may update, synchronously, so its first onRefresh/onUpdate run inside
    // this section's own context. A kit.safe wrapper must never be called there (registry.ts: it nests the run's
    // context in the section's, and the next revert overflows the stack), so those calls use the plain functions.
    let created = false;
    kit.ScrollTrigger.create({
      ...trigger,
      onUpdate: (self) => (created ? glide : glideTo)(self.progress),
      onRefresh: (self) => (created ? settle : settleAt)(self.progress),
    });
    created = true;
  }

  return restore;
};

export default experience;
