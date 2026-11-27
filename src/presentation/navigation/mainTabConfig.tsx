import React, { useCallback } from 'react';
import { Alert, Image } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useAppSelector } from '../hooks/useRedux';
import { useRequireAuth } from '../hooks/useRequireAuth';
import { getDisplayAvatarUri } from '../../utils/mediaUrl';
import { isPhoneVerifiedUser } from '../../utils/authJourneyUtils';
import { MainTabParamList } from './types';

export type MainTabName = keyof MainTabParamList;

export const MAIN_TABS: MainTabName[] = ['Home', 'Bookmark', 'Create', 'Chat', 'Profile'];

const TAB_ICONS: Record<MainTabName, string> = {
  Home: 'home-variant',
  Bookmark: 'bookmark-outline',
  Create: 'plus-circle-outline',
  Chat: 'message-text-outline',
  Profile: 'account-circle-outline',
};

interface IconProps {
  color: string;
  size: number;
  focused: boolean;
}

/** Tab icon, shared by the tab navigator and the standalone menu (Profile shows the avatar). */
export const renderMainTabIcon = (
  routeName: MainTabName,
  { color, size, focused }: IconProps,
  avatarUri: string | null,
  colors: { primary: string; subText: string },
) => {
  if (routeName === 'Profile' && avatarUri) {
    return (
      <Image
        key={avatarUri}
        source={{ uri: avatarUri }}
        style={{
          width: size + 4,
          height: size + 4,
          borderRadius: (size + 4) / 2,
          borderWidth: focused ? 2 : 1,
          borderColor: focused ? colors.primary : colors.subText,
        }}
      />
    );
  }
  const name = TAB_ICONS[routeName];
  return <Icon name={focused ? name.replace('-outline', '') : name} color={color} size={size} />;
};

export const useProfileAvatarUri = (): string | null => {
  const authUser = useAppSelector(state => state.auth.user);
  return authUser?.avatar ? getDisplayAvatarUri(authUser.avatar, authUser.name) : null;
};

/**
 * The per-tab gates (sign-in for Bookmark/Chat/Profile, sign-in + verified mobile for Create).
 * `allowTab(name)` returns false when the tap was handled here (prompt shown / redirected);
 * `openCreate(navigate)` runs the Create flow. Used by MainTabs' listeners and by
 * StandaloneTabMenu so both menus behave the same.
 */
export const useMainTabGuards = () => {
  const authUser = useAppSelector(state => state.auth.user);
  const { canAct, requireAuth, goToLogin } = useRequireAuth();

  const allowTab = useCallback(
    (name: MainTabName): boolean => {
      if (canAct || name === 'Home') {
        return true;
      }
      if (name === 'Bookmark') {
        requireAuth('Please sign in to view your bookmarks.');
      } else if (name === 'Chat') {
        requireAuth('Please sign in to view your messages.');
      } else if (name === 'Create') {
        requireAuth('Please sign in to post a listing.');
      } else {
        goToLogin();
      }
      return false;
    },
    [canAct, goToLogin, requireAuth],
  );

  const openCreate = useCallback(
    (navigateRoot: (screen: 'CreatePost' | 'SetNewMobile') => void) => {
      if (!allowTab('Create')) {
        return;
      }
      if (authUser && !isPhoneVerifiedUser(authUser)) {
        Alert.alert('Verify Mobile Number', 'Please verify your mobile number before posting an ad.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Verify Now', onPress: () => navigateRoot('SetNewMobile') },
        ]);
        return;
      }
      navigateRoot('CreatePost');
    },
    [allowTab, authUser],
  );

  return { allowTab, openCreate };
};
