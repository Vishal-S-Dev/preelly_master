/**
 * Move to Warehouse — client-side vocabulary, ported from web
 * front/src/components/MoveToWarehouse/constants.js + ui.jsx. Prices and rules
 * live on the API.
 */
import { WarehouseBooking, WarehouseDuration, WarehouseWeightRange } from '../types/warehouse.types';

export const WAREHOUSE_STEPS = ['Item details', 'Location', 'Review'] as const;

// Keys match the API (config/warehouseBooking.js WEIGHT_RANGES).
export const WEIGHT_OPTIONS: Array<{ value: WarehouseWeightRange; label: string }> = [
  { value: 'LT_10', label: '<10 kg' },
  { value: 'KG_10_30', label: '10–30' },
  { value: 'KG_30_100', label: '30–100' },
  { value: 'KG_100_PLUS', label: '100+ kg' },
];

export const DURATION_OPTIONS: Array<{ value: WarehouseDuration; weeks: number; label: string }> = [
  { value: '1_WEEK', weeks: 1, label: '1 week' },
  { value: '2_WEEKS', weeks: 2, label: '2 weeks' },
  { value: '4_WEEKS', weeks: 4, label: '4 weeks' },
];

// Keep in step with the API (config/warehouseBooking.js) — it enforces the same limits.
export const MAX_PHOTOS = 6;
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/jpg', 'image/webp'];
export const MAX_VIDEOS = 2;
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
export const VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'];

export const TRANSPORT_LABELS: Record<string, string> = {
  NOT_BOOKED: 'Not booked yet',
  BOOKING_PENDING: 'Booking your pickup',
  SEARCHING_DRIVER: 'Finding a driver',
  DRIVER_ASSIGNED: 'Driver on the way',
  PICKED_UP: 'Item picked up',
  DELIVERED: 'Reached the warehouse',
  CANCELLED: 'Pickup cancelled',
  FAILED: 'Pickup delayed',
};

export const BOOKING_LABELS: Record<string, string> = {
  DRAFT: 'Draft',
  DETAILS_COMPLETED: 'Draft',
  LOCATION_SELECTED: 'Draft',
  QUOTED: 'Awaiting payment',
  PENDING_PAYMENT: 'Payment in progress',
  CONFIRMED: 'Confirmed',
  RECEIVED_AT_WAREHOUSE: 'At the warehouse',
  STORAGE_ACTIVE: 'In storage',
  STORAGE_COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
  EXPIRED: 'Expired',
};

export const PAID_BOOKING_STATUSES = [
  'CONFIRMED',
  'RECEIVED_AT_WAREHOUSE',
  'STORAGE_ACTIVE',
  'STORAGE_COMPLETED',
];
export const UNPAID_BOOKING_STATUSES = [
  'DRAFT',
  'DETAILS_COMPLETED',
  'LOCATION_SELECTED',
  'QUOTED',
  'PENDING_PAYMENT',
];

/** Customer-facing wording for API error codes; the API message is the fallback. */
const ERROR_COPY: Record<string, string> = {
  NETWORK: 'You seem to be offline. Check your connection and try again.',
  TIMEOUT: 'This is taking longer than usual. Please try again.',
  TRANSPORT_NOT_CONFIGURED: 'Pickup booking is not available right now. Please try again later.',
  DELIVERY_PROVIDER_UNAVAILABLE: 'Lalamove is not responding right now. Please try again in a moment.',
  DELIVERY_PROVIDER_BUSY: 'Lalamove is busy right now. Please try again in a moment.',
  DELIVERY_PROVIDER_INVALID_RESPONSE: 'We could not get a pickup quote. Please try again.',
  VEHICLE_NOT_AVAILABLE_IN_LOCATION:
    'No suitable vehicle is available for this pickup address. Try a nearby address or contact support.',
  NO_SUITABLE_VEHICLE:
    'This item is too large or heavy for our pickup vehicles. Please contact support to arrange storage.',
  COORDINATES_OUT_OF_SERVICE_AREA: 'This pickup address is outside the area we currently serve.',
  OUTSIDE_SERVICE_RADIUS:
    'Your pickup address is outside this warehouse’s service area. Choose another warehouse.',
  WAREHOUSE_UNAVAILABLE: 'This warehouse is not taking bookings right now. Choose another warehouse.',
  INSUFFICIENT_CAPACITY: 'This warehouse no longer has space for your item. Choose another warehouse.',
  PRICING_NOT_CONFIGURED:
    'Storage is not available for this category yet. Try a different category or contact support.',
  PRICING_INACTIVE: 'Storage is temporarily unavailable for this category.',
  TIER_NOT_AVAILABLE_FOR_CATEGORY:
    'We can’t store an item of this size in this category. Check the dimensions or contact support.',
  FOOTPRINT_OUT_OF_RANGE:
    'This item is larger than we can book online. Check the dimensions or contact support.',
  CHILD_CATEGORY_REQUIRED: 'Choose a more specific category for this item.',
  INVALID_SCHEDULE_TIME: 'Choose a pickup time at least 30 minutes from now and within 30 days.',
  PICKUP_AFTER_START_DATE: 'The pickup must be on or before your storage start date.',
  START_DATE_IN_PAST: 'The storage start date cannot be in the past.',
  PAYMENT_IN_PROGRESS: 'A payment for this booking is in progress.',
  QUOTE_CHANGED: 'Your price has been updated. Please review the new total.',
  PAYMENT_STARTING: 'Your payment is being set up. Please try again in a moment.',
  GATEWAY_UNAVAILABLE: 'We could not reach the payment page. Please try again.',
};

