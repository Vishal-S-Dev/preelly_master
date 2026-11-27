import { useQuery } from '@tanstack/react-query';
import { SearchApi } from '../../data/api/searchApi';

/**
 * People matching the current search keyword, for the "People" section on the search
 * results screen. No client-side debounce — like web's `SearchResultsPage`, this fires once
 * per *committed* keyword (this screen only mounts/updates when a search is submitted, not
 * on every keystroke), not while the user is still typing in the search box.
 */
export const useSearchUsers = (keyword?: string) => {
  const trimmed = keyword?.trim() ?? '';
  return useQuery({
    queryKey: ['search', 'users', trimmed],
    queryFn: () => SearchApi.searchUsers(trimmed, 10),
    enabled: trimmed.length > 0,
    staleTime: 30_000,
    retry: 1,
  });
};
