/** Payment domain types — mapped flexibly from backend payloads. */

export type PaymentStatus =
  | 'SUCCESS'
  | 'FAILED'
  | 'PENDING'
  | 'CANCELLED'
  | 'REFUNDED'
  | 'UNKNOWN';

export interface PaymentInitiateRequest {
  productId?: string;
  packageId?: string;
  storageFacilityId?: string;
  couponCode?: string;
}

/**
 * Payment session from POST /api/payment/(checkout|subscription/)initiate.
 *
 * - `network`: Network International (N-Genius). `paymentUrl` is the hosted
 *   payment page — the WebView opens it (web: `window.location.assign`).
 * - `ccavenue`: the backend still on CCAvenue returns `encRequest` +
 *   `accessCode`; the WebView POSTs them to `paymentUrl` (web: hidden form).
 *
 * The gateway is whatever the API answers with, so the app follows the
 * backend without an update when it switches.
 */
export type PaymentGateway = 'network' | 'ccavenue';

export interface PaymentInitiateResponse {
  gateway: PaymentGateway;
  /** CCAvenue only. */
  encRequest?: string;
  /** CCAvenue only. */
  accessCode?: string;
  orderId: string;
  amount?: number;
  currency?: string;
  paymentUrl: string;
  /** Raw backend payload for forward-compat. */
  raw: Record<string, unknown>;
}

export interface PaymentInvoice {
  id?: string;
  url?: string;
  number?: string;
  fileName?: string;
}

export interface PaymentTransaction {
  id: string;
  orderId: string;
  transactionId?: string;
  amount: number;
  currency: string;
  status: PaymentStatus;
  paymentMethod?: string;
  packageName?: string;
  productId?: string;
  packageId?: string;
  invoice?: PaymentInvoice;
  createdAt?: string;
  updatedAt?: string;
  failureReason?: string;
  raw: Record<string, unknown>;
}

export interface PaymentHistoryPage {
  items: PaymentTransaction[];
  page: number;
  limit: number;
  total: number;
  hasMore: boolean;
}

export type PaymentWebViewOutcome = 'success' | 'failure' | 'cancel' | 'unknown';

export type PaymentFlowKind = 'cart' | 'post-ad' | 'boost' | 'subscription' | 'warehouse';

export interface PaymentResultParams {
  orderId: string;
  transactionId?: string;
  amount?: number;
  currency?: string;
  status?: PaymentStatus;
  message?: string;
  /** When true, close CreatePost modal after leaving result. */
  closeCreatePost?: boolean;
  /** Cart checkout vs post-ad package payment — drives retry / home navigation. */
  paymentFlow?: PaymentFlowKind;
  productId?: string;
}
