export interface AdInsightProductDTO {
  id?: string;
  title?: string;
  image?: string | null;
  price?: number;
  status?: string;
  isSold?: boolean;
  isArchived?: boolean;
  location?: string;
  category?: { id?: string; name?: string } | null;
}

export interface AdInsightTotalsDTO {
  totalViews?: number;
  uniqueViews?: number;
  likes?: number;
  shares?: number;
  saves?: number;
  chats?: number;
  comments?: number;
  offers?: number;
  transactions?: number;
  paidTransactions?: number;
  revenue?: number;
}

export interface AdInsightDurationDTO {
  listedAt?: string | null;
  endedAt?: string | null;
  days?: number;
  isLive?: boolean;
}

export interface AdInsightTrendPointDTO {
  date: string;
  views?: number;
  likes?: number;
  chats?: number;
}

export interface AdInsightTrendDTO {
  days?: number;
  from?: string;
  to?: string;
  points?: AdInsightTrendPointDTO[];
  totals?: { views?: number; likes?: number; chats?: number };
}

/** Backend: GET /api/products/:id/insights (mirrors web's productService.getProductInsights). */
export interface AdInsightResponseDTO {
  product?: AdInsightProductDTO;
  totals?: AdInsightTotalsDTO;
  duration?: AdInsightDurationDTO;
  trend?: AdInsightTrendDTO;
}

export const AD_INSIGHT_TREND_WINDOWS = [7, 30, 90] as const;
export type AdInsightTrendWindow = (typeof AD_INSIGHT_TREND_WINDOWS)[number];

/**
 * Nothing in `preelly_web_and_api` (API or web front-end) tracks watch time, a
 * followers-vs-non-followers view split, or a gender/audience breakdown — confirmed by
 * grepping both for "watchTime"/"gender"/audience analytics with zero hits. Until that
 * backend work exists, these are fixed placeholder values so the screen can match the
 * reference design; swap them for real fields once the API reports them.
 */
export const AD_INSIGHT_PLACEHOLDERS = {
  watchTimeSeconds: 3922, // renders as "1h 5m 22s"
  followerViewShare: 0.6,
  nonFollowerViewShare: 0.4,
  audienceMalePercent: 60,
  audienceFemalePercent: 40,
} as const;

export interface AdInsightTrendPoint {
  date: string;
  views: number;
}

export interface AdInsightViewModel {
  productId: string;
  title: string;
  imageUrl: string | null;
  price: number;
  currency: string;
  isSold: boolean;
  postedLabel: string;
  liveDaysLabel: string;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  /** likes + comments + shares + saves — real, derived from `totals` (not a placeholder). */
  interactions: number;
  /** Static placeholder — see `AD_INSIGHT_PLACEHOLDERS`. */
  watchTimeLabel: string;
  totalViews: number;
  /** Static placeholder split of the real `totalViews` — see `AD_INSIGHT_PLACEHOLDERS`. */
  followerViews: number;
  nonFollowerViews: number;
  /** Static placeholders — see `AD_INSIGHT_PLACEHOLDERS`. */
  audienceMalePercent: number;
  audienceFemalePercent: number;
  trend: AdInsightTrendPoint[];
}
