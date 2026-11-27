import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { WarehouseApi } from '../../../../data/api/WarehouseApi';
import { WarehouseBooking, WarehouseCoupon, WarehouseDuration } from '../../../../types/warehouse.types';
import { appFont } from '../../../../utils/fonts';
import { mapPaymentInitiateResponse } from '../../../../utils/paymentUtils';
import {
  DURATION_OPTIONS,
  formatDateTime,
  formatDay,
  money,
  paymentIdempotencyKey,
  vehicleLabel,
  warehouseErrorCode,
  warehouseErrorData,
  warehouseErrorMessage,
  weeksLabel,
} from '../../../../utils/warehouseUtils';
import { useStableSafeAreaInsets } from '../../../hooks/useStableSafeAreaInsets';
import { PaymentInitiateResponse } from '../../../../types/payment.types';
import { CouponListSheet } from '../WarehouseSheets';
import { Card, Chip, Notice, PrimaryButton, WH, notify, notifyAll, s } from '../WarehouseUi';

interface Props {
  booking: WarehouseBooking;
  onBookingChange: (b: WarehouseBooking) => void;
  /** 'details' | 'location' to edit, 'done' when the booking is already paid. */
  onEditStep: (step: 'details' | 'location' | 'done') => void;
  onPay: (session: PaymentInitiateResponse) => void;
}

/** Lalamove quote validity, only when the provider gave an expiry. */
const useCountdown = (expiresAt?: string | null) => {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    if (!expiresAt) {
      setLeft(null);
      return undefined;
    }
    const tick = () =>
      setLeft(Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [expiresAt]);
  return left;
};

const PriceRow: React.FC<{ label: string; value: string; accent?: boolean }> = ({
  label,
  value,
  accent,
}) => (
  <View style={st.priceRow}>
    <Text style={[st.priceLabel, accent && st.accent]}>{label}</Text>
    <Text style={[st.priceValue, accent && st.accent]}>{value}</Text>
  </View>
);

