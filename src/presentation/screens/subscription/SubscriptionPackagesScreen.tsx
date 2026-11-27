import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetSectionList,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../navigation/types';
import { SubscriptionApi, toSubscriptionError } from '../../../data/api/SubscriptionApi';
import {
  SubscriptionCategory,
  SubscriptionPackage,
  SubscriptionPackagesResult,
  UserSubscription,
} from '../../../types/subscription.types';
import { STORAGE_KEYS } from '../../../constants/appConstants';
import { storage } from '../../../utils/storage';
import {
  PACKAGES_INELIGIBLE_MESSAGES,
  amount,
  boostRows,
  hasRunningOrUpcomingPlan,
  pad2,
  runningSubscriptionFor,
} from '../../../utils/subscriptionUtils';
import { useStableSafeAreaInsets } from '../../hooks/useStableSafeAreaInsets';
import {
  ActiveSubscriptionNote,
  FooterButton,
  LoadingCards,
  PREELLY_ELEMENT,
  StateView,
  SubscriptionHeader,
} from './SubscriptionParts';
import { SUB_COLORS, subStyles as s } from './subscriptionStyles';

type Props = NativeStackScreenProps<RootStackParamList, 'SubscriptionPackages'>;

type PackagesState =
  | { status: 'idle' | 'loading'; data: null; error: '' }
  | { status: 'ready'; data: SubscriptionPackagesResult | null; error: '' }
  | { status: 'error'; data: null; error: string };

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * Subscription package picker — designed like the app's Place an Ad package
 * step (PlaceAnAdScreen + AdPackageCard). Data and rules follow the website's
 * DashboardSubscriptionPage: category → pricing group → Starter / Growth / Pro.
 */
