/**
 * Copy buttons (docs/DESIGN_SPEC.md §5.11): one delegated handler for every [data-copy] button.
 * CopyButton.astro renders the strings this needs as attributes (client JS never imports src/data/copy.ts):
 *   data-copy="<value>"                    text to copy
 *   data-copy-target="<id>"                element whose text is selected when copying fails
 *   data-copy-announce="<message>"         success announcement
 *   data-copy-copied="<label>"             visible label for 2 s after success
 *   data-copy-fail-prefix="<prefix>"       visible failure prefix, e.g. "Couldn't copy:"
 *   data-copy-fallback="<template>"        failure hint; {key} becomes the platform's modifier key
 *   data-copy-fallback-touch="<hint>"      failure hint used instead when the primary pointer is coarse (touch)
 * and inside the button an element [data-copy-label] (aria-hidden) holding the visible label. The button's accessible
 * name is its fixed aria-label and never changes: a focused control that renames itself is spoken again by screen
 * readers, so each copy has one spoken confirmation, the announcer's message. On success only the visible label and
 * the icon change: the button carries [data-copied] for 2 s (CSS swaps the copy icon for the check icon). On failure
 * the prefix and the hint ("Couldn't copy: Press Ctrl+C to copy.") go to the first following sibling `.copy__status`
 * and are announced together, so the announcement says that copying failed.
 * Either way the button dispatches `copy:done` (bubbles; detail { value, ok }).
 */
import { announce } from './announce';

const COPIED_FOR = 2000;
/** Mac UAs (incl. iPadOS, which reports "Macintosh") use the Command key; written as an escape because it is
 *  shown only on Apple platforms, whose system fonts draw it (Mona Sans has no such glyph). */
const MAC_KEY = '\u2318';
const OTHER_KEY = 'Ctrl';

export interface CopyDoneDetail { value: string; ok: boolean }

declare global {
  interface DocumentEventMap { 'copy:done': CustomEvent<CopyDoneDetail> }
  interface HTMLElementEventMap { 'copy:done': CustomEvent<CopyDoneDetail> }
}

/** The original visible label, restored when the success state ends. */
interface Restore { label: string | null; timer: number }
const active = new WeakMap<HTMLElement, Restore>();

export function initClipboard(): void {
  document.addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-copy]') : null;
    if (!button || button.getAttribute('aria-disabled') === 'true') return;
    void copy(button);
  });
}

async function copy(button: HTMLElement): Promise<void> {
  const value = button.dataset.copy ?? '';
  let ok = false;
  try {
    await navigator.clipboard.writeText(value);   // throws when the API is missing (insecure context) or denied
    ok = true;
  } catch { /* handled below */ }
  if (ok) succeed(button);
  else fail(button);
  button.dispatchEvent(new CustomEvent<CopyDoneDetail>('copy:done', { bubbles: true, detail: { value, ok } }));
}

function succeed(button: HTMLElement): void {
  const { copyCopied: copied, copyAnnounce: message } = button.dataset;
  setStatus(button, '');
  const label = button.querySelector<HTMLElement>('[data-copy-label]');
  const previous = active.get(button);
  if (previous) window.clearTimeout(previous.timer);
  const restore: Restore = previous ?? { label: label?.textContent ?? null, timer: 0 };
  if (copied && label) label.textContent = copied;
  button.setAttribute('data-copied', '');
  restore.timer = window.setTimeout(() => {
    active.delete(button);
    if (label && restore.label !== null) label.textContent = restore.label;
    button.removeAttribute('data-copied');
  }, COPIED_FOR);
  active.set(button, restore);
  if (message) announce(message);
}

function fail(button: HTMLElement): void {
  const { copyTarget: targetId, copyFailPrefix: prefix, copyFallback: template, copyFallbackTouch: touchHint } = button.dataset;
  const target = targetId ? document.getElementById(targetId) : null;
  if (target) selectText(target);
  // A touch screen has no Ctrl/Cmd+C: tell it to press and hold instead.
  const key = /Mac|iPhone|iPad|iPod/.test(navigator.userAgent) ? MAC_KEY : OTHER_KEY;
  const hint = touchHint && window.matchMedia('(pointer: coarse)').matches ? touchHint : template?.replace('{key}', key);
  if (!hint) return;
  const message = prefix ? `${prefix} ${hint}` : hint;
  setStatus(button, message);
  announce(message);
}

/** Selects the element's visible text: its first non-empty text node outside sr-only spans (e.g. the e-mail
 *  inside a FittedLine link, without the " (opens your email app)" suffix). */
function selectText(el: HTMLElement): void {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) =>
      node.textContent?.trim() && !node.parentElement?.closest('.visually-hidden')
        ? NodeFilter.FILTER_ACCEPT
        : NodeFilter.FILTER_SKIP,
  });
  const node = walker.nextNode();
  const selection = window.getSelection();
  if (!node || !selection) return;
  const range = document.createRange();
  range.selectNodeContents(node);
  selection.removeAllRanges();
  selection.addRange(range);
}

function setStatus(button: HTMLElement, text: string): void {
  let status = button.nextElementSibling;
  while (status && !status.matches('.copy__status')) status = status.nextElementSibling;
  if (status && status.textContent !== text) status.textContent = text;
}
