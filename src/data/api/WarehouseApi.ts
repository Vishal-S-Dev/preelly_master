import { Platform } from 'react-native';
import {
  NearbyWarehouse,
  WarehouseBooking,
  WarehouseBookingResult,
  WarehouseCategory,
  WarehouseCoupon,
  WarehouseDuration,
  WarehouseItemInput,
  WarehouseLocationInput,
  WarehouseStorageOptions,
  WarehouseTracking,
  WarehouseUploadFile,
} from '../../types/warehouse.types';
import { httpClient } from './httpClient';

/**
 * Move to Warehouse — same endpoints as web `warehouseBookingService`
 * (front/src/shared/services/api.js). Every price (storage, Lalamove pickup,
 * handling, coupon, VAT) is computed by the API; the app only sends choices.
 */
const BOOKINGS = '/api/v1/web/warehouse-bookings';
const COSTING = '/api/v1/web/warehouse-costing';

type Envelope<T> = { success?: boolean; message?: string; data?: T };

const platformHeader = { 'X-Platform': Platform.OS === 'ios' ? 'ios' : 'android' };

const unwrap = <T>(body: Envelope<T> | undefined): T => (body?.data ?? null) as T;

/** `{ booking, notices }` responses (item, duration, finalize). */
const unwrapResult = (body: Envelope<WarehouseBookingResult> | undefined): WarehouseBookingResult => {
  const data = body?.data;
  return { booking: data?.booking as WarehouseBooking, notices: data?.notices ?? [] };
};

const rows = <T>(body: unknown): T[] => {
  const b = body as { data?: unknown } | unknown[];
  if (Array.isArray(b)) {
    return b as T[];
  }
  return Array.isArray((b as { data?: unknown })?.data) ? ((b as { data: T[] }).data) : [];
};

