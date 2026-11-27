import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { DeliveryApi } from '../../../data/api/DeliveryApi';
import { CourierDelivery } from '../../../types/delivery.types';
import { PAYMENT_COLORS, paymentStyles } from '../payment/paymentStyles';

/**
 * Live courier (Lalamove) status for a paid Pick & Drop order — the app version
 * of web DashboardOrderDetailPage's CourierTracking. The courier is booked
 * automatically after payment; until then the order's dispatch status explains
 * what is happening.
 */

// Preelly delivery statuses (backend utils/deliveryStatus.js) → buyer copy + tone.
const COURIER_STATUS: Record<string, { label: string; color: string; bg: string }> = {
  QUOTED: { label: 'Not booked yet', color: PAYMENT_COLORS.cancelled, bg: PAYMENT_COLORS.cancelledBg },
  PENDING: { label: 'Booking courier', color: PAYMENT_COLORS.warning, bg: PAYMENT_COLORS.warningBg },
  SEARCHING_DRIVER: { label: 'Finding a driver', color: PAYMENT_COLORS.warning, bg: PAYMENT_COLORS.warningBg },
  DRIVER_ASSIGNED: { label: 'Driver assigned', color: '#1D4ED8', bg: '#EFF6FF' },
  PICKED_UP: { label: 'On the way to you', color: '#1D4ED8', bg: '#EFF6FF' },
  DELIVERED: { label: 'Delivered', color: PAYMENT_COLORS.success, bg: PAYMENT_COLORS.successBg },
  CANCELLED: { label: 'Cancelled', color: PAYMENT_COLORS.danger, bg: PAYMENT_COLORS.dangerBg },
  FAILED: { label: 'Not completed', color: PAYMENT_COLORS.danger, bg: PAYMENT_COLORS.dangerBg },
};
const COURIER_STEPS = [
  { key: 'SEARCHING_DRIVER', label: 'Booked' },
  { key: 'DRIVER_ASSIGNED', label: 'Driver assigned' },
  { key: 'PICKED_UP', label: 'Picked up' },
  { key: 'DELIVERED', label: 'Delivered' },
];
export const ACTIVE_COURIER = ['PENDING', 'SEARCHING_DRIVER', 'DRIVER_ASSIGNED', 'PICKED_UP'];
// Lalamove allows cancelling while a driver is searched for, or within 5 minutes of assignment.
const CANCELLABLE_COURIER = ['SEARCHING_DRIVER', 'DRIVER_ASSIGNED'];
const COURIER_POLL_MS = 30 * 1000;

