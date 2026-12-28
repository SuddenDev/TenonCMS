import { inject, type InjectionKey } from "vue";

export { cn } from "cn";

const units: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 31536e6],
  ["month", 2592e6],
  ["day", 864e5],
  ["hour", 36e5],
  ["minute", 6e4],
];

const formats = new Map<string, Intl.RelativeTimeFormat>();

/** "3 minutes ago", "yesterday", "now": a date relative to now in `locale`, for list rows and status bars. */
export function ago(date: string | number | Date, locale: string) {
  const diff = new Date(date).getTime() - Date.now();
  let rtf = formats.get(locale);
  if (!rtf) formats.set(locale, (rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" })));
  for (const [unit, ms] of units) {
    if (Math.abs(diff) >= ms) return rtf.format(Math.round(diff / ms), unit);
  }
  return rtf.format(0, "second");
}

/**
 * The format of a day in `locale`, in `timeZone`, e.g. "Jan 5, 2027".
 * A `date` field stores a day without a time, so its day is read in `UTC`.
 */
export const dayFormat = (locale: string, timeZone: string) =>
  new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone });

/** "Jan 5, 2027": the day of an instant in `locale`, in `timeZone`. */
export const formatDate = (date: string | number | Date, locale: string, timeZone: string) =>
  dayFormat(locale, timeZone).format(new Date(date));

/** "Jan 5, 2027, 9:00 AM": a date and time in `locale`, in `timeZone`. */
export function formatDateTime(date: string | number | Date, locale: string, timeZone: string) {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  }).format(new Date(date));
}

/** Returns a copy of `list` with the item at `from` moved to `to`. Positions outside the list change nothing. */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  const out = [...list];
  if (from === to || !(from in out) || to < 0 || to >= out.length) return out;
  out.splice(to, 0, ...out.splice(from, 1));
  return out;
}

/**
 * Reads a value that a component above provides.
 * @param what Names the value in the error, e.g. `the session`.
 * @throws When no component above provides it.
 */
export function requireInject<T>(key: InjectionKey<T>, what: string): T {
  const value = inject(key);
  if (value === undefined) throw new Error(`No component above provides ${what}.`);
  return value;
}
