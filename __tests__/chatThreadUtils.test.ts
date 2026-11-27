import { ChatMessage } from '../src/domain/models/ChatThread';
import {
  formatAccessibleTimestamp,
  formatDayLabel,
  formatGroupSeparator,
  groupMessages,
  MESSAGE_GROUP_THRESHOLD_MINUTES,
  parseMessageTimestamp,
} from '../src/presentation/screens/chat/chatThreadUtils';

const MIN = 60_000;

const msg = (id: string, createdAt: string, overrides: Partial<ChatMessage> = {}): ChatMessage => ({
  id,
  senderId: 'user-1',
  senderRole: 'buyer',
  type: 'text',
  text: `message ${id}`,
  createdAt,
  read: false,
  readAt: null,
  ...overrides,
});

// A fixed "now" so every test is deterministic regardless of when it actually runs.
// Monday 21 Sep 2026, 18:42:00 local time.
const NOW = new Date(2026, 8, 21, 18, 42, 0).getTime();
const iso = (ms: number) => new Date(ms).toISOString();

describe('parseMessageTimestamp', () => {
  it('parses a valid ISO string to epoch millis', () => {
    const ms = parseMessageTimestamp('2026-09-21T13:12:00.000Z');
    expect(ms).toBe(new Date('2026-09-21T13:12:00.000Z').getTime());
  });

  it('returns null for missing, empty, or malformed input', () => {
    expect(parseMessageTimestamp(undefined)).toBeNull();
    expect(parseMessageTimestamp(null)).toBeNull();
    expect(parseMessageTimestamp('')).toBeNull();
    expect(parseMessageTimestamp('not-a-date')).toBeNull();
    expect(parseMessageTimestamp('2026-09-21T18:42:31.000Z-garbage')).toBeNull();
  });
});

describe('formatGroupSeparator', () => {
  it('shows only the time for today (no date prefix)', () => {
    const label = formatGroupSeparator(NOW, NOW);
    expect(label).not.toMatch(/Today|Monday|\d{4}/);
    expect(label).toMatch(/\d{1,2}:\d{2}/);
  });

  it('prefixes "Yesterday" for a message from the previous calendar day', () => {
    const yesterday = new Date(2026, 8, 20, 20, 15, 0).getTime();
    expect(formatGroupSeparator(yesterday, NOW)).toBe('Yesterday, 8:15 PM');
  });

  it('uses the weekday name for a message within the last 7 days (not today/yesterday)', () => {
    // Wednesday 16 Sep 2026 — 5 calendar days before "now" (Monday 21 Sep).
    const wednesday = new Date(2026, 8, 16, 20, 15, 0).getTime();
    expect(formatGroupSeparator(wednesday, NOW)).toBe('Wednesday, 8:15 PM');
  });

  it('uses "d MMM" for an older message in the same year', () => {
    const older = new Date(2026, 0, 5, 8, 15, 0).getTime(); // 5 Jan 2026
    expect(formatGroupSeparator(older, NOW)).toBe('5 Jan, 8:15 AM');
  });

  it('uses "d MMM yyyy" for a message from a different year', () => {
    const lastYear = new Date(2025, 8, 21, 8, 15, 0).getTime();
    expect(formatGroupSeparator(lastYear, NOW)).toBe('21 Sep 2025, 8:15 AM');
  });

  it('treats a future timestamp (clock skew) the same as today — time only, no crash', () => {
    const future = NOW + 60 * MIN;
    expect(() => formatGroupSeparator(future, NOW)).not.toThrow();
    expect(formatGroupSeparator(future, NOW)).not.toMatch(/Yesterday|Monday|\d{4}/);
  });
});

describe('formatDayLabel', () => {
  it('is "Today" — date only, no time — for a message from today', () => {
    expect(formatDayLabel(NOW, NOW)).toBe('Today');
  });

  it('is "Yesterday" — no time — for a message from the previous calendar day', () => {
    const yesterday = new Date(2026, 8, 20, 20, 15, 0).getTime();
    expect(formatDayLabel(yesterday, NOW)).toBe('Yesterday');
  });

  it('uses the full locale weekday name for a message within the last 7 days', () => {
    const wednesday = new Date(2026, 8, 16, 20, 15, 0).getTime();
    expect(formatDayLabel(wednesday, NOW)).toBe('Wednesday');
  });

  it('uses the full month name (not abbreviated) for an older message in the same year', () => {
    const older = new Date(2026, 0, 5, 8, 15, 0).getTime();
    expect(formatDayLabel(older, NOW)).toBe('5 January');
  });

  it('includes the year for a message from a different year', () => {
    const lastYear = new Date(2025, 8, 21, 8, 15, 0).getTime();
    expect(formatDayLabel(lastYear, NOW)).toBe('21 September 2025');
  });

  it('treats a future timestamp (clock skew) as "Today", no crash', () => {
    const future = NOW + 60 * MIN;
    expect(() => formatDayLabel(future, NOW)).not.toThrow();
    expect(formatDayLabel(future, NOW)).toBe('Today');
  });
});

describe('formatAccessibleTimestamp', () => {
  it('always includes an explicit "Today" prefix, unlike the visible separator', () => {
    expect(formatAccessibleTimestamp(NOW, NOW)).toMatch(/^Today at /);
  });

  it('never exposes a raw ISO string', () => {
    const label = formatAccessibleTimestamp(NOW, NOW);
    expect(label).not.toMatch(/\d{4}-\d{2}-\d{2}T/);
  });
});

