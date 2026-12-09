/**
 * Deferred rendering (docs/DESIGN_SPEC.md §8, base.css): blocks below the fold carry `data-cv` and skip style,
 * layout and paint until they come near the viewport. The placeholder height is the block's own estimate, in px
 * below 1024 px and from 1024 px; once a block has rendered, `contain-intrinsic-size: auto` remembers its real
 * height. After load, src/scripts/core/deferred.ts removes every `data-cv` (one block per idle period, in document
 * order); the motion runtime waits for that before it measures anything.
 *
 * Blocks nest: a section is a block, and its heavy parts are blocks of their own inside it, so each release is a
 * short task (about 8 ms at desktop speed; Lighthouse's mobile TBT counts 4x that). Releasing the section lays out
 * its frame with the inner blocks at their placeholder sizes; each inner block then follows on its own. Keep the
 * placeholders close to the real heights (measured at 412 and 1440 px, content box: the block's own padding and border
 * come on top of the placeholder), so the page height barely moves as blocks are released. Never put a block on a subgrid (layout containment turns it back into an independent grid) or on
 * an internal table part (size containment does not apply to those). A block is paint-contained until it is released,
 * and for good without JS: where ink belongs outside it (crop marks, a focus ring at its edge, descenders below a
 * tight line box), give it an overflow-clip-margin in its own CSS, or leave that part to the block around it.
 */
export type CvSize = readonly [mobile: number, desktop: number];

/** The attributes for a deferred block, or none when `size` is unset. Spread before the component's own rest. */
export function cvAttrs(size: CvSize | undefined): Record<string, string> {
  return size ? { 'data-cv': '', style: `--cv-block:${size[0]}px;--cv-block-lg:${size[1]}px` } : {};
}
