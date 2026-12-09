/**
 * Tier-1 entry (docs/DESIGN_SPEC.md §4.7.1, §4.7.3), imported once by BaseLayout's processed <script>.
 * Wires the profile, toggles, anchors, clocks, copy buttons and the module loader, backs up the head script's
 * fonts-ready detection, resyncs the preferences on a back/forward-cache restore, and schedules the deferred blocks
 * and the view-transition helper (load + idle) and the tier-2 motion runtime (masthead settled + load + idle).
 */
import { initProfile } from './core/profile';
import { initToggles } from './core/toggles';
import { initAnchors } from './core/anchors';
import { initClocks } from './core/clock';
import { initClipboard } from './core/clipboard';
import { initModules } from './core/modules';
import { capability, devWarn } from './core/env';
import { releaseDeferred } from './core/deferred';
import { afterLoadIdle } from './core/idle';

const html = document.documentElement;
const profile = initProfile();      // store over html[data-motion]; listens to the OS media query and the toggle
const resyncToggles = initToggles(profile);   // every [data-toggle="edition|motion"] button on the page (§4.9, §5.10)
initAnchors(profile);               // §4.7.5
initClocks();                       // every [data-clock]
initClipboard();                    // every [data-copy] button (§5.11)
initModules({ profile });           // §4.7.4
html.classList.add('app-ready');

// The Ink body grain (base.css) is requested once the page has loaded, outside the before-load transfer (§8).
if (document.readyState === 'complete') html.classList.add('grain');
else addEventListener('load', () => html.classList.add('grain'), { once: true });

// Preferences changed elsewhere: on another page before a back/forward-cache restore, or in another tab. The
// restored page must show the stored edition and motion profile (§4.9); a 'reduce' also stops the motion runtime.
const resync = () => {
  profile.resync();
  resyncToggles();
};
addEventListener('pageshow', (event) => { if (event.persisted) resync(); });
addEventListener('storage', (event) => {
  if (event.key === null || event.key === 'edition' || event.key === 'motion') resync();
});

// Cross-document title morph only while the title is on screen (§4.9). Only engines with the pageswap event need it,
// and nothing needs it before the first navigation: its own small chunk after load + idle, outside the before-load
// transfer (§8).
if ('onpageswap' in window) {
  afterLoadIdle(() => {
    import('./core/view-transitions')
      .then((m) => m.initViewTransitions())
      .catch((error: unknown) => devWarn('[view-transitions] chunk failed to load:', error));
  }, 2000);
}

// On the home page, work after load waits for the masthead to settle (html.mast-done, hero.ts): the motion runtime's
// setup (measuring, arming from-states) and the fonts backstop would otherwise share frames with the compile
// animation and run long (§8). The hero scrub only starts at mast-done anyway. MAST_WAIT_MS bounds the wait if
// hero.ts never runs.
const MAST_WAIT_MS = 3000;
const afterMast = (() => {
  const waiting: Array<() => void> = [];
  let settled = !document.querySelector('#top .ch') || html.classList.contains('mast-done');
  if (!settled) {
    const go = () => {
      if (settled) return;
      settled = true;
      observer.disconnect();
      clearTimeout(timer);
      for (const fn of waiting.splice(0)) fn();
    };
    const observer = new MutationObserver(() => { if (html.classList.contains('mast-done')) go(); });
    const timer = window.setTimeout(go, MAST_WAIT_MS);
    observer.observe(html, { attributes: true, attributeFilter: ['class'] });
  }
  return (fn: () => void) => { if (settled) fn(); else waiting.push(fn); };
})();

// Render the deferred blocks below the fold (base.css data-cv) one per idle period after load (§8). While the
// masthead compiles, deferred.ts uses genuine idle time only (no timeout): never a frame of the compile, and none at
// all where the compile frames are long, but done before Chrome's page-content extraction (about 1 s after load)
// would lay every deferred block out in one long task. anchors.ts' releaseNow() still renders them at once for a jump.
afterLoadIdle(() => { void releaseDeferred(); }, 1000);

// fonts-ready backstop: the head script sets fonts-ready whenever Mona Sans arrives, but may miss a late-populated
// FontFaceSet or the hashed family name. Walking the FontFaceSet forces a style and layout update in Chrome, and so
// does reading document.fonts.ready, so the backstop waits for the masthead too, and touches neither once
// fonts-ready is set.
const markFonts = () => {
  if (html.classList.contains('fonts-ready')) return;
  for (const f of document.fonts) {
    const fam = f.family.replace(/["']/g, '');
    if (/^Mona Sans/.test(fam) && !/fallback/i.test(fam) && f.status === 'loaded') { html.classList.add('fonts-ready'); return; }
  }
};
afterMast(() => {
  if (html.classList.contains('fonts-ready')) return;
  void document.fonts.ready.then(markFonts);
  document.fonts.addEventListener('loadingdone', markFonts);
});

const cap = capability();
let motionStarted = false;
const startMotion = () => {
  if (motionStarted || profile.get() !== 'full' || cap === 'low' || document.body.dataset.page === '404') return;
  motionStarted = true;
  // No profile re-check here: startMotion() checks it on arrival and subscribes, so a Motion toggle press while
  // the chunk downloads is honoured, and a later un-press still starts motion.
  import('./motion/index')
    .then((m) => m.startMotion({ profile, capability: cap }))
    .catch((error: unknown) => {                   // chunk failed to load: the page simply stays static
      html.classList.add('motion-failed');
      devWarn('[motion] runtime failed to load:', error);
    });
};
afterMast(() => afterLoadIdle(startMotion, 1500));
profile.subscribe((p) => { if (p === 'full') afterLoadIdle(startMotion, 300); });