describe('groupMessages', () => {
  it('labels a group with the WhatsApp-style date-only divider, not date+time', () => {
    const groups = groupMessages([msg('a', iso(NOW))], 5, NOW);
    expect(groups[0].label).toBe('Today');
  });

  it('groups two messages 1 minute apart together', () => {
    const groups = groupMessages(
      [msg('a', iso(NOW)), msg('b', iso(NOW + 1 * MIN))],
      MESSAGE_GROUP_THRESHOLD_MINUTES,
      NOW,
    );
    expect(groups).toHaveLength(1);
    expect(groups[0].messages.map(m => m.id)).toEqual(['a', 'b']);
  });

  it('groups two messages exactly at the threshold (5 minutes) together', () => {
    const groups = groupMessages(
      [msg('a', iso(NOW)), msg('b', iso(NOW + 5 * MIN))],
      5,
      NOW + 5 * MIN,
    );
    expect(groups).toHaveLength(1);
  });

  it('splits two messages 6 minutes apart into separate groups', () => {
    const groups = groupMessages(
      [msg('a', iso(NOW)), msg('b', iso(NOW + 6 * MIN))],
      5,
      NOW + 6 * MIN,
    );
    expect(groups).toHaveLength(2);
    expect(groups[0].messages.map(m => m.id)).toEqual(['a']);
    expect(groups[1].messages.map(m => m.id)).toEqual(['b']);
  });

  it('starts a new group across midnight even when the gap is under the threshold', () => {
    const beforeMidnight = new Date(2026, 8, 21, 23, 58, 0).getTime();
    const afterMidnight = new Date(2026, 8, 22, 0, 2, 0).getTime();
    const groups = groupMessages(
      [msg('a', iso(beforeMidnight)), msg('b', iso(afterMidnight))],
      5,
      afterMidnight,
    );
    expect(groups).toHaveLength(2);
  });

  it('handles messages with identical timestamps as one group', () => {
    const groups = groupMessages([msg('a', iso(NOW)), msg('b', iso(NOW))], 5, NOW);
    expect(groups).toHaveLength(1);
    expect(groups[0].messages).toHaveLength(2);
  });

  it('isolates a message with an invalid timestamp into its own group with an empty label, without crashing', () => {
    const groups = groupMessages(
      [msg('a', iso(NOW)), msg('bad', 'not-a-date'), msg('c', iso(NOW + 1 * MIN))],
      5,
      NOW + 1 * MIN,
    );
    expect(() => groups).not.toThrow();
    const badGroup = groups.find(g => g.messages.some(m => m.id === 'bad'));
    expect(badGroup?.label).toBe('');
  });

  it('produces unique group keys even when two groups would render an identical label', () => {
    // Two separate 1-message groups landing on the exact same displayed minute.
    const groups = groupMessages(
      [msg('a', iso(NOW)), msg('b', iso(NOW + 10 * MIN)), msg('c', iso(NOW + 20 * MIN))],
      5,
      NOW + 20 * MIN,
    );
    const keys = groups.map(g => g.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('filters out the synthetic "last-message" preview entry used elsewhere in the thread list', () => {
    const groups = groupMessages(
      [msg('last-message', iso(NOW)), msg('a', iso(NOW + 1 * MIN))],
      5,
      NOW + 1 * MIN,
    );
    expect(groups.flatMap(g => g.messages).map(m => m.id)).toEqual(['a']);
  });

  it('stays correct when older messages are prepended (pagination)', () => {
    const page1 = [msg('p1', iso(NOW)), msg('p2', iso(NOW + 5 * MIN))];
    const before = groupMessages(page1, 5, NOW + 5 * MIN);
    expect(before).toHaveLength(1);

    // Page 2: older messages, further back than the threshold from page 1's first message.
    const olderStart = NOW - 40 * MIN;
    const page2 = [
      msg('o1', iso(olderStart)),
      msg('o2', iso(olderStart + 5 * MIN)),
      msg('o3', iso(olderStart + 10 * MIN)),
    ];
    const merged = [...page2, ...page1];
    const after = groupMessages(merged, 5, NOW + 5 * MIN);

    expect(after).toHaveLength(2);
    expect(after[0].messages.map(m => m.id)).toEqual(['o1', 'o2', 'o3']);
    expect(after[1].messages.map(m => m.id)).toEqual(['p1', 'p2']);
    // No duplicate/empty separators introduced by the merge.
    expect(after.every(g => g.label.length > 0)).toBe(true);
  });

  it('assigns a realtime-inserted message to the trailing group when within the threshold', () => {
    const initial = [msg('a', iso(NOW))];
    const withRealtime = [...initial, msg('b', iso(NOW + 2 * MIN))];
    const groups = groupMessages(withRealtime, 5, NOW + 2 * MIN);
    expect(groups).toHaveLength(1);
    expect(groups[0].messages.map(m => m.id)).toEqual(['a', 'b']);
  });

  it('does not duplicate a group when an optimistic message is replaced by its server copy', () => {
    const optimistic = [msg('a', iso(NOW)), msg('temp-1', iso(NOW + 1 * MIN))];
    const beforeConfirm = groupMessages(optimistic, 5, NOW + 1 * MIN);
    expect(beforeConfirm).toHaveLength(1);

    // Server confirms with a real id and (possibly slightly different, still-close) timestamp.
    const confirmed = [msg('a', iso(NOW)), msg('server-1', iso(NOW + 1 * MIN + 2000))];
    const afterConfirm = groupMessages(confirmed, 5, NOW + 1 * MIN + 2000);
    expect(afterConfirm).toHaveLength(1);
    expect(afterConfirm[0].messages.map(m => m.id)).toEqual(['a', 'server-1']);
  });
});
