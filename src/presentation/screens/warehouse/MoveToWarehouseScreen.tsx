import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { WarehouseApi } from '../../../data/api/WarehouseApi';
import { WarehouseBooking, WarehouseCategorySelection } from '../../../types/warehouse.types';
import { openPaymentWebView } from '../../../utils/openPaymentWebView';
import {
  PAID_BOOKING_STATUSES,
  WarehouseStep,
  allowedWarehouseStep,
  resumeWarehouseStep,
  warehouseErrorMessage,
} from '../../../utils/warehouseUtils';
import { RootStackParamList } from '../../navigation/types';
import { ItemDetailsStep } from './steps/ItemDetailsStep';
import { PickupLocationStep } from './steps/PickupLocationStep';
import { PriceLoadingStep } from './steps/PriceLoadingStep';
import { ReviewPayStep } from './steps/ReviewPayStep';
import { CategoryPickerSheet } from './WarehouseSheets';
import {
  PrimaryButton,
  WarehouseHeader,
  WarehouseStepper,
  WH,
  notify,
  notifyAll,
  s,
} from './WarehouseUi';

type Props = NativeStackScreenProps<RootStackParamList, 'MoveToWarehouse'>;

const STEP_INDEX: Record<WarehouseStep, number> = { details: 0, location: 1, pricing: 2, review: 2 };
const TITLES: Record<WarehouseStep, string> = {
  details: 'Move to Warehouse',
  location: 'Pickup location',
  pricing: '',
  review: 'Review & pay',
};

/**
 * Move to Warehouse — Add Post → Item details → Pickup location → price →
 * Review & pay → (N-Genius) → booking confirmation. Port of web
 * MoveToWarehousePage: the booking lives on the server from the first screen
 * (a draft), so leaving and coming back resumes where the customer was.
 */