export const SubscriptionPackagesScreen: React.FC<Props> = ({ navigation, route }) => {
  const insets = useStableSafeAreaInsets();
  const sheetRef = useRef<BottomSheetModal>(null);
  const [categoryId, setCategoryId] = useState(route.params?.categoryId ?? '');
  const [categories, setCategories] = useState<SubscriptionCategory[]>([]);
  const [categoriesStatus, setCategoriesStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [categoriesReload, setCategoriesReload] = useState(0);
  const [packagesState, setPackagesState] = useState<PackagesState>({
    status: 'idle',
    data: null,
    error: '',
  });
  const [packagesReload, setPackagesReload] = useState(0);
  const [mySubscriptions, setMySubscriptions] = useState<UserSubscription[]>([]);
  const [selectedId, setSelectedId] = useState('');

  const setCategory = useCallback((id: string) => {
    setCategoryId(id);
    const write = id
      ? storage.setString(STORAGE_KEYS.SUBSCRIPTION_CATEGORY, id)
      : storage.remove(STORAGE_KEYS.SUBSCRIPTION_CATEGORY);
    write.catch(() => undefined);
  }, []);

  // No category passed in — restore the last one picked here.
  useEffect(() => {
    if (route.params?.categoryId) {
      return undefined;
    }
    let cancelled = false;
    storage
      .getString(STORAGE_KEYS.SUBSCRIPTION_CATEGORY)
      .then(last => {
        if (!cancelled && last) {
          setCategoryId(prev => prev || last);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // Only on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let cancelled = false;
    setCategoriesStatus('loading');
    SubscriptionApi.getCategories()
      .then(list => {
        if (!cancelled) {
          setCategories(list);
          setCategoriesStatus('ready');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCategoriesStatus('error');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [categoriesReload]);

  useEffect(() => {
    let cancelled = false;
    SubscriptionApi.listMine()
      .then(list => {
        if (!cancelled) {
          setMySubscriptions(list);
        }
      })
      .catch(() => undefined); // informational only
    return () => {
      cancelled = true;
    };
  }, []);

  /** id → display label ("Motors", "Property › For Rent"). */
  const categoryLabels = useMemo(() => {
    const map = new Map<string, string>();
    categories.forEach(root => {
      if (root.eligible) {
        map.set(root.id, root.name);
      }
      root.subcategories.forEach(sub => map.set(sub.id, `${root.name} › ${sub.name}`));
    });
    return map;
  }, [categories]);

  // A remembered id that is no longer offered is dropped.
  useEffect(() => {
    if (categoriesStatus === 'ready' && categoryId && !categoryLabels.has(categoryId)) {
      setCategory('');
    }
  }, [categoriesStatus, categoryId, categoryLabels, setCategory]);

  useEffect(() => {
    setSelectedId('');
    if (!categoryId) {
      setPackagesState({ status: 'idle', data: null, error: '' });
      return undefined;
    }
    let cancelled = false;
    setPackagesState({ status: 'loading', data: null, error: '' });
    SubscriptionApi.getPackages(categoryId)
      .then(data => {
        if (!cancelled) {
          setPackagesState({ status: 'ready', data, error: '' });
        }
      })
      .catch(error => {
        if (!cancelled) {
          setPackagesState({
            status: 'error',
            data: null,
            error: toSubscriptionError(error, 'We could not load the packages for this category.')
              .message,
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [categoryId, packagesReload]);

  const result = packagesState.data;
  const packages = useMemo(
    () => (result?.eligible ? result.packages ?? [] : []),
    [result],
  );
  const vatPercentage = Number(result?.vatPercentage) || 0;
  const categoryLabel = categoryLabels.get(categoryId) ?? '';
  const runningSubscription = useMemo(
    () => runningSubscriptionFor(mySubscriptions, result?.pricingGroup),
    [mySubscriptions, result?.pricingGroup],
  );
  const hasPlan = hasRunningOrUpcomingPlan(mySubscriptions);
  const selectedPackage = packages.find(p => p.id === selectedId) ?? null;

  const onContinue = useCallback(() => {
    if (!selectedPackage || !categoryId) {
      Alert.alert('Select a package', 'Please choose a package to continue.');
      return;
    }
    navigation.navigate('SubscriptionCheckout', {
      subscriptionId: selectedPackage.id,
      categoryId,
    });
  }, [categoryId, navigation, selectedPackage]);

  const onHeaderRight = useCallback(() => {
    if (hasPlan) {
      navigation.navigate('SubscriptionPlan');
      return;
    }
    Alert.alert(
      'Subscription',
      'Each plan gives you 1, 2 and 4-week boosts every month. Use them on any listing in the category you subscribe for.',
    );
  }, [hasPlan, navigation]);

  let content: React.ReactNode;
  if (!categoryId) {
    content = (
      <StateView
        icon="shape-outline"
        title="Choose a category to see its packages"
        message="Packages and prices depend on the category you list in."
      />
    );
  } else if (packagesState.status === 'loading' || packagesState.status === 'idle') {
    content = <LoadingCards />;
  } else if (packagesState.status === 'error') {
    content = (
      <StateView
        icon="alert-circle-outline"
        tone="error"
        title="Something went wrong"
        message={packagesState.error}
        actionLabel="Retry"
        onAction={() => setPackagesReload(n => n + 1)}
      />
    );
  } else if (!packages.length) {
    content = (
      <StateView
        icon="package-variant"
        title="No packages available"
        message={
          (result && !result.eligible && result.reason
            ? PACKAGES_INELIGIBLE_MESSAGES[result.reason]
            : undefined) ||
          'There are no subscription packages for this category right now. Please check back later or pick another category.'
        }
      />
    );
  } else {
    content = packages.map((pkg, index) => (
      <Animated.View key={pkg.id} entering={FadeInDown.delay(index * 60).duration(260)}>
        <PackageCard
          pkg={pkg}
          selected={pkg.id === selectedId}
          vatPercentage={vatPercentage}
          onSelect={() => setSelectedId(pkg.id)}
        />
      </Animated.View>
    ));
  }

  return (
    <View style={s.screen}>
      <SubscriptionHeader
        title="Subscription"
        onBack={() => navigation.goBack()}
        rightIcon={hasPlan ? 'crown-outline' : 'help-circle-outline'}
        rightLabel={hasPlan ? 'My plan' : 'Help'}
        onRight={onHeaderRight}
      />

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 120 }]}
        showsVerticalScrollIndicator={false}
      >
        <Text style={s.subtitle}>Select a package that works for you</Text>
        <Text style={s.hint}>
          Each plan gives you 1, 2 and 4-week boosts every month to use on any listing in your
          category.
        </Text>

        <Text style={s.fieldLabel}>Category</Text>
        {categoriesStatus === 'error' ? (
          <Pressable
            style={[s.field, { borderColor: '#FCA5A5' }]}
            onPress={() => setCategoriesReload(n => n + 1)}
            accessibilityRole="button"
          >
            <Text style={[s.fieldText, { color: SUB_COLORS.danger }]}>
              Could not load categories. Tap to retry
            </Text>
            <Icon name="refresh" size={20} color={SUB_COLORS.danger} />
          </Pressable>
        ) : (
          <Pressable
            style={[s.field, categoriesStatus === 'loading' && s.btnDisabled]}
            onPress={() => sheetRef.current?.present()}
            disabled={categoriesStatus === 'loading'}
            accessibilityRole="button"
            accessibilityLabel="Select Category"
          >
            <Text style={[s.fieldText, !categoryLabel && s.fieldPlaceholder]} numberOfLines={1}>
              {categoryLabel ||
                (categoriesStatus === 'loading' ? 'Loading categories…' : 'Select Category')}
            </Text>
            <Icon name="chevron-down" size={22} color={SUB_COLORS.title} />
          </Pressable>
        )}

        {packagesState.status === 'ready' ? (
          <ActiveSubscriptionNote subscription={runningSubscription} />
        ) : null}

        <View style={{ marginTop: 18 }}>{content}</View>
      </ScrollView>

      {packages.length ? (
        <FooterButton
          label={selectedPackage ? `Continue with ${selectedPackage.planName}` : 'Continue'}
          onPress={onContinue}
          disabled={!selectedPackage}
          note="You can apply a discount code at checkout."
        />
      ) : null}

      <CategorySheet
        sheetRef={sheetRef}
        categories={categories}
        value={categoryId}
        onPick={id => {
          sheetRef.current?.dismiss();
          setCategory(id);
        }}
      />
    </View>
  );
};

/** Same card as AdPackageCard (Place an Ad), with the subscription's boosts as features. */
const PackageCard: React.FC<{
  pkg: SubscriptionPackage;
  selected: boolean;
  vatPercentage: number;
  onSelect: () => void;
}> = ({ pkg, selected, vatPercentage, onSelect }) => {
  const scale = useSharedValue(1);
  const animStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const showRetail = Number(pkg.individualRetailValue) > Number(pkg.monthlyPrice);

  return (
    <AnimatedPressable
      onPress={onSelect}
      onPressIn={() => {
        scale.value = withSpring(0.985, { damping: 14 });
      }}
      onPressOut={() => {
        scale.value = withSpring(1, { damping: 14 });
      }}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${pkg.planName} package, AED ${amount(pkg.monthlyPrice)} per month`}
      style={[s.card, selected && s.cardSelected, animStyle]}
    >
      <View style={s.cardHeader}>
        <View style={[s.radioOuter, selected && s.radioOuterSelected]}>
          {selected ? <View style={s.radioInner} /> : null}
        </View>
        <Text style={s.packageName}>{pkg.planName}</Text>
        {pkg.savingPercentage > 0 ? (
          <View style={s.badge}>
            <Text style={s.badgeText}>SAVE {pkg.savingPercentage}%</Text>
          </View>
        ) : null}
      </View>

      <View style={s.priceBlock}>
        <View style={s.doodleWrap} pointerEvents="none">
          <Image
            source={PREELLY_ELEMENT}
            style={s.doodleImage}
            resizeMode="contain"
            accessibilityElementsHidden
            importantForAccessibility="no"
          />
        </View>
        <View style={s.priceRow}>
          <Text style={s.currency}>{pkg.currency || 'AED'}</Text>
          <Text style={s.amount}>{amount(pkg.monthlyPrice)}</Text>
          <Text style={s.per}>/month{vatPercentage > 0 ? ' +VAT' : ''}</Text>
        </View>
      </View>
      {showRetail ? (
        <Text style={s.retail}>
          Worth <Text style={s.strike}>AED {amount(pkg.individualRetailValue)}</Text> when bought
          individually
        </Text>
      ) : (
        <View style={{ height: 8 }} />
      )}

      <View style={s.divider} />

      {boostRows(pkg).map(row => (
        <View key={row.label} style={s.featureRow}>
          <View style={s.checkWrap}>
            <Icon name="check" size={13} color={SUB_COLORS.check} />
          </View>
          <Text style={s.featureText}>{row.label}</Text>
          <Text style={s.featureValue}>{pad2(row.value)}</Text>
        </View>
      ))}
      <View style={s.featureTotal}>
        <Text style={s.featureTotalText}>Total promotes / month</Text>
        <Text style={s.featureTotalText}>{pad2(pkg.totalPromotes)}</Text>
      </View>
    </AnimatedPressable>
  );
};

type CategorySection = { title: string; data: Array<{ id: string; label: string }> };

/** Category picker — the app's @gorhom bottom sheet (as BottomSheetSelect). */
const CategorySheet: React.FC<{
  sheetRef: React.RefObject<BottomSheetModal | null>;
  categories: SubscriptionCategory[];
  value: string;
  onPick: (id: string) => void;
}> = ({ sheetRef, categories, value, onPick }) => {
  const insets = useStableSafeAreaInsets();
  // Same grouping as the website's <select>: roots with subcategories become a
  // section ("All Motors" first when the root itself is eligible).
  const sections = useMemo<CategorySection[]>(() => {
    const singles: CategorySection['data'] = [];
    const grouped: CategorySection[] = [];
    categories.forEach(root => {
      if (root.subcategories.length) {
        grouped.push({
          title: root.name,
          data: [
            ...(root.eligible ? [{ id: root.id, label: `All ${root.name}` }] : []),
            ...root.subcategories.map(sub => ({ id: sub.id, label: sub.name })),
          ],
        });
      } else {
        singles.push({ id: root.id, label: root.name });
      }
    });
    return [...(singles.length ? [{ title: 'Categories', data: singles }] : []), ...grouped];
  }, [categories]);

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop {...props} appearsOnIndex={0} disappearsOnIndex={-1} opacity={0.45} />
    ),
    [],
  );

  return (
    <BottomSheetModal
      ref={sheetRef}
      snapPoints={['70%']}
      enableDynamicSizing={false}
      backdropComponent={renderBackdrop}
    >
      <Text style={s.sheetTitle}>Select Category</Text>
      <BottomSheetSectionList
        sections={sections}
        keyExtractor={item => item.id}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
        renderSectionHeader={({ section }) => <Text style={s.sheetSection}>{section.title}</Text>}
        renderItem={({ item }) => {
          const on = item.id === value;
          return (
            <Pressable
              style={s.sheetItem}
              onPress={() => onPick(item.id)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
            >
              <Text style={[s.sheetItemText, on && s.sheetItemTextOn]}>{item.label}</Text>
              {on ? <Icon name="check" size={20} color={SUB_COLORS.primary} /> : null}
            </Pressable>
          );
        }}
      />
    </BottomSheetModal>
  );
};
