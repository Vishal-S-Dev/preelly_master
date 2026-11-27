export interface CheckoutServiceHighlight {
  id?: string;
  highlight?: string;
  displayOrder?: number;
}

export type CheckoutServicePriceType = 'FIXED' | 'STARTING_FROM' | 'FREE';

export interface CheckoutService {
  id: string;
  serviceName: string;
  description?: string;
  priceType: CheckoutServicePriceType;
  price: number;
  learnMoreUrl?: string;
  buttonText?: string;
  displayOrder?: number;
  isDefault?: boolean;
  status?: boolean;
  highlights?: CheckoutServiceHighlight[];
}

export interface CartProductCategoryRef {
  _id?: string;
  name?: string;
}

export interface CartProductFeatureGroup {
  values?: string[];
}

export interface CartPopulatedProduct {
  _id?: string;
  id?: string;
  title?: string;
  images?: string[];
  video?: string;
  productPrice?: number;
  price?: number;
  year?: number | string;
  kilometers?: number | string;
  mileage?: number | string;
  condition?: string;
  category?: CartProductCategoryRef;
  subcategory?: CartProductCategoryRef | string;
  features?: CartProductFeatureGroup[];
  productMultiAttributes?: Array<{
    fieldKey?: string;
    fieldValues?: string[];
  }>;
}

export interface CartItem {
  _id?: string;
  productId?: string | CartPopulatedProduct | null;
  quantity?: number;
  unitPrice?: number;
  subtotal?: number;
  totalAmount?: number;
  cartStatus?: string;
  preellyInspection?: {
    conditions?: string[];
    comment?: string;
    approved?: boolean;
    approvedAt?: string;
    notInterested?: boolean;
    updatedAt?: string;
  };
}

export interface PickDropInfo {
  date: string;
  timeSlot: string;
  address: string;
  addr1: string;
  addr2: string;
  lat: number;
  lng: number;
  fixCost: number;
  deliveryCost: number;
  total: number;
  zoneName?: string;
  zoneCode?: string;
  distanceKm?: number;
  placeId?: string;
  /** 'LALAMOVE' (courier quote) or the legacy zone pricing. */
  provider?: string;
  /**
   * The backend quote shown to the buyer. Sent back at checkout as
   * `pickDrop.delivery` so the API can refuse payment if the courier price
   * changed (409 DELIVERY_QUOTE_CHANGED) — same as web CartCheckoutPage.
   */
  delivery?: DeliveryPriceCalculation | null;
}

export interface DeliveryPriceRequest {
  productId: string;
  dropLatitude: number;
  dropLongitude: number;
  dropAddress: string;
  placeId?: string;
  /** Pick & Drop date (YYYY-MM-DD): Lalamove prices the scheduled pickup for it. */
  pickupDate?: string;
}

export interface DeliveryPriceZone {
  id: string | null;
  name: string;
  code: string;
}

export interface DeliveryPriceDistance {
  meters: number | null;
  kilometers: number | null;
  durationSeconds: number | null;
  provider: string;
}

export interface DeliveryPricePricing {
  pricingType: string;
  currency: string;
  totalPrice: number;
  // Zone pricing
  baseFare?: number;
  basePrice?: number;
  extraKm?: number;
  extraKmPrice?: number;
  minPrice?: number;
  maxPrice?: number;
  appliedSlab?: unknown;
  // Lalamove pricing
  breakdown?: unknown;
  serviceType?: string;
  specialRequests?: string[];
  scheduledAt?: string | null;
  quotationId?: string;
  quotationExpiresAt?: string | null;
}

export interface DeliveryPriceCalculation {
  /** 'LALAMOVE' for a courier quote; absent for legacy zone pricing. */
  provider?: string;
  /** For Lalamove this names the courier, e.g. "Lalamove (car)". */
  zone: DeliveryPriceZone;
  pickup: { latitude: number; longitude: number; address: string; source: string };
  drop: { latitude: number; longitude: number; address: string; placeId?: string };
  distance: DeliveryPriceDistance;
  pricing: DeliveryPricePricing;
  /** Vehicle + helpers the courier will be booked with (Lalamove). */
  courier?: unknown;
  calculatedAt: string;
}

export interface PreellyPayInfo {
  conditions: string[];
  comment: string;
}

export interface BuyerCouponValidation {
  valid?: boolean;
  couponCode?: string;
  discountAmount?: number;
  finalAmount?: number | null;
  message?: string;
}

export interface CartCheckoutServiceRow {
  id: string;
  name: string;
  fee: number;
}

export interface CartCheckoutTotals {
  productFee: number;
  addonsTotal: number;
  base: number;
  discountAmount: number;
  vatValue: number;
  total: number;
}
