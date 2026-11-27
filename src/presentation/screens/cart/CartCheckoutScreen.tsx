import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BuyerCouponApi } from '../../../data/api/BuyerCouponApi';
import { CartApi } from '../../../data/api/CartApi';
import { CheckoutServiceApi } from '../../../data/api/CheckoutServiceApi';
import { ProductApi } from '../../../data/api/ProductApi';
import {
  PAY_PREELLY_FEATURES,
  PAY_VIA_PREELLY_FEE,
  PICK_DROP_FEATURES,
  PICK_DROP_FEE,
} from '../../../constants/cartCheckoutConstants';
import {
  BuyerCouponValidation,
  CartItem,
  CartPopulatedProduct,
  CheckoutService,
  DeliveryPriceCalculation,
  PickDropInfo,
  PreellyPayInfo,
} from '../../../types/cartCheckout.types';
import { formatAed } from '../../../utils/checkoutTotals';
import {
  buildSelectedServiceRows,
  computeCartCheckoutTotals,
  formatCartDate,
  kindOfCheckoutService,
  resolveCartProduct,
  resolveCartProductId,
  resolveCategoryLabel,
  resolveListingPrice,
  serviceHighlights,
} from '../../../utils/cartCheckoutUtils';
import { resolveListingPriceAmount } from '../../../utils/listingPrice';
import { resolveMediaUrl } from '../../../utils/mediaUrl';
import { openPaymentWebView } from '../../../utils/openPaymentWebView';
import { PaymentRequestError } from '../../../utils/paymentUtils';
import { PickDropModal } from '../../components/cart/PickDropModal';
import { PreellyPayModal } from '../../components/cart/PreellyPayModal';
import { usePayment } from '../../hooks/usePayment';
import { RootStackParamList } from '../../navigation/types';
import { cartCheckoutStyles as styles } from './cartCheckoutStyles';

type Props = NativeStackScreenProps<RootStackParamList, 'CartCheckout'>;

const toCartProduct = (raw: unknown): CartPopulatedProduct | null => {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const p = raw as Record<string, unknown>;
  const id = String(p._id ?? p.id ?? '');
  if (!id) {
    return null;
  }
  return {
    _id: id,
    id,
    title: typeof p.title === 'string' ? p.title : undefined,
    images: Array.isArray(p.images) ? (p.images as string[]) : undefined,
    video: typeof p.video === 'string' ? p.video : undefined,
    // `raw` is either a cart-populated product (real field: `productPrice`) or a `ProductDTO`
    // from `ProductApi.getProductById` (real field: `productPriceValue`) — resolve both before
    // falling back to the legacy `price` field (never the placeholder value it's left at).
    productPrice:
      resolveListingPriceAmount({
        productPrice: typeof p.productPrice === 'number' ? p.productPrice : undefined,
        productPriceValue: typeof p.productPriceValue === 'number' ? p.productPriceValue : undefined,
        price: typeof p.price === 'number' ? p.price : undefined,
      }) ?? undefined,
    price: typeof p.price === 'number' ? p.price : undefined,
    year: (p.year as string | number | undefined) ?? undefined,
    kilometers: (p.kilometers as string | number | undefined) ?? undefined,
    mileage: (p.mileage as string | number | undefined) ?? undefined,
    condition: typeof p.condition === 'string' ? p.condition : undefined,
    category: p.category as CartPopulatedProduct['category'],
    subcategory: p.subcategory as CartPopulatedProduct['subcategory'],
    features: p.features as CartPopulatedProduct['features'],
    productMultiAttributes:
      p.productMultiAttributes as CartPopulatedProduct['productMultiAttributes'],
  };
};

const hydrateCartItemProduct = async (cartItem: CartItem): Promise<CartItem> => {
  if (cartItem.productId && typeof cartItem.productId === 'object') {
    return cartItem;
  }
  const productId = resolveCartProductId(cartItem);
  if (!productId) {
    return cartItem;
  }
  try {
    const product = await ProductApi.getProductById(productId);
    const mapped = toCartProduct(product);
    if (!mapped) {
      return cartItem;
    }
    return { ...cartItem, productId: mapped };
  } catch {
    return cartItem;
  }
};

