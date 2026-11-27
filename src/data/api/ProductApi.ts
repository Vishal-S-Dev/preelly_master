import { AxiosProgressEvent } from 'axios';
import { API_ENDPOINTS, PAGINATION } from '../../constants/appConstants';
import { ENV } from '../../constants/env';
import { ArchivedListingsResponseDTO, ArchiveSortKey } from '../../types/archives.types';
import { AdInsightResponseDTO, AdInsightTrendWindow } from '../../types/adInsight.types';
import { ProductDTO, ProductsResponseDTO } from '../dto/ProductDTO';
import { httpClient } from './httpClient';

const PRODUCTS_BASE_URL = ENV.API_BASE_URL;

const withBase = (path: string): string =>
  path.startsWith('http')
    ? path
    : `${PRODUCTS_BASE_URL}${path.startsWith('/') ? '' : '/'}${path}`;

export interface CheckoutEligibility {
  allowed: boolean;
  status: 'available' | 'sold' | 'hold';
  message: string | null;
  code: string | null;
  holdExpiresAt: string | null;
}

export interface ProductLikeResponseDTO {
  liked: boolean;
  likeCount: number;
}

export interface ProductSaveResponseDTO {
  saved: boolean;
}

const mockProducts = (page: number, limit: number): ProductsResponseDTO => {
  const start = (page - 1) * limit + 1;
  const products: ProductDTO[] = Array.from({ length: limit }, (_entry, index) => {
    const seed = start + index;
    const isVideo = seed % 2 === 0;
    return {
      _id: `mock_${seed}`,
      title: `Premium Car ${seed}`,
      description: `Well maintained, single owner, top condition model ${seed}.`,
      price: 95000 + seed * 100,
      currency: 'AED',
      video: isVideo
        ? 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4'
        : '',
      images: [
        `https://picsum.photos/seed/product-${seed}/1080/1920`,
        `https://picsum.photos/seed/product-alt-${seed}/1080/1920`,
      ],
      location: 'Dubai, UAE',
      likes: Array.from({ length: (seed % 300) + 40 }, (_likeEntry, i) => `like_${i}`),
      isSaved: false,
      createdAt: new Date().toISOString(),
      user: {
        name: `Seller ${seed % 11}`,
        avatar: `https://i.pravatar.cc/200?img=${(seed % 70) + 1}`,
      },
    };
  });

  return {
    products,
    page,
    limit,
    total: 200,
    hasMore: page < 8,
  };
};

