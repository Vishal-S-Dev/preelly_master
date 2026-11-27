import { httpClient } from './httpClient';
import { FeedDataResponseDto, FeedReelDto } from '../dto/FeedDTO';

export type FeedType = 'trending' | 'following';

export const FeedApi = {
  async getFeed(
    page: number,
    limit: number,
    feedType: FeedType = 'trending',
  ): Promise<FeedDataResponseDto> {
    try {
      const endpoint =
        feedType === 'following'
          ? '/api/feed/following'
          : '/api/feed/trending';
      const { data } = await httpClient.get<{
        feedType?: FeedType;
        posts?: FeedReelDto[];
        pageInfo?: { hasMore?: boolean };
      }>(endpoint, {
        params: { page, limit },
      });
      return {
        reels: data.posts ?? [],
        reelsMeta: {
          page,
          limit,
          hasMore: Boolean(data.pageInfo?.hasMore),
        },
      };
    } catch {
      await new Promise(resolve => setTimeout(resolve, 350));
    }
  },
};