const priceLabel = (svc: CheckoutService): string => {
  if (svc.priceType === 'FREE') {
    return 'Free';
  }
  const amount = Number(svc.price ?? 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (svc.priceType === 'STARTING_FROM') {
    return `Starts with AED ${amount}`;
  }
  return `AED ${amount}`;
};

export const CartCheckoutScreen: React.FC<Props> = ({ navigation, route }) => {
  const insets = useSafeAreaInsets();
  const productIdParam = route.params?.productId;
  const preellyApprovedParam = Boolean(route.params?.preellyApproved);
  const preellyDeclinedParam = Boolean(route.params?.preellyDeclined);
  const preellyConditionsParam = route.params?.preellyConditions ?? [];
  const preellyCommentParam = route.params?.preellyComment ?? '';
  const payingLock = useRef(false);
  const { loading: paying, initiateCheckout, setError } = usePayment();

  const [loading, setLoading] = useState(true);
  const [item, setItem] = useState<CartItem | null>(null);
  const [services, setServices] = useState<CheckoutService[]>([]);

  const [payPreelly, setPayPreelly] = useState(preellyApprovedParam && !preellyDeclinedParam);
  const [pickDrop, setPickDrop] = useState(false);
  const [simpleSelected, setSimpleSelected] = useState<Set<string>>(new Set());
  const [preellyInfo, setPreellyInfo] = useState<PreellyPayInfo>({
    conditions: preellyDeclinedParam ? [] : preellyConditionsParam,
    comment: preellyDeclinedParam ? '' : preellyCommentParam,
  });
  const [pickDropInfo, setPickDropInfo] = useState<PickDropInfo | null>(null);

  const [preellyModalOpen, setPreellyModalOpen] = useState(false);
  const [pickDropModalOpen, setPickDropModalOpen] = useState(false);

  const [showDiscount, setShowDiscount] = useState(false);
  const [discountCode, setDiscountCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<BuyerCouponValidation | null>(null);
  const [couponError, setCouponError] = useState('');
  const [applyingCoupon, setApplyingCoupon] = useState(false);

  // When chat sends approved conditions, persist them into checkout state.
  useEffect(() => {
    if (preellyDeclinedParam || !preellyApprovedParam) {
      return;
    }
    setPayPreelly(true);
    setPreellyInfo({
      conditions: Array.isArray(preellyConditionsParam) ? preellyConditionsParam : [],
      comment: typeof preellyCommentParam === 'string' ? preellyCommentParam : '',
    });
  }, [preellyApprovedParam, preellyCommentParam, preellyConditionsParam, preellyDeclinedParam]);

  const loadCart = useCallback(async () => {
    setLoading(true);
    try {
      const [cartItems, checkoutServices] = await Promise.all([
        CartApi.getCart(),
        CheckoutServiceApi.listActiveCheckoutServices().catch(() => []),
      ]);
      const targetId = productIdParam ? String(productIdParam) : '';
      const picked = targetId
        ? cartItems.find(cartItem => resolveCartProductId(cartItem) === targetId)
        : cartItems[0];
      const hydrated = picked ? await hydrateCartItemProduct(picked) : null;
      setItem(hydrated);
      setServices(checkoutServices);
    } catch (error) {
      Alert.alert(
        'Cart unavailable',
        error instanceof Error ? error.message : 'Failed to load cart',
      );
      setItem(null);
    } finally {
      setLoading(false);
    }
  }, [productIdParam]);

  useEffect(() => {
    void loadCart();
  }, [loadCart]);

  // If backend already stored approved inspection conditions, mirror them in checkout.
  // Skip when buyer explicitly declined Preelly Pay from chat ("Not Interested").
  useEffect(() => {
    if (preellyDeclinedParam) {
      setPayPreelly(false);
      setPreellyInfo({ conditions: [], comment: '' });
      return;
    }
    const inspection = item?.preellyInspection;
    if (!inspection?.approved) {
      return;
    }
    const approvedConditions = Array.isArray(inspection.conditions)
      ? inspection.conditions.filter(Boolean)
      : [];
    if (!approvedConditions.length) {
      return;
    }
    setPayPreelly(true);
    setPreellyInfo({
      conditions: approvedConditions,
      comment: inspection.comment ?? '',
    });
  }, [item?.preellyInspection, preellyDeclinedParam]);

  const cartProductId = useMemo(() => resolveCartProductId(item), [item]);
  const product = useMemo(() => resolveCartProduct(item?.productId ?? null), [item?.productId]);
  const listingPrice = useMemo(
    () => resolveListingPrice(item, product),
    [item, product],
  );
  const categoryLabel = useMemo(() => resolveCategoryLabel(product), [product]);

  const preellyService = useMemo(
    () => services.find(svc => kindOfCheckoutService(svc) === 'preelly') ?? null,
    [services],
  );
  const pickDropService = useMemo(
    () => services.find(svc => kindOfCheckoutService(svc) === 'pickdrop') ?? null,
    [services],
  );

  const payPreellyFee = Number(preellyService?.price ?? PAY_VIA_PREELLY_FEE);
  const pickDropFixCost = Number(pickDropService?.price ?? PICK_DROP_FEE);

  const selectedServiceRows = useMemo(
    () =>
      buildSelectedServiceRows(services, {
        payPreelly,
        pickDrop,
        simpleSelected,
        pickDropInfo,
        preellyService,
        pickDropService,
      }),
    [
      payPreelly,
      pickDrop,
      pickDropInfo,
      pickDropService,
      preellyService,
      services,
      simpleSelected,
    ],
  );

  const totals = useMemo(
    () =>
      computeCartCheckoutTotals({
        listingPrice,
        selectedServiceRows,
        discountAmount: appliedCoupon?.discountAmount ?? 0,
      }),
    [appliedCoupon?.discountAmount, listingPrice, selectedServiceRows],
  );

  const imgSrc = useMemo(() => {
    if (!product?.images?.length) {
      if (product?.video) {
        return resolveMediaUrl(product.video) || null;
      }
      return null;
    }
    const first = product.images.find(path => !path.toLowerCase().endsWith('.mp4')) ?? product.images[0];
    return resolveMediaUrl(first) || first;
  }, [product]);

  const toggleSimple = useCallback((id: string, checked: boolean) => {
    setSimpleSelected(prev => {
      const next = new Set(prev);
      if (checked) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
  }, []);

  const handleTogglePayPreelly = useCallback((checked: boolean) => {
    if (checked) {
      setPreellyModalOpen(true);
      return;
    }
    setPayPreelly(false);
    setPreellyInfo({ conditions: [], comment: '' });
  }, []);

  const handleTogglePickDrop = useCallback((checked: boolean) => {
    if (checked) {
      setPickDropModalOpen(true);
      return;
    }
    setPickDrop(false);
    setPickDropInfo(null);
  }, []);

  const handleApplyDiscount = useCallback(async () => {
    const code = discountCode.trim().toUpperCase();
    if (!code) {
      return;
    }
    if (!selectedServiceRows.length) {
      const message = 'Select a checkout service before applying a coupon';
      setCouponError(message);
      Alert.alert('Coupon', message);
      return;
    }
    try {
      setApplyingCoupon(true);
      setCouponError('');
      const result = await BuyerCouponApi.validateFromRows(code, selectedServiceRows);
      if (!result.valid && !result.discountAmount) {
        throw new Error(result.message || 'This coupon could not be applied');
      }
      setAppliedCoupon({ ...result, couponCode: result.couponCode ?? code });
    } catch (error) {
      setAppliedCoupon(null);
      const message = error instanceof Error ? error.message : 'This coupon could not be applied';
      setCouponError(message);
      Alert.alert('Coupon', message);
    } finally {
      setApplyingCoupon(false);
    }
  }, [discountCode, selectedServiceRows]);

  const handleCheckout = useCallback(async () => {
    // Match web: block re-entry while initiate is in flight.
    if (payingLock.current || paying) {
      Alert.alert('Payment', 'Payment is already in progress. Please wait.');
      return;
    }

    const checkoutProductId = resolveCartProductId(item);
    if (!checkoutProductId) {
      Alert.alert('Checkout', 'Missing product for checkout');
      return;
    }
    // Web only checks totals.total; keep price/total guards for clearer mobile errors.
    if (listingPrice <= 0 && totals.total <= 0) {
      Alert.alert('Checkout', 'This listing does not have a valid price.');
      return;
    }
    if (totals.total <= 0) {
      Alert.alert('Checkout', 'Unable to calculate checkout total. Please try again.');
      return;
    }
    if (payPreelly && preellyInfo.conditions.length === 0) {
      Alert.alert('Pay Through Preelly', 'Select at least one condition to continue.');
      setPreellyModalOpen(true);
      return;
    }
    if (pickDrop && !pickDropInfo) {
      Alert.alert('Pick & Drop Service', 'Please complete pick-up and drop-off details.');
      setPickDropModalOpen(true);
      return;
    }

    payingLock.current = true;
    setError(null);
    try {
      // Same payload shape as web CartCheckoutPage → paymentService.initiateCheckout
      const session = await initiateCheckout({
        productId: checkoutProductId,
        services: selectedServiceRows.map(row => ({
          checkoutServiceId: row.id,
          amount: row.fee,
        })),
        couponCode: appliedCoupon?.couponCode ?? null,
        // `PickDropInfo` carries the drop coordinates as flat `lat`/`lng` (this app's own
        // internal shape), but the backend's `quotePickDropDelivery` only ever reads
        // `pickDrop.location.lat/lng` or `pickDrop.dropLatitude/dropLongitude` (the shape web
        // sends) — never a bare `lat`/`lng`. Sending `pickDropInfo` as-is left the backend
        // unable to find any coordinates at all, so it always rejected the payment with
        // "Confirm the Pick & Drop location before paying" even after the user filled in a
        // location. Re-shape at the request boundary instead of renaming the field everywhere
        // this app already reads `pickDropInfo.lat`/`.lng` (the modal, the summary card, etc).
        pickDrop: pickDropInfo
          ? {
              ...pickDropInfo,
              location: { lat: pickDropInfo.lat, lng: pickDropInfo.lng },
              dropLatitude: pickDropInfo.lat,
              dropLongitude: pickDropInfo.lng,
            }
          : null,
        preelly: payPreelly
          ? { conditions: preellyInfo.conditions, comment: preellyInfo.comment }
          : null,
      });

      if (!session?.paymentUrl) {
        throw new Error('Invalid payment session');
      }

      // RN equivalent of web `window.location.assign(paymentUrl)` → N-Genius hosted page.
      openPaymentWebView(navigation, {
        session,
        closeCreatePost: false,
        paymentFlow: 'cart',
        productId: checkoutProductId,
      });
    } catch (error) {
      // The courier price (or vehicle) changed since it was shown: show the new
      // quote and let the buyer pay again (web CartCheckoutPage, 409 DELIVERY_QUOTE_CHANGED).
      const changed =
        error instanceof PaymentRequestError && error.code === 'DELIVERY_QUOTE_CHANGED'
          ? (error.data?.delivery as DeliveryPriceCalculation | undefined)
          : undefined;
      if (changed && pickDropInfo) {
        const deliveryCost = Number(changed.pricing?.totalPrice ?? 0);
        setPickDropInfo({
          ...pickDropInfo,
          delivery: changed,
          provider: changed.provider,
          deliveryCost,
          total: Number((pickDropInfo.fixCost + deliveryCost).toFixed(2)),
          zoneName: changed.zone?.name ?? pickDropInfo.zoneName,
          zoneCode: changed.zone?.code ?? pickDropInfo.zoneCode,
          distanceKm:
            typeof changed.distance?.kilometers === 'number'
              ? changed.distance.kilometers
              : pickDropInfo.distanceKm,
        });
        Alert.alert('Delivery price updated', error instanceof Error ? error.message : '');
        return;
      }
      Alert.alert(
        'Payment',
        error instanceof Error ? error.message : 'Could not start payment',
      );
    } finally {
      payingLock.current = false;
    }
  }, [
    appliedCoupon?.couponCode,
    initiateCheckout,
    item,
    listingPrice,
    navigation,
    payPreelly,
    paying,
    pickDrop,
    pickDropInfo,
    preellyInfo.comment,
    preellyInfo.conditions,
    selectedServiceRows,
    setError,
    totals.total,
  ]);

  const renderServiceCard = (svc: CheckoutService) => {
    const kind = kindOfCheckoutService(svc);
    const selected =
      kind === 'preelly' ? payPreelly : kind === 'pickdrop' ? pickDrop : simpleSelected.has(svc.id);
    const onToggle =
      kind === 'preelly'
        ? handleTogglePayPreelly
        : kind === 'pickdrop'
          ? handleTogglePickDrop
          : (checked: boolean) => toggleSimple(svc.id, checked);

    const highlights = serviceHighlights(
      svc,
      kind === 'pickdrop' ? PICK_DROP_FEATURES : PAY_PREELLY_FEATURES,
    );

    return (
      <View key={svc.id} style={styles.serviceCard}>
        <View style={styles.serviceHeader}>
          <Pressable
            style={[styles.checkbox, selected ? styles.checkboxChecked : null]}
            onPress={() => onToggle(!selected)}
          >
            {selected ? <Icon name="check" size={14} color="#FFF" /> : null}
          </Pressable>
          <View style={{ flex: 1 }}>
            <View style={styles.serviceTitleRow}>
              <Text style={styles.serviceTitle}>{svc.serviceName}</Text>
              <Text style={styles.servicePrice}>
                {kind === 'pickdrop' && pickDropInfo
                  ? formatAed(pickDropInfo.total, 2)
                  : priceLabel(svc)}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.serviceDivider} />

        {kind === 'preelly' && payPreelly && preellyInfo.conditions.length ? (
          <>
            <View style={styles.chipsWrap}>
              {preellyInfo.conditions.map(condition => (
                <View key={condition} style={styles.conditionChip}>
                  <Icon name="check-circle" size={14} color={styles.servicePrice.color} />
                  <Text style={styles.conditionChipText}>{condition}</Text>
                </View>
              ))}
            </View>
            <Pressable onPress={() => setPreellyModalOpen(true)}>
              <Text style={styles.editLink}>EDIT</Text>
            </Pressable>
          </>
        ) : kind === 'pickdrop' && pickDrop && pickDropInfo ? (
          <>
            {/* No time field — matches web's Pick & Drop card, which only ever captures a
                date (see CartCheckoutPage.jsx's PickDropModal); mobile used to show a
                "Select Time*" box here too, defaulted to a value the user never actually
                chose (the time-slot picker itself was already hidden in PickDropModal). */}
            <Text style={styles.fieldLabel}>Select Date*</Text>
            <View style={styles.fieldBox}>
              <Text style={styles.fieldText}>{formatCartDate(pickDropInfo.date)}</Text>
            </View>
            <Text style={styles.fieldLabel}>Address</Text>
            <View style={styles.fieldBox}>
              <Text style={styles.fieldText}>{pickDropInfo.address}</Text>
            </View>
            {/* Courier quote, as on web's Pick & Drop card. */}
            {pickDropInfo.zoneName ? (
              <>
                <Text style={styles.fieldLabel}>
                  {pickDropInfo.provider === 'LALAMOVE' ? 'Courier' : 'Zone'}
                </Text>
                <View style={styles.fieldBox}>
                  <Text style={styles.fieldText}>
                    {pickDropInfo.zoneName}
                    {typeof pickDropInfo.distanceKm === 'number'
                      ? ` · ${pickDropInfo.distanceKm} km`
                      : ''}
                  </Text>
                </View>
                <Text style={styles.fieldLabel}>Delivery Price</Text>
                <View style={styles.fieldBox}>
                  <Text style={styles.fieldText}>{formatAed(pickDropInfo.deliveryCost, 2)}</Text>
                </View>
              </>
            ) : null}
            <Pressable onPress={() => setPickDropModalOpen(true)}>
              <Text style={styles.editLink}>EDIT</Text>
            </Pressable>
          </>
        ) : (
          <>
            {highlights.map(point => (
              <View key={point} style={styles.bulletRow}>
                <View style={styles.bulletDot} />
                <Text style={styles.bulletText}>{point}</Text>
              </View>
            ))}
            <Pressable
              onPress={() => {
                if (svc.learnMoreUrl) {
                  void Linking.openURL(svc.learnMoreUrl);
                } else {
                  Alert.alert(svc.serviceName, 'Details coming soon');
                }
              }}
            >
              <Text style={styles.learnMore}>{svc.buttonText || 'LEARN MORE'}</Text>
            </Pressable>
          </>
        )}
      </View>
    );
  };

  if (loading) {
    return (
      <View style={[styles.centered, { paddingTop: insets.top }]}>
        <ActivityIndicator size="large" color="#0000FF" />
      </View>
    );
  }

  if (!item || !product) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <Pressable onPress={() => navigation.goBack()} hitSlop={12}>
            <Icon name="chevron-left" size={28} color="#111827" />
          </Pressable>
          <Text style={styles.headerTitle}>My cart</Text>
          <View style={{ width: 28 }} />
        </View>
        <View style={styles.centered}>
          <Text style={styles.emptyTitle}>Your cart is empty</Text>
          <Pressable style={styles.emptyBtn} onPress={() => navigation.navigate('MainTabs')}>
            <Text style={styles.emptyBtnText}>Continue shopping</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={12}>
          <Icon name="chevron-left" size={28} color="#111827" />
        </Pressable>
        <Text style={styles.headerTitle}>My cart</Text>
        <Pressable hitSlop={12}>
          <Icon name="help-circle-outline" size={22} color="#111827" />
        </Pressable>
      </View>

      <KeyboardAvoidingView style={styles.keyboardAvoider} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          style={styles.scrollFlex}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled">
          <Text style={styles.secureTitle}>Secure Checkout</Text>

        <View style={styles.listingCard}>
          {imgSrc ? (
            <Image source={{ uri: imgSrc }} style={styles.listingImage} />
          ) : (
            <View style={styles.listingImage} />
          )}
          <View style={styles.listingBody}>
            <View>
              <Text style={styles.listingTitle} numberOfLines={2}>
                {product.title}
              </Text>
              {categoryLabel ? (
                <Text style={styles.listingCategory}>{categoryLabel}</Text>
              ) : null}
              <View style={styles.metaRow}>
                {product.year ? (
                  <View style={styles.metaItem}>
                    <Icon name="calendar" size={14} color={styles.metaText.color} />
                    <Text style={styles.metaText}>{product.year}</Text>
                  </View>
                ) : null}
                {(product.kilometers ?? product.mileage) != null ? (
                  <View style={styles.metaItem}>
                    <Icon name="speedometer" size={14} color={styles.metaText.color} />
                    <Text style={styles.metaText}>
                      {Number(product.kilometers ?? product.mileage).toLocaleString()} km
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>
            <Text style={styles.listingPrice}>{formatAed(listingPrice, 0)}</Text>
          </View>
        </View>

        <Text style={styles.sectionHint}>Purchase made risk-free & convenient</Text>

        {services.length ? services.map(renderServiceCard) : (
          <Text style={styles.bulletText}>No checkout services are available right now.</Text>
        )}

        <Text style={styles.summaryTitle}>Order Summary</Text>
        <View style={styles.summaryRow}>
          <Text style={styles.summaryLabel}>Product</Text>
          <Text style={styles.summaryValue}>{formatAed(totals.productFee, 2)}</Text>
        </View>
        {selectedServiceRows.map(row => (
          <View key={row.id} style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>{row.name}</Text>
            <Text style={styles.summaryValue}>{formatAed(row.fee, 2)}</Text>
          </View>
        ))}
        {totals.discountAmount > 0 ? (
          <View style={styles.summaryRow}>
            <Text style={[styles.summaryLabel, { color: '#047857' }]}>
              Discount ({appliedCoupon?.couponCode})
            </Text>
            <Text style={[styles.summaryValue, { color: '#047857' }]}>
              − {formatAed(totals.discountAmount, 2)}
            </Text>
          </View>
        ) : null}
        <View style={styles.summaryRow}>
          <Text style={styles.summaryLabel}>VAT 5%</Text>
          <Text style={styles.summaryValue}>{formatAed(totals.vatValue, 2)}</Text>
        </View>

        {appliedCoupon ? (
          <View style={styles.couponApplied}>
            <Text style={styles.couponAppliedText}>
              {appliedCoupon.couponCode} applied — saved {formatAed(totals.discountAmount, 2)}
            </Text>
            <Pressable
              onPress={() => {
                setAppliedCoupon(null);
                setCouponError('');
                setDiscountCode('');
              }}
            >
              <Icon name="close" size={18} color="#047857" />
            </Pressable>
          </View>
        ) : !showDiscount ? (
          <Pressable onPress={() => setShowDiscount(true)}>
            <Text style={styles.discountLink}>Apply Discount Code</Text>
          </Pressable>
        ) : (
          <>
            <View style={styles.discountInputRow}>
              <TextInput
                value={discountCode}
                onChangeText={value => {
                  setDiscountCode(value.toUpperCase());
                  if (couponError) {
                    setCouponError('');
                  }
                }}
                placeholder="Enter code"
                autoCapitalize="characters"
                style={styles.discountInput}
              />
              <Pressable
                style={styles.discountApplyBtn}
                onPress={() => void handleApplyDiscount()}
                disabled={applyingCoupon}
              >
                {applyingCoupon ? (
                  <ActivityIndicator color="#FFF" size="small" />
                ) : (
                  <Text style={styles.discountApplyText}>Apply</Text>
                )}
              </Pressable>
            </View>
            {couponError ? (
              <Text style={[styles.bulletText, { color: '#EF4444', marginTop: 6 }]}>
                {couponError}
              </Text>
            ) : null}
          </>
        )}

          <View style={styles.totalDivider} />
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Total</Text>
            <Text style={styles.totalValue}>{formatAed(totals.total, 2)}</Text>
          </View>
        </ScrollView>

        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <Pressable
            style={[styles.payBtn, paying ? { opacity: 0.55 } : null]}
            onPress={() => void handleCheckout()}
            disabled={paying}
            accessibilityRole="button"
            accessibilityLabel={`Pay ${formatAed(totals.total, 2)}`}
          >
            {paying ? (
              <ActivityIndicator color="#FFF" />
            ) : (
              <Text style={styles.payBtnText}>Pay {formatAed(totals.total, 2)}</Text>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      <PreellyPayModal
        visible={preellyModalOpen}
        charge={payPreellyFee}
        initialSelected={preellyInfo.conditions}
        initialComment={preellyInfo.comment}
        onClose={() => setPreellyModalOpen(false)}
        onConfirm={(conditions, comment) => {
          setPreellyInfo({ conditions, comment });
          setPayPreelly(true);
          setPreellyModalOpen(false);
        }}
        onNotInterested={() => {
          setPreellyModalOpen(false);
          setPayPreelly(false);
          setPreellyInfo({ conditions: [], comment: '' });
        }}
      />

      <PickDropModal
        visible={pickDropModalOpen}
        fixCost={pickDropFixCost}
        productId={cartProductId}
        initialValue={pickDropInfo}
        onClose={() => setPickDropModalOpen(false)}
        onConfirm={info => {
          setPickDropInfo(info);
          setPickDrop(true);
          setPickDropModalOpen(false);
        }}
      />
    </View>
  );
};