export const MoveToWarehouseScreen: React.FC<Props> = ({ navigation, route }) => {
  const { bookingId, rootCategoryId } = route.params ?? {};
  const [booking, setBooking] = useState<WarehouseBooking | null>(null);
  const [requested, setRequested] = useState<WarehouseStep>(route.params?.step ?? 'details');
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [categoryOpen, setCategoryOpen] = useState(false);
  // A category picked with "Change" is applied on Next (the item step sends it).
  const [pendingCategory, setPendingCategory] = useState<WarehouseCategorySelection | null>(null);
  const bookingRef = useRef<WarehouseBooking | null>(null);
  bookingRef.current = booking;

  const openPaid = useCallback(
    (id: string) => navigation.replace('WarehouseBooking', { bookingId: id }),
    [navigation],
  );

  // Bootstrap: the given booking, else the latest unfinished one, else a new draft.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        setLoadError('');
        if (bookingId) {
          const b = await WarehouseApi.get(bookingId);
          if (!alive) {
            return;
          }
          if (PAID_BOOKING_STATUSES.includes(b?.bookingStatus ?? '')) {
            openPaid(b._id);
            return;
          }
          if (['CANCELLED', 'EXPIRED'].includes(b?.bookingStatus ?? '')) {
            const fresh = await WarehouseApi.create({});
            if (alive) {
              setBooking(fresh);
              setRequested('details');
            }
            return;
          }
          setBooking(b);
          return;
        }
        const current = await WarehouseApi.current();
        if (!alive) {
          return;
        }
        let b = current;
        if (!b || (rootCategoryId && !b.category?.rootCategoryId)) {
          b = await WarehouseApi.create(rootCategoryId ? { rootCategoryId } : {});
        }
        if (!alive) {
          return;
        }
        setBooking(b);
        const resumed = Boolean(current && b._id === current._id);
        setRequested(resumed ? resumeWarehouseStep(b) : 'details');
        if (resumed && current?.item?.name) {
          notify('We picked up where you left off.');
        }
      } catch (error) {
        if (alive) {
          setLoadError(warehouseErrorMessage(error, 'Could not open your storage booking'));
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [bookingId, openPaid, reloadKey, rootCategoryId]);

  // Back from the payment page (or a failed payment): refresh the booking.
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return undefined;
      }
      const current = bookingRef.current;
      if (!current?._id) {
        return undefined;
      }
      let alive = true;
      WarehouseApi.get(current._id)
        .then(b => {
          if (!alive || !b) {
            return;
          }
          if (PAID_BOOKING_STATUSES.includes(b.bookingStatus ?? '')) {
            openPaid(b._id);
            return;
          }
          setBooking(b);
        })
        .catch(() => undefined);
      return () => {
        alive = false;
      };
    }, [openPaid]),
  );

  const step = useMemo(
    () => (booking ? allowedWarehouseStep(booking, requested) : requested),
    [booking, requested],
  );

  const viewCategory = useMemo(
    () => (pendingCategory ? { ...booking?.category, ...pendingCategory } : booking?.category),
    [booking?.category, pendingCategory],
  );

  const onBookingChange = useCallback((next?: WarehouseBooking | null) => {
    if (next) {
      setBooking(next);
    }
  }, []);

  const back = useCallback(() => {
    if (step === 'location') {
      setRequested('details');
    } else if (step === 'review' || step === 'pricing') {
      setRequested('location');
    } else {
      navigation.goBack();
    }
  }, [navigation, step]);

  // Android back button follows the steps, like the header back.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (step === 'details') {
          return false;
        }
        back();
        return true;
      });
      return () => sub.remove();
    }, [back, step]),
  );

  if (loadError) {
    return (
      <View style={s.screen}>
        <WarehouseHeader title="Move to Warehouse" onBack={() => navigation.goBack()} />
        <View style={s.center}>
          <Text style={{ color: WH.text, textAlign: 'center', marginBottom: 16 }}>{loadError}</Text>
          <PrimaryButton label="Try again" onPress={() => setReloadKey(k => k + 1)} style={{ alignSelf: 'stretch' }} />
        </View>
      </View>
    );
  }

  if (!booking) {
    return (
      <View style={s.screen}>
        <WarehouseHeader title="Move to Warehouse" onBack={() => navigation.goBack()} />
        <View style={s.center}>
          <ActivityIndicator size="large" color={WH.primary} />
        </View>
      </View>
    );
  }

  if (step === 'pricing') {
    return (
      <View style={s.screen}>
        <PriceLoadingStep
          booking={booking}
          onCancel={() => setRequested('location')}
          onDone={(b, notices) => {
            onBookingChange(b);
            notifyAll(notices);
            setRequested('review');
          }}
        />
      </View>
    );
  }

  return (
    <View style={s.screen}>
      <WarehouseHeader title={TITLES[step]} onBack={back} />
      <WarehouseStepper current={STEP_INDEX[step]} allDone={step === 'review'} />

      {step === 'details' ? (
        <ItemDetailsStep
          key={booking._id}
          booking={booking}
          category={viewCategory}
          onChangeCategory={() => setCategoryOpen(true)}
          onBookingChange={onBookingChange}
          onNext={() => {
            setPendingCategory(null);
            setRequested('location');
          }}
        />
      ) : null}
      {step === 'location' ? (
        <PickupLocationStep
          key={booking._id}
          booking={booking}
          onBookingChange={onBookingChange}
          onNext={() => setRequested('pricing')}
        />
      ) : null}
      {step === 'review' ? (
        <ReviewPayStep
          booking={booking}
          onBookingChange={onBookingChange}
          onEditStep={target => (target === 'done' ? openPaid(booking._id) : setRequested(target))}
          onPay={session =>
            openPaymentWebView(navigation, {
              session,
              paymentFlow: 'warehouse',
              warehouseBookingId: booking._id,
            })
          }
        />
      ) : null}

      <CategoryPickerSheet
        visible={categoryOpen}
        onClose={() => setCategoryOpen(false)}
        initialRootId={viewCategory?.rootCategoryId ?? null}
        onSelect={setPendingCategory}
      />
    </View>
  );
};
