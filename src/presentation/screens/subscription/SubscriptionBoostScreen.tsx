import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../navigation/types';
import { SubscriptionApi, toSubscriptionError } from '../../../data/api/SubscriptionApi';
import { ProductApi } from '../../../data/api/ProductApi';
import {
  BoostableListing,
  BoostableListingsResult,
  CreditType,
  UserSubscription,
} from '../../../types/subscription.types';
import {
  CREDIT_TYPES,
  defaultCreditType,
  formatDate,
  plansByGroup,
  remainingByType,
} from '../../../utils/subscriptionUtils';
import { useStableSafeAreaInsets } from '../../hooks/useStableSafeAreaInsets';
import { FooterButton, StateView, SubscriptionHeader } from './SubscriptionParts';
import { SUB_COLORS, subStyles as s } from './subscriptionStyles';

type Props = NativeStackScreenProps<RootStackParamList, 'SubscriptionBoost'>;

const NOT_LIVE_LABELS: Record<string, string> = {
  pending: 'Awaiting approval',
  paused: 'Paused',
  inactive: 'Inactive',
};
const MAX_NOT_COVERED = 6;

const statusText = (listing: BoostableListing) => {
  if (listing.boostedUntil) {
    return `Boosted until ${formatDate(listing.boostedUntil)}`;
  }
  if (listing.reason === 'NOT_LIVE') {
    return NOT_LIVE_LABELS[listing.status] ?? 'Not live';
  }
  if (listing.lastBoostEndedAt) {
    return `Boost ended ${formatDate(listing.lastBoostEndedAt)}`;
  }
  return 'Not boosted';
};

const priceText = (listing: BoostableListing) =>
  listing.price == null
    ? null
    : `${listing.currency || 'AED'} ${Number(listing.price).toLocaleString('en-US')}`;

/**
 * Spend subscription credits on listings (website: DashboardBoostListingsPage),
 * in the app's style: listing cards with a checkbox, 1 / 2 / 4-week chips like
 * the storage plan chips, and a fixed "Boost" button.
 */
