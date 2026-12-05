// Calendar dates as local "YYYY-MM-DD" strings. No times, no time zones: a training day is a
// calendar day on Ivan's phone.

export type ISODate = string;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const WEEKDAYS_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function toISO(d: Date): ISODate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fromISO(iso: ISODate): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1, 12); // noon avoids daylight-saving edges
}

export function isValidISO(iso: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) && toISO(fromISO(iso)) === iso;
}

export function todayISO(now: Date = new Date()): ISODate {
  return toISO(now);
}

export function addDays(iso: ISODate, days: number): ISODate {
  const d = fromISO(iso);
  d.setDate(d.getDate() + days);
  return toISO(d);
}

/** Whole days from a to b (b minus a). */
export function daysBetween(a: ISODate, b: ISODate): number {
  const ms = Date.UTC(...utcParts(b)) - Date.UTC(...utcParts(a));
  return Math.round(ms / 86_400_000);
}

function utcParts(iso: ISODate): [number, number, number] {
  const [y, m, d] = iso.split('-').map(Number);
  return [y ?? 1970, (m ?? 1) - 1, d ?? 1];
}

/** 0 = Monday ... 6 = Sunday. */
export function weekdayIndex(iso: ISODate): number {
  return (fromISO(iso).getDay() + 6) % 7;
}

export function mondayOf(iso: ISODate): ISODate {
  return addDays(iso, -weekdayIndex(iso));
}

/** The Monday on or after the given date. */
export function nextMonday(iso: ISODate): ISODate {
  const i = weekdayIndex(iso);
  return i === 0 ? iso : addDays(iso, 7 - i);
}

export function weekdayName(iso: ISODate): string {
  return WEEKDAYS[weekdayIndex(iso)] ?? '';
}

export function weekdayShort(i: number): string {
  return WEEKDAYS_SHORT[i] ?? '';
}

/** "Monday 7 Dec" */
export function formatLong(iso: ISODate): string {
  const d = fromISO(iso);
  return `${weekdayName(iso)} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/** "7 Dec" */
export function formatShort(iso: ISODate): string {
  const d = fromISO(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/** "7-13 Dec" or "28 Dec - 3 Jan" */
export function formatRange(from: ISODate, to: ISODate): string {
  const a = fromISO(from);
  const b = fromISO(to);
  if (a.getMonth() === b.getMonth()) return `${a.getDate()}-${b.getDate()} ${MONTHS[b.getMonth()]}`;
  return `${formatShort(from)} - ${formatShort(to)}`;
}
