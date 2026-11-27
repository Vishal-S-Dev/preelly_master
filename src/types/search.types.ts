export interface PopularSearchItem {
  keyword: string;
  searchCount: number;
  lastSearchedAt?: string;
}

export interface PopularSearchesData {
  keywords: string[];
  items: PopularSearchItem[];
  total: number;
}

export interface SearchListingItem {
  id: string;
  title: string;
  price: number;
  currency: string;
  location: string;
  imageUrl: string;
  hasVideo: boolean;
  /** Absolute preview video URL, present only when `hasVideo` is true. */
  videoUrl?: string;
  isSaved?: boolean;
  /** True only while this listing occupies a paid, currently-valid, budget-available
   * promoted slot — server-computed per search request (mirrors web's "Promoted" badge). */
  isPromoted?: boolean;
  isSold?: boolean;
  status?: string;
}

/**
 * A person match on the search results page — mirrors web's `GlobalSearchSections`
 * "Agents" section (`type=agents` on `GET /api/v1/web/search`, identical response on the
 * `/v1/mobile/search` twin route the backend also exposes). Despite the endpoint's
 * "agents" naming, the backend matches any active `role: 'user'` account by name /
 * displayName / email — it's general user search, not limited to a dealer/agent role.
 */
export interface SearchUserResult {
  id: string;
  name: string;
  avatarUrl: string | null;
  isVerified: boolean;
}

export type SearchCity =
  | 'Dubai'
  | 'All Cities'
  | 'Abu Dhabi'
  | 'Sharjah'
  | 'Ras Al Khaimah'
  | 'Fujairah'
  | 'Ajman'
  | 'Al Ain'
  | 'Umm Al Quwain';
