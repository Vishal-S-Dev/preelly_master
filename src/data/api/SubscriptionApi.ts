import { AxiosError } from 'axios';
import {
  ActiveBoost,
  BoostableListingsResult,
  CreditType,
  SubscriptionCategory,
  SubscriptionCheckoutSummary,
  SubscriptionPackagesResult,
  UserSubscription,
} from '../../types/subscription.types';
import { httpClient } from './httpClient';

/**
 * B2B subscriptions — the same endpoints the website uses
 * (front/src/shared/services/api.js → subscriptionService). Responses are
 * `{ success, message, data }`; errors carry `code` either at the top level
 * (payment initiate) or under `data` (v1 routes).
 */
const BASE = '/api/v1/web/subscriptions';

const unwrap = <T>(payload: unknown): T =>
  (payload as { data?: T } | undefined)?.data as T;

export class SubscriptionApiError extends Error {
  code: string | null;
  status: number | null;

  constructor(message: string, code: string | null, status: number | null) {
    super(message);
    this.name = 'SubscriptionApiError';
    this.code = code;
    this.status = status;
  }
}

/** Server message + code from an axios error (falls back to `fallback`). */
export const toSubscriptionError = (
  error: unknown,
  fallback: string,
): SubscriptionApiError => {
  if (error instanceof SubscriptionApiError) {
    return error;
  }
  const err = error as AxiosError<{
    message?: string;
    code?: string;
    data?: { code?: string } | null;
  }>;
  const body = err?.response?.data;
  const status = err?.response?.status ?? null;
  const code = body?.code || body?.data?.code || null;
  let message = typeof body?.message === 'string' && body.message ? body.message : '';
  if (!message) {
    if (status === 401) {
      message = 'Your session expired. Please sign in again.';
    } else if (err?.code === 'ERR_NETWORK') {
      message = 'No internet connection. Check your network and try again.';
    } else {
      message = fallback;
    }
  }
  return new SubscriptionApiError(message, code, status);
};

export const SubscriptionApi = {
  async getCategories(): Promise<SubscriptionCategory[]> {
    const { data } = await httpClient.get(`${BASE}/categories`);
    const list = unwrap<SubscriptionCategory[]>(data);
    return Array.isArray(list) ? list : [];
  },

  async getPackages(categoryId: string): Promise<SubscriptionPackagesResult | null> {
    const { data } = await httpClient.get(`${BASE}/packages`, {
      params: { categoryId },
    });
    return unwrap<SubscriptionPackagesResult>(data) ?? null;
  },

  /** Server-priced summary (monthly price, coupon discount, VAT, total). Creates nothing. */
  async getCheckoutSummary(params: {
    subscriptionId: string;
    categoryId: string;
    couponCode?: string | null;
  }): Promise<SubscriptionCheckoutSummary | null> {
    const { data } = await httpClient.get(`${BASE}/checkout/summary`, {
      params: {
        subscriptionId: params.subscriptionId,
        categoryId: params.categoryId,
        ...(params.couponCode ? { couponCode: params.couponCode } : {}),
      },
    });
    return unwrap<SubscriptionCheckoutSummary>(data) ?? null;
  },

  /** Signed-in user's subscriptions with remaining 1W / 2W / 4W credits. */
  async listMine(): Promise<UserSubscription[]> {
    const { data } = await httpClient.get(`${BASE}/mine`);
    const list = unwrap<UserSubscription[]>(data);
    return Array.isArray(list) ? list : [];
  },

  /** Running listing boosts paid with subscription credits. */
  async listBoosts(pricingGroup?: string | null): Promise<ActiveBoost[]> {
    const { data } = await httpClient.get(`${BASE}/boosts`, {
      params: pricingGroup ? { pricingGroup } : {},
    });
    const list = unwrap<ActiveBoost[]>(data);
    return Array.isArray(list) ? list : [];
  },

  /** The user's listings for boosting with one pricing group's credits. */
  async listListings(pricingGroup: string): Promise<BoostableListingsResult | null> {
    const { data } = await httpClient.get(`${BASE}/listings`, {
      params: { pricingGroup },
    });
    return unwrap<BoostableListingsResult>(data) ?? null;
  },

  /** Spends one 1W / 2W / 4W credit on the user's listing. */
  async spendCredit(productId: string, creditType: CreditType): Promise<void> {
    await httpClient.post(`${BASE}/credits/use`, { productId, creditType });
  },
};