export const formatWhen = (value?: string | null): string | null => {
  if (!value) {
    return null;
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) {
    return null;
  }
  return `${d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
};

export const InfoRow: React.FC<{ label: string; value?: React.ReactNode }> = ({ label, value }) => {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  return (
    <View style={paymentStyles.row}>
      <Text style={paymentStyles.rowLabel}>{label}</Text>
      {typeof value === 'string' || typeof value === 'number' ? (
        <Text style={paymentStyles.rowValue}>{value}</Text>
      ) : (
        value
      )}
    </View>
  );
};

const CourierSteps: React.FC<{ status: string }> = ({ status }) => {
  const reached = COURIER_STEPS.findIndex(s => s.key === status);
  if (reached < 0) {
    return null;
  }
  return (
    <View style={styles.steps}>
      {COURIER_STEPS.map((step, i) => (
        <View key={step.key} style={styles.step}>
          <View style={[styles.stepBar, i <= reached && styles.stepBarDone]} />
          <Text style={[styles.stepLabel, i <= reached && styles.stepLabelDone]}>
            {step.label}
          </Text>
        </View>
      ))}
    </View>
  );
};

interface Props {
  orderId: string;
  /** Newest booking from the transaction (`txn.delivery`). */
  initialDelivery?: { id: string; status: string | null } | null;
  /** Booking job state (`txn.deliveryDispatchStatus`). */
  dispatchStatus?: string | null;
}

export const CourierTracking: React.FC<Props> = ({ orderId, initialDelivery, dispatchStatus }) => {
  // Follows the newest delivery: when Lalamove gives up on one, a new courier is
  // booked for the same order (a new delivery).
  const [deliveryId, setDeliveryId] = useState<string | null>(initialDelivery?.id ?? null);
  const [delivery, setDelivery] = useState<CourierDelivery | null>(null);
  const [loading, setLoading] = useState(Boolean(initialDelivery?.id));
  const [cancelling, setCancelling] = useState(false);

  // The order screen may learn about a booking after this mounted.
  useEffect(() => {
    if (initialDelivery?.id && !deliveryId) {
      setDeliveryId(initialDelivery.id);
      setLoading(true);
    }
  }, [deliveryId, initialDelivery?.id]);

  const load = useCallback(async () => {
    if (!deliveryId) {
      return;
    }
    try {
      const next = await DeliveryApi.getDelivery(deliveryId, true);
      if (next) {
        setDelivery(next);
      }
    } catch {
      // Keep whatever we already show; the next poll tries again.
    } finally {
      setLoading(false);
    }
  }, [deliveryId]);

  useEffect(() => {
    void load();
  }, [load]);

  // Poll only while the delivery is moving.
  const status = delivery?.status || initialDelivery?.status || null;
  useEffect(() => {
    if (!deliveryId || !status || !ACTIVE_COURIER.includes(status)) {
      return undefined;
    }
    const timer = setInterval(() => void load(), COURIER_POLL_MS);
    return () => clearInterval(timer);
  }, [deliveryId, status, load]);

  // Failed (no driver / rejected) → watch the order for the replacement booking.
  useEffect(() => {
    if (!deliveryId || status !== 'FAILED' || !orderId) {
      return undefined;
    }
    let cancelled = false;
    const check = async () => {
      try {
        const newest = (await DeliveryApi.listForOrder(orderId))[0];
        if (!cancelled && newest?.deliveryId && newest.deliveryId !== deliveryId) {
          setDeliveryId(newest.deliveryId);
          setDelivery(newest);
        }
      } catch {
        // Try again on the next tick.
      }
    };
    void check();
    const timer = setInterval(() => void check(), COURIER_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [deliveryId, status, orderId]);

  const cancelCourier = useCallback(() => {
    if (!deliveryId) {
      return;
    }
    Alert.alert(
      'Cancel courier',
      'Cancel the courier for this order? The driver booking will be cancelled.',
      [
        { text: 'Keep it', style: 'cancel' },
        {
          text: 'Cancel courier',
          style: 'destructive',
          onPress: async () => {
            setCancelling(true);
            try {
              const next = await DeliveryApi.cancelDelivery(deliveryId);
              if (next) {
                setDelivery(next);
              }
              Alert.alert('Courier cancelled');
            } catch (error) {
              Alert.alert(
                'Cancel courier',
                error instanceof Error ? error.message : 'Could not cancel the courier.',
              );
            } finally {
              setCancelling(false);
            }
          },
        },
      ],
    );
  }, [deliveryId]);

  const openUrl = useCallback((url: string) => {
    Linking.openURL(url).catch(() => Alert.alert('Unable to open', url));
  }, []);

  if (!deliveryId) {
    if (!dispatchStatus || dispatchStatus === 'SKIPPED' || dispatchStatus === 'DONE') {
      return null;
    }
    return (
      <View style={styles.notice}>
        <Icon name="truck-fast-outline" size={18} color={PAYMENT_COLORS.navy} />
        <Text style={styles.noticeText}>
          We're arranging your courier for this delivery. Driver details will appear here once
          it's booked.
        </Text>
      </View>
    );
  }

  if (loading && !delivery) {
    return (
      <View style={[styles.box, styles.loadingBox]}>
        <ActivityIndicator color={PAYMENT_COLORS.primary} />
      </View>
    );
  }

  const meta = (status && COURIER_STATUS[status]) || {
    label: status || 'Unknown',
    color: PAYMENT_COLORS.cancelled,
    bg: PAYMENT_COLORS.cancelledBg,
  };
  const driver = delivery?.driver;
  const canCancel = Boolean(status && CANCELLABLE_COURIER.includes(status));
  const canTrack = Boolean(delivery?.trackingUrl && status && ACTIVE_COURIER.includes(status));

  return (
    <View style={styles.box}>
      <View style={styles.boxHeader}>
        <Text style={styles.boxTitle}>Courier</Text>
        <View style={[styles.badge, { backgroundColor: meta.bg }]}>
          <Text style={[styles.badgeText, { color: meta.color }]}>{meta.label}</Text>
        </View>
      </View>

      {status ? <CourierSteps status={status} /> : null}

      {status === 'FAILED' ? (
        <View style={styles.notice}>
          <Text style={styles.noticeText}>
            This courier booking couldn't be completed. We're arranging a new courier for you;
            this screen updates automatically.
          </Text>
        </View>
      ) : null}

      <InfoRow label="Scheduled pickup" value={formatWhen(delivery?.scheduledAt)} />
      <InfoRow
        label="Vehicle"
        value={delivery?.vehicleType ? delivery.vehicleType.replace(/_/g, ' ').toLowerCase() : null}
      />
      {driver ? (
        <>
          <InfoRow label="Driver" value={driver.name} />
          <InfoRow label="Vehicle number" value={driver.vehicleNumber} />
          {driver.phone ? (
            <InfoRow
              label="Driver phone"
              value={
                <Pressable
                  onPress={() => openUrl(`tel:${driver.phone}`)}
                  style={styles.phone}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`Call driver ${driver.phone}`}
                >
                  <Icon name="phone" size={14} color={PAYMENT_COLORS.primary} />
                  <Text style={styles.phoneText}>{driver.phone}</Text>
                </Pressable>
              }
            />
          ) : null}
        </>
      ) : null}
      <InfoRow label="Delivered on" value={formatWhen(delivery?.deliveredAt)} />

      {canTrack || canCancel ? (
        <View style={styles.actions}>
          {canTrack && delivery?.trackingUrl ? (
            <Pressable
              onPress={() => openUrl(delivery.trackingUrl as string)}
              style={styles.trackBtn}
              accessibilityRole="button"
            >
              <Icon name="navigation-variant" size={16} color="#FFFFFF" />
              <Text style={styles.trackText}>Track Live</Text>
            </Pressable>
          ) : null}
          {canCancel ? (
            <Pressable
              onPress={cancelCourier}
              disabled={cancelling}
              style={[styles.cancelBtn, cancelling && paymentStyles.btnDisabled]}
              accessibilityRole="button"
            >
              <Icon name="close-circle-outline" size={16} color={PAYMENT_COLORS.danger} />
              <Text style={styles.cancelText}>{cancelling ? 'Cancelling…' : 'Cancel Courier'}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  box: {
    marginTop: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: PAYMENT_COLORS.border,
    backgroundColor: '#FFFFFF',
    padding: 12,
  },
  loadingBox: { minHeight: 80, alignItems: 'center', justifyContent: 'center' },
  boxHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  boxTitle: { fontSize: 14, fontWeight: '700', color: PAYMENT_COLORS.navy },
  badge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  badgeText: { fontSize: 11, fontWeight: '700' },
  steps: { flexDirection: 'row', gap: 4, marginVertical: 12 },
  step: { flex: 1, alignItems: 'center' },
  stepBar: { height: 5, width: '100%', borderRadius: 999, backgroundColor: PAYMENT_COLORS.border },
  stepBarDone: { backgroundColor: PAYMENT_COLORS.primary },
  stepLabel: {
    marginTop: 6,
    fontSize: 10.5,
    fontWeight: '600',
    color: '#9CA3AF',
    textAlign: 'center',
  },
  stepLabelDone: { color: PAYMENT_COLORS.text },
  notice: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 6,
    marginBottom: 10,
    borderRadius: 10,
    backgroundColor: '#F3F5FB',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  noticeText: { flex: 1, fontSize: 13, lineHeight: 18, color: '#4B5563' },
  phone: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  phoneText: { fontSize: 13, fontWeight: '600', color: PAYMENT_COLORS.primary },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  trackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    backgroundColor: PAYMENT_COLORS.primary,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  trackText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  cancelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: PAYMENT_COLORS.border,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  cancelText: { fontSize: 13, fontWeight: '700', color: PAYMENT_COLORS.danger },
});
