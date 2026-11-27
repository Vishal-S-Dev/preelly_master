import {
  PaymentHistoryPage,
  PaymentInitiateRequest,
  PaymentInitiateResponse,
  PaymentInvoice,
  PaymentStatus,
  PaymentTransaction,
} from '../types/payment.types';

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const pickString = (
  source: Record<string, unknown>,
  keys: string[],
): string | undefined => {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
      return String(value);
    }
  }
  return undefined;
};

const pickNumber = (
  source: Record<string, unknown>,
  keys: string[],
): number | undefined => {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === 'string' && value.trim()) {
      const n = Number(value.replace(/,/g, ''));
      if (Number.isFinite(n)) {
        return n;
      }
    }
  }
  return undefined;
};

const unwrapData = (payload: unknown): Record<string, unknown> => {
  const root = asRecord(payload);
  const nested = asRecord(root.data);
  return Object.keys(nested).length > 0 ? { ...root, ...nested } : root;
};

export const normalizePaymentStatus = (value?: string | null): PaymentStatus => {
  const normalized = String(value ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '_');

  if (
    normalized === 'SUCCESS' ||
    normalized === 'SUCCESSFUL' ||
    normalized === 'PAID' ||
    normalized === 'COMPLETED' ||
    normalized === 'CAPTURED'
  ) {
    return 'SUCCESS';
  }
  if (
    normalized === 'FAILED' ||
    normalized === 'FAILURE' ||
    normalized === 'ERROR' ||
    normalized === 'DECLINED'
  ) {
    return 'FAILED';
  }
  if (
    normalized === 'CANCELLED' ||
    normalized === 'CANCELED' ||
    normalized === 'ABORTED'
  ) {
    return 'CANCELLED';
  }
  if (normalized === 'REFUNDED' || normalized === 'REFUND') {
    return 'REFUNDED';
  }
  if (
    normalized === 'PENDING' ||
    normalized === 'PROCESSING' ||
    normalized === 'INITIATED' ||
    normalized === 'IN_PROGRESS'
  ) {
    return 'PENDING';
  }
  return 'UNKNOWN';
};

export const mapPaymentInitiateResponse = (
  payload: unknown,
): PaymentInitiateResponse => {
  const source = unwrapData(payload);
  const orderId = pickString(source, ['orderId', 'order_id']);
  const paymentUrl = pickString(source, ['paymentUrl', 'payment_url']);
  const encRequest = pickString(source, ['encRequest', 'enc_request']);
  const accessCode = pickString(source, ['accessCode', 'access_code']);

  if (!orderId || !paymentUrl || !/^https?:\/\//i.test(paymentUrl)) {
    throw new Error('Invalid payment session from server. Please try again.');
  }

  return {
    gateway: encRequest && accessCode ? 'ccavenue' : 'network',
    ...(encRequest && accessCode ? { encRequest, accessCode } : {}),
    orderId,
    amount: pickNumber(source, ['amount', 'totalAmount', 'total_amount']),
    currency: pickString(source, ['currency', 'currencyCode']) ?? 'AED',
    paymentUrl,
    raw: source,
  };
};

const mapInvoice = (source: Record<string, unknown>): PaymentInvoice | undefined => {
  const invoiceObj = asRecord(source.invoice);
  const url =
    pickString(invoiceObj, ['url', 'invoiceUrl', 'downloadUrl', 'fileUrl']) ??
    pickString(source, [
      'invoiceUrl',
      'invoice_url',
      'downloadUrl',
      'download_url',
    ]);
  const number =
    pickString(invoiceObj, ['number', 'invoiceNumber', 'invoice_number']) ??
    pickString(source, ['invoiceNumber', 'invoice_number']);
  const id =
    pickString(invoiceObj, ['id', 'invoiceId']) ??
    pickString(source, ['invoiceId', 'invoice_id']);

  if (!url && !number && !id) {
    return undefined;
  }

  return {
    id,
    url,
    number,
    fileName:
      pickString(invoiceObj, ['fileName', 'filename', 'name']) ??
      (number ? `invoice-${number}.pdf` : undefined),
  };
};

