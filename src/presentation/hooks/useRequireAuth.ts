import { useCallback } from 'react';
import { Alert } from 'react-native';
import { logoutSuccess } from '../redux/slices/authSlice';
import { useAppDispatch, useAppSelector } from './useRedux';

/**
 * Gates member-only actions (like, comment, share, save, visiting another profile, bookmarking,
 * posting, chatting) behind a single, consistent "Sign in required" prompt for guests and
 * signed-out users.
 *
 * Guests are `isAuthenticated: true` (they're let past the auth stack to browse) with
 * `isGuest: true`, so `AppNavigator` keeps `MainTabs` mounted and there's no `Login` screen to
 * navigate to directly. Tapping "Sign In" here instead ends the guest session
 * (`logoutSuccess` — the same reset `logoutUser` performs), which flips `isAuthenticated` back
 * to false and lets `AppNavigator` swap to the auth stack at `Login` on its own.
 */
export const useRequireAuth = () => {
  const dispatch = useAppDispatch();
  const isAuthenticated = useAppSelector(state => state.auth.isAuthenticated);
  const isGuest = useAppSelector(state => state.auth.isGuest);
  const canAct = isAuthenticated && !isGuest;

  const goToLogin = useCallback(() => {
    dispatch(logoutSuccess());
  }, [dispatch]);

  /**
   * Returns `true` and runs `onAuthenticated` immediately if the user can act; otherwise shows
   * the sign-in prompt and returns `false`.
   */
  const requireAuth = useCallback(
    (message = 'Please sign in to continue.', onAuthenticated?: () => void): boolean => {
      if (canAct) {
        onAuthenticated?.();
        return true;
      }
      Alert.alert('Sign in required', message, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Sign In', onPress: goToLogin },
      ]);
      return false;
    },
    [canAct, goToLogin],
  );

  return { canAct, requireAuth, goToLogin };
};
