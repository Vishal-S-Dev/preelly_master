import { AxiosRequestConfig } from 'axios';
import { PaymentApi, PaymentCheckoutInitiateRequest } from '../data/api/PaymentApi';
import {
  PaymentHistoryPage,
  PaymentInitiateRequest,
  PaymentInitiateResponse,
  PaymentTransaction,
} from '../types/payment.types';
import { getPaymentErrorMessage, toPaymentRequestError } from '../utils/paymentUtils';
import { downloadPaymentInvoiceFile } from '../utils/invoiceDownload';

export const paymentService = {
  async initiatePayment(
    request: PaymentInitiateRequest,
    config?: AxiosRequestConfig,
  ): Promise<PaymentInitiateResponse> {
    if (!request.productId && !request.packageId && !request.storageFacilityId) {
      throw new Error('Select a product, package, or storage facility to pay.');
    }
    try {
      return await PaymentApi.initiatePayment(request, config);
    } catch (error) {
      throw new Error(getPaymentErrorMessage(error));
    }
  },

  /**
   * Buyer cart checkout — product price + add-on services via Network International.
   * Backend: POST /api/payment/checkout/initiate
   */
  async initiateCheckoutPayment(
    request: PaymentCheckoutInitiateRequest,
    config?: AxiosRequestConfig,
  ): Promise<PaymentInitiateResponse> {
    if (!request.productId?.trim()) {
      throw new Error('Missing product for checkout.');
    }
    try {
      return await PaymentApi.initiateCheckoutPayment(request, config);
    } catch (error) {
      // Keeps `code`/`data` so checkout can react to DELIVERY_QUOTE_CHANGED.
      throw toPaymentRequestError(error);
    }
  },

  async getTransaction(
    orderId: string,
    config?: AxiosRequestConfig,
  ): Promise<PaymentTransaction> {
    try {
      return await PaymentApi.getTransaction(orderId, config);
    } catch (error) {
      throw new Error(getPaymentErrorMessage(error));
    }
  },

  async getTransactions(
    params?: { page?: number; limit?: number; search?: string; status?: string },
    config?: AxiosRequestConfig,
  ): Promise<PaymentHistoryPage> {
    try {
      return await PaymentApi.getTransactions(params, config);
    } catch (error) {
      throw new Error(getPaymentErrorMessage(error));
    }
  },

  /**
   * Re-checks an open order with N-Genius via the API and returns it.
   * Falls back to the stored transaction if the verify call fails.
   */
  async verifyTransaction(
    orderId: string,
    config?: AxiosRequestConfig,
  ): Promise<PaymentTransaction> {
    try {
      return await PaymentApi.verifyTransaction(orderId, config);
    } catch {
      return paymentService.getTransaction(orderId, config);
    }
  },

  /**
   * Poll until the order reaches a final status or the timeout passes — same
   * as the web result page: each poll asks the API to re-verify with N-Genius,
   * so the outcome is known even if the webhook hasn't arrived yet.
   */
  async waitForTransactionStatus(
    orderId: string,
    options: { timeoutMs?: number; intervalMs?: number } = {},
  ): Promise<PaymentTransaction> {
    const timeoutMs = options.timeoutMs ?? 60000;
    const intervalMs = options.intervalMs ?? 3000;
    const started = Date.now();
    let last: PaymentTransaction | null = null;

    while (Date.now() - started < timeoutMs) {
      last = await paymentService.verifyTransaction(orderId);
      if (
        last.status === 'SUCCESS' ||
        last.status === 'FAILED' ||
        last.status === 'CANCELLED' ||
        last.status === 'REFUNDED'
      ) {
        return last;
      }
      await new Promise(resolve => setTimeout(resolve, intervalMs));
    }

    return (
      last ?? {
        id: orderId,
        orderId,
        amount: 0,
        currency: 'AED',
        status: 'PENDING',
        raw: {},
      }
    );
  },

  async downloadInvoice(transactionId: string): Promise<string> {
    try {
      return await downloadPaymentInvoiceFile(transactionId);
    } catch (error) {
      throw new Error(getPaymentErrorMessage(error));
    }
  },
};
