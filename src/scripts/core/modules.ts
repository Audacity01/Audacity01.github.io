/**
 * Interaction module loader (docs/DESIGN_SPEC.md §4.7.4).
 * Every [data-module="<name>"] root loads src/scripts/modules/<name>.ts (its own lazy chunk; the eager trio is bundled
 * into this chunk, see below) and calls its default export, a ModuleMount, once. Names without a file are ignored
 * (warned in dev only).
 *
 * Timing, from data-module-load (default "visible"):
 *   eager        imported immediately (tier 1)
 *   visible      when the root comes within 600 px of the viewport (one shared IntersectionObserver), or on the
 *                first pointerdown / focusin inside the root (capture phase) if Tab or a press gets there first
 *   interaction  on the first pointerdown / focusin / click inside the root (capture phase)
 *
 * Tier-1 preparation (`prepare` below) runs synchronously in the root scan, for what must exist before any chunk:
 * the Edge Crossing stage gets role="group", aria-label, aria-roledescription, aria-describedby (its help) and
 * tabindex="0" from the figure's <script type="application/json" data-strings>, so forward Tab reaches it before
 * its Copy button however slow the chunk is. Its mount adds only handlers (a key pressed on the stage before then
 * does nothing). Never server-rendered: without JS there is no dead tab stop.
 *
 * After a successful mount the loader removes aria-disabled and data-await-module from every [data-await-module]
 * element inside the root (the root included), marks the root data-module-mounted, then replays the first click
 * that landed on a button inside the root before the mount resolved. Links are never replayed (they already did
 * their default), nor are buttons with a tier-1 handler. With nested roots (the mobile index inside the header) a
 * click belongs only to the innermost root that contains the button, so one tap is replayed at most once.
 * If the chunk fails, the controls stay aria-disabled.
 */
import { announce } from './announce';
import { capability, devWarn, finePointer, type Capability } from './env';
import type { ProfileStore } from './profile';

export interface ModuleEnv {
  profile: ProfileStore;            // get(): 'full' | 'reduce'; subscribe(fn): unsubscribe
  capability: Capability;
  finePointer: boolean;             // matchMedia('(hover: hover) and (pointer: fine)') at startup
  announce: (msg: string) => void;  // §5.13 (throttled polite live region)
  signal: AbortSignal;              // aborted when the page is discarded; use it for listeners
}
export type ModuleMount = (root: HTMLElement, env: ModuleEnv) => void | (() => void);

/**
 * The modules every home view mounts at once (data-module-load="eager": header, mobile-index, hero) are bundled into
 * this tier-1 chunk rather than split into chunks of their own: that saves three requests before `load` (§8). Their
 * mounts still run in tasks of their own after this one (see start()). Every other module is a lazy chunk.
 */
const bundled = import.meta.glob<{ default: ModuleMount }>(['../modules/header.ts', '../modules/mobile-index.ts', '../modules/hero.ts'], { eager: true });
const loaders = import.meta.glob<{ default: ModuleMount }>(['../modules/*.ts', '!../modules/header.ts', '!../modules/mobile-index.ts', '!../modules/hero.ts']);
const VISIBLE_MARGIN = '600px';
const TRIGGERS = ['pointerdown', 'focusin', 'click'] as const;
/** A "visible" root also starts on these, in case focus or a press reaches it before the observer does. */
const EARLY_TRIGGERS = ['pointerdown', 'focusin'] as const;
/** Buttons handled by tier-1 code from the start (core/clipboard.ts, core/toggles.ts): never replayed. */
const LIVE_BUTTONS = '[data-copy], [data-toggle]';

/** The figure's data-strings JSON (EdgeCrossing.astro, server-rendered strings); only the fields tier 1 needs. */
interface StageStrings { label?: string; roleDescription?: string }

/**
 * Tier-1 preparation per module name: semantics a root needs before its chunk arrives (see the header).
 * Idempotent; missing or malformed strings leave the server-rendered markup as it is.
 */
const prepare: Readonly<Partial<Record<string, (root: HTMLElement) => void>>> = {
  'edge-crossing': (root) => {
    const stage = root.querySelector<HTMLElement>('.xing__stage');
    const help = root.querySelector('.xing__help');
    let t: StageStrings = {};
    try {
      t = JSON.parse(root.querySelector('script[data-strings]')?.textContent ?? '') as StageStrings;
    } catch { /* no strings: no stage semantics */ }
    if (!stage || !t.label || stage.hasAttribute('tabindex')) return;
    stage.setAttribute('role', 'group');
    stage.setAttribute('aria-label', t.label);
    if (t.roleDescription) stage.setAttribute('aria-roledescription', t.roleDescription);
    if (help?.id) stage.setAttribute('aria-describedby', help.id);
    stage.tabIndex = 0;
  },
};

