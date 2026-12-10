// Time helpers. All functions take explicit timestamps (ms) so they are pure and
// testable; nothing here reads the clock.

export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;

export const ms = (iso: string): number => Date.parse(iso);
export const iso = (t: number): string => new Date(t).toISOString();

/** Local midnight for the day containing t. */
export function startOfDay(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Calendar-day arithmetic (DST-safe, unlike adding n * 24h). */
export function addDays(dayStart: number, n: number): number {
  const d = new Date(dayStart);
  d.setDate(d.getDate() + n);
  return d.getTime();
}

/** Local time-of-day helper: the given day at hh:mm. */
export function atTime(dayStart: number, hours: number, minutes = 0): number {
  const d = new Date(dayStart);
  d.setHours(hours, minutes, 0, 0);
  return d.getTime();
}

// Times of day are formatted by lib/units.ts (formatTimeOfDay / useUnits().time),
// which applies the user's 12h/24h preference.

/** "1h 12m", "45m", "2h", "<1m". Rounds to whole minutes. */
export function formatDuration(durationMs: number): string {
  const total = Math.max(0, Math.round(durationMs / MIN));
  if (total < 1) return "<1m";
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/** Split for display with smaller unit glyphs: [{ value: "1", unit: "h" }, ...] */
export function durationParts(durationMs: number): { value: string; unit: string }[] {
  const total = Math.max(0, Math.round(durationMs / MIN));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return [{ value: String(m), unit: "m" }];
  if (m === 0) return [{ value: String(h), unit: "h" }];
  return [
    { value: String(h), unit: "h" },
    { value: String(m), unit: "m" },
  ];
}

/** Stopwatch format: "1:04:07" or "4:07". */
export function formatClock(durationMs: number): string {
  const s = Math.max(0, Math.floor(durationMs / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

export function formatAgo(sinceMs: number): string {
  if (sinceMs < MIN) return "just now";
  return `${formatDuration(sinceMs)} ago`;
}

export function formatDayLabel(dayStart: number, todayStart: number, locale?: string): string {
  if (dayStart === todayStart) return "Today";
  if (dayStart === addDays(todayStart, -1)) return "Yesterday";
  return new Intl.DateTimeFormat(locale, { weekday: "short", month: "short", day: "numeric" }).format(dayStart);
}

export function formatLongDate(t: number, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: "long", month: "short", day: "numeric" }).format(t);
}

export function weekdayShort(dayStart: number, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: "short" }).format(dayStart);
}

export function weekdayInitial(dayStart: number, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: "narrow" }).format(dayStart);
}

/** "4 months, 2 weeks" / "6 weeks, 3 days" / "5 days". */
export function formatAge(birth: number, now: number): string {
  if (now <= birth) return "Newborn";
  const b = new Date(birth);
  const n = new Date(now);
  let months = (n.getFullYear() - b.getFullYear()) * 12 + (n.getMonth() - b.getMonth());
  const anchor = new Date(b);
  anchor.setMonth(b.getMonth() + months);
  if (anchor.getTime() > now) {
    months -= 1;
    anchor.setMonth(b.getMonth() + months);
  }
  const remDays = Math.floor((now - anchor.getTime()) / DAY);
  const weeks = Math.floor(remDays / 7);
  const plural = (v: number, w: string) => `${v} ${w}${v === 1 ? "" : "s"}`;
  if (months >= 1) return weeks > 0 ? `${plural(months, "month")}, ${plural(weeks, "week")}` : plural(months, "month");
  const totalDays = Math.floor((now - birth) / DAY);
  const w = Math.floor(totalDays / 7);
  const d = totalDays % 7;
  if (w === 0) return plural(d, "day");
  return d > 0 ? `${plural(w, "week")}, ${plural(d, "day")}` : plural(w, "week");
}

export function ageInWeeks(birth: number, now: number): number {
  return Math.max(0, Math.floor((now - birth) / (7 * DAY)));
}

export function greeting(hour: number): string {
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  if (hour >= 17 && hour < 22) return "Good evening";
  return "Hello, night owl";
}

/** Value for <input type="datetime-local"> in local time. */
export function toLocalInputValue(t: number): string {
  const d = new Date(t);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalInputValue(v: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(v);
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number);
  return new Date(y, mo - 1, d, h, mi, 0, 0).getTime();
}

/** "2026-12-07" for the local day containing t (used in URLs). */
export function dayKey(t: number): string {
  const d = new Date(t);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local midnight for a "YYYY-MM-DD" key, or null if it isn't a real date. */
export function parseDayKey(key: string | null | undefined): number | null {
  const m = key ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(key) : null;
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(y, mo - 1, d);
  return t.getFullYear() === y && t.getMonth() === mo - 1 && t.getDate() === d ? t.getTime() : null;
}

/** Monday 00:00 of the week containing t. */
export function startOfWeek(t: number): number {
  const d = new Date(startOfDay(t));
  const back = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - back);
  return d.getTime();
}

/** The 1st of the month containing t, 00:00. */
export function startOfMonth(t: number): number {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
}

export function addMonths(monthStart: number, n: number): number {
  const d = new Date(monthStart);
  return new Date(d.getFullYear(), d.getMonth() + n, 1).getTime();
}

/** Local day starts in [start, end). */
export function daysBetween(start: number, end: number): number[] {
  const out: number[] = [];
  for (let d = startOfDay(start); d < end; d = addDays(d, 1)) out.push(d);
  return out;
}

export function overlapMs(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
  return Math.max(0, Math.min(aEnd, bEnd) - Math.max(aStart, bStart));
}
