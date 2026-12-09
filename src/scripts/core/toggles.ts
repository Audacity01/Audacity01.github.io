/**
 * Edition and Motion toggles (docs/DESIGN_SPEC.md §4.9, §5.10). Every [data-toggle="edition"|"motion"] button on
 * the page (header icons, footer and index-sheet text variants) is driven by one delegated handler and kept in sync.
 * The runtime sets only state attributes on the buttons:
 *   aria-pressed      edition: Paper is on; motion: the effective profile is 'reduce'
 *   aria-disabled     motion only, while the OS forces reduce (activation is ignored; the button stays focusable)
 *   data-tip-dismissed  the icon tooltip was dismissed with Esc (cleared on blur and pointer leave)
 * The pressed LOOK is not drawn from aria-pressed: the toggle CSS reads html[data-edition] / html[data-motion]
 * (set by the head script before first paint, then kept current here and in profile.ts), so it is right before
 * this module runs. `data-await-module` / `aria-disabled` rendered on the buttons are cleared once the handlers
 * are live.
 * initToggles() returns a resync function (main.ts calls it on a back/forward-cache restore and on storage events):
 * it re-applies the stored edition and re-syncs every button, for preferences changed on another page or tab.
 */
import { readPref, writePref } from './env';
import { REDUCE_QUERY, type ProfileStore } from './profile';

const html = document.documentElement;
const TOGGLES = '[data-toggle="edition"], [data-toggle="motion"]';
let transitions = 0;

export function initToggles(profile: ProfileStore): () => void {
  const buttons = (kind: 'edition' | 'motion') => document.querySelectorAll<HTMLElement>(`[data-toggle="${kind}"]`);

  const syncEdition = () => {
    const pressed = String(html.dataset.edition === 'paper');
    for (const b of buttons('edition')) {
      b.setAttribute('aria-pressed', pressed);
      b.removeAttribute('aria-disabled');
      b.removeAttribute('data-await-module');
    }
  };
  const syncMotion = () => {
    const pressed = String(profile.get() === 'reduce');
    const forced = profile.isSystemReduce();
    for (const b of buttons('motion')) {
      b.setAttribute('aria-pressed', pressed);
      if (forced) b.setAttribute('aria-disabled', 'true');
      else b.removeAttribute('aria-disabled');
      b.removeAttribute('data-await-module');
    }
  };

  syncEdition();   // the head script already applied the stored edition before paint
  syncMotion();
  profile.subscribe(syncMotion);
  matchMedia(REDUCE_QUERY).addEventListener('change', syncMotion);   // forced state can change without a profile change

  document.addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest<HTMLElement>(TOGGLES) : null;
    if (!button || button.getAttribute('aria-disabled') === 'true') return;
    if (button.dataset.toggle === 'edition') {
      setEdition(html.dataset.edition !== 'paper', profile, syncEdition);
    } else {
      profile.setUserReduce(!profile.isUserReduce());
    }
  });

  // Tooltip (icon variant): Esc dismisses it without moving hover or focus (WCAG 1.4.13).
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    for (const b of document.querySelectorAll<HTMLElement>(TOGGLES)) {
      if (b.matches(':hover, :focus-visible')) b.setAttribute('data-tip-dismissed', '');
    }
  });
  const reset = (event: Event, related: EventTarget | null) => {
    const button = event.target instanceof Element ? event.target.closest(TOGGLES) : null;
    if (button && !(related instanceof Node && button.contains(related))) button.removeAttribute('data-tip-dismissed');
  };
  document.addEventListener('focusout', (event) => reset(event, event.relatedTarget));
  document.addEventListener('pointerout', (event) => reset(event, event.relatedTarget));

  // Instant, never a wipe: the stored edition is simply the page's state again (the profile resyncs itself).
  return () => {
    applyEdition(readPref('edition') === 'paper');
    syncEdition();
    syncMotion();
  };
}

/**
 * Switches the edition. Under full motion, where same-document view transitions exist, the change runs inside
 * one with html.vt-edition set, which scopes the wipe (motion.css) to this transition only.
 */
function setEdition(paper: boolean, profile: ProfileStore, sync: () => void): void {
  const apply = () => {
    applyEdition(paper);
    writePref('edition', paper ? 'paper' : null);   // Ink is the default, so it needs no key
    sync();
  };
  if (profile.get() !== 'full' || typeof document.startViewTransition !== 'function') {
    apply();
    return;
  }
  transitions++;
  html.classList.add('vt-edition');
  const transition = document.startViewTransition(apply);
  const done = () => { if (--transitions === 0) html.classList.remove('vt-edition'); };
  transition.ready.catch(() => { /* skipped (e.g. a second press): the change still applies */ });
  transition.finished.then(done, done);
}

/** data-edition drives every token (and color-scheme, tokens.css); theme-color follows the edition's --bg. */
function applyEdition(paper: boolean): void {
  html.setAttribute('data-edition', paper ? 'paper' : 'ink');
  const bg = getComputedStyle(html).getPropertyValue('--bg').trim();
  if (bg) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg);
}