export function initModules({ profile }: { profile: ProfileStore }): void {
  const controller = new AbortController();
  const env: ModuleEnv = { profile, capability: capability(), finePointer: finePointer(), announce, signal: controller.signal };
  const cleanups: Array<() => void> = [];
  const started = new WeakSet<HTMLElement>();
  const replay = new WeakMap<HTMLElement, HTMLButtonElement>();

  // Abort only when the page is really going away: a page restored from the back/forward cache must keep working.
  addEventListener('pagehide', (event) => {
    if (event.persisted) return;
    controller.abort();
    for (const cleanup of cleanups.splice(0)) cleanup();
  });

  const mount = (root: HTMLElement, mod: { default: ModuleMount }) => {
    const cleanup = mod.default(root, env);
    if (typeof cleanup === 'function') cleanups.push(cleanup);
    const waiting = [root, ...root.querySelectorAll<HTMLElement>('[data-await-module]')];
    for (const el of waiting) {
      if (!el.hasAttribute('data-await-module')) continue;
      el.removeAttribute('aria-disabled');
      el.removeAttribute('data-await-module');
    }
    root.setAttribute('data-module-mounted', '');
    const button = replay.get(root);
    replay.delete(root);
    if (button?.isConnected) button.click();
  };

  let io: IntersectionObserver | null = null;
  const start = (root: HTMLElement) => {
    if (started.has(root) || root.hasAttribute('data-module-mounted')) return;
    started.add(root);
    io?.unobserve(root);
    const name = root.dataset.module ?? '';
    const path = `../modules/${name}.ts`;
    const own = bundled[path];
    // A bundled module mounts in a task of its own, as a lazy chunk's would: never inside the end-of-parse task.
    const load = own ? () => new Promise<{ default: ModuleMount }>((resolve) => { setTimeout(() => resolve(own), 0); }) : loaders[path];
    if (!load) {
      devWarn(`[modules] no src/scripts/modules/${name}.ts for`, root);
      return;
    }
    load()
      .then((mod) => mount(root, mod))
      .catch((error: unknown) => devWarn(`[modules] "${name}" failed to load or mount:`, error));
  };

  // Until a root is mounted, remember the first button click inside it so it can be replayed. Only the innermost
  // root that contains the button records it: an outer root replaying the same tap would activate it twice (and
  // its own replay, a synthetic click, bubbles through the outer roots too).
  const record = (root: HTMLElement) => {
    root.addEventListener('click', (event) => {
      if (root.hasAttribute('data-module-mounted') || replay.has(root)) return;
      const button = event.target instanceof Element ? event.target.closest('button') : null;
      if (!button || button.closest('[data-module]') !== root || button.matches(LIVE_BUTTONS)) return;
      replay.set(root, button);
    }, { capture: true, signal: controller.signal });
  };

  const observe = (root: HTMLElement) => {
    io ??= new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        io?.unobserve(entry.target);
        start(entry.target as HTMLElement);
      }
    }, { rootMargin: `${VISIBLE_MARGIN} 0px` });
    io.observe(root);
  };

  /** Starts the root on the first of these events inside it (capture phase: before any handler of its own). */
  const startOn = (root: HTMLElement, types: readonly string[]) => {
    const trigger = () => {
      for (const type of types) root.removeEventListener(type, trigger, { capture: true });
      start(root);
    };
    for (const type of types) root.addEventListener(type, trigger, { capture: true, passive: true, signal: controller.signal });
  };

  for (const root of document.querySelectorAll<HTMLElement>('[data-module]')) {
    if (root.hasAttribute('data-module-mounted')) continue;
    prepare[root.dataset.module ?? '']?.(root);
    record(root);
    const mode = root.dataset.moduleLoad ?? 'visible';
    if (mode === 'eager') {
      start(root);
    } else if (mode === 'interaction') {
      startOn(root, TRIGGERS);
    } else {
      observe(root);
      startOn(root, EARLY_TRIGGERS);
    }
  }
}
