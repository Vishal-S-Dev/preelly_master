import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../navigation/types';
import { SubscriptionApi } from '../../../data/api/SubscriptionApi';
import { ProductApi } from '../../../data/api/ProductApi';
import { paymentService } from '../../../services/payment.service';
import { ActiveBoost, PlanGroup, UserSubscription } from '../../../types/subscription.types';
import {
  CREDIT_TYPES,
  amount,
  creditTypeMeta,
  elapsedPercent,
  formatDate,
  plansByGroup,
  timeLeft,
} from '../../../utils/subscriptionUtils';
import { useStableSafeAreaInsets } from '../../hooks/useStableSafeAreaInsets';
import { FooterButton, PREELLY_ELEMENT, StateView, SubscriptionHeader } from './SubscriptionParts';
import { SUB_COLORS, subStyles as s } from './subscriptionStyles';

type Props = NativeStackScreenProps<RootStackParamList, 'SubscriptionPlan'>;
type ListState<T> = { status: 'loading' | 'ready' | 'error'; items: T[] };

/**
 * The user's plan (website: DashboardPromotePlanPage) in the app's style:
 * plan card, this period's credits, running boosts, and a fixed "Boost
 * listings" button. Without a running or upcoming plan it opens the packages.
 */
export const SubscriptionPlanScreen: React.FC<Props> = ({ navigation, route }) => {
  const insets = useStableSafeAreaInsets();
  const [purchasedOrderId, setPurchasedOrderId] = useState(route.params?.purchasedOrderId ?? '');
  const [group, setGroup] = useState(route.params?.group ?? '');
  const [subsState, setSubsState] = useState<ListState<UserSubscription>>({ status: 'loading', items: [] });
  const [subsReload, setSubsReload] = useState(0);
  const [boostsState, setBoostsState] = useState<ListState<ActiveBoost>>({ status: 'loading', items: [] });
  const [boostsReload, setBoostsReload] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  // Coming back from Boost listings — reload so credits and boosts are current.
  const firstFocus = useRef(true);
  useEffect(
    () =>
      navigation.addListener('focus', () => {
        if (firstFocus.current) {
          firstFocus.current = false;
          return;
        }
        setSubsReload(n => n + 1);
      }),
    [navigation],
  );

  useEffect(() => {
    let cancelled = false;
    SubscriptionApi.listMine()
      .then(items => {
        if (!cancelled) {
          setSubsState({ status: 'ready', items });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSubsState(prev => ({ status: prev.items.length ? 'ready' : 'error', items: prev.items }));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setRefreshing(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [subsReload]);

  const plans = useMemo(() => plansByGroup(subsState.items), [subsState.items]);
  const plan = plans.find(p => p.pricingGroup === group) ?? plans[0] ?? null;
  const activeGroup = plan?.pricingGroup ?? null;

  useEffect(() => {
    if (!activeGroup) {
      return undefined;
    }
    let cancelled = false;
    setBoostsState(prev => ({ status: 'loading', items: prev.items }));
    SubscriptionApi.listBoosts(activeGroup)
      .then(items => {
        if (!cancelled) {
          setBoostsState({ status: 'ready', items });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setBoostsState({ status: 'error', items: [] });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeGroup, boostsReload, subsReload]);

  // No running or upcoming plan → straight to the packages.
  useEffect(() => {
    if (subsState.status === 'ready' && !plans.length && !purchasedOrderId) {
      navigation.replace('SubscriptionPackages');
    }
  }, [navigation, plans.length, purchasedOrderId, subsState.status]);

  const goPackages = useCallback(
    (categoryId?: string | null) =>
      navigation.navigate('SubscriptionPackages', categoryId ? { categoryId } : undefined),
    [navigation],
  );
  const goBoost = useCallback(() => {
    if (activeGroup) {
      navigation.navigate('SubscriptionBoost', { group: activeGroup });
    }
  }, [activeGroup, navigation]);

  const sub = plan ? ((plan.current ?? plan.next) as UserSubscription) : null;
  const creditsLeft = sub ? sub.credits.reduce((sum, c) => sum + (Number(c.remaining) || 0), 0) : 0;
  const canBoost = Boolean(plan?.current) && creditsLeft > 0;

  let content: React.ReactNode;
  if (subsState.status === 'loading') {
    content = (
      <View style={[s.centerWrap, { paddingVertical: 120 }]}>
        <ActivityIndicator size="large" color={SUB_COLORS.primary} />
      </View>
    );
  } else if (subsState.status === 'error') {
    content = (
      <StateView
        icon="alert-circle-outline"
        tone="error"
        title="We could not load your plan"
        message="Check your connection and try again."
        actionLabel="Retry"
        onAction={() => setSubsReload(n => n + 1)}
      />
    );
  } else if (!plan || !sub) {
    // Just paid but the plan isn't listed yet (payment confirmation still processing).
    content = (
      <>
        {purchasedOrderId ? (
          <PurchasedBanner
            orderId={purchasedOrderId}
            subscriptions={subsState.items}
            onDismiss={() => setPurchasedOrderId('')}
          />
        ) : null}
        <StateView
          icon="clock-outline"
          title="Activating your plan"
          message="Your payment is being confirmed. Pull down to refresh in a moment."
        />
      </>
    );
  } else {
    const scheduled = !plan.current;
    const allocated = sub.credits.reduce((sum, c) => sum + (Number(c.allocated) || 0), 0);
    content = (
      <>
        {purchasedOrderId ? (
          <PurchasedBanner
            orderId={purchasedOrderId}
            subscriptions={subsState.items}
            onDismiss={() => setPurchasedOrderId('')}
          />
        ) : null}

        {plans.length > 1 ? (
          <View style={s.tabs} accessibilityRole="tablist">
            {plans.map(p => {
              const on = p.pricingGroup === activeGroup;
              return (
                <Pressable
                  key={p.pricingGroup}
                  onPress={() => setGroup(p.pricingGroup)}
                  style={[s.tab, on && s.tabOn]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                >
                  <Text style={[s.tabText, on && s.tabTextOn]}>{p.pricingGroupLabel}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        <Animated.View entering={FadeInDown.duration(260)}>
          <PlanHero
            plan={plan}
            onRenew={() => goPackages(sub.categoryId)}
            onBilling={() => navigation.navigate('PaymentHistory')}
          />
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(60).duration(260)} style={s.whiteCard}>
          <View style={s.cardHead}>
            <Text style={s.cardTitle}>Credits this month</Text>
            <Text style={s.cardMeta}>
              {creditsLeft} of {allocated} left
            </Text>
          </View>
          <View style={s.creditsRow}>
            {CREDIT_TYPES.map(meta => {
              const credit = sub.credits.find(c => c.type === meta.type) ?? { allocated: 0, remaining: 0 };
              const pct = credit.allocated > 0 ? (credit.remaining / credit.allocated) * 100 : 0;
              return (
                <View key={meta.type} style={s.creditChip}>
                  <Text style={s.creditChipLabel} numberOfLines={1}>
                    {meta.boostsLabel}
                  </Text>
                  <Text style={s.creditChipValue}>
                    {credit.remaining}
                    <Text style={s.creditChipOf}> / {credit.allocated}</Text>
                  </Text>
                  <View style={s.track}>
                    <View style={[s.trackFill, { width: `${pct}%` }]} />
                  </View>
                </View>
              );
            })}
          </View>
          {!canBoost ? (
            <Text style={s.cardHint}>
              {scheduled
                ? `Your credits become available on ${formatDate(sub.startDate)}.`
                : 'You have used all of this period’s credits.'}
            </Text>
          ) : null}
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(120).duration(260)}>
          <ActiveBoosts
            boosts={boostsState.items}
            status={boostsState.status}
            onRetry={() => setBoostsReload(n => n + 1)}
            onOpenListing={productId => navigation.navigate('ProductDetail', { productId })}
          />
        </Animated.View>
      </>
    );
  }

  return (
    <View style={s.screen}>
      <SubscriptionHeader
        title="My Subscription"
        onBack={() => navigation.goBack()}
        rightIcon="view-grid-plus-outline"
        rightLabel="All packages"
        onRight={() => goPackages()}
      />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[s.content, { paddingBottom: insets.bottom + (canBoost ? 120 : 32) }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              setSubsReload(n => n + 1);
            }}
            tintColor={SUB_COLORS.primary}
            colors={[SUB_COLORS.primary]}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {content}
      </ScrollView>

      {canBoost ? (
        <FooterButton label="Boost listings" icon="lightning-bolt" onPress={goBoost} />
      ) : null}
    </View>
  );
};

const PurchasedBanner: React.FC<{
  orderId: string;
  subscriptions: UserSubscription[];
  onDismiss: () => void;
}> = ({ orderId, subscriptions, onDismiss }) => {
  const [txn, setTxn] = useState<{ id: string; status: string; planName?: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    paymentService
      .getTransaction(orderId)
      .then(tx => {
        if (!cancelled) {
          const info = (tx.raw?.subscription ?? null) as { planName?: string } | null;
          setTxn({ id: tx.id, status: tx.status, planName: info?.planName });
        }
      })
      .catch(() => undefined); // no banner without a confirmed payment
    return () => {
      cancelled = true;
    };
  }, [orderId]);

  if (!txn || txn.status !== 'SUCCESS') {
    return null;
  }
  const sub = subscriptions.find(x => x.transactionId === txn.id);
  const planName = sub?.planName ?? txn.planName;
  if (!planName) {
    return null;
  }
  const credits = sub ? sub.credits.reduce((sum, c) => sum + (Number(c.allocated) || 0), 0) : null;
  let message = `You're subscribed to ${planName}.`;
  if (sub?.status === 'scheduled') {
    message += ` It starts on ${formatDate(sub.startDate)}, when its ${credits} boost credits become available.`;
  } else if (credits != null) {
    message += ` ${credits} boost credits are ready to use.`;
  }

  return (
    <View style={s.banner} accessibilityRole="alert">
      <Icon name="check-circle" size={20} color={SUB_COLORS.success} />
      <Text style={s.bannerText}>{message}</Text>
      <Pressable onPress={onDismiss} hitSlop={10} accessibilityLabel="Dismiss">
        <Icon name="close" size={18} color={SUB_COLORS.success} />
      </Pressable>
    </View>
  );
};

const PlanHero: React.FC<{ plan: PlanGroup; onRenew: () => void; onBilling: () => void }> = ({
  plan,
  onRenew,
  onBilling,
}) => {
  const sub = (plan.current ?? plan.next) as UserSubscription;
  const scheduled = !plan.current;
  return (
    <View style={s.hero}>
      <Image
        source={PREELLY_ELEMENT}
        style={s.heroDoodle}
        resizeMode="contain"
        accessibilityElementsHidden
        importantForAccessibility="no"
      />
      <View style={s.heroTop}>
        <View style={s.heroPill}>
          <Text style={s.heroPillText}>{sub.planName}</Text>
        </View>
        <View style={s.heroStatus}>
          <View style={[s.heroDot, { backgroundColor: scheduled ? '#FCD34D' : '#4ADE80' }]} />
          <Text style={[s.heroStatusText, { color: scheduled ? '#FCD34D' : '#86EFAC' }]}>
            {scheduled ? `Starts ${formatDate(sub.startDate)}` : 'Active'}
          </Text>
        </View>
      </View>
      <Text style={s.heroTitle}>{sub.pricingGroupLabel}</Text>
      <Text style={s.heroMeta}>
        {sub.currency || 'AED'} {amount(sub.monthlyPrice)}/month · {scheduled ? 'starts' : 'ends'}{' '}
        {formatDate(scheduled ? sub.startDate : sub.expiryDate)}
      </Text>
      {!scheduled && plan.next ? (
        <Text style={s.heroMeta}>
          Renews {formatDate(plan.next.startDate)} with {plan.next.planName}
        </Text>
      ) : null}
      <View style={s.heroActions}>
        <Pressable style={s.heroPrimary} onPress={onRenew} accessibilityRole="button">
          <Text style={s.heroPrimaryText}>Renew or upgrade</Text>
        </Pressable>
        <Pressable style={s.heroSecondary} onPress={onBilling} accessibilityRole="button">
          <Text style={s.heroSecondaryText}>Billing</Text>
        </Pressable>
      </View>
    </View>
  );
};

const ActiveBoosts: React.FC<{
  boosts: ActiveBoost[];
  status: 'loading' | 'ready' | 'error';
  onRetry: () => void;
  onOpenListing: (productId: string) => void;
}> = ({ boosts, status, onRetry, onOpenListing }) => {
  const now = Date.now();
  let body: React.ReactNode;
  if (status === 'loading' && !boosts.length) {
    body = [0, 1].map(i => <View key={i} style={s.skeletonRow} />);
  } else if (status === 'error') {
    body = (
      <Pressable onPress={onRetry} style={{ paddingVertical: 8 }} accessibilityRole="button">
        <Text style={[s.cardHint, { marginTop: 0 }]}>
          Could not load your boosts. <Text style={s.linkText}>Retry</Text>
        </Text>
      </Pressable>
    );
  } else if (!boosts.length) {
    body = (
      <Text style={[s.cardHint, { marginTop: 0 }]}>
        No active boosts yet. Use your credits to push listings to the top.
      </Text>
    );
  } else {
    body = boosts.map(boost => {
      const meta = creditTypeMeta(boost.creditType);
      const thumb = boost.image ? ProductApi.withBase(boost.image) : null;
      const pct = Math.max(4, elapsedPercent(boost.validFrom, boost.validTill, now));
      return (
        <Pressable
          key={boost.id}
          style={s.boostRow}
          onPress={() => (boost.productId ? onOpenListing(boost.productId) : undefined)}
          accessibilityRole="button"
          accessibilityLabel={boost.title ?? 'Listing'}
        >
          {thumb ? <Image source={{ uri: thumb }} style={s.thumb} /> : <View style={s.thumb} />}
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={[s.rowTitle, { flex: 1 }]} numberOfLines={1}>
                {boost.title || 'Listing'}
              </Text>
              <View style={s.durationPill}>
                <Text style={s.durationPillText}>{meta?.label ?? boost.label}</Text>
              </View>
            </View>
            <Text style={s.rowMeta}>
              {formatDate(boost.validFrom)} – {formatDate(boost.validTill)}
            </Text>
            <View style={s.progressRow}>
              <View style={s.progressTrack}>
                <View style={[s.progressFill, { width: `${pct}%` }]} />
              </View>
              <Text style={s.progressText}>{timeLeft(boost.validTill, now)}</Text>
            </View>
          </View>
          <Icon name="chevron-right" size={20} color={SUB_COLORS.meta} />
        </Pressable>
      );
    });
  }

  return (
    <View style={s.whiteCard}>
      <View style={[s.cardHead, { marginBottom: 4 }]}>
        <Text style={s.cardTitle}>Active boosts</Text>
        {boosts.length ? <Text style={s.cardMeta}>{boosts.length}</Text> : null}
      </View>
      {body}
    </View>
  );
};
