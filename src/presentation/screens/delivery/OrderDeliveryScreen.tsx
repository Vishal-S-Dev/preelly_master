import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { paymentService } from '../../../services/payment.service';
import { PaymentTransaction } from '../../../types/payment.types';
import { OrderPickDropSummary } from '../../../types/delivery.types';
import { formatCartDate } from '../../../utils/cartCheckoutUtils';
import { formatAed } from '../../../utils/checkoutTotals';
import { PaymentError } from '../../components/payment/PaymentError';
import { useStableSafeAreaInsets } from '../../hooks/useStableSafeAreaInsets';
import { RootStackParamList } from '../../navigation/types';
import { PAYMENT_COLORS, paymentStyles } from '../payment/paymentStyles';
import { CourierTracking, InfoRow } from './CourierTracking';

type Props = NativeStackScreenProps<RootStackParamList, 'OrderDelivery'>;

/** Booking job still running → refetch the order to pick up the new delivery id. */
const DISPATCH_IN_PROGRESS = ['PENDING', 'RETRYING', 'PROCESSING', 'QUEUED'];
const ORDER_POLL_MS = 30 * 1000;

/** True when a checkout transaction has a Pick & Drop / courier part to show. */
export const hasPickDrop = (tx?: PaymentTransaction | null): boolean => {
  const raw = (tx?.raw ?? {}) as OrderPickDropSummary;
  return Boolean(
    raw.checkout?.pickDrop || raw.checkout?.delivery || raw.delivery || raw.deliveryDispatchStatus,
  );
};

/**
 * Pick & Drop details and live courier tracking for a purchase — the app
 * version of the Pick & Drop section of web DashboardOrderDetailPage.
 */
export const OrderDeliveryScreen: React.FC<Props> = ({ navigation, route }) => {
  const { orderId } = route.params;
  const insets = useStableSafeAreaInsets();
  const [tx, setTx] = useState<PaymentTransaction | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Remounts the courier block on pull-to-refresh so it reloads too.
  const [reloadKey, setReloadKey] = useState(0);
  const mounted = useRef(true);

  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  const load = useCallback(
    async (mode: 'initial' | 'refresh' | 'silent' = 'initial') => {
      if (mode === 'refresh') {
        setRefreshing(true);
      }
      try {
        const next = await paymentService.getTransaction(orderId);
        if (!mounted.current) {
          return;
        }
        setTx(next);
        setError(null);
        if (mode === 'refresh') {
          setReloadKey(k => k + 1);
        }
      } catch (e) {
        if (mounted.current && mode !== 'silent') {
          setError(e instanceof Error ? e.message : 'Failed to load this order');
        }
      } finally {
        if (mounted.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [orderId],
  );

  useEffect(() => {
    void load('initial');
  }, [load]);

  const raw = (tx?.raw ?? {}) as OrderPickDropSummary;
  const pickDrop = raw.checkout?.pickDrop;
  const quote = raw.checkout?.delivery;
  const dispatch = raw.deliveryDispatchStatus ?? null;
  const paid = tx?.status === 'SUCCESS';

  // Until the courier is booked, check back for the booking.
  const waitingForBooking = paid && !raw.delivery?.id && Boolean(dispatch) &&
    DISPATCH_IN_PROGRESS.includes(String(dispatch).toUpperCase());
  useEffect(() => {
    if (!waitingForBooking) {
      return undefined;
    }
    const timer = setInterval(() => void load('silent'), ORDER_POLL_MS);
    return () => clearInterval(timer);
  }, [load, waitingForBooking]);

  const zoneName = typeof quote?.zone === 'object' ? quote?.zone?.name : quote?.zone;
  const isCourier = Boolean(
    quote?.pricing?.serviceType || (zoneName && /lalamove/i.test(zoneName)),
  );
  const km = quote?.distance?.kilometers;
  const fee = quote?.pricing?.totalPrice;

  return (
    <View style={[paymentStyles.screen, { paddingTop: insets.top }]}>
      <View style={paymentStyles.header}>
        <Pressable
          onPress={() => navigation.goBack()}
          style={paymentStyles.headerBtn}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Icon name="chevron-left" size={28} color={PAYMENT_COLORS.text} />
        </Pressable>
        <Text style={paymentStyles.headerTitle}>Delivery</Text>
        <View style={paymentStyles.headerBtn} />
      </View>

      {loading && !tx ? (
        <View style={paymentStyles.center}>
          <ActivityIndicator color={PAYMENT_COLORS.primary} />
        </View>
      ) : error && !tx ? (
        <PaymentError message={error} onRetry={() => void load('initial')} />
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void load('refresh')}
              tintColor={PAYMENT_COLORS.primary}
            />
          }
        >
          <View style={paymentStyles.card}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 }}>
              <Icon name="truck-outline" size={20} color={PAYMENT_COLORS.navy} />
              <Text style={{ fontSize: 16, fontWeight: '700', color: PAYMENT_COLORS.navy }}>
                Pick & Drop
              </Text>
            </View>
            <InfoRow label="Order ID" value={orderId} />
            <InfoRow
              label="Scheduled date"
              value={pickDrop?.date ? formatCartDate(String(pickDrop.date).slice(0, 10)) : null}
            />
            <InfoRow
              label="Drop address"
              value={
                pickDrop?.address ||
                [pickDrop?.addr1, pickDrop?.addr2].filter(Boolean).join(', ') ||
                null
              }
            />
            <InfoRow label={isCourier ? 'Courier' : 'Zone'} value={zoneName || null} />
            <InfoRow
              label="Distance"
              value={typeof km === 'number' ? `${km} km` : quote?.distance?.text || null}
            />
            <InfoRow label="Delivery price" value={typeof fee === 'number' ? formatAed(fee, 2) : null} />

            {paid ? (
              <CourierTracking
                key={reloadKey}
                orderId={orderId}
                initialDelivery={raw.delivery ?? null}
                dispatchStatus={dispatch}
              />
            ) : (
              <Text style={[paymentStyles.rowLabel, { marginTop: 4 }]}>
                The courier is booked once the payment is confirmed.
              </Text>
            )}
          </View>
        </ScrollView>
      )}
    </View>
  );
};
