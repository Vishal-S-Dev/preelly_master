import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { WarehouseApi } from '../../../data/api/WarehouseApi';
import { WarehouseBooking, WarehouseTracking } from '../../../types/warehouse.types';
import { appFont } from '../../../utils/fonts';
import { resolveMediaUrl } from '../../../utils/mediaUrl';
import {
  BOOKING_LABELS,
  TRANSPORT_LABELS,
  UNPAID_BOOKING_STATUSES,
  formatDateTime,
  formatDay,
  money,
  warehouseErrorMessage,
  weeksLabel,
} from '../../../utils/warehouseUtils';
import { useStableSafeAreaInsets } from '../../hooks/useStableSafeAreaInsets';
import { RootStackParamList } from '../../navigation/types';
import { PrimaryButton, SecondaryButton, WH, WarehouseHeader, s } from './WarehouseUi';

type Props = NativeStackScreenProps<RootStackParamList, 'WarehouseBooking'>;

const POLL_MS = 30 * 1000;
const LIVE = ['BOOKING_PENDING', 'SEARCHING_DRIVER', 'DRIVER_ASSIGNED', 'PICKED_UP', 'NOT_BOOKED'];

type Hero = { tone: 'ok' | 'warn' | 'muted'; title: string; body: string };

const heroFor = (b: WarehouseBooking): Hero => {
  if (b.paymentStatus === 'REFUND_REQUIRED') {
    return {
      tone: 'warn',
      title: 'We couldn’t complete your booking',
      body: 'Our team will contact you about a refund. You don’t need to pay again.',
    };
  }
  if (b.bookingStatus === 'CANCELLED') {
    return { tone: 'muted', title: 'Booking cancelled', body: b.cancelReason ? `Reason: ${b.cancelReason}` : '' };
  }
  if (b.bookingStatus === 'STORAGE_COMPLETED') {
    return { tone: 'ok', title: 'Storage completed', body: 'Thanks for storing with Preelly.' };
  }
  if (b.bookingStatus === 'STORAGE_ACTIVE') {
    return {
      tone: 'ok',
      title: 'Your item is in storage',
      body: `Stored safely until ${formatDay(b.storage?.endDate)}.`,
    };
  }
  if (b.bookingStatus === 'RECEIVED_AT_WAREHOUSE' || b.transportStatus === 'DELIVERED') {
    return {
      tone: 'ok',
      title: 'Your item reached the warehouse',
      body: `It’s at ${b.storage?.warehouse?.name || 'our warehouse'}. We’ll let you know when storage starts.`,
    };
  }
  if (b.transportStatus === 'FAILED' || b.transportStatus === 'CANCELLED') {
    return {
      tone: 'warn',
      title: 'Pickup delayed',
      body: 'We couldn’t book a driver yet. We’re trying again and will contact you if needed — you won’t be charged again.',
    };
  }
  if (b.transportStatus === 'PICKED_UP') {
    return { tone: 'ok', title: 'Item picked up', body: 'Your item is on its way to the warehouse.' };
  }
  if (b.transportStatus === 'DRIVER_ASSIGNED') {
    return {
      tone: 'ok',
      title: 'Pickup booked',
      body: 'A driver is on the way. We will message you when your item reaches the warehouse.',
    };
  }
  return {
    tone: 'ok',
    title: 'Pickup booked',
    body: 'We’re finding a driver for your pickup. We will message you when your item reaches the warehouse.',
  };
};

const Row: React.FC<{ label: string; value?: string | null; last?: boolean }> = ({ label, value, last }) => (
  <View style={[st.row, !last && st.rowDivider]}>
    <Text style={st.rowLabel}>{label}</Text>
    <Text style={st.rowValue}>{value || '—'}</Text>
  </View>
);

/**
 * "Pickup booked" + tracking for a Move to Warehouse booking (web
 * WarehouseBookingDetailPage). The driver card appears once Lalamove assigns
 * one; refreshes every 30 s while the pickup is in progress.
 */
