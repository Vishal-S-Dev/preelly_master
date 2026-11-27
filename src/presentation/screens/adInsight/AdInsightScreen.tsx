import React, { useCallback } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { RootStackParamList } from '../../navigation/types';
import { useAdInsight } from '../../hooks/useAdInsight';
import { useStableSafeAreaInsets } from '../../hooks/useStableSafeAreaInsets';
import { resolveListingStatusBadge, LISTING_STATUS_TONE_STYLES } from '../../../utils/listingStatusBadge';
import { AD_INSIGHT_TREND_WINDOWS, AdInsightTrendWindow } from '../../../types/adInsight.types';
import { ViewsDonutChart, DONUT_LEGEND_COLORS } from './ViewsDonutChart';
import { AdTimelineChart } from './AdTimelineChart';
import { AD_INSIGHT_COLORS, adInsightStyles as s } from './adInsightStyles';
import { formatResolvedListingPrice } from '../../../utils/listingPrice';

type Props = NativeStackScreenProps<RootStackParamList, 'AdInsight'>;

const formatPrice = (value: number, currency: string): string =>
  formatResolvedListingPrice(value, currency);

const StatIcon: React.FC<{ icon: string; count: number }> = ({ icon, count }) => (
  <View style={s.statItem}>
    <Icon name={icon} size={24} color={AD_INSIGHT_COLORS.primary} />
    <Text style={s.statCount} allowFontScaling={false}>
      {count.toLocaleString()}
    </Text>
  </View>
);

