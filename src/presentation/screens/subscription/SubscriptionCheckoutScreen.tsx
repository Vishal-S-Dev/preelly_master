import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  LayoutAnimation,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  UIManager,
  View,
} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import Animated, { FadeIn } from 'react-native-reanimated';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../navigation/types';
import { SubscriptionApi, toSubscriptionError } from '../../../data/api/SubscriptionApi';
import { PaymentApi } from '../../../data/api/PaymentApi';
import { SubscriptionCheckoutSummary } from '../../../types/subscription.types';
import { openPaymentWebView } from '../../../utils/openPaymentWebView';
import {
  COUPON_ERROR_CODES,
  PACKAGE_GONE_CODES,
  boostRows,
  money,
  pad2,
} from '../../../utils/subscriptionUtils';
import { useStableSafeAreaInsets } from '../../hooks/useStableSafeAreaInsets';
import { FooterButton, StateView, SubscriptionHeader } from './SubscriptionParts';
import { SUB_COLORS, subStyles as s } from './subscriptionStyles';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

type Props = NativeStackScreenProps<RootStackParamList, 'SubscriptionCheckout'>;

/**
 * Subscription checkout — laid out like the app's BuyPackageScreen ("Secure
 * Checkout", tinted add-on card, Order Summary, Apply Discount Code, fixed Pay
 * button). Pricing is the server's (GET …/checkout/summary), payment goes through
 * POST /api/payment/subscription/initiate → payment WebView.
 */