/** Step 3 · Review & pay (web ReviewPayStep + CouponCard). Every amount comes from the API. */
export const ReviewPayStep: React.FC<Props> = ({ booking, onBookingChange, onEditStep, onPay }) => {
  const insets = useStableSafeAreaInsets();
  const q = booking.quote ?? {};
  const t = q.transport ?? {};
  const currency = q.currency || 'AED';
  const secondsLeft = useCountdown(t.expiresAt);
  const [paying, setPaying] = useState(false);
  const [changing, setChanging] = useState(false);
  const pendingPayment = booking.bookingStatus === 'PENDING_PAYMENT';

  // Coupon
  const [code, setCode] = useState('');
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponError, setCouponError] = useState('');
  const [listOpen, setListOpen] = useState(false);
  const [available, setAvailable] = useState<WarehouseCoupon[] | null>(null);
  const applied = q.coupon;

  const changeWeeks = async (duration: WarehouseDuration) => {
    if (duration === booking.storage?.duration || changing) {
      return;
    }
    setChanging(true);
    try {
      const { booking: next, notices } = await WarehouseApi.changeDuration(booking._id, duration);
      notifyAll(notices);
      onBookingChange(next);
    } catch (error) {
      notify(warehouseErrorMessage(error, 'Could not change the duration'));
    } finally {
      setChanging(false);
    }
  };

  const apply = async (value = code) => {
    const c = String(value || '').trim().toUpperCase();
    if (!c) {
      setCouponError('Enter a coupon code');
      return;
    }
    setCouponBusy(true);
    setCouponError('');
    try {
      const next = await WarehouseApi.applyCoupon(booking._id, c);
      onBookingChange(next);
      setCode('');
      setListOpen(false);
      notify(`${c} applied`);
    } catch (error) {
      setCouponError(warehouseErrorMessage(error, 'This coupon could not be applied'));
      setListOpen(false);
    } finally {
      setCouponBusy(false);
    }
  };

  const removeCoupon = async () => {
    setCouponBusy(true);
    try {
      onBookingChange(await WarehouseApi.removeCoupon(booking._id));
    } catch (error) {
      notify(warehouseErrorMessage(error, 'Could not remove the coupon'));
    } finally {
      setCouponBusy(false);
    }
  };

  const openList = async () => {
    setListOpen(true);
    setAvailable(null);
    try {
      setAvailable(await WarehouseApi.availableCoupons(booking._id));
    } catch {
      setAvailable([]);
    }
  };

  const pay = async () => {
    if (paying) {
      return;
    }
    setPaying(true);
    try {
      const raw = await WarehouseApi.pay(booking._id, paymentIdempotencyKey(booking));
      onPay(mapPaymentInitiateResponse(raw));
    } catch (error) {
      const code = warehouseErrorCode(error);
      if (code === 'QUOTE_CHANGED') {
        const details = warehouseErrorData<{ booking?: WarehouseBooking; notices?: string[] }>(error);
        if (details?.booking) {
          onBookingChange(details.booking);
        }
        notifyAll(details?.notices);
        notify('Your price changed — please review the new total before paying.');
      } else if (code === 'ALREADY_PAID') {
        notify('This booking is already paid.');
        onEditStep('done');
      } else {
        notify(
          error instanceof Error && !(error as { response?: unknown }).response
            ? error.message
            : warehouseErrorMessage(error, 'Could not start the payment'),
        );
        if (
          ['INSUFFICIENT_CAPACITY', 'WAREHOUSE_UNAVAILABLE', 'OUTSIDE_SERVICE_RADIUS'].includes(
            code ?? '',
          )
        ) {
          onEditStep('location');
        }
      }
    } finally {
      setPaying(false);
    }
  };

  const cancelPendingPayment = async () => {
    setChanging(true);
    try {
      onBookingChange(await WarehouseApi.cancelPayment(booking._id));
    } catch (error) {
      notify(warehouseErrorMessage(error, 'Could not cancel the payment'));
    } finally {
      setChanging(false);
    }
  };

  const mm =
    secondsLeft !== null
      ? `${String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:${String(secondsLeft % 60).padStart(2, '0')}`
      : null;
  const discount = applied?.discountAmount || 0;
  const weeks = booking.storage?.weeks;
  const names = booking.category?.names ?? {};
  const cats = [names.root, names.sub, names.child].filter(Boolean).join(' › ');
  const splitVat =
    q.transportVatPercent !== null &&
    q.transportVatPercent !== undefined &&
    q.transportVatPercent !== q.vatPercent;

  return (
    <View style={s.flex}>
      <ScrollView contentContainerStyle={[s.content, { paddingBottom: 150 }]} keyboardShouldPersistTaps="handled">
        {pendingPayment ? (
          <Notice tone="warn">
            A payment for this booking was started
            {booking.capacity?.heldUntil
              ? ` — your space is held until ${formatDateTime(booking.capacity.heldUntil)}`
              : ''}
            . Resume it, or{' '}
            <Text style={st.inlineLink} onPress={changing ? undefined : cancelPendingPayment}>
              cancel it to make changes
            </Text>
            .
          </Notice>
        ) : null}

        <Card
          title="Pickup"
          right={
            mm ? (
              <View style={[st.held, !(secondsLeft && secondsLeft > 0) && st.heldOff]}>
                <Icon
                  name="timer-outline"
                  size={16}
                  color={secondsLeft && secondsLeft > 0 ? WH.warn : WH.muted}
                />
                <Text style={[st.heldText, !(secondsLeft && secondsLeft > 0) && { color: WH.muted }]}>
                  {secondsLeft && secondsLeft > 0 ? `Price held ${mm}` : 'Quote refreshes at payment'}
                </Text>
              </View>
            ) : null
          }
        >
          <View style={st.route}>
            <View style={st.routeLine} />
            <View style={st.routeStop}>
              <View style={st.dotFrom} />
              <View style={s.flex}>
                <Text style={st.routeLabel}>From you</Text>
                <Text style={st.routeValue}>
                  {[booking.pickup?.flatNo, booking.pickup?.address].filter(v => v && v !== 'N/A').join(', ')}
                </Text>
              </View>
            </View>
            <View style={st.routeStop}>
              <View style={st.dotTo} />
              <View style={s.flex}>
                <Text style={st.routeLabel}>To warehouse</Text>
                <Text style={[st.routeValue, st.upper]}>{booking.storage?.warehouse?.name}</Text>
              </View>
            </View>
          </View>
          <View style={st.facts}>
            <View style={s.flex}>
              <Text style={st.factLabel}>Vehicle</Text>
              <Text style={st.factValue}>{vehicleLabel(t.serviceType)}</Text>
            </View>
            <View style={s.flex}>
              <Text style={st.factLabel}>Distance</Text>
              <Text style={st.factValue}>
                {t.distanceKm !== null && t.distanceKm !== undefined ? `${t.distanceKm} km` : '—'}
              </Text>
            </View>
            <View style={s.flex}>
              <Text style={st.factLabel}>Partner</Text>
              <Text style={st.factValue}>Lalamove</Text>
            </View>
          </View>
          <Text style={st.meta}>
            {booking.pickup?.mode === 'SCHEDULED'
              ? `Scheduled pickup · ${formatDateTime(booking.pickup.scheduledAt)}`
              : 'Pickup as soon as possible'}
            {t.helper ? ' · with a helper' : ''}
          </Text>
        </Card>

        <Card
          title="Storage"
          subtitle={`${cats}${cats ? ' · ' : ''}${booking.item?.name ?? ''} × ${booking.item?.quantity ?? 1}`}
        >
          <View style={st.chips}>
            {DURATION_OPTIONS.map(o => (
              <Chip
                key={o.value}
                selected={booking.storage?.duration === o.value}
                onPress={() => changeWeeks(o.value)}
                disabled={changing || pendingPayment}
                style={s.flex}
              >
                {o.label}
              </Chip>
            ))}
          </View>
          <Text style={st.meta}>
            {formatDay(booking.storage?.startDate)} – {formatDay(booking.storage?.endDate)}
            {booking.item?.fragile ? ' · Fragile' : ''}
          </Text>
          <View style={st.editRow}>
            <Pressable onPress={() => onEditStep('details')} disabled={pendingPayment} hitSlop={6}>
              <Text style={[st.link, pendingPayment && s.disabled]}>Edit item</Text>
            </Pressable>
            <Pressable onPress={() => onEditStep('location')} disabled={pendingPayment} hitSlop={6}>
              <Text style={[st.link, pendingPayment && s.disabled]}>Edit pickup</Text>
            </Pressable>
          </View>
        </Card>

        <Card title="Coupon">
          <View style={st.couponRow}>
            <View style={st.couponInput}>
              <Icon name="ticket-percent-outline" size={20} color={WH.muted} />
              <TextInput
                value={code}
                onChangeText={v => {
                  setCode(v.toUpperCase().replace(/\s/g, ''));
                  setCouponError('');
                }}
                onSubmitEditing={() => apply()}
                placeholder="ENTER COUPON CODE"
                placeholderTextColor={WH.faint}
                autoCapitalize="characters"
                maxLength={20}
                editable={!pendingPayment && !couponBusy}
                style={st.couponText}
                accessibilityLabel="Coupon code"
              />
            </View>
            <Pressable
              onPress={() => apply()}
              disabled={pendingPayment || couponBusy}
              style={[st.applyBtn, (pendingPayment || couponBusy) && s.disabled]}
              accessibilityRole="button"
            >
              {couponBusy ? (
                <ActivityIndicator size="small" color={WH.primaryText} />
              ) : (
                <Text style={st.applyText}>Apply</Text>
              )}
            </Pressable>
          </View>
          {couponError ? <Text style={st.err}>{couponError}</Text> : null}
          {applied ? (
            <View style={st.applied}>
              <View style={s.flex}>
                <Text style={st.appliedCode}>{applied.code} applied</Text>
                <Text style={st.appliedSave}>You save {money(applied.discountAmount, currency)}</Text>
              </View>
              <Pressable onPress={removeCoupon} disabled={pendingPayment || couponBusy} hitSlop={8}>
                <Text style={st.remove}>Remove</Text>
              </Pressable>
            </View>
          ) : null}
          <Pressable onPress={openList} disabled={pendingPayment} hitSlop={6} style={{ marginTop: 14 }}>
            <Text style={[st.link, pendingPayment && s.disabled]}>View available coupons</Text>
          </Pressable>
        </Card>

        <Card title="Price details">
          <View style={{ gap: 10 }}>
            <PriceRow label="Pickup (Lalamove)" value={money(t.amount, currency)} />
            <PriceRow label={`Storage · ${weeksLabel(weeks)}`} value={money(q.storageAmount, currency)} />
            {q.handlingFee && q.handlingFee > 0 ? (
              <PriceRow
                label={`Handling${booking.item?.fragile ? ' (fragile)' : ''}`}
                value={money(q.handlingFee, currency)}
              />
            ) : null}
            {discount > 0 ? (
              <PriceRow label="Coupon discount" value={`−${money(discount, currency)}`} accent />
            ) : null}
            {splitVat ? (
              <>
                <PriceRow
                  label={`VAT on pickup (${q.transportVatPercent}%)`}
                  value={money(q.transportVatAmount, currency)}
                />
                <PriceRow
                  label={`VAT on storage (${q.vatPercent ?? 0}%)`}
                  value={money(
                    Math.round(((q.vatAmount ?? 0) - (q.transportVatAmount ?? 0)) * 100) / 100,
                    currency,
                  )}
                />
              </>
            ) : (
              <PriceRow
                label={`Taxes${q.vatPercent ? ` (VAT ${q.vatPercent}%)` : ''}`}
                value={money(q.vatAmount, currency)}
              />
            )}
            <View style={st.totalRow}>
              <Text style={st.totalLabel}>Total</Text>
              <Text style={st.totalValue}>{money(q.total, currency)}</Text>
            </View>
          </View>
        </Card>
        <Text style={st.footnote}>Your Lalamove pickup is booked as soon as the payment is confirmed.</Text>
      </ScrollView>

      {/* Sticky pay bar (design: "To pay" + "Pay & book pickup") */}
      <View style={[st.payBar, { paddingBottom: Math.max(insets.bottom, 14) }]}>
        <View>
          <Text style={st.toPay}>To pay</Text>
          <Text style={st.toPayValue}>{money(q.total, currency)}</Text>
        </View>
        <PrimaryButton
          label={pendingPayment ? 'Resume payment' : 'Pay & book pickup'}
          onPress={pay}
          loading={paying}
          disabled={changing}
          style={s.flex}
        />
      </View>

      <CouponListSheet
        visible={listOpen}
        onClose={() => setListOpen(false)}
        coupons={available}
        currency={currency}
        appliedId={applied?.couponId}
        busy={couponBusy}
        onApply={c => apply(c)}
      />
    </View>
  );
};