type ApiError = {
  code?: string;
  request?: unknown;
  response?: {
    data?: {
      code?: string;
      message?: string;
      errors?: Array<{ msg?: string }>;
      data?: unknown;
    };
  };
};

export const warehouseErrorCode = (error: unknown): string | null => {
  const err = error as ApiError;
  if (err?.code === 'ECONNABORTED') {
    return 'TIMEOUT';
  }
  if (err?.request && !err?.response) {
    return 'NETWORK';
  }
  return err?.response?.data?.code ?? null;
};

export const warehouseErrorMessage = (
  error: unknown,
  fallback = 'Something went wrong. Please try again.',
): string => {
  const code = warehouseErrorCode(error);
  if (code && ERROR_COPY[code]) {
    return ERROR_COPY[code];
  }
  const data = (error as ApiError)?.response?.data;
  if (data?.code === 'VALIDATION_ERROR' && data.errors?.[0]?.msg) {
    return data.errors[0].msg;
  }
  return data?.message || fallback;
};

/** `data` of an API error body (e.g. QUOTE_CHANGED carries `{ booking, notices }`). */
export const warehouseErrorData = <T>(error: unknown): T | null =>
  ((error as ApiError)?.response?.data?.data as T) ?? null;

export const money = (value?: number | null, currency = 'AED'): string => {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '—';
  }
  return `${currency} ${Number(value).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Local calendar day as YYYY-MM-DD. */
export const dayKey = (date: Date): string =>
  `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;

export const todayKey = (): string => dayKey(new Date());

export const addDaysKey = (key: string, days: number): string => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

/** YYYY-MM-DD → local Date at noon (safe for date pickers in any time zone). */
export const keyToDate = (key: string): Date => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};

/** Date-only values ('YYYY-MM-DD' or ISO at UTC midnight) shown without time-zone drift. */
export const formatDay = (value?: string | null): string => {
  if (!value) {
    return '—';
  }
  const key = String(value).slice(0, 10);
  const [y, m, d] = key.split('-').map(Number);
  if (!y || !m || !d) {
    return '—';
  }
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
};

export const formatDateTime = (value?: string | null): string => {
  if (!value) {
    return '—';
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) {
    return '—';
  }
  return `${d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}, ${d.toLocaleTimeString(
    [],
    { hour: '2-digit', minute: '2-digit' },
  )}`;
};

export const weeksLabel = (weeks?: number | null): string =>
  weeks ? `${weeks} week${weeks === 1 ? '' : 's'}` : '—';

const VEHICLE_LABELS: Record<string, string> = {
  MOTORCYCLE: 'Motorcycle',
  CAR: 'Car',
  SUV: 'SUV',
  VAN: 'Van',
  MPV: 'MPV',
};

export const vehicleLabel = (key?: string | null): string => {
  if (!key) {
    return '—';
  }
  return (
    VEHICLE_LABELS[key] ||
    key
      .split('_')
      .map(w => (w ? w[0] + w.slice(1).toLowerCase() : w))
      .join(' ')
  );
};

export const distanceLabel = (w?: { distanceKm?: number | null; distanceType?: string }): string | null => {
  if (w?.distanceKm === null || w?.distanceKm === undefined) {
    return null;
  }
  const km = Number(w.distanceKm).toFixed(1);
  return w.distanceType === 'ROAD' ? `${km} km away` : `${km} km away (straight line)`;
};

export type WarehouseStep = 'details' | 'location' | 'pricing' | 'review';

/** Furthest step a booking may show, from what the server has saved (web allowedStep). */
export const allowedWarehouseStep = (
  booking: WarehouseBooking | null,
  wanted: WarehouseStep,
): WarehouseStep => {
  const s = booking?.bookingStatus;
  const hasDetails = booking?.storage?.amount !== null && booking?.storage?.amount !== undefined;
  const hasLocation =
    Boolean(booking?.storage?.warehouseId) &&
    booking?.pickup?.latitude !== null &&
    booking?.pickup?.latitude !== undefined &&
    Boolean(booking?.pickup?.mode);
  const hasQuote =
    ['QUOTED', 'PENDING_PAYMENT'].includes(s ?? '') &&
    booking?.quote?.total !== null &&
    booking?.quote?.total !== undefined;
  if (wanted === 'review') {
    return hasQuote ? 'review' : hasLocation ? 'pricing' : hasDetails ? 'location' : 'details';
  }
  if (wanted === 'pricing') {
    return hasLocation ? 'pricing' : hasDetails ? 'location' : 'details';
  }
  if (wanted === 'location') {
    return hasDetails ? 'location' : 'details';
  }
  return 'details';
};

/** Where to reopen an unfinished booking (web resumeStep). */
export const resumeWarehouseStep = (booking: WarehouseBooking | null): WarehouseStep => {
  if (booking?.bookingStatus === 'QUOTED' || booking?.bookingStatus === 'PENDING_PAYMENT') {
    return 'review';
  }
  if (booking?.bookingStatus === 'LOCATION_SELECTED') {
    return 'location';
  }
  return 'details';
};

/** One idempotency key per booking + quote version for this app session. */
const payKeys = new Map<string, string>();
export const paymentIdempotencyKey = (booking: WarehouseBooking): string => {
  const scope = `${booking._id}:${booking.quote?.version ?? 0}`;
  const existing = payKeys.get(scope);
  if (existing) {
    return existing;
  }
  const key = `${booking._id}-${booking.quote?.version ?? 0}-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 10)}`;
  payKeys.set(scope, key);
  return key;
};
