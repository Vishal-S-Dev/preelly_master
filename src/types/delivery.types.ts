/**
 * Courier (Lalamove) delivery booked for a paid Pick & Drop order.
 * Mirrors the API's `toDeliveryOrderDto` (dto/deliveryOrder.dto.js), buyer view.
 */

/** Preelly delivery statuses (backend utils/deliveryStatus.js). */
export type CourierStatus =
  | 'QUOTED'
  | 'PENDING'
  | 'SEARCHING_DRIVER'
  | 'DRIVER_ASSIGNED'
  | 'PICKED_UP'
  | 'DELIVERED'
  | 'CANCELLED'
  | 'FAILED';

export interface CourierDriver {
  name?: string | null;
  phone?: string | null;
  vehicleNumber?: string | null;
  photo?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  locationUpdatedAt?: string | null;
}

export interface CourierStop {
  address?: string;
  latitude?: number | null;
  longitude?: number | null;
  contactName?: string | null;
  contactPhone?: string | null;
}

export interface CourierDelivery {
  deliveryId: string;
  transactionId?: string | null;
  orderId?: string | null;
  productId?: string | null;
  provider?: string;
  providerOrderId?: string | null;
  status: CourierStatus | string;
  vehicleType?: string | null;
  helpers?: number | null;
  scheduledAt?: string | null;
  deliveryFee?: number | null;
  currency?: string | null;
  pickup?: CourierStop | null;
  dropoff?: CourierStop | null;
  driver?: CourierDriver | null;
  trackingUrl?: string | null;
  timeline?: Array<{ status: string; at: string }>;
  placedAt?: string | null;
  pickedUpAt?: string | null;
  deliveredAt?: string | null;
  cancelledAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

/** Pick & Drop part of a checkout transaction (paymentTransaction.dto.js). */
export interface OrderPickDropSummary {
  checkout?: {
    pickDrop?: {
      date?: string | null;
      addr1?: string;
      addr2?: string;
      address?: string;
    } | null;
    delivery?: {
      zone?: { name?: string; code?: string } | string | null;
      distance?: { kilometers?: number | null; text?: string } | null;
      pricing?: { totalPrice?: number; currency?: string; serviceType?: string } | null;
    } | null;
  } | null;
  /** Newest courier booking for the order; null until it is booked. */
  delivery?: { id: string; status: string | null } | null;
  /** Post-payment booking job: PENDING / RETRYING / DONE / SKIPPED / FAILED. */
  deliveryDispatchStatus?: string | null;
}
