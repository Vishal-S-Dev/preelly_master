import React, { useMemo, useState } from 'react';
import { GestureResponderEvent, LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { fontText } from '../../../utils/fonts';
import { AdInsightTrendPoint } from '../../../types/adInsight.types';

interface Props {
  points: AdInsightTrendPoint[];
  height?: number;
}

const LINE_COLOR = '#7C3AED';
const CHART_PADDING = 16;

const formatTooltipDate = (isoDate: string): string => {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return isoDate;
  }
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' });
};

/** Hand-rolled `react-native-svg` area chart (no charting library in this app) — mirrors
 * how the web dashboard draws its own trend chart as inline SVG rather than via a library.
 * Tap/drag anywhere over the chart to scrub a tooltip across the daily view series. */
export const AdTimelineChart: React.FC<Props> = ({ points, height = 180 }) => {
  const [width, setWidth] = useState(0);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const onLayout = (event: LayoutChangeEvent) => {
    setWidth(event.nativeEvent.layout.width);
  };

  const maxValue = useMemo(
    () => Math.max(1, ...points.map(point => point.views)),
    [points],
  );

  const plotWidth = Math.max(width - CHART_PADDING * 2, 1);
  const plotHeight = height - CHART_PADDING * 2;

  const coords = useMemo(
    () =>
      points.map((point, index) => {
        const x =
          CHART_PADDING +
          (points.length > 1 ? (index / (points.length - 1)) * plotWidth : plotWidth / 2);
        const y = CHART_PADDING + plotHeight - (point.views / maxValue) * plotHeight;
        return { x, y, point };
      }),
    [maxValue, plotHeight, plotWidth, points],
  );

  const linePath = useMemo(
    () =>
      coords.reduce(
        (acc, coord, index) => `${acc}${index === 0 ? 'M' : 'L'}${coord.x},${coord.y} `,
        '',
      ),
    [coords],
  );

  const areaPath = useMemo(() => {
    if (coords.length === 0) {
      return '';
    }
    const first = coords[0];
    const last = coords[coords.length - 1];
    return `${linePath}L${last.x},${CHART_PADDING + plotHeight} L${first.x},${
      CHART_PADDING + plotHeight
    } Z`;
  }, [coords, linePath, plotHeight]);

  const updateActiveFromTouch = (event: GestureResponderEvent) => {
    if (coords.length === 0) {
      return;
    }
    const touchX = event.nativeEvent.locationX;
    let nearestIndex = 0;
    let nearestDistance = Infinity;
    coords.forEach((coord, index) => {
      const distance = Math.abs(coord.x - touchX);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestIndex = index;
      }
    });
    setActiveIndex(nearestIndex);
  };

  const active = activeIndex !== null ? coords[activeIndex] : null;
  const tooltipLeft = active
    ? Math.min(Math.max(active.x - 46, 0), Math.max(width - 92, 0))
    : 0;

  return (
    <View
      style={[styles.wrapper, { height }]}
      onLayout={onLayout}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={updateActiveFromTouch}
      onResponderMove={updateActiveFromTouch}
      onResponderRelease={() => setActiveIndex(null)}>
      {width > 0 ? (
        <Svg width={width} height={height}>
          <Defs>
            <LinearGradient id="adInsightTimelineFill" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={LINE_COLOR} stopOpacity={0.35} />
              <Stop offset="1" stopColor={LINE_COLOR} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Path d={areaPath} fill="url(#adInsightTimelineFill)" />
          <Path d={linePath} stroke={LINE_COLOR} strokeWidth={2.5} fill="none" />
          {active ? (
            <>
              <Path
                d={`M${active.x},${CHART_PADDING} L${active.x},${CHART_PADDING + plotHeight}`}
                stroke="#C4B5FD"
                strokeWidth={1}
                strokeDasharray="3 4"
              />
              <Circle cx={active.x} cy={active.y} r={5} fill="#FFFFFF" stroke={LINE_COLOR} strokeWidth={2.5} />
            </>
          ) : null}
        </Svg>
      ) : null}
      {active ? (
        <View style={[styles.tooltip, { left: tooltipLeft }]} pointerEvents="none">
          <Text style={styles.tooltipText} allowFontScaling={false}>
            {formatTooltipDate(active.point.date)} | {active.point.views}
          </Text>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: { width: '100%' },
  tooltip: {
    position: 'absolute',
    top: 4,
    backgroundColor: '#1F2937',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
    minWidth: 92,
    alignItems: 'center',
  },
  tooltipText: {
    ...fontText.medium13,
    fontSize: 11,
    color: '#FFFFFF',
  },
});
