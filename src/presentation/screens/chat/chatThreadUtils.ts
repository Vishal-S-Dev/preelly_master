import { ChatMessage } from '../../../domain/models/ChatThread';

/**
 * Chat timestamps: consecutive messages are bucketed into time-proximity groups, each with a
 * WhatsApp-style date-only divider above it (`formatDayLabel` — "Today" / "Yesterday" /
 * weekday / date, never a time) — per-message time itself is shown separately, under every
 * bubble (`formatMessageTime`), so the divider doesn't repeat it.
 *
 * Timestamp format assumption: `ChatMessage.createdAt` is an ISO-8601 UTC string — Mongo's
 * default `createdAt` on the server (see `ChatMessageDTO.createdAt` / `ChatRepositoryImpl`'s
 * `mapMessage`, which passes it straight through with no conversion), and this screen's own
 * optimistic messages use `new Date().toISOString()`, which is also UTC. `new Date(iso)`
 * parses that correctly and every `toLocale*` call below renders in the device's local
 * timezone automatically — no manual offset arithmetic is done or should ever be needed here.
 *
 * The project has no date library (no dayjs/date-fns/moment in package.json) — every other
 * date helper here (`relativeTime.ts`, `notificationTime.ts`, `product.service.ts`'s
 * `formatPostedDate`) is plain `Date` + `toLocaleString`, so this follows the same
 * convention rather than introducing a new dependency.
 */

/** Consecutive messages within this many minutes of each other render as one visual group
 * under a single separator. Configurable in one place instead of a magic number scattered
 * through the UI. */
export const MESSAGE_GROUP_THRESHOLD_MINUTES = 5;

const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;

/**
 * Parses a message timestamp into epoch millis, or `null` when missing, empty, or malformed
 * (`new Date('garbage').getTime()` is `NaN`, never thrown) — callers must treat `null` as "no
 * usable timestamp" and gracefully omit rather than render "Invalid Date".
 */
export const parseMessageTimestamp = (value: string | null | undefined): number | null => {
  if (!value) {
    return null;
  }
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? null : ms;
};

/** Calendar-day index in the device's local timezone, expressed as a DST-safe integer (built
 * from local Y/M/D via `Date.UTC`, not by dividing local ms by 24h — dividing breaks across a
 * daylight-saving transition since that day isn't exactly 24h; this doesn't manually apply any
 * timezone offset, it only reads the `Date` object's already-localized Y/M/D fields). */
const localDayIndex = (ms: number): number => {
  const d = new Date(ms);
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / MS_PER_DAY);
};

const isSameLocalDay = (a: number, b: number): boolean => localDayIndex(a) === localDayIndex(b);

/** Plain clock time for a single message (e.g. "4:15 PM") — shown under every bubble,
 * alongside (not instead of) the group separator above each run of messages. No explicit
 * `hour12` — follows the device/user's own 12h vs 24h locale preference rather than
 * hardcoding AM/PM. */
export const formatMessageTime = (ms: number): string =>
  new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

const formatTime = formatMessageTime;

interface TimestampContext {
  time: string;
  /** `null` for "today" (and, defensively, any future timestamp from clock skew — the
   * safest fallback is to show just the time, not a nonsensical "in the future" label). */
  datePrefix: string | null;
}

const resolveTimestampContext = (ms: number, nowMs: number): TimestampContext => {
  const time = formatTime(ms);
  const dayDiff = localDayIndex(nowMs) - localDayIndex(ms);

  if (dayDiff <= 0) {
    return { time, datePrefix: null };
  }
  if (dayDiff === 1) {
    return { time, datePrefix: 'Yesterday' };
  }
  if (dayDiff < 7) {
    // Locale weekday name — never a hardcoded English list.
    return { time, datePrefix: new Date(ms).toLocaleDateString(undefined, { weekday: 'long' }) };
  }
  const sameYear = new Date(ms).getFullYear() === new Date(nowMs).getFullYear();
  return { time, datePrefix: formatOlderDatePrefix(new Date(ms), sameYear) };
};

/**
 * "15 Sep" / "15 Sep 2025" (or, with `monthStyle: 'long'`, "15 September" / "15 September
 * 2025") — a consistent day-before-month order across locales (matching Instagram's own real
 * behaviour, and this feature's spec), while still using
 * `Intl.DateTimeFormat().formatToParts()` for the actual day/month/year token *values* so
 * they stay genuinely localized (a French device gets "sept.", Arabic-Indic digits render
 * correctly, etc.) — only the token *order* is a deliberate app-wide choice, not the
 * language. `toLocaleDateString`'s own part ordering follows the locale's usual convention
 * (month-first for `en-US`), which doesn't match the day-first style this feature wants.
 */
const formatOlderDatePrefix = (
  date: Date,
  sameYear: boolean,
  monthStyle: 'short' | 'long' = 'short',
): string => {
  const parts = new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: monthStyle,
    year: sameYear ? undefined : 'numeric',
  }).formatToParts(date);
  const day = parts.find(p => p.type === 'day')?.value ?? '';
  const month = parts.find(p => p.type === 'month')?.value ?? '';
  const year = parts.find(p => p.type === 'year')?.value;
  return year ? `${day} ${month} ${year}` : `${day} ${month}`;
};