export const mapPaymentTransaction = (payload: unknown): PaymentTransaction => {
  const source = unwrapData(payload);
  const orderId =
    pickString(source, [
      'orderId',
      'order_id',
      'orderNo',
      'order_no',
      'id',
    ]) ?? '';
  const id =
    pickString(source, ['id', 'transactionId', 'transaction_id', '_id']) ??
    orderId;

  return {
    id,
    orderId,
    transactionId: pickString(source, [
      'transactionId',
      'transaction_id',
      'trackingId',
      'tracking_id',
      'bankRefNo',
      'bank_ref_no',
    ]),
    amount: pickNumber(source, ['amount', 'totalAmount', 'total_amount']) ?? 0,
    currency: pickString(source, ['currency', 'currencyCode']) ?? 'AED',
    status: normalizePaymentStatus(
      pickString(source, ['orderStatus', 'status', 'paymentStatus', 'payment_status']),
    ),
    paymentMethod: pickString(source, [
      'paymentMethod',
      'payment_method',
      'paymentMode',
      'payment_mode',
      'cardName',
    ]),
    packageName:
      pickString(source, ['packageName', 'package_name', 'title']) ??
      // Move to Warehouse storage payment (paymentType 4): name it after the stored item.
      pickString((source.warehouseBooking ?? {}) as Record<string, unknown>, ['itemName', 'bookingRef']),
    productId: pickString(source, ['productId', 'product_id']),
    packageId: pickString(source, ['packageId', 'package_id']),
    invoice: mapInvoice(source),
    createdAt: pickString(source, ['createdAt', 'created_at', 'paidAt', 'date']),
    updatedAt: pickString(source, ['updatedAt', 'updated_at']),
    failureReason: pickString(source, [
      'failureMessage',
      'failureReason',
      'failure_reason',
      'errorMessage',
      'message',
      'statusMessage',
    ]),
    raw: source,
  };
};

export const mapPaymentHistoryPage = (
  payload: unknown,
  fallbackPage: number,
  fallbackLimit: number,
): PaymentHistoryPage => {
  const root = asRecord(payload);
  const data = asRecord(root.data);
  const listCandidate =
    (Array.isArray(root.data) && root.data) ||
    (Array.isArray(data.items) && data.items) ||
    (Array.isArray(data.transactions) && data.transactions) ||
    (Array.isArray(data.results) && data.results) ||
    (Array.isArray(root.items) && root.items) ||
    (Array.isArray(root.transactions) && root.transactions) ||
    (Array.isArray(payload) && payload) ||
    [];

  const items = (listCandidate as unknown[]).map(mapPaymentTransaction);
  const page =
    pickNumber(data, ['page', 'currentPage', 'current_page']) ??
    pickNumber(root, ['page', 'currentPage']) ??
    fallbackPage;
  const limit =
    pickNumber(data, ['limit', 'pageSize', 'page_size']) ??
    pickNumber(root, ['limit', 'pageSize']) ??
    fallbackLimit;
  const total =
    pickNumber(data, ['total', 'totalCount', 'total_count', 'count']) ??
    pickNumber(root, ['total', 'totalCount']) ??
    items.length;
  const hasMoreExplicit = data.hasMore ?? root.hasMore ?? data.has_more;
  const hasMore =
    typeof hasMoreExplicit === 'boolean'
      ? hasMoreExplicit
      : page * limit < total;

  return { items, page, limit, total, hasMore };
};

export const buildInitiateBody = (
  input: PaymentInitiateRequest,
): Record<string, string> => {
  const body: Record<string, string> = {};
  if (input.productId?.trim()) {
    body.productId = input.productId.trim();
  }
  if (input.packageId?.trim()) {
    body.packageId = input.packageId.trim();
  }
  if (input.storageFacilityId?.trim()) {
    body.storageFacilityId = input.storageFacilityId.trim();
  }
  if (input.couponCode?.trim()) {
    body.couponCode = input.couponCode.trim();
  }
  return body;
};

const IGNORED_WEBVIEW_URL_PREFIXES = ['about:', 'data:', 'blob:'];

/**
 * Backend return/cancel endpoints N-Genius sends the shopper back to:
 *   {BASE_URL}/api/payment/network/return/:orderId?ref=…
 *   {BASE_URL}/api/payment/network/cancel/:orderId
 * The API verifies the order with N-Genius there, then 302s to the website
 * result page. The WebView lets these load so the server records the outcome.
 */
export const isGatewayReturnUrl = (url: string): boolean => {
  const lower = url.toLowerCase();
  return (
    lower.includes('/api/payment/network/return/') ||
    lower.includes('/api/payment/network/cancel/') ||
    // Backend still on CCAvenue: it posts the encrypted response here.
    lower.includes('/api/payment/ccavenue/callback')
  );
};

const escapeHtmlAttr = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

/**
 * CCAvenue: auto-submitting form POST (encRequest + access_code) — the same
 * hidden form the website uses. iOS WKWebView does not reliably send a POST
 * body via `source={{ method: 'POST' }}`, so the form is rendered as HTML.
 */
