/**
 * Local-time clocks (docs/DESIGN_SPEC.md §5.14): fills every [data-clock] element (Clock.astro renders "--:--").
 * Updates are aligned to minute boundaries. The element is aria-hidden and is not a live region: its sr-only
 * sibling carries the place and zone instead.
 * Clock.astro renders the zone as data-clock-tz="<IANA zone>" (profile.timeZone); the spec zone is the fallback.
 * When the zone has one UTC offset all year, Clock.astro also renders it as data-clock-offset (minutes) and the
 * time is plain arithmetic: the first Intl.DateTimeFormat with a timeZone loads the ICU zone data, about 20 ms of
 * main thread in the first-render task (§8). Zones with daylight saving still use Intl, once the page has loaded.
 */
import { afterLoadIdle } from './idle';

const DEFAULT_ZONE = 'Asia/Kolkata';
const LOCALE = 'en-IN';
const MINUTE = 60_000;
const DAY_MINUTES = 24 * 60;

const pad = (n: number) => String(n).padStart(2, '0');

/** "HH:MM", 24-hour, for a fixed UTC offset in minutes: the same text Intl gives for en-IN, h23, 2-digit. */
function formatFixed(now: Date, offset: number): string {
  const minutes = (((Math.floor(now.getTime() / MINUTE) + offset) % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

export function initClocks(): void {
  const clocks = [...document.querySelectorAll<HTMLElement>('[data-clock]')];
  if (clocks.length === 0) return;

  const formats = new Map<string, Intl.DateTimeFormat | null>();
  const formatFor = (zone: string) => {
    if (!formats.has(zone)) {
      try {
        formats.set(zone, new Intl.DateTimeFormat(LOCALE, { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }));
      } catch {
        formats.set(zone, null);   // unknown zone: the placeholder stays
      }
    }
    return formats.get(zone) ?? null;
  };
  const offsetOf = (el: HTMLElement) => {
    const value = el.dataset.clockOffset;
    const offset = value === undefined || value === '' ? Number.NaN : Number(value);
    return Number.isInteger(offset) ? offset : undefined;
  };

  let intlReady = false;   // Intl clocks wait for load + idle (their first format loads the zone data)
  const render = () => {
    const now = new Date();
    for (const el of clocks) {
      const offset = offsetOf(el);
      const text = offset !== undefined ? formatFixed(now, offset)
        : intlReady ? formatFor(el.dataset.clockTz || DEFAULT_ZONE)?.format(now) : undefined;
      if (text && el.textContent !== text) el.textContent = text;
    }
  };

  // Re-align on every tick (timers drift and are throttled in background tabs).
  const tick = () => {
    render();
    setTimeout(tick, MINUTE - (Date.now() % MINUTE));
  };
  tick();
  if (clocks.some((el) => offsetOf(el) === undefined)) {
    afterLoadIdle(() => { intlReady = true; render(); }, 1000);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
}