export const SubscriptionBoostScreen: React.FC<Props> = ({ navigation, route }) => {
  const insets = useStableSafeAreaInsets();
  const { group } = route.params;

  const [subscriptions, setSubscriptions] = useState<UserSubscription[]>([]);
  const [listingsData, setListingsData] = useState<BoostableListingsResult | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [reload, setReload] = useState(0);
  // productId → creditType for every ticked listing.
  const [selection, setSelection] = useState<Record<string, CreditType>>({});
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [boosting, setBoosting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    Promise.all([SubscriptionApi.listMine(), SubscriptionApi.listListings(group)])
      .then(([mine, listings]) => {
        if (!cancelled) {
          setSubscriptions(mine);
          setListingsData(listings);
          setStatus('ready');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setStatus('error');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [group, reload]);

  // A reload can make a ticked listing unboostable (e.g. it got boosted) — untick it.
  useEffect(() => {
    if (!listingsData) {
      return;
    }
    const allowed = new Set(listingsData.listings.filter(l => l.boostable).map(l => l.id));
    setSelection(sel => {
      const kept = Object.entries(sel).filter(([id]) => allowed.has(id));
      return kept.length === Object.keys(sel).length ? sel : Object.fromEntries(kept);
    });
  }, [listingsData]);

  const plans = useMemo(() => plansByGroup(subscriptions), [subscriptions]);
  const plan = plans.find(p => p.pricingGroup === group) ?? null;
  const running = plan?.current ?? null;
  const remaining = useMemo(() => remainingByType(running), [running]);
  const listings = useMemo(() => listingsData?.listings ?? [], [listingsData]);
  const boostable = useMemo(() => listings.filter(l => l.boostable), [listings]);

  const using = useMemo(() => {
    const out: Partial<Record<CreditType, number>> = {};
    Object.values(selection).forEach(type => {
      out[type] = (out[type] ?? 0) + 1;
    });
    return out;
  }, [selection]);
  const left = useMemo(() => {
    const out: Partial<Record<CreditType, number>> = {};
    CREDIT_TYPES.forEach(({ type }) => {
      out[type] = (remaining[type] ?? 0) - (using[type] ?? 0);
    });
    return out;
  }, [remaining, using]);

  const selectedIds = Object.keys(selection);
  const overBudget = CREDIT_TYPES.some(({ type }) => (left[type] ?? 0) < 0);
  const allSelected = boostable.length > 0 && boostable.every(l => selection[l.id]);

  const clearRowError = useCallback((id: string) => {
    setRowErrors(errs => {
      if (!errs[id]) {
        return errs;
      }
      const next = { ...errs };
      delete next[id];
      return next;
    });
  }, []);

  const toggle = (listing: BoostableListing) => {
    clearRowError(listing.id);
    setSelection(sel => {
      const next = { ...sel };
      if (next[listing.id]) {
        delete next[listing.id];
      } else {
        next[listing.id] = defaultCreditType(left);
      }
      return next;
    });
  };

  const pickType = (listing: BoostableListing, type: CreditType) => {
    clearRowError(listing.id);
    setSelection(sel => ({ ...sel, [listing.id]: type }));
  };

  const toggleAll = () => {
    if (allSelected) {
      setSelection({});
      return;
    }
    // Spread the new picks over the durations that still have credits.
    const budget = { ...left };
    const next = { ...selection };
    boostable.forEach(listing => {
      if (next[listing.id]) {
        return;
      }
      const type = defaultCreditType(budget);
      budget[type] = (budget[type] ?? 0) - 1;
      next[listing.id] = type;
    });
    setSelection(next);
  };

  const handleBoost = async () => {
    if (!selectedIds.length || overBudget || boosting) {
      return;
    }
    setBoosting(true);
    const failures: Record<string, string> = {};
    let boosted = 0;
    // One credit per listing, spent one at a time so each result is known.
    for (const productId of selectedIds) {
      try {
        await SubscriptionApi.spendCredit(productId, selection[productId]);
        boosted += 1;
      } catch (error) {
        failures[productId] = toSubscriptionError(error, 'Could not boost this listing').message;
      }
    }
    setBoosting(false);

    const plural = (n: number) => `${n} listing${n === 1 ? '' : 's'}`;
    const failedIds = Object.keys(failures);
    if (!failedIds.length) {
      Alert.alert('Boosted', `Boosted ${plural(boosted)}.`, [
        { text: 'OK', onPress: () => navigation.goBack() },
      ]);
      return;
    }
    Alert.alert(
      boosted ? 'Partly boosted' : 'Not boosted',
      `${boosted ? `Boosted ${plural(boosted)}. ` : ''}${plural(failedIds.length)} could not be boosted.`,
    );
    setRowErrors(failures);
    setSelection(sel => Object.fromEntries(failedIds.filter(id => sel[id]).map(id => [id, sel[id]])));
    setReload(n => n + 1);
  };

  const groupLabel = listingsData?.pricingGroupLabel ?? plan?.pricingGroupLabel ?? '';
  const notCovered = listingsData?.notCovered ?? [];
  const shownNotCovered = notCovered.slice(0, MAX_NOT_COVERED);
  // One line per plan group; listings sharing a title collapse to "Title ×2".
  const notCoveredGroups = useMemo(() => {
    const groups: Array<{
      key: string;
      pricingGroup?: string | null;
      label?: string | null;
      titles: Array<{ title: string; count: number }>;
    }> = [];
    for (const item of shownNotCovered) {
      const key = item.pricingGroup || item.pricingGroupLabel || 'none';
      let bucket = groups.find(g => g.key === key);
      if (!bucket) {
        bucket = { key, pricingGroup: item.pricingGroup, label: item.pricingGroupLabel, titles: [] };
        groups.push(bucket);
      }
      const title = item.title || 'Untitled listing';
      const existing = bucket.titles.find(t => t.title === title);
      if (existing) {
        existing.count += 1;
      } else {
        bucket.titles.push({ title, count: 1 });
      }
    }
    return groups;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listingsData?.notCovered]);

  let body: React.ReactNode;
  if (status === 'loading' && !listingsData) {
    body = (
      <View style={[s.centerWrap, { paddingVertical: 120 }]}>
        <ActivityIndicator size="large" color={SUB_COLORS.primary} />
      </View>
    );
  } else if (status === 'error') {
    body = (
      <StateView
        icon="alert-circle-outline"
        tone="error"
        title="We could not load your listings"
        actionLabel="Retry"
        onAction={() => setReload(n => n + 1)}
      />
    );
  } else if (!running) {
    body = (
      <StateView
        icon="calendar-clock"
        title={
          plan?.next
            ? `Your ${plan.next.planName} plan starts on ${formatDate(plan.next.startDate)}.`
            : 'You have no active plan for these listings.'
        }
        message="Boost credits can be used once a plan is running."
        actionLabel="View packages"
        onAction={() => navigation.navigate('SubscriptionPackages')}
      />
    );
  } else if (!listings.length) {
    body = (
      <StateView
        icon="text-box-plus-outline"
        title={`No ${groupLabel} listings yet`}
        message="Post a listing in this category to boost it."
      />
    );
  } else {
    body = (
      <>
        {/* Credits left per duration — storage plan chip style */}
        <View style={s.whiteCard}>
          <View style={s.cardHead}>
            <Text style={s.cardTitle}>Credits</Text>
            <Text style={s.cardMeta}>{selectedIds.length} selected</Text>
          </View>
          <View style={s.creditsRow}>
            {CREDIT_TYPES.map(meta => {
              const over = (left[meta.type] ?? 0) < 0;
              return (
                <View key={meta.type} style={[s.creditChip, over && { borderColor: '#FCA5A5', backgroundColor: SUB_COLORS.dangerBg }]}>
                  <Text style={[s.creditChipLabel, over && s.overText]}>{meta.label}</Text>
                  <Text style={[s.creditChipValue, over && s.overText]}>
                    {Math.max(0, left[meta.type] ?? 0)}
                    <Text style={s.creditChipOf}> left</Text>
                  </Text>
                  <Text style={[s.creditChipOf, over && s.overText]}>{using[meta.type] ?? 0} using</Text>
                </View>
              );
            })}
          </View>
          {overBudget ? (
            <Text style={[s.cardHint, s.overText]}>
              You picked more listings than you have credits for in one duration.
            </Text>
          ) : (
            <Text style={s.cardHint}>
              Out of a duration? Pick another or{' '}
              <Text style={s.linkText} onPress={() => navigation.navigate('SubscriptionPackages')}>
                renew your plan
              </Text>
              .
            </Text>
          )}
        </View>

        {boostable.length ? (
          <Pressable
            style={s.selectAll}
            onPress={toggleAll}
            disabled={boosting}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: allSelected }}
          >
            <View style={[s.checkbox, allSelected && s.checkboxChecked]}>
              {allSelected ? <Icon name="check" size={14} color="#FFFFFF" /> : null}
            </View>
            <Text style={s.selectAllText}>Select all · {groupLabel}</Text>
          </Pressable>
        ) : null}

        {listings.map(listing => {
          const selected = Boolean(selection[listing.id]);
          const thumb = listing.image ? ProductApi.withBase(listing.image) : null;
          const sub = [listing.location, priceText(listing)].filter(Boolean).join(' · ');
          const disabled = !listing.boostable || boosting;
          return (
            <View
              key={listing.id}
              style={[
                s.listingCard,
                selected && s.listingCardSelected,
                !listing.boostable && s.listingCardDisabled,
              ]}
            >
              <Pressable
                style={s.listingTop}
                onPress={() => toggle(listing)}
                disabled={disabled}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: selected, disabled }}
                accessibilityLabel={`Boost ${listing.title || 'listing'}`}
              >
                <View
                  style={[
                    s.checkbox,
                    selected && s.checkboxChecked,
                    !listing.boostable && s.checkboxDisabled,
                  ]}
                >
                  {selected ? <Icon name="check" size={14} color="#FFFFFF" /> : null}
                </View>
                {thumb ? (
                  <Image source={{ uri: thumb }} style={s.listingThumb} />
                ) : (
                  <View style={[s.listingThumb, { alignItems: 'center', justifyContent: 'center' }]}>
                    <Icon name="image-outline" size={24} color={SUB_COLORS.meta} />
                  </View>
                )}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.listingTitle} numberOfLines={1}>
                    {listing.title || 'Untitled listing'}
                  </Text>
                  {sub ? (
                    <Text style={s.listingSub} numberOfLines={1}>
                      {sub}
                    </Text>
                  ) : null}
                  <Text style={s.listingStatus}>{statusText(listing)}</Text>
                  {rowErrors[listing.id] ? (
                    <Text style={s.rowError}>{rowErrors[listing.id]}</Text>
                  ) : null}
                </View>
              </Pressable>

              {listing.boostable && selected ? (
                <View style={s.chipsRow} accessibilityRole="radiogroup" accessibilityLabel="Boost duration">
                  {CREDIT_TYPES.map(meta => {
                    const on = selection[listing.id] === meta.type;
                    return (
                      <Pressable
                        key={meta.type}
                        style={[s.chip, on && s.chipSelected]}
                        onPress={() => pickType(listing, meta.type)}
                        disabled={boosting}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: on }}
                      >
                        <Text style={[s.chipText, on && s.chipTextSelected]}>{meta.label}</Text>
                        <Text style={[s.chipSub, on && s.chipSubSelected]}>
                          {Math.max(0, remaining[meta.type] ?? 0)} credits
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
            </View>
          );
        })}

        {notCoveredGroups.length ? (
          <View style={[s.note, { marginTop: 4 }]}>
            <Icon name="information-outline" size={18} color={SUB_COLORS.blueText} />
            {/* flex: 1 so the text wraps inside the box instead of running past it. */}
            <View style={s.notCoveredBody}>
              <Text style={s.notCovered}>Not covered by this plan:</Text>
              {notCoveredGroups.map(ng => {
                const other = ng.pricingGroup
                  ? plans.find(p => p.pricingGroup === ng.pricingGroup && p.current)
                  : undefined;
                return (
                  <Text key={ng.key} style={[s.notCovered, s.notCoveredGroup]}>
                    {ng.titles.map((t, i) => (
                      <Text key={t.title}>
                        {i > 0 ? ', ' : ''}
                        <Text style={s.noteStrong}>{t.title}</Text>
                        {t.count > 1 ? ` ×${t.count}` : ''}
                      </Text>
                    ))}{' '}
                    {other && ng.pricingGroup ? (
                      <Text
                        style={s.linkText}
                        onPress={() =>
                          navigation.push('SubscriptionBoost', { group: ng.pricingGroup as string })
                        }
                      >
                        (boost with your {ng.label} plan)
                      </Text>
                    ) : ng.label ? (
                      `— needs a ${ng.label} plan`
                    ) : (
                      '— no plan for this category'
                    )}
                  </Text>
                );
              })}
              {notCovered.length > shownNotCovered.length ? (
                <Text style={[s.notCovered, s.notCoveredGroup]}>
                  and {notCovered.length - shownNotCovered.length} more
                </Text>
              ) : null}
            </View>
          </View>
        ) : null}
      </>
    );
  }

  const showFooter = status !== 'error' && Boolean(running) && listings.length > 0;
  const boostLabel = boosting
    ? 'Boosting…'
    : selectedIds.length
      ? `Boost ${selectedIds.length} listing${selectedIds.length === 1 ? '' : 's'}`
      : 'Select listings to boost';

  return (
    <View style={s.screen}>
      <SubscriptionHeader
        title="Boost Listings"
        onBack={() => navigation.goBack()}
        onRight={() =>
          Alert.alert(
            'Boost listings',
            'Tick the listings to push to the top, then pick 1, 2 or 4 weeks for each. One credit per listing.',
          )
        }
      />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[s.content, { paddingBottom: insets.bottom + (showFooter ? 120 : 32) }]}
        showsVerticalScrollIndicator={false}
      >
        <Text style={[s.subtitle, { marginBottom: 16 }]}>
          Push your {groupLabel || ''} listings to the top
        </Text>
        {body}
      </ScrollView>

      {showFooter ? (
        <FooterButton
          label={boostLabel}
          icon={boosting ? undefined : 'lightning-bolt'}
          loading={boosting}
          disabled={!selectedIds.length || overBudget}
          onPress={handleBoost}
        />
      ) : null}
    </View>
  );
};