export const SubscriptionCheckoutScreen: React.FC<Props> = ({ navigation, route }) => {
  const insets = useStableSafeAreaInsets();
  const { subscriptionId, categoryId } = route.params;

  // Priced without a coupon; `couponSummary` is the same package priced with the applied coupon.
  const [baseSummary, setBaseSummary] = useState<SubscriptionCheckoutSummary | null>(null);
  const [couponSummary, setCouponSummary] = useState<SubscriptionCheckoutSummary | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadError, setLoadError] = useState('');
  const [reload, setReload] = useState(0);
  const [categoryLabel, setCategoryLabel] = useState('');

  const [discountOpen, setDiscountOpen] = useState(false);
  const [discountCode, setDiscountCode] = useState('');
  const [couponError, setCouponError] = useState('');
  const [applyingCoupon, setApplyingCoupon] = useState(false);
  const [paying, setPaying] = useState(false);
  const payingLock = useRef(false);

  const backToPackages = useCallback(() => {
    navigation.navigate('SubscriptionPackages', { categoryId });
  }, [categoryId, navigation]);

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    setCouponSummary(null);
    SubscriptionApi.getCheckoutSummary({ subscriptionId, categoryId })
      .then(data => {
        if (!cancelled) {
          setBaseSummary(data);
          setStatus('ready');
        }
      })
      .catch(error => {
        if (!cancelled) {
          setLoadError(toSubscriptionError(error, 'We could not load this package.').message);
          setStatus('error');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [subscriptionId, categoryId, reload]);

  // Display name of the category the package is bought for ("Property › For Rent").
  useEffect(() => {
    let cancelled = false;
    SubscriptionApi.getCategories()
      .then(roots => {
        if (cancelled) {
          return;
        }
        for (const root of roots) {
          if (root.id === categoryId) {
            setCategoryLabel(root.name);
            return;
          }
          const sub = root.subcategories.find(c => c.id === categoryId);
          if (sub) {
            setCategoryLabel(`${root.name} › ${sub.name}`);
            return;
          }
        }
      })
      .catch(() => undefined); // label is informational only
    return () => {
      cancelled = true;
    };
  }, [categoryId]);

  const summary = couponSummary ?? baseSummary;
  const boosts = useMemo(() => (summary ? boostRows(summary) : []), [summary]);
  const currency = summary?.currency || 'AED';
  const aed = (value?: number | null) => `${currency} ${money(value)}`;

  const handleApplyDiscount = useCallback(async () => {
    const code = discountCode.trim().toUpperCase();
    if (!code || applyingCoupon) {
      return;
    }
    setCouponError('');
    setApplyingCoupon(true);
    try {
      const priced = await SubscriptionApi.getCheckoutSummary({
        subscriptionId,
        categoryId,
        couponCode: code,
      });
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      setCouponSummary(priced);
    } catch (error) {
      // The API returns the exact reason (expired, limit reached, not applicable…).
      setCouponSummary(null);
      setCouponError(toSubscriptionError(error, 'This coupon could not be applied').message);
    } finally {
      setApplyingCoupon(false);
    }
  }, [applyingCoupon, categoryId, discountCode, subscriptionId]);

  const handleRemoveCoupon = useCallback(() => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setCouponSummary(null);
    setCouponError('');
    setDiscountCode('');
  }, []);

  const handlePay = useCallback(async () => {
    if (!summary || payingLock.current) {
      return;
    }
    payingLock.current = true;
    setPaying(true);
    const couponCode = couponSummary?.couponCode ?? null;
    try {
      const session = await PaymentApi.initiateSubscriptionPayment({
        subscriptionId,
        categoryId,
        couponCode,
      });
      // The server re-prices at payment time. If that differs from what is shown,
      // show the new total instead of sending the user to pay an amount they haven't seen.
      if (session.amount != null && Math.abs(Number(session.amount) - Number(summary.amount)) >= 0.01) {
        const fresh = await SubscriptionApi.getCheckoutSummary({
          subscriptionId,
          categoryId,
          couponCode,
        });
        if (couponSummary) {
          setCouponSummary(fresh);
        } else {
          setBaseSummary(fresh);
        }
        Alert.alert('Price updated', 'The price was updated. Please review the new total and pay again.');
        return;
      }
      openPaymentWebView(navigation, { session, paymentFlow: 'subscription' });
    } catch (error) {
      const err = toSubscriptionError(error, 'Could not start payment');
      if (err.code && COUPON_ERROR_CODES.includes(err.code)) {
        // The coupon stopped applying since it was checked — drop it and show the full price.
        setCouponSummary(null);
        setDiscountOpen(true);
        setCouponError(err.message);
        Alert.alert('Discount code', err.message);
      } else if (err.code && PACKAGE_GONE_CODES.includes(err.code)) {
        Alert.alert('Package unavailable', err.message, [{ text: 'OK', onPress: backToPackages }]);
      } else {
        Alert.alert('Payment', err.message);
      }
    } finally {
      payingLock.current = false;
      setPaying(false);
    }
  }, [backToPackages, categoryId, couponSummary, navigation, subscriptionId, summary]);

  const header = (
    <SubscriptionHeader
      title="Subscription"
      onBack={() => navigation.goBack()}
      onRight={() =>
        Alert.alert(
          'Secure Checkout',
          'Review your plan and apply a discount code before payment. Your plan is activated once the payment is confirmed.',
        )
      }
    />
  );

  if (status === 'loading') {
    return (
      <View style={s.screen}>
        {header}
        <View style={[s.centerWrap, { flex: 1 }]}>
          <ActivityIndicator size="large" color={SUB_COLORS.primary} />
        </View>
      </View>
    );
  }

  if (status === 'error' || !summary) {
    return (
      <View style={s.screen}>
        {header}
        <StateView
          icon="alert-circle-outline"
          tone="error"
          title="This package can't be checked out"
          message={loadError}
          actionLabel="Retry"
          onAction={() => setReload(n => n + 1)}
        />
        <Pressable onPress={backToPackages} hitSlop={8} style={{ alignSelf: 'center' }}>
          <Text style={s.linkText}>Back to packages</Text>
        </Pressable>
      </View>
    );
  }

  const hasDiscount = summary.discountAmount > 0;
  const canPay = summary.amount > 0;

  return (
    <KeyboardAvoidingView style={s.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {header}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 150 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={s.secureTitle}>Secure Checkout</Text>

        {/* Plan being bought — tinted card like BuyPackage's add-on card */}
        <View style={s.planBox}>
          <View style={s.planBoxHeader}>
            <View style={s.planBoxIcon}>
              <Icon name="crown-outline" size={22} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.planBoxTitle}>{summary.planName}</Text>
              <Text style={s.planBoxSub} numberOfLines={1}>
                {categoryLabel || summary.pricingGroupLabel}
              </Text>
            </View>
            <View>
              <Text style={s.planBoxPrice}>{aed(summary.monthlyPrice)}</Text>
              <Text style={s.planBoxPer}>per month</Text>
            </View>
          </View>
          <View style={s.planBoxDivider} />
          {boosts.map(row => (
            <View key={row.label} style={s.bulletRow}>
              <View style={s.bulletDot} />
              <Text style={s.bulletText}>{row.label}</Text>
              <Text style={s.bulletValue}>{pad2(row.value)}</Text>
            </View>
          ))}
          <View style={s.bulletRow}>
            <View style={s.bulletDot} />
            <Text style={[s.bulletText, { fontWeight: '700' }]}>Total promotes / month</Text>
            <Text style={s.bulletValue}>{pad2(summary.totalPromotes)}</Text>
          </View>
          {summary.periodDays || summary.pricingGroupLabel ? (
            <Text style={s.planBoxFoot}>
              {summary.periodDays ? `Valid for ${summary.periodDays} days from activation. ` : ''}
              {summary.pricingGroupLabel
                ? `Boosts can be used on your ${summary.pricingGroupLabel} listings.`
                : ''}
            </Text>
          ) : null}
        </View>

        <Text style={s.sectionTitle}>Order Summary</Text>
        <View style={s.orderRow}>
          <Text style={s.orderLabel}>Plan ({summary.planName})</Text>
          <Text style={s.orderValue}>{aed(summary.monthlyPrice)}</Text>
        </View>
        {hasDiscount ? (
          <Animated.View entering={FadeIn.duration(200)}>
            <View style={s.orderRow}>
              <Text style={s.orderDiscount}>Discount ({summary.couponCode})</Text>
              <Text style={s.orderDiscount}>− {aed(summary.discountAmount)}</Text>
            </View>
            <View style={s.orderRow}>
              <Text style={s.orderLabel}>Price after discount</Text>
              <Text style={s.orderValue}>{aed(summary.subtotal)}</Text>
            </View>
          </Animated.View>
        ) : null}
        {summary.vatPercentage > 0 ? (
          <View style={s.orderRow}>
            <Text style={s.orderLabel}>VAT {summary.vatPercentage}%</Text>
            <Text style={s.orderValue}>{aed(summary.vatAmount)}</Text>
          </View>
        ) : null}

        {couponSummary ? (
          <View style={s.couponApplied}>
            <Icon name="check-circle" size={18} color={SUB_COLORS.success} />
            <View style={{ flex: 1 }}>
              <Text style={s.couponAppliedTitle} numberOfLines={1}>
                {couponSummary.couponCode} applied
              </Text>
              <Text style={s.couponAppliedSub} numberOfLines={1}>
                You save {aed(couponSummary.discountAmount)}
              </Text>
            </View>
            <Pressable
              onPress={handleRemoveCoupon}
              disabled={paying}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Remove discount code"
            >
              <Icon name="close" size={18} color={SUB_COLORS.success} />
            </Pressable>
          </View>
        ) : discountOpen ? (
          <Animated.View entering={FadeIn.duration(200)}>
            <View style={s.discountRow}>
              <TextInput
                value={discountCode}
                onChangeText={text => {
                  setDiscountCode(text.toUpperCase());
                  if (couponError) {
                    setCouponError('');
                  }
                }}
                onSubmitEditing={handleApplyDiscount}
                autoFocus
                returnKeyType="done"
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={20}
                placeholder="Enter discount code"
                placeholderTextColor={SUB_COLORS.meta}
                accessibilityLabel="Discount code"
                style={[s.discountInput, couponError ? s.discountInputError : null]}
              />
              <Pressable
                onPress={handleApplyDiscount}
                disabled={!discountCode.trim() || applyingCoupon}
                style={[s.discountApply, (!discountCode.trim() || applyingCoupon) && s.btnDisabled]}
                accessibilityRole="button"
              >
                {applyingCoupon ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={s.discountApplyText}>Apply</Text>
                )}
              </Pressable>
            </View>
            {couponError ? <Text style={s.couponError}>{couponError}</Text> : <View style={{ height: 6 }} />}
          </Animated.View>
        ) : (
          <Pressable
            onPress={() => {
              LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
              setDiscountOpen(true);
            }}
            hitSlop={8}
            accessibilityRole="button"
          >
            <Text style={s.discountLink}>Apply Discount Code</Text>
          </Pressable>
        )}

        <View style={s.orderDivider} />
        {hasDiscount && baseSummary ? (
          <View style={s.orderRow}>
            <Text style={[s.orderLabel, s.orderMuted]}>Original amount</Text>
            <Text style={[s.orderValue, s.orderMuted, s.strike]}>{aed(baseSummary.amount)}</Text>
          </View>
        ) : null}
        <View style={s.orderRow}>
          <Text style={s.totalLabel}>Total</Text>
          <Text style={s.totalValue}>{aed(summary.amount)}</Text>
        </View>
      </ScrollView>

      <FooterButton
        label={paying ? 'Redirecting…' : `Pay ${aed(summary.amount)}`}
        icon="lock-outline"
        loading={paying}
        disabled={!canPay || applyingCoupon}
        onPress={handlePay}
        note="Your plan is activated once the payment is confirmed."
        error={canPay ? undefined : `The total must be more than ${currency} 0 to pay online.`}
      />
    </KeyboardAvoidingView>
  );
};
