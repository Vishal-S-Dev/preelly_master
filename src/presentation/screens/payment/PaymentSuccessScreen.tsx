import React, { useCallback, useEffect, useState } from 'react';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { paymentService } from '../../../services/payment.service';
import { RootStackParamList } from '../../navigation/types';
import { hasPickDrop } from '../delivery/OrderDeliveryScreen';
import { PaymentResultView } from './PaymentResultView';

type Props = NativeStackScreenProps<RootStackParamList, 'PaymentSuccess'>;

export const PaymentSuccessScreen: React.FC<Props> = ({ navigation, route }) => {
  const { orderId, amount, transactionId, closeCreatePost, message, paymentFlow } = route.params;

  const goHome = useCallback(() => {
    if (closeCreatePost) {
      navigation.reset({
        index: 0,
        routes: [{ name: 'MainTabs' }],
      });
      return;
    }
    navigation.popToTop();
    navigation.navigate('MainTabs');
  }, [closeCreatePost, navigation]);

  // Subscription purchase → the user's plan, with the "you're subscribed" banner
  // (website: /dashboard/subscription?purchased=<orderId>).
  const viewPlan = useCallback(() => {
    navigation.reset({
      index: 1,
      routes: [
        { name: 'MainTabs' },
        { name: 'SubscriptionPlan', params: { purchasedOrderId: orderId } },
      ],
    });
  }, [navigation, orderId]);

  // Cart purchase with Pick & Drop: a Lalamove courier is booked for it, so offer
  // tracking (web: "You can track the driver from your order page").
  const [withDelivery, setWithDelivery] = useState(false);
  useEffect(() => {
    if (paymentFlow !== 'cart' || !orderId) {
      return undefined;
    }
    let cancelled = false;
    paymentService
      .getTransaction(orderId)
      .then(tx => {
        if (!cancelled) {
          setWithDelivery(hasPickDrop(tx));
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [orderId, paymentFlow]);

  const trackDelivery = useCallback(() => {
    navigation.reset({
      index: 1,
      routes: [{ name: 'MainTabs' }, { name: 'OrderDelivery', params: { orderId } }],
    });
  }, [navigation, orderId]);

  const viewTx = useCallback(() => {
    // `replace` used to leave whatever screen led into this payment flow (e.g. Cart) directly
    // beneath PaymentHistory, so backing out of Transactions landed back on Cart instead of Home.
    // Resetting the stack to Home -> PaymentHistory makes Home the correct back destination.
    navigation.reset({
      index: 1,
      routes: [{ name: 'MainTabs' }, { name: 'PaymentHistory' }],
    });
  }, [navigation]);

  return (
    <PaymentResultView
      kind="success"
      title="Payment Successful"
      subtitle={
        message ||
        (paymentFlow === 'cart'
          ? 'Your purchase was completed successfully. The seller will be notified.'
          : paymentFlow === 'boost'
            ? 'Your ad has been boosted and is now getting extra visibility.'
            : paymentFlow === 'subscription'
              ? 'Your subscription is active. Your boost credits are ready to use.'
              : 'Your payment was completed successfully. An invoice is available in Transactions.')
      }
      orderId={orderId}
      amount={amount}
      transaction={{
        id: transactionId || orderId,
        orderId,
        transactionId,
        amount: amount ?? 0,
        currency: route.params.currency || 'AED',
        status: 'SUCCESS',
        raw: {},
      }}
      showInvoice
      {...(paymentFlow === 'subscription'
        ? { onRetry: viewPlan, retryLabel: 'View my plan' }
        : withDelivery
          ? { onRetry: trackDelivery, retryLabel: 'Track delivery' }
          : {})}
      onHome={goHome}
      onViewTransactions={viewTx}
    />
  );
};
