/**
 * B2B subscription ("Promote plan") types — mirror the API's
 * dto/b2bSubscription.dto.js responses (GET/POST /api/v1/web/subscriptions/*).
 */

export type CreditType = '1W' | '2W' | '4W';

export interface SubscriptionCategory {
  id: string;
  name: string;
  /** False for roots only offered through their subcategories (e.g. Property). */
  eligible: boolean;
  subcategories: Array<{ id: string; name: string }>;
}

export interface SubscriptionPackage {
  id: string;
  subscriptionPlanId: string | null;
  planName: string | null;
  pricingGroup: string | null;
  pricingGroupLabel: string | null;
  oneWeekProducts: number;
  twoWeekProducts: number;
  fourWeekProducts: number;
  totalPromotes: number;
  individualRetailValue: number;
  monthlyPrice: number;
  savingAED: number;
  savingPercentage: number;
  currency: string;
}

export type PackagesIneligibleReason =
  | 'CATEGORY_NOT_FOUND'
  | 'CATEGORY_INACTIVE'
  | 'NO_PRICING_GROUP'
  | string;

export interface SubscriptionPackagesResult {
  eligible: boolean;
  reason: PackagesIneligibleReason | null;
  pricingGroup: string | null;
  pricingGroupLabel: string | null;
  vatPercentage: number;
  packages: SubscriptionPackage[];
}

export interface SubscriptionCheckoutSummary {
  subscriptionId: string;
  planName: string;
  pricingGroup: string;
  pricingGroupLabel: string;
  oneWeekProducts: number;
  twoWeekProducts: number;
  fourWeekProducts: number;
  totalPromotes: number;
  individualRetailValue: number;
  monthlyPrice: number;
  savingAED: number;
  savingPercentage: number;
  couponCode: string | null;
  couponName: string | null;
  discountAmount: number;
  subtotal: number;
  vatPercentage: number;
  vatAmount: number;
  amount: number;
  periodDays: number | null;
  currency: string;
}

export interface SubscriptionCredit {
  type: CreditType;
  label: string;
  days: number;
  allocated: number;
  used: number;
  remaining: number;
}

export type UserSubscriptionStatus = 'active' | 'scheduled' | 'expired' | string;

export interface UserSubscription {
  id: string;
  transactionId: string | null;
  categoryId: string | null;
  planName: string;
  pricingGroup: string;
  pricingGroupLabel: string;
  status: UserSubscriptionStatus;
  startDate: string;
  expiryDate: string;
  oneWeekProducts: number;
  twoWeekProducts: number;
  fourWeekProducts: number;
  totalPromotes: number;
  monthlyPrice: number;
  amountPaid: number;
  currency: string;
  credits: SubscriptionCredit[];
  createdAt: string;
}

export interface ActiveBoost {
  id: string;
  productId: string | null;
  title: string | null;
  image: string | null;
  creditType: CreditType;
  label: string | null;
  days: number | null;
  validFrom: string;
  validTill: string;
  pricingGroup: string | null;
  pricingGroupLabel: string | null;
  planName: string | null;
}

export interface BoostableListing {
  id: string;
  title: string | null;
  image: string | null;
  location: string | null;
  price: number | null;
  currency: string;
  status: string;
  boostable: boolean;
  reason: string | null;
  boostedUntil: string | null;
  lastBoostEndedAt: string | null;
}

export interface BoostableListingsResult {
  pricingGroup: string;
  pricingGroupLabel: string;
  listings: BoostableListing[];
  notCovered: Array<{
    id: string;
    title: string | null;
    pricingGroup: string | null;
    pricingGroupLabel: string | null;
  }>;
}

/** A pricing group's running plan and the next one already bought. */
export interface PlanGroup {
  pricingGroup: string;
  pricingGroupLabel: string;
  current: UserSubscription | null;
  next: UserSubscription | null;
}