export const buildCcavenueCheckoutHtml = (session: PaymentInitiateResponse): string => {
  const action = escapeHtmlAttr(session.paymentUrl);
  const enc = escapeHtmlAttr(session.encRequest ?? '');
  const access = escapeHtmlAttr(session.accessCode ?? '');
  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
    <title>Secure Payment</title>
    <style>
      html, body { margin:0; padding:0; min-height:100%; background:#fff; color:#1B2B6B;
        font-family: -apple-system, Helvetica, Arial, sans-serif; }
      .box { display:flex; flex-direction:column; align-items:center; justify-content:center;
        min-height:100vh; padding:24px; text-align:center; box-sizing:border-box; }
      .spinner { width:36px; height:36px; border:3px solid #E5E7EB; border-top-color:#0000FF;
        border-radius:50%; animation:spin 0.8s linear infinite; margin:0 auto 16px; }
      @keyframes spin { to { transform: rotate(360deg); } }
    </style>
  </head>
  <body>
    <div class="box">
      <div class="spinner"></div>
      <p>Redirecting to secure payment…</p>
    </div>
    <form id="gateway" method="post" action="${action}">
      <input type="hidden" name="encRequest" value="${enc}" />
      <input type="hidden" name="access_code" value="${access}" />
    </form>
    <script>
      (function () {
        var sent = false;
        function submitForm() {
          if (sent) { return; }
          var form = document.getElementById('gateway');
          if (form) { sent = true; form.submit(); }
        }
        if (document.readyState === 'loading') {
          document.addEventListener('DOMContentLoaded', submitForm);
        } else {
          submitForm();
        }
      })();
    </script>
  </body>
</html>`;
};

/**
 * Website result pages the API redirects to after verifying
 * ({FRONTEND_URL}/post-ad|cart|subscription/payment/success|failure?orderId=…).
 * The app never renders these — it stops the WebView and shows its own result.
 */
export const isPaymentResultPageUrl = (url: string): boolean => {
  const lower = url.toLowerCase();
  if (IGNORED_WEBVIEW_URL_PREFIXES.some(prefix => lower.startsWith(prefix))) {
    return false;
  }
  return /\/(post-ad|cart|subscription|move-to-warehouse)\/payment\/(success|failure)(\?|#|\/|$)/.test(
    lower,
  );
};

/**
 * Payment error that keeps the API's `code` and `data` (e.g. 409
 * DELIVERY_QUOTE_CHANGED carries the new courier quote in `data.delivery`).
 */
export class PaymentRequestError extends Error {
  code?: string;
  data?: Record<string, unknown> | null;

  constructor(message: string, code?: string, data?: Record<string, unknown> | null) {
    super(message);
    this.name = 'PaymentRequestError';
    this.code = code;
    this.data = data ?? null;
  }
}

/** Wraps any thrown value as a PaymentRequestError with a user-facing message. */
export const toPaymentRequestError = (error: unknown): PaymentRequestError => {
  if (error instanceof PaymentRequestError) {
    return error;
  }
  const body = (error as { response?: { data?: { code?: unknown; data?: unknown } } })?.response
    ?.data;
  const code = typeof body?.code === 'string' ? body.code : undefined;
  const data =
    body?.data && typeof body.data === 'object' ? (body.data as Record<string, unknown>) : null;
  return new PaymentRequestError(getPaymentErrorMessage(error), code, data);
};

export const getPaymentErrorMessage = (error: unknown): string => {
  if (!error) {
    return 'Something went wrong. Please try again.';
  }
  if (typeof error === 'string') {
    return error;
  }
  const err = error as {
    message?: string;
    code?: string;
    response?: { status?: number; data?: { message?: string } };
  };
  const status = err.response?.status;
  const serverMessage = err.response?.data?.message;
  if (
    typeof serverMessage === 'string' &&
    serverMessage.toLowerCase().includes('is not configured')
  ) {
    return __DEV__
      ? 'Payment gateway is not configured on the server. Set NETWORK_PAYMENT_API_KEY and NETWORK_PAYMENT_OUTLET_ID in the API .env.'
      : 'Payment is temporarily unavailable. Please try again later.';
  }
  if (status === 401) {
    return 'Your session expired. Please sign in again.';
  }
  if (status === 403) {
    return 'You do not have permission to complete this payment.';
  }
  if (status === 500 || (status != null && status >= 500)) {
    return 'Payment service is temporarily unavailable. Please try again.';
  }
  if (err.code === 'ERR_NETWORK' || err.message?.includes('Network')) {
    return 'No internet connection. Check your network and try again.';
  }
  if (err.code === 'ECONNABORTED' || err.message?.toLowerCase().includes('timeout')) {
    return 'Request timed out. Please try again.';
  }
  return serverMessage || err.message || 'Unable to process payment right now.';
};