const st = StyleSheet.create({
  inlineLink: { ...appFont('bold', 13), textDecorationLine: 'underline' },
  held: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: WH.warnSoft,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  heldOff: { backgroundColor: WH.inputBg },
  heldText: { ...appFont('bold', 13), color: WH.warn },
  route: { gap: 16, paddingLeft: 2 },
  routeLine: {
    position: 'absolute',
    left: 9,
    top: 14,
    bottom: 22,
    width: 2,
    backgroundColor: WH.border,
  },
  routeStop: { flexDirection: 'row', gap: 14 },
  dotFrom: { width: 18, height: 18, borderRadius: 9, backgroundColor: WH.primary, marginTop: 2 },
  dotTo: { width: 18, height: 18, borderRadius: 4, backgroundColor: WH.dark, marginTop: 2 },
  routeLabel: { ...appFont('regular', 13), color: WH.muted },
  routeValue: { ...appFont('bold', 15), color: WH.text, marginTop: 2 },
  upper: { textTransform: 'uppercase' },
  facts: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: WH.inputBg,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginTop: 16,
  },
  factLabel: { ...appFont('regular', 12), color: WH.muted },
  factValue: { ...appFont('bold', 15), color: WH.text, marginTop: 2 },
  meta: { ...appFont('regular', 13), color: WH.muted, marginTop: 12 },
  chips: { flexDirection: 'row', gap: 8 },
  editRow: { flexDirection: 'row', gap: 18, marginTop: 12 },
  link: { ...appFont('bold', 15), color: WH.primary },
  couponRow: { flexDirection: 'row', gap: 10 },
  couponInput: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: WH.inputBg,
    borderRadius: 12,
    paddingHorizontal: 12,
  },
  couponText: {
    ...appFont('regular', 15),
    flex: 1,
    color: WH.text,
    paddingVertical: 13,
    letterSpacing: 0.5,
  },
  applyBtn: {
    minWidth: 92,
    borderRadius: 999,
    backgroundColor: WH.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  applyText: { ...appFont('bold', 15), color: WH.primaryText },
  err: { ...appFont('regular', 13), color: WH.danger, marginTop: 8 },
  applied: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 14,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: WH.primary,
    backgroundColor: WH.primarySoft,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  appliedCode: { ...appFont('bold', 15), color: WH.primary },
  appliedSave: { ...appFont('regular', 13), color: '#3B3F52', marginTop: 2 },
  remove: { ...appFont('bold', 14), color: '#3B3F52' },
  priceRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  priceLabel: { ...appFont('regular', 15), color: '#4B5060', flex: 1 },
  priceValue: { ...appFont('semibold', 15), color: WH.text },
  accent: { color: WH.primary, ...appFont('semibold', 15) },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: WH.border,
    paddingTop: 14,
    marginTop: 4,
  },
  totalLabel: { ...appFont('bold', 17), color: WH.text },
  totalValue: { ...appFont('bold', 24), color: WH.text },
  footnote: { ...appFont('regular', 13), color: WH.muted, textAlign: 'center' },
  payBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: WH.bg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: WH.border,
  },
  toPay: { ...appFont('regular', 13), color: WH.muted },
  toPayValue: { ...appFont('bold', 19), color: WH.text },
});