/**
 * The visible group separator text, Instagram-style:
 *  - Today                    → "10:42 AM" (time only)
 *  - Yesterday                 → "Yesterday, 8:15 PM"
 *  - Within the last 7 days    → "Monday, 8:15 PM" (locale weekday)
 *  - Older, same year          → "15 Sep, 8:15 PM"
 *  - Older, different year     → "15 Sep 2025, 8:15 PM"
 * `nowMs` is threaded through explicitly (default `Date.now()`) so a whole grouping pass
 * shares one "now" instead of each call racing a live clock tick.
 */
export const formatGroupSeparator = (ms: number, nowMs: number = Date.now()): string => {
  const { time, datePrefix } = resolveTimestampContext(ms, nowMs);
  return datePrefix ? `${datePrefix}, ${time}` : time;
};

/**
 * WhatsApp-style day-divider label — date only, no time. Per-message time is already shown
 * under every bubble (`formatMessageTime`), so repeating it in the divider (as the original
 * Instagram-style `formatGroupSeparator` did) is redundant once that's in place:
 *  - Today                    → "Today"
 *  - Yesterday                 → "Yesterday"
 *  - Within the last 7 days    → "Monday" (locale weekday)
 *  - Older, same year          → "15 September" (locale month, full — this is the divider's
 *                                 own headline text, not an inline aside, so it can afford the
 *                                 fuller month name unlike the abbreviated "15 Sep" next to a
 *                                 per-message time)
 *  - Older, different year     → "15 September 2025"
 */
export const formatDayLabel = (ms: number, nowMs: number = Date.now()): string => {
  const dayDiff = localDayIndex(nowMs) - localDayIndex(ms);
  if (dayDiff <= 0) {
    return 'Today';
  }
  if (dayDiff === 1) {
    return 'Yesterday';
  }
  if (dayDiff < 7) {
    return new Date(ms).toLocaleDateString(undefined, { weekday: 'long' });
  }
  const sameYear = new Date(ms).getFullYear() === new Date(nowMs).getFullYear();
  return formatOlderDatePrefix(new Date(ms), sameYear, 'long');
};

/** Screen-reader label for an individual message — e.g. "Today at 10:42 AM" — kept separate
 * from `formatGroupSeparator` so accessibility users still get per-message time context even
 * though the visible UI only shows one separator per group. Never exposes a raw ISO string. */
export const formatAccessibleTimestamp = (ms: number, nowMs: number = Date.now()): string => {
  const { time, datePrefix } = resolveTimestampContext(ms, nowMs);
  return datePrefix ? `${datePrefix} at ${time}` : `Today at ${time}`;
};

export interface MessageGroup {
  /** Unique across the whole grouped list — the leading message's id. Two different groups
   * can legitimately render an identical `label` (e.g. two separate gaps that both happen to
   * start in the same displayed minute), so `label` alone isn't a safe React/FlatList key. */
  key: string;
  /** Empty when the leading message's timestamp couldn't be parsed — render nothing rather
   * than a broken/placeholder separator. */
  label: string;
  messages: ChatMessage[];
}

/**
 * Buckets an ordered message list (any order — see `isSameLocalDay`/gap checks below, which
 * only compare adjacent pairs and are order-agnostic) into Instagram-style visual groups: a
 * new group starts when the calendar day changes (so "11:58 PM" and "12:02 AM" never share a
 * group, even though they're 4 minutes apart) or the gap since the previous message exceeds
 * `thresholdMinutes`. A message with no parseable timestamp always starts its own group (with
 * an empty, omitted label) rather than being silently mis-grouped next to a neighbour it can't
 * actually be compared to; it doesn't otherwise disturb the running gap calculation.
 *
 * Pure function over the full, final message list — safe to call after prepending older
 * messages (pagination) or appending realtime/optimistic ones, and cheap enough to run inside
 * a `useMemo` keyed on the message array (the existing call site's pattern) without extra
 * caching here.
 */
export function groupMessages(
  messages: ChatMessage[],
  thresholdMinutes: number = MESSAGE_GROUP_THRESHOLD_MINUTES,
  nowMs: number = Date.now(),
): MessageGroup[] {
  const groups: MessageGroup[] = [];
  let prevMs: number | null = null;
  const thresholdMs = thresholdMinutes * MS_PER_MINUTE;

  for (const message of messages) {
    if (message.id === 'last-message') {
      continue;
    }
    const ms = parseMessageTimestamp(message.createdAt);
    const startsNewGroup =
      prevMs === null ||
      ms === null ||
      !isSameLocalDay(ms, prevMs) ||
      Math.abs(ms - prevMs) > thresholdMs;

    if (startsNewGroup) {
      groups.push({
        key: message.id,
        label: ms !== null ? formatDayLabel(ms, nowMs) : '',
        messages: [message],
      });
    } else {
      groups[groups.length - 1].messages.push(message);
    }

    if (ms !== null) {
      prevMs = ms;
    }
  }

  return groups;
}

export function formatCallDuration(secs: number): string {
  if (!secs || secs <= 0) {
    return '';
  }
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return m > 0 ? `${m}:${String(s).padStart(2, '0')}` : `${s}s`;
}
