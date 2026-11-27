import { API_ENDPOINTS } from '../../constants/appConstants';
import { CartItem } from '../../types/cartCheckout.types';
import { httpClient } from './httpClient';

export type CartApiCartProductId = string | { _id?: string; id?: string };

export type CartItemDTO = CartItem;

const resolveProductId = (productId: CartApiCartProductId | undefined | null): string => {
  if (!productId) return '';
  if (typeof productId === 'string') return productId;
  return String(productId._id ?? productId.id ?? '');
};

export const CartApi = {
  /**
   * Add the product of a chat to the buyer's cart when an offer is accepted.
   * Backend: POST /api/cart/from-offer { chatId, amount }
   */
  async addFromOffer(chatId: string, amount: number): Promise<void> {
    await httpClient.post(API_ENDPOINTS.CART_ADD_FROM_OFFER, { chatId, amount });
  },

  /**
   * Seller-only: cancel a previously accepted offer — releases the product hold and
   * soft-deletes the buyer's cart row. Backend: POST /api/cart/cancel-offer { chatId }
   */
  async cancelOffer(chatId: string): Promise<{ holdReleased: boolean; cartDeleted: boolean }> {
    const { data } = await httpClient.post<{
      data?: { holdReleased?: boolean; cartDeleted?: boolean };
    }>(API_ENDPOINTS.CART_CANCEL_OFFER, { chatId });
    return {
      holdReleased: Boolean(data?.data?.holdReleased),
      cartDeleted: Boolean(data?.data?.cartDeleted),
    };
  },

  /**
   * Persist seller-approved Preelly inspection conditions onto the buyer's cart.
   * Backend: POST /api/cart/preelly-conditions
   */
  async savePreellyConditions(
    chatId: string,
    conditions: string[],
    comment: string,
  ): Promise<void> {
    await httpClient.post(API_ENDPOINTS.CART_PREELLY_CONDITIONS, {
      chatId,
      conditions,
      comment,
    });
  },

  /**
   * Buyer declined Preelly Pay in chat.
   * Backend: POST /api/cart/preelly-not-interested
   */
  async setPreellyNotInterested(chatId: string): Promise<void> {
    await httpClient.post(API_ENDPOINTS.CART_PREELLY_NOT_INTERESTED, { chatId });
  },

  /**
   * Get the current user's cart items, optionally filtered by status.
   * Backend: GET /api/cart?cartStatus= → { success, data: CartItem[] }
   */
  async getCart(cartStatus?: string): Promise<CartItemDTO[]> {
    const { data } = await httpClient.get<{ success?: boolean; data?: CartItemDTO[] }>(
      API_ENDPOINTS.CART,
      cartStatus ? { params: { cartStatus } } : undefined,
    );
    return data?.data ?? [];
  },

  resolveProductId,
};
