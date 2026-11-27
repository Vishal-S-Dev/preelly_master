import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { fontText } from '../../../utils/fonts';

interface Props {
  followerViews: number;
  nonFollowerViews: number;
  size?: number;
  strokeWidth?: number;
}

const FOLLOWER_COLOR = '#2323FF';
const NON_FOLLOWER_COLOR = '#E23BE0';
const TRACK_COLOR = '#EEF0FF';

/** Two-segment donut (followers vs. non-followers) with the total centered inside — an
 * SVG ring built from two rotated, dashed `Circle`s rather than a chart library, matching
 * how the rest of this app draws its one-off charts with `react-native-svg` directly. */
export const ViewsDonutChart: React.FC<Props> = ({
  followerViews,
  nonFollowerViews,
  size = 220,
  strokeWidth = 22,
}) => {
  const total = followerViews + nonFollowerViews;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const followerRatio = total > 0 ? followerViews / total : 0;
  const followerLength = circumference * followerRatio;
  const center = size / 2;

  return (
    <View style={[styles.wrapper, { width: size, height: size }]}>
      <Svg width={size} height={size}>
        <Circle
          cx={center}
          cy={center}
          r={radius}
          stroke={TRACK_COLOR}
          strokeWidth={strokeWidth}
          fill="none"
        />
        {total > 0 ? (
          <>
            <Circle
              cx={center}
              cy={center}
              r={radius}
              stroke={NON_FOLLOWER_COLOR}
              strokeWidth={strokeWidth}
              strokeDasharray={`${circumference} ${circumference}`}
              strokeLinecap="butt"
              fill="none"
              rotation={-90}
              origin={`${center}, ${center}`}
            />
            <Circle
              cx={center}
              cy={center}
              r={radius}
              stroke={FOLLOWER_COLOR}
              strokeWidth={strokeWidth}
              strokeDasharray={`${followerLength} ${circumference}`}
              strokeLinecap="butt"
              fill="none"
              rotation={-90}
              origin={`${center}, ${center}`}
            />
          </>
        ) : null}
      </Svg>
      <View style={styles.centerLabel} pointerEvents="none">
        <Text style={styles.centerCaption}>Total</Text>
        <Text style={styles.centerValue} allowFontScaling={false}>
          {total.toLocaleString()}
        </Text>
      </View>
    </View>
  );
};

export const DONUT_LEGEND_COLORS = {
  followers: FOLLOWER_COLOR,
  nonFollowers: NON_FOLLOWER_COLOR,
};

const styles = StyleSheet.create({
  wrapper: { alignItems: 'center', justifyContent: 'center' },
  centerLabel: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerCaption: {
    ...fontText.regular12,
    fontSize: 13,
    color: '#111827',
  },
  centerValue: {
    ...fontText.bold13,
    fontSize: 28,
    color: '#111827',
    marginTop: 2,
  },
});
