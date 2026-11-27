import React, { useMemo } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../hooks/useAppTheme';
import { useTabBarExpansion } from '../../context/TabBarExpansionContext';
import {
  MAIN_TABS,
  MainTabName,
  renderMainTabIcon,
  useMainTabGuards,
  useProfileAvatarUri,
} from '../../navigation/mainTabConfig';
import type { RootStackParamList } from '../../navigation/types';
import { CapsuleMenu, CapsuleMenuItem } from './ExpandableCapsuleTabBar';

interface Props {
  /** Tab to show as active (e.g. 'Profile' for reels opened from a profile). */
  activeTab?: MainTabName;
}

/**
 * The bottom nav capsule for full-screen stack screens that sit outside MainTabs (where the
 * tab navigator's own bar isn't drawn). Tapping an item jumps to that main tab, with the same
 * sign-in / verified-mobile gates as the real tab bar. Needs a TabBarExpansionProvider above it
 * so the screen's feed can collapse it on scroll.
 */
export const StandaloneTabMenu: React.FC<Props> = ({ activeTab }) => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const insets = useSafeAreaInsets();
  const theme = useAppTheme();
  const avatarUri = useProfileAvatarUri();
  const { expanded, setExpanded } = useTabBarExpansion();
  const { allowTab, openCreate } = useMainTabGuards();

  const items: CapsuleMenuItem[] = useMemo(
    () =>
      MAIN_TABS.map(name => ({
        key: name,
        label: name,
        focused: name === activeTab,
        renderIcon: props => renderMainTabIcon(name, props, avatarUri, theme),
      })),
    [activeTab, avatarUri, theme],
  );

  const onSelect = (key: string) => {
    const name = key as MainTabName;
    if (name === 'Create') {
      openCreate(screen => navigation.navigate(screen as never));
      return;
    }
    if (!allowTab(name)) {
      return;
    }
    navigation.navigate('MainTabs', { screen: name } as never);
  };

  return (
    <CapsuleMenu
      items={items}
      expanded={expanded}
      setExpanded={setExpanded}
      bottomInset={insets.bottom}
      onSelect={onSelect}
    />
  );
};
