/**
 * Move to Warehouse — the customer's storage booking. Mirrors the API's
 * warehouseBooking DTO (api/dto/warehouseBooking.dto.js) as used by the web
 * MoveToWarehouse flow. Every price comes from the API.
 */

export type WarehouseDuration = '1_WEEK' | '2_WEEKS' | '4_WEEKS';
export type WarehouseWeightRange = 'LT_10' | 'KG_10_30' | 'KG_30_100' | 'KG_100_PLUS';
export type WarehousePickupMode = 'ASAP' | 'SCHEDULED';

export interface WarehouseCategoryNames {
  root?: string | null;
  sub?: string | null;
  child?: string | null;
}

export interface WarehouseCategorySelection {
  rootCategoryId: string | null;
  subCategoryId: string | null;
  childCategoryId: string | null;
  names: WarehouseCategoryNames;
}

export interface WarehouseCategory {
  _id: string;
  name: string;
  /** 1 when the category has children. */
  isChild?: number | string;
  image?: string | null;
  icon?: string | null;
}

export interface WarehouseMedia {
  _id: string;
  url: string;
  type?: 'image' | 'video' | string;
}

export interface WarehouseQuoteTransport {
  amount?: number | null;
  expiresAt?: string | null;
  serviceType?: string | null;
  distanceKm?: number | null;
  helper?: boolean;
}

export interface WarehouseQuote {
  version?: number;
  currency?: string;
  total?: number | null;
  storageAmount?: number | null;
  handlingFee?: number | null;
  vatPercent?: number | null;
  vatAmount?: number | null;
  transportVatPercent?: number | null;
  transportVatAmount?: number | null;
  transport?: WarehouseQuoteTransport;
  coupon?: { couponId?: string; code?: string; discountAmount?: number } | null;
}

export interface WarehouseSummary {
  _id?: string;
  name?: string;
  fullAddress?: string;
}

export interface WarehouseBooking {
  _id: string;
  bookingRef?: string;
  bookingStatus?: string;
  paymentStatus?: string;
  transportStatus?: string;
  cancelReason?: string | null;
  category?: Partial<WarehouseCategorySelection>;
  item?: {
    name?: string;
    description?: string;
    quantity?: number;
    fragile?: boolean;
    weightRange?: WarehouseWeightRange | null;
    lengthCm?: number | null;
    widthCm?: number | null;
    heightCm?: number | null;
    photos?: WarehouseMedia[];
  };
  storage?: {
    amount?: number | null;
    sizeTier?: string | null;
    selectedSizeTier?: string | null;
    startDate?: string | null;
    endDate?: string | null;
    duration?: WarehouseDuration | null;
    weeks?: number | null;
    warehouseId?: string | null;
    warehouse?: WarehouseSummary | null;
  };
  pickup?: {
    address?: string;
    placeId?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    flatNo?: string;
    floor?: string;
    landmark?: string;
    liftAvailable?: boolean;
    contactPhone?: string;
    mode?: WarehousePickupMode | null;
    scheduledAt?: string | null;
  };
  quote?: WarehouseQuote;
  capacity?: { heldUntil?: string | null };
  payment?: { amount?: number | null; currency?: string | null };
  statusHistory?: Array<{ type?: string; to?: string; at?: string }>;
}

/** Booking plus customer-facing notes the API returns with some changes. */
export interface WarehouseBookingResult {
  booking: WarehouseBooking;
  notices: string[];
}

export interface WarehouseSizeTier {
  pricingId: string;
  sizeTier: string;
  footprintFrom?: number;
  footprintTo?: number;
  currency?: string;
  prices?: Partial<Record<WarehouseDuration, number>>;
}

export interface WarehouseStorageOptions {
  tiers: WarehouseSizeTier[];
  hasChildCategories?: boolean;
}

export interface NearbyWarehouse {
  _id: string;
  name: string;
  fullAddress?: string;
  distanceKm?: number | null;
  distanceType?: 'ROAD' | string;
  recommended?: boolean;
  availableCapacity?: number | null;
}

export interface WarehouseCoupon {
  couponId: string;
  couponCode: string;
  couponName?: string;
  description?: string;
  discountType?: 'percentage' | string;
  discountValue?: number;
  discountAmount?: number;
  endDate?: string | null;
  eligible?: boolean;
  reason?: string;
}

export interface WarehouseTracking {
  booking: WarehouseBooking;
  delivery?: {
    shareLink?: string | null;
    driver?: {
      name?: string | null;
      phone?: string | null;
      plateNumber?: string | null;
      photo?: string | null;
    } | null;
  } | null;
}

export interface WarehouseLocationInput {
  address: string;
  placeId: string | null;
  latitude: number;
  longitude: number;
  flatNo: string;
  floor: string;
  landmark: string;
  liftAvailable: boolean;
  warehouseId: string;
  mode: WarehousePickupMode;
  scheduledAt: string | null;
  contactName: string | null;
  contactPhone: string;
}

export interface WarehouseItemInput {
  rootCategoryId: string | null;
  subCategoryId: string | null;
  childCategoryId: string | null;
  name: string;
  description: string;
  quantity: number;
  fragile: boolean;
  sizeTier: string | null;
  weightRange: WarehouseWeightRange | null;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
  startDate: string;
  duration: WarehouseDuration;
}

/** A local photo/video picked on the device, ready to upload. */
export interface WarehouseUploadFile {
  uri: string;
  name: string;
  type: string;
}
