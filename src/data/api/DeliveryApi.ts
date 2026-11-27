import { API_ENDPOINTS } from '../../constants/appConstants';
import { DeliveryPriceCalculation, DeliveryPriceRequest } from '../../types/cartCheckout.types';
import { CourierDelivery } from '../../types/delivery.types';
import { httpClient } from './httpClient';

type Envelope<T> = { success?: boolean; message?: string; data?: T };

/** Server message from an axios error, else the fallback. */
const messageOf = (error: unknown, fallback: string): string => {
  const err = error as { response?: { data?: { message?: unknown } }; message?: unknown };
  const server = err?.response?.data?.message;
  if (typeof server === 'string' && server.trim()) {
    return server;
  }
  return fallback;
};

/** Same endpoints as web `deliveryService` (front/src/shared/services/api.js). */
export const DeliveryApi = {
  /**
   * Pick & Drop price for a drop pin. With Lalamove pricing this is a live
   * courier quotation for the chosen `pickupDate`.
   */
  async calculatePrice(payload: DeliveryPriceRequest): Promise<DeliveryPriceCalculation> {
    let data: Envelope<DeliveryPriceCalculation>;
    try {
      ({ data } = await httpClient.post<Envelope<DeliveryPriceCalculation>>(
        API_ENDPOINTS.DELIVERY_CALCULATE_PRICE,
        payload,
      ));
    } catch (error) {
      throw new Error(
        messageOf(error, 'We could not price a delivery to this location. Try moving the pin.'),
      );
    }

    if (!data?.success || !data.data) {
      throw new Error(data?.message ?? 'Unable to calculate delivery price.');
    }

    return data.data;
  },

  /** Courier status, driver and tracking link. `refresh` pulls live state from Lalamove. */
  async getDelivery(deliveryId: string, refresh = false): Promise<CourierDelivery | null> {
    const { data } = await httpClient.get<Envelope<CourierDelivery>>(
      `${API_ENDPOINTS.DELIVERY}/${encodeURIComponent(deliveryId)}`,
      { params: refresh ? { refresh: true } : {} },
    );
    return data?.data ?? null;
  },

  /** Deliveries for an order, newest first (a failed booking is replaced by a new one). */
  async listForOrder(orderId: string): Promise<CourierDelivery[]> {
    const { data } = await httpClient.get<Envelope<CourierDelivery[]>>(API_ENDPOINTS.DELIVERY, {
      params: { orderId },
    });
    return Array.isArray(data?.data) ? data.data : [];
  },

  /** Cancel the courier (buyer only, while Lalamove still allows it). */
  async cancelDelivery(deliveryId: string): Promise<CourierDelivery | null> {
    try {
      const { data } = await httpClient.post<Envelope<CourierDelivery>>(
        `${API_ENDPOINTS.DELIVERY}/${encodeURIComponent(deliveryId)}/cancel`,
        {},
      );
      return data?.data ?? null;
    } catch (error) {
      throw new Error(messageOf(error, 'Could not cancel the courier.'));
    }
  },
};
