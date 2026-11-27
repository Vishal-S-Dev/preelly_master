export interface ProductUser {
  name: string;
  avatar?: string;
}

export interface Seller {
  id: string;
  name?: string;
  avatar?: string;
  isVerified?: boolean;
}

export interface QuickViewField {
  fieldKey: string;
  fieldTitle: string;
  fieldValue: string;
}

export interface Product {
  id: string;
  title: string;
  description: string;
  /** The listing's price — the single canonical field (mirrors the backend's own
   * `productPrice`, the field the post-ad flow writes; the legacy `price` field some older
   * records/DTOs carry is only ever a mapper-level fallback, never a `Product` field). */
  productPrice: number;
  currency: string;
  videoUrl: string;
  imageUrl: string;
  location: string;
  likesCount: number;
  views: number;
  commentCount?: number;
  isSaved: boolean;
  /** True when the current user has already counted as a view (e.g. watched ≥70%). */
  isViewed?: boolean;
  isSold?: boolean;
  /** True only while this listing occupies a paid, currently-valid, budget-available
   * promoted slot — server-computed (mirrors web's/search-results' "Promoted" badge). */
  isPromoted?: boolean;
  createdAt: string;
  user?: ProductUser;
  liked: boolean;
  saved: boolean;
  isPaused: boolean;
  seller?: Seller;
  contactOptions?: ContactOptions;
  contactName?: string;
  contactPhone?: string;
  images?: string[];
  year?: string;
  mileage?: number;
  regionalSpecs?: string;
  quickViewData?: QuickViewField[];
}

export interface ProductsPage {
  products: Product[];
  page: number;
  limit: number;
  total: number;
  hasMore: boolean;
}

export interface ContactOptions {
  inAppChat: boolean;
  call: boolean;
  whatsapp: boolean;
}