export const ProductApi = {
  async getProductById(productId: string): Promise<ProductDTO> {
    try {
      const { data } = await httpClient.get<ProductDTO | { data: ProductDTO }>(
        `${API_ENDPOINTS.PRODUCTS}/${productId}`,
        { baseURL: PRODUCTS_BASE_URL },
      );
      return (data as { data?: ProductDTO })?.data ?? (data as ProductDTO);
    } catch {
      await new Promise(resolve => setTimeout(resolve, 320));
      const seed = productId.replace(/\W/g, '') || '1';
      return {
        _id: productId,
        title: 'Lexus ES-Series ES 350',
        description:
          'Lexus RC 300 Full Options 2021 Model with premium package, leather interior, navigation, and full dealer warranty.',
        price: 100000,
        currency: 'AED',
        images: [
          `https://picsum.photos/seed/${seed}-1/1080/720`,
          `https://picsum.photos/seed/${seed}-2/1080/720`,
          `https://picsum.photos/seed/${seed}-3/1080/720`,
        ],
        location: 'Mussafah, Abu Dhabi, UAE',
        createdAt: new Date().toISOString(),
        user: { name: 'Abrar Shaikh', avatar: 'https://i.pravatar.cc/200?img=52' },
      };
    }
  },

  async getProducts(
    page: number = PAGINATION.INITIAL_PAGE,
    limit: number = PAGINATION.LIMIT,
  ): Promise<ProductsResponseDTO> {
    try {
      const { data } = await httpClient.get<ProductsResponseDTO>(API_ENDPOINTS.PRODUCTS, {
        baseURL: PRODUCTS_BASE_URL,
        params: { page, limit },
      });
      return data;
    } catch {
      await new Promise(resolve => setTimeout(resolve, 350));
      return mockProducts(page, limit);
    }
  },

  async searchProducts(
    params: Record<string, string | number>,
  ): Promise<ProductsResponseDTO> {
    const { data } = await httpClient.get<ProductsResponseDTO>(API_ENDPOINTS.PRODUCTS, {
      baseURL: PRODUCTS_BASE_URL,
      params,
    });
    return data;
  },
  async likeProduct(productId: string): Promise<ProductLikeResponseDTO> {
    const { data } = await httpClient.post<ProductLikeResponseDTO>(
      `${API_ENDPOINTS.PRODUCTS}/${productId}/like`,
      undefined,
      { baseURL: PRODUCTS_BASE_URL },
    );
    return data;
  },
  async saveProduct(productId: string): Promise<ProductSaveResponseDTO> {
    const { data } = await httpClient.post<ProductSaveResponseDTO>(
      `${API_ENDPOINTS.PRODUCTS}/${productId}/save`,
      undefined,
      { baseURL: PRODUCTS_BASE_URL },
    );
    return data;
  },

  async viewProduct(productId: string): Promise<void> {
    await httpClient.post(
      `${API_ENDPOINTS.PRODUCTS}/${productId}/view`,
      undefined,
      { baseURL: PRODUCTS_BASE_URL },
    );
  },

  /** Authenticated (non-guest) watch-time view — mirrors web's `POST /products/:id/video-view`,
   * which dedupes server-side by user and recomputes the product's view count from distinct
   * viewers rather than a raw increment. */
  async recordVideoView(productId: string): Promise<void> {
    await httpClient.post(
      `${API_ENDPOINTS.PRODUCTS}/${productId}/video-view`,
      undefined,
      { baseURL: PRODUCTS_BASE_URL },
    );
  },

  async createProduct(
    formData: FormData,
    options?: {
      /** Real multipart upload progress (0-100 available via progressEvent.loaded/total). */
      onUploadProgress?: (progressEvent: AxiosProgressEvent) => void;
      /** Lets callers cancel the in-flight upload (e.g. a "Cancel" button on a progress sheet). */
      signal?: AbortSignal;
    },
  ): Promise<{ id?: string }> {
    const { data } = await httpClient.post<{ _id?: string; id?: string; data?: { _id?: string } }>(
      API_ENDPOINTS.PRODUCTS,
      formData,
      {
        baseURL: PRODUCTS_BASE_URL,
        headers: { 'Content-Type': 'multipart/form-data' },
        // Video listings allow up to 250MB — on a slow/mobile connection that alone can take
        // several minutes to upload, well past the old 2-minute timeout (which was sized for
        // a much smaller video cap and was observed timing out on real devices with a full-size
        // video + several photos in one multipart request).
        timeout: 600000,
        onUploadProgress: options?.onUploadProgress,
        signal: options?.signal,
      },
    );
    return { id: data?._id ?? data?.id ?? data?.data?._id };
  },

  async updateProduct(productId: string, formData: FormData): Promise<{ id?: string }> {
    const { data } = await httpClient.put<{ _id?: string; id?: string; data?: { _id?: string } }>(
      `${API_ENDPOINTS.PRODUCTS}/${productId}`,
      formData,
      {
        baseURL: PRODUCTS_BASE_URL,
        headers: { 'Content-Type': 'multipart/form-data' },
        // Video listings allow up to 250MB — on a slow/mobile connection that alone can take
        // several minutes to upload, well past the old 2-minute timeout (which was sized for
        // a much smaller video cap and was observed timing out on real devices with a full-size
        // video + several photos in one multipart request).
        timeout: 600000,
      },
    );
    return { id: data?._id ?? data?.id ?? data?.data?._id ?? productId };
  },

  /**
   * Get the current user's own listings, optionally filtered to archived ones.
   * Backend: GET /api/user/listings
   */
  async getMyListings(params: {
    page: number;
    limit: number;
    archived?: boolean;
    q?: string;
    sort?: ArchiveSortKey;
  }): Promise<ArchivedListingsResponseDTO> {
    const { data } = await httpClient.get<ArchivedListingsResponseDTO>('/api/user/listings', {
      baseURL: PRODUCTS_BASE_URL,
      params: {
        page: params.page,
        limit: params.limit,
        archived: params.archived ? 'true' : undefined,
        q: params.q || undefined,
        sort: params.sort || undefined,
      },
    });
    return data;
  },

  /** Backend: PUT /api/products/:id/archive — unpublish an ad, moving it to My Archives. */
  async archiveProduct(productId: string): Promise<void> {
    await httpClient.put(
      `${API_ENDPOINTS.PRODUCTS}/${productId}/archive`,
      undefined,
      { baseURL: PRODUCTS_BASE_URL },
    );
  },

  /** Backend: PUT /api/products/:id/restore — move an archived ad back to My Ads. */
  async restoreProduct(productId: string): Promise<void> {
    await httpClient.put(
      `${API_ENDPOINTS.PRODUCTS}/${productId}/restore`,
      undefined,
      { baseURL: PRODUCTS_BASE_URL },
    );
  },

  /**
   * Backend: PUT /api/products/:id { status: 'sold' } — same endpoint/body web's
   * ProfilePostModal/DashboardListingsPage use (there is no dedicated `/sold` sub-route).
   * Owner-only; not reversible by the owner on web either (only admins can revert), so no
   * "unmark as sold" is implemented here to match.
   */
  async markAsSold(productId: string): Promise<void> {
    await httpClient.put(
      `${API_ENDPOINTS.PRODUCTS}/${productId}`,
      { status: 'sold' },
      { baseURL: PRODUCTS_BASE_URL },
    );
  },

  /** Backend: DELETE /api/products/:id — permanently delete an ad. */
  async deleteProduct(productId: string): Promise<void> {
    await httpClient.delete(`${API_ENDPOINTS.PRODUCTS}/${productId}`, {
      baseURL: PRODUCTS_BASE_URL,
    });
  },

  /**
   * Backend: POST /api/products/:id/move-to-warehouse — copies the ad into the seller's
   * warehouse; the ad itself stays live/published (not an unpublish/archive). Idempotent —
   * a repeat call reports `alreadyInWarehouse: true` instead of erroring.
   */
  async moveToWarehouse(productId: string): Promise<{ alreadyInWarehouse: boolean }> {
    const { data } = await httpClient.post<{ alreadyInWarehouse?: boolean }>(
      `${API_ENDPOINTS.PRODUCTS}/${productId}/move-to-warehouse`,
      undefined,
      { baseURL: PRODUCTS_BASE_URL },
    );
    return { alreadyInWarehouse: Boolean(data?.alreadyInWarehouse) };
  },

  /**
   * Backend: GET /api/products/:id/checkout-eligibility — advisory pre-check (auth'd buyer)
   * used before opening an offer/checkout UI, mirrors web's productService.getCheckoutEligibility.
   * `allowed=false` + `status='hold'` means another buyer's accepted offer currently holds the
   * product; `status='sold'` means it's terminally sold. Does not mutate any state server-side.
   */
  async getCheckoutEligibility(productId: string): Promise<CheckoutEligibility> {
    const { data } = await httpClient.get<{ data?: CheckoutEligibility }>(
      `${API_ENDPOINTS.PRODUCTS}/${productId}/checkout-eligibility`,
      { baseURL: PRODUCTS_BASE_URL },
    );
    return {
      allowed: Boolean(data?.data?.allowed),
      status: data?.data?.status ?? 'available',
      message: data?.data?.message ?? null,
      code: data?.data?.code ?? null,
      holdExpiresAt: data?.data?.holdExpiresAt ?? null,
    };
  },

  /**
   * Backend: GET /api/products/:id/insights — same endpoint web's seller-facing "Ad
   * Insights" dashboard page calls (`productService.getProductInsights`). `days` selects the
   * trend window (7/30/90); omitted defaults to the backend's own default window.
   */
  async getProductInsights(
    productId: string,
    params?: { days?: AdInsightTrendWindow },
  ): Promise<AdInsightResponseDTO> {
    const { data } = await httpClient.get<AdInsightResponseDTO | { data?: AdInsightResponseDTO }>(
      `${API_ENDPOINTS.PRODUCTS}/${productId}/insights`,
      {
        baseURL: PRODUCTS_BASE_URL,
        params: params?.days ? { days: params.days } : undefined,
      },
    );
    return (data as { data?: AdInsightResponseDTO })?.data ?? (data as AdInsightResponseDTO);
  },

  withBase,
};