export const WarehouseBookingScreen: React.FC<Props> = ({ navigation, route }) => {
  const { bookingId } = route.params;
  const insets = useStableSafeAreaInsets();
  const [data, setData] = useState<WarehouseTracking | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await WarehouseApi.tracking(bookingId));
      setError('');
    } catch (e) {
      setError(warehouseErrorMessage(e, 'Could not load this booking'));
    }
  }, [bookingId]);

  useEffect(() => {
    void load();
  }, [load]);

  const b = data?.booking;
  const delivery = data?.delivery;
  const live = Boolean(b && b.paymentStatus === 'SUCCESS' && LIVE.includes(b.transportStatus ?? ''));
  useEffect(() => {
    if (!live) {
      return undefined;
    }
    const t = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(t);
  }, [live, load]);

  // An unpaid booking belongs in the booking flow, not on the confirmation page.
  useEffect(() => {
    if (b && UNPAID_BOOKING_STATUSES.includes(b.bookingStatus ?? '')) {
      navigation.replace('MoveToWarehouse', { bookingId: b._id, step: 'review' });
    }
  }, [b, navigation]);

  const goHome = useCallback(() => {
    navigation.reset({ index: 0, routes: [{ name: 'MainTabs' }] });
  }, [navigation]);

  const openUrl = (url: string) => Linking.openURL(url).catch(() => Alert.alert('Unable to open', url));

  if (error && !b) {
    return (
      <View style={s.screen}>
        <WarehouseHeader title="Storage booking" onBack={() => navigation.goBack()} />
        <View style={s.center}>
          <Text style={st.errorText}>{error}</Text>
          <PrimaryButton label="Try again" onPress={load} style={{ alignSelf: 'stretch' }} />
        </View>
      </View>
    );
  }
  if (!b) {
    return (
      <View style={[s.screen, s.center]}>
        <ActivityIndicator size="large" color={WH.primary} />
      </View>
    );
  }

  const hero = heroFor(b);
  const driver = delivery?.driver;
  const paidActive = b.paymentStatus === 'SUCCESS' && b.bookingStatus !== 'CANCELLED';
  const cats = [b.category?.names?.root, b.category?.names?.sub].filter(Boolean).join(' › ');
  const history = (b.statusHistory ?? [])
    .filter(h => h.type !== 'NOTE' && h.to)
    .slice(-8)
    .reverse();

  return (
    <View style={s.screen}>
      <ScrollView
        contentContainerStyle={[st.content, { paddingTop: insets.top + 40, paddingBottom: 170 }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            tintColor={WH.primary}
          />
        }
      >
        <View style={st.hero}>
          <View
            style={[
              st.heroIcon,
              hero.tone === 'warn' && { backgroundColor: WH.warnSoft },
              hero.tone === 'muted' && { backgroundColor: WH.inputBg },
            ]}
          >
            <Icon
              name={hero.tone === 'warn' ? 'alert-outline' : 'check-bold'}
              size={hero.tone === 'warn' ? 44 : 52}
              color={hero.tone === 'warn' ? WH.warn : hero.tone === 'muted' ? WH.muted : '#FFFFFF'}
            />
          </View>
          <Text style={st.title}>{hero.title}</Text>
          {hero.body ? <Text style={st.body}>{hero.body}</Text> : null}
        </View>

        <View style={st.card}>
          <Row label="Booking ID" value={b.bookingRef} />
          <Row
            label="Item"
            value={`${b.item?.name ?? ''}${(b.item?.quantity ?? 1) > 1 ? ` × ${b.item?.quantity}` : ''}${
              b.category?.names?.root ? ` · ${b.category.names.root}` : ''
            }`}
          />
          <Row label="Storage" value={weeksLabel(b.storage?.weeks)} />
          <Row
            label="Paid"
            value={money(b.payment?.amount ?? b.quote?.total, b.payment?.currency || b.quote?.currency || 'AED')}
            last
          />
        </View>

        {paidActive ? (
          <View style={[st.card, st.driver]}>
            <View style={st.avatar}>
              {driver?.photo ? (
                <Image source={{ uri: resolveMediaUrl(driver.photo) || driver.photo }} style={StyleSheet.absoluteFill} />
              ) : (
                <Icon name={driver ? 'account' : 'truck-outline'} size={26} color={WH.muted} />
              )}
            </View>
            <View style={s.flex}>
              {driver ? (
                <>
                  <Text style={st.driverName} numberOfLines={1}>
                    {driver.name || 'Your driver'}
                  </Text>
                  <Text style={st.driverMeta}>
                    {[driver.plateNumber, TRANSPORT_LABELS[b.transportStatus ?? '']].filter(Boolean).join(' · ')}
                  </Text>
                </>
              ) : (
                <>
                  <Text style={st.driverName}>
                    {TRANSPORT_LABELS[b.transportStatus ?? ''] || 'Arranging your pickup'}
                  </Text>
                  <Text style={st.driverMeta}>
                    {b.pickup?.mode === 'SCHEDULED'
                      ? `Scheduled for ${formatDateTime(b.pickup.scheduledAt)}`
                      : 'Driver details appear here once assigned'}
                  </Text>
                </>
              )}
            </View>
            {driver?.phone ? (
              <Pressable
                onPress={() => openUrl(`tel:${driver.phone}`)}
                style={st.call}
                accessibilityRole="button"
                accessibilityLabel="Call driver"
              >
                <Icon name="phone-outline" size={24} color={WH.primary} />
              </Pressable>
            ) : live ? (
              <ActivityIndicator color={WH.primary} />
            ) : null}
          </View>
        ) : null}

        <View style={st.card}>
          <Row label="Category" value={cats} />
          <Row label="Storage dates" value={`${formatDay(b.storage?.startDate)} – ${formatDay(b.storage?.endDate)}`} />
          <Row label="Pickup from" value={[b.pickup?.flatNo, b.pickup?.address].filter(v => v && v !== 'N/A').join(', ')} />
          <Row label="Warehouse" value={b.storage?.warehouse?.name} last />
        </View>

        <View style={st.card}>
          <Text style={st.sectionTitle}>
            Booking status · {BOOKING_LABELS[b.bookingStatus ?? ''] || b.bookingStatus}
          </Text>
          {history.map((h, i) => (
            <View key={`${h.at}-${i}`} style={st.event}>
              <Icon name="clock-outline" size={16} color={WH.faint} />
              <Text style={st.eventText}>
                {h.type === 'TRANSPORT'
                  ? TRANSPORT_LABELS[h.to ?? ''] || h.to
                  : h.type === 'PAYMENT'
                    ? `Payment ${String(h.to).toLowerCase()}`
                    : BOOKING_LABELS[h.to ?? ''] || h.to}
              </Text>
              <Text style={st.eventTime}>{formatDateTime(h.at)}</Text>
            </View>
          ))}
          <Text style={st.support}>
            Questions about this booking? Contact support with booking ID {b.bookingRef}.
          </Text>
        </View>
      </ScrollView>

      <View style={[st.footer, { paddingBottom: Math.max(insets.bottom, 14) }]}>
        {paidActive ? (
          <PrimaryButton
            label="Track pickup"
            onPress={() => (delivery?.shareLink ? openUrl(delivery.shareLink) : load())}
          />
        ) : null}
        <SecondaryButton label="Back to home" onPress={goHome} />
      </View>
    </View>
  );
};

