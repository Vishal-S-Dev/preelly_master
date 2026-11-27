/**
 * Shared helpers for the subscription screens — ported from the website's
 * front/src/pages/dashboard/subscriptionShared.js so both behave the same.
 */
import {
  CreditType,
  PlanGroup,
  SubscriptionPackage,
  UserSubscription,
} from '../types/subscription.types';

export interface CreditTypeMeta {
  type: CreditType;
  label: string;
  boostsLabel: string;
  bar: string;
  pillBg: string;
  pillText: string;
}

/** Credit types in display order — keys match the API's creditType. */
export const CREDIT_TYPES: CreditTypeMeta[] = [
  { type: '1W', label: '1 week', boostsLabel: '1-week boosts', bar: '#1F4E9C', pillBg: '#E7F0FF', pillText: '#1F4E9C' },
  { type: '2W', label: '2 weeks', boostsLabel: '2-week boosts', bar: '#15803D', pillBg: '#E3F6E8', pillText: '#1F7A3A' },
  { type: '4W', label: '4 weeks', boostsLabel: '4-week boosts', bar: '#7E3AF2', pillBg: '#F1E8FF', pillText: '#6B32C8' },
];

export const creditTypeMeta = (type?: string | null): CreditTypeMeta | null =>
  CREDIT_TYPES.find(c => c.type === type) ?? null;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "05 Nov 2026" — same as the website's toLocaleDateString(day 2-digit, month short). */
export const formatDate = (value?: string | null): string => {
  if (!value) {
    return '—';
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) {
    return '—';
  }
  return `${String(d.getDate()).padStart(2, '0')} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};

const groupThousands = (intPart: string) => intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** 1,234 or 1,234.5 — up to 2 decimals (website `amount`). */
export const amount = (value?: number | null): string => {
  const n = Number(value ?? 0);
  const rounded = Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
  const [intPart, dec] = String(Math.abs(rounded)).split('.');
  const sign = rounded < 0 ? '-' : '';
  return `${sign}${groupThousands(intPart)}${dec ? `.${dec}` : ''}`;
};

/** 1,234.50 — always 2 decimals (website `money`). */
export const money = (value?: number | null): string => {
  const n = Number(value ?? 0);
  const fixed = (Number.isFinite(n) ? Math.abs(n) : 0).toFixed(2);
  const [intPart, dec] = fixed.split('.');
  return `${n < 0 ? '-' : ''}${groupThousands(intPart)}.${dec}`;
};

export const pad2 = (n?: number | null): string => String(Number(n) || 0).padStart(2, '0');

export const boostRows = (
  pkg: Pick<SubscriptionPackage, 'oneWeekProducts' | 'twoWeekProducts' | 'fourWeekProducts'>,
) => [
  { label: '1-week boosts', value: pkg.oneWeekProducts },
  { label: '2-week boosts', value: pkg.twoWeekProducts },
  { label: '4-week boosts', value: pkg.fourWeekProducts },
];

/** { type → remaining } from a subscription's credits array. */
export const remainingByType = (
  subscription?: UserSubscription | null,
): Partial<Record<CreditType, number>> => {
  const out: Partial<Record<CreditType, number>> = {};
  (subscription?.credits ?? []).forEach(c => {
    out[c.type] = Number(c.remaining) || 0;
  });
  return out;
};

const isRunningOrUpcoming = (status: string) => status === 'active' || status === 'scheduled';

/**
 * The user's plans per pricing group: the running subscription (`current`)
 * and the next one already bought (`next`). Groups with neither are dropped;
 * groups with a running plan come first.
 */
export const plansByGroup = (subscriptions: UserSubscription[] = []): PlanGroup[] => {
  const groups = new Map<string, PlanGroup>();
  subscriptions.forEach(sub => {
    if (!isRunningOrUpcoming(sub.status)) {
      return;
    }
    const entry = groups.get(sub.pricingGroup) ?? {
      pricingGroup: sub.pricingGroup,
      pricingGroupLabel: sub.pricingGroupLabel,
      current: null,
      next: null,
    };
    if (sub.status === 'active') {
      entry.current = sub;
    } else if (!entry.next || new Date(sub.startDate) < new Date(entry.next.startDate)) {
      entry.next = sub;
    }
    groups.set(sub.pricingGroup, entry);
  });
  return [...groups.values()].sort(
    (a, b) => Number(Boolean(b.current)) - Number(Boolean(a.current)),
  );
};

export const hasRunningOrUpcomingPlan = (subscriptions: UserSubscription[]) =>
  subscriptions.some(s => isRunningOrUpcoming(s.status));

/** Latest running/upcoming subscription for a pricing group (the "you already have…" note). */
export const runningSubscriptionFor = (
  subscriptions: UserSubscription[],
  pricingGroup?: string | null,
): UserSubscription | null => {
  if (!pricingGroup) {
    return null;
  }
  return (
    subscriptions
      .filter(s => s.pricingGroup === pricingGroup && isRunningOrUpcoming(s.status))
      .sort((a, b) => new Date(b.expiryDate).getTime() - new Date(a.expiryDate).getTime())[0] ??
    null
  );
};

const DAY = 24 * 60 * 60 * 1000;

export const timeLeft = (validTill: string, now: number): string => {
  const ms = new Date(validTill).getTime() - now;
  if (ms <= 0) {
    return 'Ended';
  }
  if (ms < DAY) {
    return `${Math.max(1, Math.ceil(ms / (60 * 60 * 1000)))}h left`;
  }
  return `${Math.ceil(ms / DAY)}d left`;
};

export const elapsedPercent = (validFrom: string, validTill: string, now: number): number => {
  const from = new Date(validFrom).getTime();
  const till = new Date(validTill).getTime();
  if (!(till > from)) {
    return 100;
  }
  return Math.min(100, Math.max(0, ((now - from) / (till - from)) * 100));
};

/** First duration that still has a credit, else 1 week (Boost listings default). */
export const defaultCreditType = (left: Partial<Record<CreditType, number>>): CreditType =>
  CREDIT_TYPES.find(c => (left[c.type] ?? 0) > 0)?.type ?? CREDIT_TYPES[0].type;

export const PACKAGES_INELIGIBLE_MESSAGES: Record<string, string> = {
  CATEGORY_NOT_FOUND: 'This category could not be found. Please choose another one.',
  CATEGORY_INACTIVE: 'This category is not active right now, so no packages are offered for it.',
  NO_PRICING_GROUP: 'No subscription packages are offered for this category yet.',
};

/** Codes the API uses when a Subscription Coupon is rejected. */
export const COUPON_ERROR_CODES = [
  'COUPON_NOT_FOUND',
  'COUPON_INACTIVE',
  'COUPON_NOT_STARTED',
  'COUPON_EXPIRED',
  'COUPON_LIMIT_REACHED',
  'COUPON_NOT_ASSIGNED',
  'MINIMUM_ORDER_NOT_MET',
  'USER_LIMIT_REACHED',
  'NOT_NEW_SUBSCRIBER',
  'NOT_EXISTING_SUBSCRIBER',
  'NOT_APPLICABLE',
  'DISCOUNT_EXCEEDS_AMOUNT',
];

/** Package no longer offered — send the user back to pick another. */
export const PACKAGE_GONE_CODES = ['SUBSCRIPTION_NOT_AVAILABLE', 'CATEGORY_INACTIVE', 'CATEGORY_NOT_FOUND'];
