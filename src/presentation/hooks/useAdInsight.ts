import { useCallback, useEffect, useMemo, useState } from 'react';
import { ProductApi } from '../../data/api/ProductApi';
import {
  AD_INSIGHT_PLACEHOLDERS,
  AdInsightResponseDTO,
  AdInsightTrendWindow,
  AdInsightViewModel,
} from '../../types/adInsight.types';
import { Product } from '../../domain/models/Product';
import { resolveListingPriceAmount } from '../../utils/listingPrice';

const formatWatchTime = (totalSeconds: number): string => {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.floor(totalSeconds % 60);
  const parts: string[] = [];
  if (hours > 0) {
    parts.push(`${hours}h`);
  }
  parts.push(`${minutes}m`);
  parts.push(`${seconds}s`);
  return parts.join(' ');
};

const formatPostedLabel = (isoDate?: string | null): string => {
  if (!isoDate) {
    return 'Recently';
  }
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return 'Recently';
  }
  return date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
};

const mapToViewModel = (
  productId: string,
  fallbackProduct: Product | undefined,
  dto: AdInsightResponseDTO,
): AdInsightViewModel => {
  const totals = dto.totals ?? {};
  const likes = totals.likes ?? fallbackProduct?.likesCount ?? 0;
  const comments = totals.comments ?? fallbackProduct?.commentCount ?? 0;
  const shares = totals.shares ?? 0;
  const saves = totals.saves ?? 0;
  const totalViews = totals.totalViews ?? fallbackProduct?.views ?? 0;
  const days = dto.duration?.days;

  return {
    productId,
    title: dto.product?.title ?? fallbackProduct?.title ?? 'Untitled ad',
    imageUrl: dto.product?.image
      ? ProductApi.withBase(dto.product.image)
      : fallbackProduct?.imageUrl || fallbackProduct?.images?.[0] || null,
    price:
      resolveListingPriceAmount({ price: dto.product?.price }) ??
      resolveListingPriceAmount({ productPrice: fallbackProduct?.productPrice }) ??
      0,
    currency: fallbackProduct?.currency ?? 'AED',
    isSold: Boolean(dto.product?.isSold ?? fallbackProduct?.isSold),
    postedLabel: formatPostedLabel(dto.duration?.listedAt ?? fallbackProduct?.createdAt),
    liveDaysLabel:
      typeof days === 'number' ? `${days} ${days === 1 ? 'day' : 'days'}` : 'Just posted',
    likes,
    comments,
    shares,
    saves,
    // Real, derived from the same totals the like/comment/share/save counts above come from.
    interactions: likes + comments + shares + saves,
    watchTimeLabel: formatWatchTime(AD_INSIGHT_PLACEHOLDERS.watchTimeSeconds),
    totalViews,
    followerViews: Math.round(totalViews * AD_INSIGHT_PLACEHOLDERS.followerViewShare),
    nonFollowerViews: Math.round(totalViews * AD_INSIGHT_PLACEHOLDERS.nonFollowerViewShare),
    audienceMalePercent: AD_INSIGHT_PLACEHOLDERS.audienceMalePercent,
    audienceFemalePercent: AD_INSIGHT_PLACEHOLDERS.audienceFemalePercent,
    trend: (dto.trend?.points ?? []).map(point => ({
      date: point.date,
      views: point.views ?? 0,
    })),
  };
};

const getErrorMessage = (error: unknown, fallback: string): string => {
  if (error && typeof error === 'object' && 'response' in error) {
    const response = (error as { response?: { data?: { message?: string } } }).response;
    if (typeof response?.data?.message === 'string' && response.data.message.trim()) {
      return response.data.message.trim();
    }
  }
  return fallback;
};

export const useAdInsight = (productId: string, seedProduct?: Product) => {
  const [window, setWindow] = useState<AdInsightTrendWindow>(30);
  const [data, setData] = useState<AdInsightViewModel | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const dto = await ProductApi.getProductInsights(productId, { days: window });
      setData(mapToViewModel(productId, seedProduct, dto));
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load ad insight'));
    } finally {
      setLoading(false);
    }
    // `seedProduct` only fills gaps the first time data loads; refetching on its identity
    // would refire this on every parent re-render since it's a fresh object each time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId, window]);

  useEffect(() => {
    load();
  }, [load]);

  return useMemo(
    () => ({ data, loading, error, window, setWindow, reload: load }),
    [data, error, load, loading, window],
  );
};
