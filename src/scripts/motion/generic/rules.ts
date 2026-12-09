/**
 * Beam rules with trigger="scroll" (docs/DESIGN_SPEC.md §5.9), below the fold only. Rule.astro's CSS does the
 * drawing; this only moves the state: .is-armed (unlit --line) at start, then .is-fired on enter (the beam
 * passes once, 900 ms, and the line settles lit). Rules with trigger="mast-done" or "none" are not touched.
 */
import type { MotionKit } from '../registry';

const ARMED = 'is-armed';
const FIRED = 'is-fired';

export function initRules(kit: MotionKit): () => void {
  const rules = [...document.querySelectorAll<HTMLElement>('[data-rule="scroll"]')].filter((rule) => kit.isBelowFold(rule));
  for (const rule of rules) {
    rule.classList.add(ARMED);
    kit.onEnter(rule, () => rule.classList.replace(ARMED, FIRED));
  }
  return () => {
    for (const rule of rules) rule.classList.remove(ARMED, FIRED);
  };
}
