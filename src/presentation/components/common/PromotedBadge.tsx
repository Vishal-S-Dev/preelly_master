import React from 'react';
import { Platform, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';

interface Props {
  /** Positioning only (e.g. `position: 'absolute', top, left`) — the pill's own visual
   * styling (color/shape/padding) is fixed, matching the `GradientPriceBadge` price pill. */
  style?: StyleProp<ViewStyle>;
}

/** Same blue → violet → magenta gradient as `GradientPriceBadge`, so a promoted listing's
 * badge reads as one consistent "premium" treatment with its own price pill. */
const GRADIENT_COLORS = ['#2B4BFF', '#6B2FFF', '#D927F5'] as const;
const GRADIENT_LOCATIONS = [0, 0.52, 1] as const;

/** Shown on a listing that currently occupies a paid, server-computed promoted slot —
 * shared between the search-results grid and the full-screen reel card so both surfaces
 * render the identical "Promoted" treatment. */
export const PromotedBadge: React.FC<Props> = ({ style }) => (
  <View style={[styles.pill, style]} pointerEvents="none">
    <LinearGradient
      colors={[...GRADIENT_COLORS]}
      locations={[...GRADIENT_LOCATIONS]}
      start={{ x: 0, y: 0.5 }}
      end={{ x: 1, y: 0.5 }}
      style={StyleSheet.absoluteFill}
    />
    <Icon name="bullhorn" size={10} color="#FFFFFF" />
    <Text style={styles.text}>Promoted</Text>
  </View>
);

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#6B2FFF',
        shadowOpacity: 0.32,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 2 },
      },
      android: { elevation: 4 },
    }),
  },
  text: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
});