export const WarehouseApi = {
  async create(category?: { rootCategoryId?: string } | null): Promise<WarehouseBooking> {
    const { data } = await httpClient.post<Envelope<WarehouseBooking>>(BOOKINGS, category ?? {});
    return unwrap(data);
  },

  /** Latest unfinished booking, or null. */
  async current(): Promise<WarehouseBooking | null> {
    const { data } = await httpClient.get<Envelope<WarehouseBooking | null>>(`${BOOKINGS}/current`);
    return unwrap(data) ?? null;
  },

  async get(id: string): Promise<WarehouseBooking> {
    const { data } = await httpClient.get<Envelope<WarehouseBooking>>(`${BOOKINGS}/${id}`);
    return unwrap(data);
  },

  async updateItem(id: string, payload: WarehouseItemInput): Promise<WarehouseBookingResult> {
    const { data } = await httpClient.patch<Envelope<WarehouseBookingResult>>(
      `${BOOKINGS}/${id}/item`,
      payload,
    );
    return unwrapResult(data);
  },

  async uploadPhotos(
    id: string,
    files: WarehouseUploadFile[],
    onProgress?: (percent: number) => void,
  ): Promise<WarehouseBooking> {
    const form = new FormData();
    files.forEach(file => {
      form.append(file.type.startsWith('video/') ? 'videos' : 'images', file as unknown as Blob);
    });
    const { data } = await httpClient.post<Envelope<WarehouseBooking>>(
      `${BOOKINGS}/${id}/photos`,
      form,
      {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 300000,
        onUploadProgress: e => {
          if (e.total) {
            onProgress?.(Math.round((e.loaded / e.total) * 100));
          }
        },
      },
    );
    return unwrap(data);
  },

  async removePhoto(id: string, photoId: string): Promise<WarehouseBooking> {
    const { data } = await httpClient.delete<Envelope<WarehouseBooking>>(
      `${BOOKINGS}/${id}/photos/${photoId}`,
    );
    return unwrap(data);
  },

  async nearbyWarehouses(id: string, lat: number, lng: number): Promise<NearbyWarehouse[]> {
    const { data } = await httpClient.get<Envelope<{ warehouses?: NearbyWarehouse[] }>>(
      `${BOOKINGS}/${id}/warehouses/nearby`,
      { params: { lat, lng } },
    );
    return data?.data?.warehouses ?? [];
  },

  async updateLocation(id: string, payload: WarehouseLocationInput): Promise<WarehouseBooking> {
    const { data } = await httpClient.patch<Envelope<WarehouseBooking>>(
      `${BOOKINGS}/${id}/location`,
      payload,
    );
    return unwrap(data);
  },

  /** Price steps, called in order: locations → Lalamove quote → storage + totals. */
  async checkLocation(id: string): Promise<unknown> {
    const { data } = await httpClient.post(`${BOOKINGS}/${id}/quote/check-location`, {});
    return data;
  },

  async quoteTransport(id: string): Promise<unknown> {
    const { data } = await httpClient.post(`${BOOKINGS}/${id}/quote/transport`, {}, { timeout: 45000 });
    return data;
  },

  async finalizeQuote(id: string): Promise<WarehouseBookingResult> {
    const { data } = await httpClient.post<Envelope<WarehouseBookingResult>>(
      `${BOOKINGS}/${id}/quote/finalize`,
      {},
    );
    return unwrapResult(data);
  },

  async changeDuration(id: string, duration: WarehouseDuration): Promise<WarehouseBookingResult> {
    const { data } = await httpClient.patch<Envelope<WarehouseBookingResult>>(
      `${BOOKINGS}/${id}/duration`,
      { duration },
    );
    return unwrapResult(data);
  },

  async availableCoupons(bookingId: string): Promise<WarehouseCoupon[]> {
    const { data } = await httpClient.get(`${BOOKINGS}/coupons/available`, { params: { bookingId } });
    return rows<WarehouseCoupon>(data);
  },

  async applyCoupon(id: string, couponCode: string): Promise<WarehouseBooking> {
    const { data } = await httpClient.post<Envelope<WarehouseBooking>>(`${BOOKINGS}/${id}/coupon`, {
      couponCode,
    });
    return unwrap(data);
  },

  async removeCoupon(id: string): Promise<WarehouseBooking> {
    const { data } = await httpClient.delete<Envelope<WarehouseBooking>>(`${BOOKINGS}/${id}/coupon`);
    return unwrap(data);
  },

  /**
   * Starts the N-Genius payment. The Idempotency-Key is scoped to the quote,
   * so a double tap reuses one payment. Returns the raw envelope for
   * `mapPaymentInitiateResponse`.
   */
  async pay(id: string, idempotencyKey: string): Promise<unknown> {
    const { data } = await httpClient.post(
      `${BOOKINGS}/${id}/pay`,
      {},
      { headers: { 'Idempotency-Key': idempotencyKey, ...platformHeader }, timeout: 60000 },
    );
    return data;
  },

  async cancelPayment(id: string): Promise<WarehouseBooking> {
    const { data } = await httpClient.post<Envelope<WarehouseBooking>>(`${BOOKINGS}/${id}/pay/cancel`, {});
    return unwrap(data);
  },

  async tracking(id: string): Promise<WarehouseTracking> {
    const { data } = await httpClient.get<Envelope<WarehouseTracking>>(`${BOOKINGS}/${id}/tracking`);
    return unwrap(data);
  },

  /** Active size tiers + 1/2/4-week prices for a category. */
  async storageOptions(params: {
    rootCategoryId: string;
    subCategoryId: string;
    childCategoryId?: string | null;
  }): Promise<WarehouseStorageOptions> {
    const { data } = await httpClient.get<Envelope<WarehouseStorageOptions>>(`${COSTING}/options`, {
      params: {
        rootCategoryId: params.rootCategoryId,
        subCategoryId: params.subCategoryId,
        ...(params.childCategoryId ? { childCategoryId: params.childCategoryId } : {}),
      },
    });
    return data?.data ?? { tiers: [] };
  },

  /** Only categories with active warehouse pricing; parentId walks main → sub → type. */
  async categories(parentId?: string | null): Promise<WarehouseCategory[]> {
    const { data } = await httpClient.get(`${COSTING}/categories`, {
      params: parentId ? { parentId } : {},
    });
    return rows<WarehouseCategory>(data);
  },
};
