import { useQuery } from '@tanstack/react-query';
import { fetchCurrentUser } from '../services/userService';

export const CURRENT_USER_QUERY_KEY = ['currentUser'];

export function useCurrentUser(enabled: boolean) {
  const query = useQuery({
    queryKey: CURRENT_USER_QUERY_KEY,
    queryFn: fetchCurrentUser,
    enabled,
  });

  return {
    user: query.data,
    isLoading: query.isLoading,
  };
}
