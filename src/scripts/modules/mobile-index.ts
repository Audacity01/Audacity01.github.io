/**
 * Mobile index (docs/DESIGN_SPEC.md §6.1), mounted eagerly on MobileIndex's root: it owns the only navigation below
 * 1024 px, so a first tap must never be lost (the loader replays a tap that lands before this mounts).
 *
 * - Index opens <dialog id="mobile-index"> with showModal(): native focus trap, inert page, Esc. Focus starts on
 *   Close (autofocus): the sheet itself is a scroll container and has tabindex="-1", so it never takes focus
 *   (initial or sequential) with a ring nobody can see.
 * - Open: lockScroll() (Lenis and native, core/scroll.ts) and data-lenis-prevent on the sheet.
 * - Close (close button, Esc): under full motion the sheet plays its 350 ms wipe up (.is-closing), then closes;
 *   reduced: at once. Every close path ends in finish(): unlock, data-lenis-prevent off, aria-expanded false,
 *   focus back on Index.
 * - A same-page section link: the default is prevented, the sheet closes, then core/anchors jumpTo() scrolls,
 *   focuses the section heading, pushes history and reveals the header. Other links keep their default.
 * - Reaching 1024 px while open closes it at once (the control no longer exists there). Focus that was in the
 *   sheet goes to the first header section link shown from there, not to the hidden Index (WCAG 2.4.3).
 * - Coming back through the back/forward cache (a sheet link left the page) closes it at once.
 */
import { jumpTo } from '../core/anchors';
import type { ModuleMount } from '../core/modules';
import { lockScroll, unlockScroll } from '../core/scroll';

const DESKTOP = '(min-width: 1024px)';
const CLOSE_MS = 360;     // the 350 ms wipe plus a frame

const mountMobileIndex: ModuleMount = (root, env) => {
  const opener = root.querySelector<HTMLButtonElement>('button[aria-controls]');
  const dialog = root.querySelector<HTMLDialogElement>('dialog');
  if (!opener || !dialog) return;
  const controller = new AbortController();
  const { signal } = controller;
  let locked = false;
  let closeTimer = 0;

  /** Restores the page after any close (idempotent: the native 'close' event may follow a manual finish). */
  const finish = (refocus: boolean) => {
    clearTimeout(closeTimer);
    dialog.classList.remove('is-closing');
    dialog.removeAttribute('data-lenis-prevent');
    opener.setAttribute('aria-expanded', 'false');
    if (locked) { locked = false; unlockScroll(); }
    if (refocus) opener.focus({ preventScroll: true });
  };

  const open = () => {
    if (dialog.open) return;
    finish(false);
    dialog.setAttribute('data-lenis-prevent', '');
    dialog.showModal();
    opener.setAttribute('aria-expanded', 'true');
    lockScroll();
    locked = true;
  };

  /** Closes the sheet now, then runs `then` (an anchor jump moves focus itself; otherwise focus returns to Index). */
  const closeNow = (then?: () => void) => {
    if (dialog.open) dialog.close();
    finish(!then);
    then?.();
  };

  const close = (then?: () => void) => {
    if (!dialog.open || dialog.classList.contains('is-closing')) return;
    if (env.profile.get() !== 'full') { closeNow(then); return; }
    dialog.classList.add('is-closing');
    closeTimer = window.setTimeout(() => closeNow(then), CLOSE_MS);
  };

  // Index only ever opens (while the sheet is open it is inert). This root sits inside the header's module root; the
  // loader replays a pre-mount tap only in the innermost root that contains the button, but as a second line of
  // defence a synthetic click after the first click this module handled is ignored, so a late replay can never
  // re-open a sheet the visitor has already closed.
  let seen = false;
  opener.addEventListener('click', (event) => {
    if (!event.isTrusted && seen) return;
    seen = true;
    open();
  }, { signal });
  dialog.querySelector('[data-mi-close]')?.addEventListener('click', () => close(), { signal });

  // Esc: play the close instead of the instant native one (if the engine lets the cancel be prevented).
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    close();
  }, { signal });
  // Closed some other way (an uncancellable Esc): restore everything; focus goes back to Index unless it already
  // moved somewhere meaningful.
  dialog.addEventListener('close', () => {
    const active = document.activeElement;
    finish(!active || active === document.body || dialog.contains(active));
  }, { signal });

  // Section links: close first, then jump (the document-level anchor handler skips prevented clicks).
  dialog.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
    if (!(link instanceof HTMLAnchorElement)) return;
    const url = new URL(link.href, location.href);
    if (!url.hash || url.origin !== location.origin || url.pathname !== location.pathname || url.search !== location.search) return;
    let id = '';
    try { id = decodeURIComponent(url.hash.slice(1)); } catch { return; }
    if (!id || !document.getElementById(id)) return;
    event.preventDefault();
    close(() => { jumpTo(id); });
  }, { signal });

  // A sheet link that left the page (another page, an external site) leaves the sheet open in the bfcache snapshot.
  addEventListener('pageshow', (event) => { if (event.persisted && dialog.open) closeNow(); }, { signal });

  const desktop = matchMedia(DESKTOP);
  desktop.addEventListener('change', () => {
    if (!desktop.matches || !dialog.open) return;
    const inSheet = dialog.contains(document.activeElement);
    dialog.close();
    finish(false);
    if (inSheet) firstShownNavLink()?.focus({ preventScroll: true });
  }, { signal });

  /** The first header section link that is rendered (the bar's links, from 1024 px), or null. */
  const firstShownNavLink = () => {
    const links = root.closest('header')?.querySelectorAll<HTMLAnchorElement>('a[data-nav]') ?? [];
    return [...links].find((a) => !dialog.contains(a) && a.getClientRects().length > 0) ?? null;
  };

  return () => {
    controller.abort();
    if (dialog.open) dialog.close();
    finish(false);
  };
};

export default mountMobileIndex;