const st = StyleSheet.create({
  content: { paddingHorizontal: 18, gap: 14 },
  errorText: { ...appFont('regular', 15), color: WH.text, textAlign: 'center', marginBottom: 16 },
  hero: { alignItems: 'center', marginBottom: 12 },
  heroIcon: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: WH.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { ...appFont('bold', 28), color: WH.text, marginTop: 22, textAlign: 'center' },
  body: {
    ...appFont('regular', 15),
    lineHeight: 22,
    color: WH.muted,
    textAlign: 'center',
    marginTop: 10,
    paddingHorizontal: 8,
  },
  card: { borderWidth: 1, borderColor: WH.border, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 6 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 11 },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: WH.border },
  rowLabel: { ...appFont('regular', 15), color: WH.muted },
  rowValue: { ...appFont('bold', 15), color: WH.text, flexShrink: 1, textAlign: 'right' },
  driver: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14 },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#E8EAF0',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  driverName: { ...appFont('bold', 17), color: WH.text },
  driverMeta: { ...appFont('regular', 13), color: WH.muted, marginTop: 2 },
  call: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: WH.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: { ...appFont('bold', 15), color: WH.text, paddingVertical: 10 },
  event: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5 },
  eventText: { ...appFont('regular', 13), color: '#3B3F52', flex: 1 },
  eventTime: { ...appFont('regular', 12), color: WH.faint },
  support: { ...appFont('regular', 12), color: WH.muted, paddingVertical: 10 },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: WH.bg,
  },
});
