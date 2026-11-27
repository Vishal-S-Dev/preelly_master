import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Linking,
  Platform,
  Pressable,
  Text,
  View,
} from 'react-native';
import { WebView, WebViewNavigation } from 'react-native-webview';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../navigation/types';
import { paymentService } from '../../../services/payment.service';
import {
  buildCcavenueCheckoutHtml,
  isGatewayReturnUrl,
  isPaymentResultPageUrl,
} from '../../../utils/paymentUtils';
import { PaymentLoader } from '../../components/payment/PaymentLoader';
import { useStableSafeAreaInsets } from '../../hooks/useStableSafeAreaInsets';
import { PAYMENT_COLORS, paymentStyles } from './paymentStyles';

type Props = NativeStackScreenProps<RootStackParamList, 'PaymentWebView'>;

const isIgnorableNavUrl = (url?: string | null) => {
  if (!url) {
    return true;
  }
  const lower = url.toLowerCase();
  return (
    lower.startsWith('about:') ||
    lower.startsWith('data:') ||
    lower.startsWith('blob:')
  );
};

const isWebUrl = (url: string) => /^https?:\/\//i.test(url);

/**
 * Payment gateway WebView — follows whichever gateway the API answered with:
 *
 * - N-Genius: open `paymentUrl` (hosted page). N-Genius sends the shopper to
 *   {API}/api/payment/network/return|cancel/:orderId, the API verifies the
 *   order and redirects to the website result page.
 * - CCAvenue: POST encRequest + access_code to `paymentUrl` (the website's
 *   hidden form). CCAvenue posts back to {API}/api/payment/ccavenue/callback,
 *   which redirects to the same website result page.
 *
 * Either way the app intercepts the result-page redirect and shows its own
 * result screen, with the status read from the API.
 */