export const AdInsightScreen: React.FC<Props> = ({ navigation, route }) => {
  const { productId, product } = route.params;
  const insets = useStableSafeAreaInsets();
  const { data, loading, error, window, setWindow, reload } = useAdInsight(productId, product);

  const onBack = useCallback(() => navigation.goBack(), [navigation]);

  const statusBadge = data
    ? resolveListingStatusBadge({ isSold: data.isSold, status: data.isSold ? 'sold' : 'active' })
    : null;

  return (
    <View style={s.screen}>
      <View style={[s.header, { paddingTop: insets.top }]}>
        <Pressable onPress={onBack} style={s.headerBtn} hitSlop={8}>
          <Icon name="chevron-left" size={28} color={AD_INSIGHT_COLORS.text} />
        </Pressable>
        <Text style={s.headerTitle}>Ad Insight</Text>
        <View style={s.headerBtn} />
      </View>

      {loading && !data ? (
        <View style={s.center}>
          <ActivityIndicator color={AD_INSIGHT_COLORS.primary} />
        </View>
      ) : error && !data ? (
        <View style={s.center}>
          <Text style={s.errorText}>{error}</Text>
          <Pressable onPress={reload}>
            <Text style={{ color: AD_INSIGHT_COLORS.primary, fontWeight: '600' }}>Retry</Text>
          </Pressable>
        </View>
      ) : data ? (
        <ScrollView contentContainerStyle={s.scrollContent} showsVerticalScrollIndicator={false}>
          <View style={s.previewCard}>
            {data.imageUrl ? (
              <Image source={{ uri: data.imageUrl }} style={s.previewImage} resizeMode="cover" />
            ) : null}
            <View style={s.previewOverlay}>
              <Text style={s.previewHeadline} numberOfLines={3}>
                {data.title}
              </Text>
            </View>
            {statusBadge ? (
              <View
                style={[
                  s.statusPill,
                  { backgroundColor: LISTING_STATUS_TONE_STYLES[statusBadge.tone].backgroundColor },
                ]}>
                <Text style={s.statusPillText}>{statusBadge.label}</Text>
              </View>
            ) : null}
            <Text style={s.previewPrice} numberOfLines={1}>
              {formatPrice(data.price, data.currency)}
            </Text>
          </View>

          <Text style={s.adTitle} numberOfLines={2}>
            {data.title}
          </Text>
          <Text style={s.adMeta}>
            {data.postedLabel} · Live {data.liveDaysLabel}
          </Text>

          <View style={s.statRow}>
            <StatIcon icon="heart-outline" count={data.likes} />
            <StatIcon icon="message-outline" count={data.comments} />
            <StatIcon icon="send-outline" count={data.shares} />
            <StatIcon icon="bookmark-outline" count={data.saves} />
          </View>

          <View style={s.metricRow}>
            <View style={s.metricLabelRow}>
              <Icon name="account-outline" size={18} color={AD_INSIGHT_COLORS.muted} />
              <Text style={s.metricLabel}>Watch time</Text>
            </View>
            <Text style={s.metricValue}>{data.watchTimeLabel}</Text>
          </View>
          <View style={s.metricRow}>
            <View style={s.metricLabelRow}>
              <Icon name="account-outline" size={18} color={AD_INSIGHT_COLORS.muted} />
              <Text style={s.metricLabel}>Interactions</Text>
            </View>
            <Text style={s.metricValue}>{data.interactions.toLocaleString()}</Text>
          </View>

          <Text style={s.sectionTitle}>Views</Text>
          <View style={s.donutRow}>
            <ViewsDonutChart
              followerViews={data.followerViews}
              nonFollowerViews={data.nonFollowerViews}
            />
            <View style={s.legendRow}>
              <View style={s.legendItem}>
                <View style={[s.legendDot, { backgroundColor: DONUT_LEGEND_COLORS.followers }]} />
                <View>
                  <Text style={s.legendLabel}>Followers</Text>
                  <View style={s.legendValueRow}>
                    <Text style={s.legendValue}>{data.followerViews.toLocaleString()}</Text>
                    <Text style={s.legendPercent}>
                      {data.totalViews > 0
                        ? Math.round((data.followerViews / data.totalViews) * 100)
                        : 0}
                      %
                    </Text>
                  </View>
                </View>
              </View>
              <View style={s.legendItem}>
                <View
                  style={[s.legendDot, { backgroundColor: DONUT_LEGEND_COLORS.nonFollowers }]}
                />
                <View>
                  <Text style={s.legendLabel}>Non-Followers</Text>
                  <View style={s.legendValueRow}>
                    <Text style={s.legendValue}>{data.nonFollowerViews.toLocaleString()}</Text>
                    <Text style={s.legendPercent}>
                      {data.totalViews > 0
                        ? Math.round((data.nonFollowerViews / data.totalViews) * 100)
                        : 0}
                      %
                    </Text>
                  </View>
                </View>
              </View>
            </View>
          </View>

          <Text style={s.sectionTitle}>Audience</Text>
          <View style={s.audienceBlock}>
            <View style={s.audienceLabelRow}>
              <Text style={s.audienceLabel}>Male</Text>
              <Text style={s.audiencePercent}>{data.audienceMalePercent}%</Text>
            </View>
            <View style={s.audienceTrack}>
              <View
                style={[
                  s.audienceFill,
                  { width: `${data.audienceMalePercent}%`, backgroundColor: AD_INSIGHT_COLORS.primary },
                ]}
              />
            </View>
          </View>
          <View style={s.audienceBlock}>
            <View style={s.audienceLabelRow}>
              <Text style={s.audienceLabel}>Female</Text>
              <Text style={s.audiencePercent}>{data.audienceFemalePercent}%</Text>
            </View>
            <View style={s.audienceTrack}>
              <View
                style={[
                  s.audienceFill,
                  {
                    width: `${data.audienceFemalePercent}%`,
                    backgroundColor: DONUT_LEGEND_COLORS.nonFollowers,
                  },
                ]}
              />
            </View>
          </View>

          <Text style={s.sectionTitle}>Ad Timeline</Text>
          <View style={s.timelineCard}>
            <AdTimelineChart points={data.trend} />
            <View style={s.windowRow}>
              {AD_INSIGHT_TREND_WINDOWS.map((option: AdInsightTrendWindow) => (
                <Pressable
                  key={option}
                  onPress={() => setWindow(option)}
                  style={[s.windowChip, option === window ? s.windowChipActive : null]}>
                  <Text style={[s.windowChipText, option === window ? s.windowChipTextActive : null]}>
                    {option}d
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        </ScrollView>
      ) : null}
    </View>
  );
};
