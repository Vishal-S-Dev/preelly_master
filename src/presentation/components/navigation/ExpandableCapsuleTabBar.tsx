import React, { useCallback } from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { CommonActions } from '@react-navigation/native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import { useAppTheme } from '../../hooks/useAppTheme';
import { useTabBarExpansion } from '../../context/TabBarExpansionContext';
import MenuOpenIcon from '../../../../assets/icons/menu_open.svg';

const CAPSULE_BG = '#FFFFFF';
/** Breathing room below the safe-area inset — kept small so the bar sits low, close to the
 * screen edge, clear of the product-info overlay (title/price/captions) sitting above it. */
const MIN_BOTTOM_MARGIN = 2;
/** Left inset for the bar — it anchors and expands from here rather than screen-center, so it
 * doesn't grow into centered on-video content (seller captions, price badge, etc). */
const SIDE_MARGIN = 10;
// Damping is set above critical (2*sqrt(stiffness*mass) ≈ 27 here) so the capsule resize settles
// directly into place instead of overshooting/bouncing past its target width.
const CAPSULE_TRANSITION = LinearTransition.springify().damping(30).stiffness(180).mass(1);

/**
 * Floating overlay replacement for the default `@react-navigation/bottom-tabs` bar: a collapsed
 * circular trigger (showing the active tab's icon) that expands into a labeled capsule row on
 * tap. Reuses the library's own tab-press contract — `navigation.emit('tabPress', ...)` then
 * `navigation.dispatch(CommonActions.navigate(route))` unless a route's own `listeners` call
 * `preventDefault()` — so every existing per-tab behavior (Bookmark/Create redirects, Profile's
 * saved-tab param, etc.) keeps working unmodified. See `AppNavigator`'s `MainTabs.Tab.Screen`
 * listeners for what those per-route intercepts do.
 */
export interface CapsuleMenuItem {
  key: string;
  label: string;
  focused: boolean;
  renderIcon: (props: { focused: boolean; color: string; size: number }) => React.ReactNode;
}

interface CapsuleMenuProps {
  items: CapsuleMenuItem[];
  expanded: boolean;
  setExpanded: (expanded: boolean) => void;
  bottomInset: number;
  onSelect: (key: string) => void;
}

/**
 * The floating nav capsule itself (collapsed circle ↔ labeled row). Presentational only, so it
 * can be drawn both by the tab navigator (below) and over full-screen stack screens that sit
 * outside the tabs (e.g. the profile reel feed — see StandaloneTabMenu).
 */
export const CapsuleMenu: React.FC<CapsuleMenuProps> = ({
  items,
  expanded,
  setExpanded,
  bottomInset,
  onSelect,
}) => {
  const theme = useAppTheme();

  const toggleExpanded = useCallback(() => {
    const next = !expanded;
    AccessibilityInfo.announceForAccessibility(
      next ? 'Navigation expanded' : 'Navigation collapsed',
    );
    setExpanded(next);
  }, [expanded, setExpanded]);

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.wrap,
        expanded ? styles.wrapExpanded : styles.wrapCollapsed,
        { paddingBottom: bottomInset + MIN_BOTTOM_MARGIN },
      ]}
    >
      <Animated.View layout={CAPSULE_TRANSITION} style={styles.shadowWrap}>
        <View style={styles.capsule}>
          {expanded ? (
            <Animated.View
              entering={FadeIn.duration(180)}
              exiting={FadeOut.duration(140)}
              style={styles.expandedRow}
              accessibilityRole="tablist"
            >
              {items.map(item => (
                <Pressable
                  key={item.key}
                  onPress={() => {
                    onSelect(item.key);
                    setExpanded(false);
                  }}
                  style={[styles.item, item.focused && { backgroundColor: theme.pillBg }]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: item.focused }}
                  accessibilityLabel={`${item.label} tab`}
                >
                  {item.renderIcon({
                    focused: item.focused,
                    color: item.focused ? theme.primary : theme.text,
                    size: 22,
                  })}
                  <Text
                    style={[styles.itemLabel, { color: item.focused ? theme.primary : theme.text }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              ))}
            </Animated.View>
          ) : (
            <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(140)}>
              <Pressable
                onPress={toggleExpanded}
                style={styles.collapsedTrigger}
                accessibilityRole="button"
                accessibilityLabel="Expand navigation"
                accessibilityHint="Opens the full navigation menu"
              >
                <MenuOpenIcon width={20} height={14} />
              </Pressable>
            </Animated.View>
          )}
        </View>
      </Animated.View>
    </View>
  );
};

/**
 * Floating overlay replacement for the default `@react-navigation/bottom-tabs` bar. Reuses the
 * library's own tab-press contract — `navigation.emit('tabPress', ...)` then
 * `navigation.dispatch(CommonActions.navigate(route))` unless a route's own `listeners` call
 * `preventDefault()` — so every existing per-tab behavior (Bookmark/Create redirects, etc.)
 * keeps working unmodified. See `AppNavigator`'s `MainTabs.Tab.Screen` listeners.
 */
export const ExpandableCapsuleTabBar: React.FC<BottomTabBarProps> = ({
  state,
  descriptors,
  navigation,
  insets,
}) => {
  const { expanded, setExpanded } = useTabBarExpansion();

  const items: CapsuleMenuItem[] = state.routes.map((route, index) => {
    const { options } = descriptors[route.key];
    const label =
      typeof options.tabBarLabel === 'string' ? options.tabBarLabel : (options.title ?? route.name);
    return {
      key: route.key,
      label,
      focused: index === state.index,
      renderIcon: props => options.tabBarIcon?.(props) ?? null,
    };
  });

  const onSelect = (key: string) => {
    const index = state.routes.findIndex(r => r.key === key);
    const route = state.routes[index];
    if (!route) {
      return;
    }
    const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (index !== state.index && !event.defaultPrevented) {
      navigation.dispatch({ ...CommonActions.navigate(route), target: state.key });
    }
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

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: SIDE_MARGIN,
    right: SIDE_MARGIN,
    bottom: 0,
  },
  // Collapsed: shrink to the circle's own size, hugging the left edge.
  wrapCollapsed: {
    alignItems: 'flex-start',
  },
  // Expanded: stretch to fill the full left-to-right width (equal margins both sides) — the
  // stretch cascades down through shadowWrap → capsule → expandedRow, none of which override
  // `alignItems` (default 'stretch'), so no extra prop is needed on those.
  wrapExpanded: {
    alignItems: 'stretch',
  },
  // Shadow/elevation lives on this outer, non-clipping wrapper — iOS shadows render outside a
  // view's bounds, so they'd be invisible on a sibling with `overflow: 'hidden'` (which `capsule`
  // needs, to clip the Pressable ripple/highlight to the rounded shape).
  shadowWrap: {
    borderRadius: 32,
    backgroundColor: CAPSULE_BG,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOpacity: 0.25,
        shadowRadius: 18,
        shadowOffset: { width: 0, height: 10 },
      },
      android: { elevation: 14 },
    }),
  },
  capsule: {
    backgroundColor: CAPSULE_BG,
    borderRadius: 32,
    overflow: 'hidden',
  },
  collapsedTrigger: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  expandedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    // Inset the first/last tab from the capsule's rounded ends, and keep a gap between
    // neighbours so the active pill never touches (or gets clipped by) the edge.
    paddingHorizontal: 14,
    paddingVertical: 6,
    gap: 6,
  },
  item: {
    // Equal share of the row: five tabs always fit, whatever the screen width or font scale.
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    paddingVertical: 6,
    borderRadius: 28,
    gap: 2,
  },
  itemLabel: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
});
