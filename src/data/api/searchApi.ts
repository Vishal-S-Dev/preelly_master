import { Platform } from 'react-native';
import { API_ENDPOINTS } from '../../constants/appConstants';
import { PopularSearchesData, SearchUserResult } from '../../types/search.types';
import { getDisplayAvatarUri } from '../../utils/mediaUrl';
import { httpClient } from './httpClient';

interface ApiEnvelope<T> {
  success?: boolean;
  message?: string;
  data?: T;
}

const searchHeaders = {
  'device-id': Platform.OS === 'ios' ? 'iphone' : 'android',
};

export const SearchApi = {
  async getPopularSearches(limit = 10): Promise<PopularSearchesData> {
    const { data } = await httpClient.get<ApiEnvelope<PopularSearchesData>>(
      API_ENDPOINTS.SEARCH_POPULAR,
      { params: { limit }, headers: searchHeaders },
    );
    const payload = data.data ?? { keywords: [], items: [], total: 0 };
    return {
      keywords: payload.keywords ?? [],
      items: payload.items ?? [],
      total: payload.total ?? payload.keywords?.length ?? 0,
    };
  },

  async getSuggestions(keyword: string, limit = 10): Promise<string[]> {
    const { data } = await httpClient.get<ApiEnvelope<{ suggestions?: string[] }>>(
      API_ENDPOINTS.SEARCH_SUGGESTIONS,
      {
        params: { keyword: keyword.trim(), limit },
        headers: searchHeaders,
      },
    );
    return data.data?.suggestions ?? [];
  },

  /**
   * People matching a search keyword — same `GET /api/v1/web/search?type=agents` call web's
   * SearchResultsPage makes to populate its "Agents" section above the product grid.
   * `recordHistory: false` mirrors web (this is a results-page side query, not the user's
   * primary recorded search).
   */
  async searchUsers(keyword: string, limit = 10): Promise<SearchUserResult[]> {
    const trimmed = keyword.trim();
    if (!trimmed) {
      return [];
    }
    const { data } = await httpClient.get<
      ApiEnvelope<{ results?: { agents?: Array<{ _id: string; name?: string; avatar?: string; isVerified?: boolean }> } }>
    >(API_ENDPOINTS.SEARCH, {
      params: { keyword: trimmed, type: 'agents', limit, recordHistory: false },
      headers: searchHeaders,
    });
    const agents = data.data?.results?.agents ?? [];
    return agents.map(agent => ({
      id: agent._id,
      name: agent.name?.trim() || 'User',
      avatarUrl: getDisplayAvatarUri(agent.avatar, agent.name),
      isVerified: Boolean(agent.isVerified),
    }));
  },
};