export const PaymentWebViewScreen: React.FC<Props> = ({ navigation, route }) => {
  const insets = useStableSafeAreaInsets();
  const { session, closeCreatePost, paymentFlow, productId, warehouseBookingId } = route.params;
  const [progress, setProgress] = useState(0);
  const [loading, setLoading] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const [webError, setWebError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const handledRef = useRef(false);
  /** True once the hosted payment page has loaded at least once. */
  const gatewayLoadedRef = useRef(false);
  /** True once N-Genius has sent the shopper back to our API. */
  const returnedRef = useRef(false);
  const webRef = useRef<WebView>(null);

  const source = useMemo(
    () =>
      session.gateway === 'ccavenue'
        ? // about:blank base: no network request for the wrapper page itself.
          { html: buildCcavenueCheckoutHtml(session), baseUrl: 'about:blank' }
        : { uri: session.paymentUrl },
    [session],
  );

  const finishWithTransaction = useCallback(async () => {
    if (handledRef.current) {
      return;
    }
    handledRef.current = true;
    webRef.current?.stopLoading();
    setVerifying(true);
    try {
      const tx = await paymentService.waitForTransactionStatus(session.orderId);
      const common = {
        orderId: tx.orderId || session.orderId,
        transactionId: tx.transactionId,
        amount: tx.amount || session.amount,
        currency: tx.currency,
        status: tx.status,
        message: tx.failureReason,
        closeCreatePost,
        paymentFlow,
        productId,
      };

      if (tx.status === 'SUCCESS' && paymentFlow === 'warehouse' && warehouseBookingId) {
        // Storage booking paid → its "Pickup booked" page (web redirects the same way).
        navigation.replace('WarehouseBooking', { bookingId: warehouseBookingId });
      } else if (tx.status === 'SUCCESS') {
        navigation.replace('PaymentSuccess', common);
      } else if (tx.status === 'CANCELLED') {
        navigation.replace('PaymentCancelled', common);
      } else if (tx.status === 'PENDING' || tx.status === 'UNKNOWN') {
        navigation.replace('PaymentPending', common);
      } else {
        navigation.replace('PaymentFailed', common);
      }
    } catch {
      navigation.replace('PaymentPending', {
        orderId: session.orderId,
        amount: session.amount,
        closeCreatePost,
        paymentFlow,
        productId,
        message: 'We are confirming your payment. Please check again shortly.',
      });
    } finally {
      setVerifying(false);
    }
  }, [closeCreatePost, navigation, paymentFlow, productId, session.amount, session.orderId, warehouseBookingId]);

  /**
   * Returns false when the WebView must not load `url` (the website result
   * page, or a non-web link handed to the OS).
   */
  const handleNavigationUrl = useCallback(
    (url?: string | null): boolean => {
      if (!url || isIgnorableNavUrl(url)) {
        return true;
      }
      if (handledRef.current) {
        return false;
      }
      if (isPaymentResultPageUrl(url)) {
        void finishWithTransaction();
        return false;
      }
      if (isGatewayReturnUrl(url)) {
        // Let the API's return/cancel endpoint load: it verifies the order with
        // N-Genius and records the outcome before redirecting.
        returnedRef.current = true;
        return true;
      }
      if (!isWebUrl(url)) {
        // e.g. bank app deep links during 3-D Secure.
        Linking.openURL(url).catch(() => undefined);
        return false;
      }
      return true;
    },
    [finishWithTransaction],
  );

  const onNavChange = useCallback(
    (navState: WebViewNavigation) => {
      const { url } = navState;
      if (!url || handledRef.current) {
        return;
      }
      // Android may not report server redirects to onShouldStartLoadWithRequest.
      if (isPaymentResultPageUrl(url)) {
        void finishWithTransaction();
        return;
      }
      // API return endpoint finished loading without redirecting (e.g. error page).
      if (isGatewayReturnUrl(url) && !navState.loading) {
        void finishWithTransaction();
      }
    },
    [finishWithTransaction],
  );

  const onCancel = useCallback(() => {
    if (handledRef.current || verifying) {
      return;
    }
    Alert.alert(
      'Cancel payment?',
      'Your payment may still be processing. You can check Transactions later.',
      [
        { text: 'Continue payment', style: 'cancel' },
        {
          text: 'Leave',
          style: 'destructive',
          onPress: () => {
            handledRef.current = true;
            navigation.replace('PaymentCancelled', {
              orderId: session.orderId,
              amount: session.amount,
              closeCreatePost,
              paymentFlow,
              productId,
              message: 'You cancelled the payment.',
            });
          },
        },
      ],
    );
  }, [closeCreatePost, navigation, paymentFlow, productId, session.amount, session.orderId, verifying]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onCancel();
      return true;
    });
    return () => sub.remove();
  }, [onCancel]);

  const retryPaymentPage = useCallback(() => {
    if (returnedRef.current) {
      // Already back from N-Genius — re-check the order instead of reopening it.
      void finishWithTransaction();
      return;
    }
    handledRef.current = false;
    gatewayLoadedRef.current = false;
    setWebError(null);
    setLoading(true);
    setProgress(0);
    setReloadKey(key => key + 1);
  }, [finishWithTransaction]);

  /**
   * Only a failure to open the hosted payment page is fatal. After the shopper
   * is back from N-Genius, any load error (e.g. an unreachable website result
   * page) just means: verify the order with the API.
   */
  const onWebViewError = useCallback(
    (event?: {
      nativeEvent?: { description?: string; code?: number; domain?: string; url?: string };
    }) => {
      if (handledRef.current) {
        return;
      }
      if (returnedRef.current) {
        void finishWithTransaction();
        return;
      }
      if (gatewayLoadedRef.current) {
        return;
      }
      const native = event?.nativeEvent;
      if (__DEV__) {
        console.warn('[PaymentWebView] load error', {
          code: native?.code,
          domain: native?.domain,
          description: native?.description,
          url: native?.url,
        });
      }
      setWebError(
        native?.description
          ? `Unable to open the payment page. ${native.description}`
          : 'Unable to load the payment page. Check your connection.',
      );
    },
    [finishWithTransaction],
  );

  if (verifying) {
    return (
      <View style={[paymentStyles.screen, { paddingTop: insets.top }]}>
        <PaymentLoader message="Verifying payment with bank…" />
      </View>
    );
  }

  return (
    <View style={[paymentStyles.screen, { paddingTop: insets.top }]}>
      <View style={paymentStyles.header}>
        <Pressable
          onPress={onCancel}
          style={paymentStyles.headerBtn}
          accessibilityRole="button"
          accessibilityLabel="Close payment"
        >
          <Icon name="close" size={24} color={PAYMENT_COLORS.text} />
        </Pressable>
        <Text style={paymentStyles.headerTitle}>Secure Payment</Text>
        <Pressable
          onPress={retryPaymentPage}
          style={paymentStyles.headerBtn}
          accessibilityRole="button"
          accessibilityLabel="Reload"
        >
          <Icon name="refresh" size={22} color={PAYMENT_COLORS.navy} />
        </Pressable>
      </View>

      <View style={paymentStyles.progressTrack}>
        <View
          style={[
            paymentStyles.progressFill,
            { width: `${Math.max(2, Math.round(progress * 100))}%` },
          ]}
        />
      </View>

      {webError ? (
        <View style={paymentStyles.center}>
          <Text style={paymentStyles.errorText}>{webError}</Text>
          <Pressable onPress={retryPaymentPage}>
            <Text style={paymentStyles.linkBtnText}>Retry</Text>
          </Pressable>
        </View>
      ) : (
        <View style={{ flex: 1 }}>
          <WebView
            ref={webRef}
            key={`${session.gateway}-${reloadKey}`}
            originWhitelist={['*']}
            source={source}
            onLoadProgress={e => setProgress(e.nativeEvent.progress)}
            onLoadStart={() => setLoading(true)}
            onLoadEnd={(event: { nativeEvent?: { url?: string } }) => {
              setLoading(false);
              // The CCAvenue wrapper (about:blank) loading doesn't count as the gateway.
              if (!/^about:/i.test(event.nativeEvent?.url ?? '')) {
                gatewayLoadedRef.current = true;
              }
            }}
            onNavigationStateChange={onNavChange}
            onShouldStartLoadWithRequest={request =>
              handleNavigationUrl(request.url)
            }
            onError={onWebViewError}
            startInLoadingState
            javaScriptEnabled
            domStorageEnabled
            thirdPartyCookiesEnabled
            sharedCookiesEnabled
            setSupportMultipleWindows={false}
            mixedContentMode="compatibility"
            allowsInlineMediaPlayback
            allowsBackForwardNavigationGestures={false}
            cacheEnabled={false}
            style={{ flex: 1, opacity: loading ? 0.9 : 1 }}
            {...(Platform.OS === 'android'
              ? {
                  nestedScrollEnabled: true,
                  overScrollMode: 'never' as const,
                }
              : {})}
          />
          {loading ? (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: 24,
                alignSelf: 'center',
              }}
            >
              <ActivityIndicator color={PAYMENT_COLORS.primary} />
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
};
