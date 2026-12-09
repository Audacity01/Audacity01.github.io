/**
 * 404 request readout (docs/DESIGN_SPEC.md §6.10): `GET <path> -> 404`.
 * The page is one static file served for every missing path, so the path is filled in here from
 * location.pathname, always via textContent. Without JS the readout keeps its fallback text.
 * Mounted eagerly on the readout itself: [data-module="not-found"] containing [data-path].
 */
import type { ModuleMount } from '../core/modules';

const mount: ModuleMount = (root) => {
  const target = root.querySelector<HTMLElement>('[data-path]');
  if (!target) return;
  const raw = location.pathname;
  let path = raw;
  try {
    path = decodeURIComponent(raw);        // '/caf%C3%A9/' reads as '/café/'
  } catch {
    // Malformed escapes (e.g. '/%E0%A4%A/'): show the path as requested.
  }
  target.textContent = path;
};

export default mount;
