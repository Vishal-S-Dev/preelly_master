import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { WarehouseApi } from '../../../../data/api/WarehouseApi';
import { WarehouseBooking, WarehouseBookingResult } from '../../../../types/warehouse.types';
import { appFont } from '../../../../utils/fonts';
import { warehouseErrorMessage, weeksLabel } from '../../../../utils/warehouseUtils';
import { useStableSafeAreaInsets } from '../../../hooks/useStableSafeAreaInsets';
import { PrimaryButton, SecondaryButton, WH } from '../WarehouseUi';

interface Props {
  booking: WarehouseBooking;
  onDone: (b: WarehouseBooking | null, notices: string[]) => void;
  onCancel: () => void;
}

/**
 * "Working out your price" (web PriceLoadingStep). Three real API calls in
 * sequence — each line ticks only when its call returns:
 *   1. pickup and warehouse locations checked
 *   2. Lalamove pickup quote (server-side)
 *   3. storage for N weeks + handling + coupon + VAT
 * A failure stops on its line with Try again (from that line) and Change details.
 */
export const PriceLoadingStep: React.FC<Props> = ({ booking, onDone, onCancel }) => {
  const insets = useStableSafeAreaInsets();
  const weeks = weeksLabel(booking.storage?.weeks);
  const steps = [
    {
      key: 'check',
      done: 'Pickup and warehouse locations checked',
      pending: 'Checking pickup and warehouse locations',
      call: (id: string) => WarehouseApi.checkLocation(id),
    },
    {
      key: 'transport',
      done: 'Pickup quote received',
      pending: 'Getting pickup quote',
      call: (id: string) => WarehouseApi.quoteTransport(id),
    },
    {
      key: 'storage',
      done: `Storage for ${weeks} added`,
      pending: `Adding storage for ${weeks}`,
      call: (id: string) => WarehouseApi.finalizeQuote(id),
    },
  ];
  const [index, setIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);
  const alive = useRef(true);

  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );

  const run = useCallback(
    async (from: number) => {
      if (running.current) {
        return;
      }
      running.current = true;
      setError(null);
      try {
        let last: unknown = null;
        for (let i = from; i < steps.length; i += 1) {
          if (!alive.current) {
            return;
          }
          setIndex(i);
          last = await steps[i].call(booking._id);
        }
        if (!alive.current) {
          return;
        }
        setIndex(steps.length);
        const result = last as WarehouseBookingResult;
        onDone(result?.booking ?? null, result?.notices ?? []);
      } catch (e) {
        if (alive.current) {
          setError(warehouseErrorMessage(e, 'We could not work out your price. Please try again.'));
        }
      } finally {
        running.current = false;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [booking._id],
  );

  useEffect(() => {
    void run(0);
  }, [run]);

  return (
    <View style={[st.wrap, { paddingTop: insets.top + 60, paddingBottom: Math.max(insets.bottom, 20) }]}>
      <View style={st.hero}>
        <View style={[st.heroIcon, error ? { backgroundColor: WH.dangerSoft } : null]}>
          <Icon
            name={error ? 'alert-circle-outline' : 'truck-outline'}
            size={44}
            color={error ? WH.danger : WH.primary}
          />
        </View>
        <Text style={st.title}>{error ? 'We couldn’t get your price' : 'Working out your price'}</Text>
        <Text style={st.subtitle}>
          {error || 'Getting a pickup quote from Lalamove and your storage price'}
        </Text>
      </View>

      <View style={st.list} accessibilityLiveRegion="polite">
        {steps.map((step, i) => {
          const done = i < index;
          const active = i === index && !error;
          const failed = i === index && Boolean(error);
          return (
            <View key={step.key} style={st.row}>
              {done ? (
                <View style={st.dotDone}>
                  <Icon name="check-bold" size={16} color="#FFFFFF" />
                </View>
              ) : active ? (
                <View style={st.dotActive}>
                  <ActivityIndicator size="small" color={WH.primary} />
                </View>
              ) : failed ? (
                <View style={[st.dotDone, { backgroundColor: WH.danger }]}>
                  <Icon name="exclamation" size={16} color="#FFFFFF" />
                </View>
              ) : (
                <View style={st.dotIdle} />
              )}
              <Text
                style={[
                  st.rowText,
                  !done && !active && !failed && { color: WH.faint },
                  failed && { color: WH.danger },
                ]}
              >
                {done ? step.done : step.pending}
              </Text>
            </View>
          );
        })}
      </View>

      <View style={st.actions}>
        {error ? (
          <>
            <PrimaryButton label="Try again" onPress={() => run(index)} />
            <SecondaryButton label="Change details" onPress={onCancel} />
          </>
        ) : (
          <Pressable onPress={onCancel} hitSlop={10} style={st.cancel} accessibilityRole="button">
            <Text style={st.cancelText}>Cancel</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
};

const st = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: WH.bg, paddingHorizontal: 28 },
  hero: { alignItems: 'center' },
  heroIcon: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: WH.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { ...appFont('bold', 25), color: WH.text, marginTop: 24, textAlign: 'center' },
  subtitle: {
    ...appFont('regular', 15),
    lineHeight: 22,
    color: WH.muted,
    marginTop: 8,
    textAlign: 'center',
  },
  list: { marginTop: 40, gap: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  dotDone: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: WH.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotActive: { width: 26, height: 26, alignItems: 'center', justifyContent: 'center' },
  dotIdle: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: '#CBD0DA' },
  rowText: { ...appFont('bold', 15), color: WH.text, flex: 1 },
  actions: { marginTop: 'auto', gap: 12 },
  cancel: { alignSelf: 'center', paddingVertical: 10 },
  cancelText: { ...appFont('bold', 16), color: WH.primary, textDecorationLine: 'underline' },
});
