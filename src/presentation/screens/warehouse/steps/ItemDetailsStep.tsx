import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { WarehouseApi } from '../../../../data/api/WarehouseApi';
import {
  WarehouseBooking,
  WarehouseCategorySelection,
  WarehouseDuration,
  WarehouseStorageOptions,
  WarehouseWeightRange,
} from '../../../../types/warehouse.types';
import { appFont } from '../../../../utils/fonts';
import {
  DURATION_OPTIONS,
  WEIGHT_OPTIONS,
  addDaysKey,
  dayKey,
  formatDay,
  keyToDate,
  money,
  todayKey,
  warehouseErrorMessage,
} from '../../../../utils/warehouseUtils';
import { WarehousePhotoUploader } from '../WarehousePhotoUploader';
import {
  Card,
  Checkbox,
  Chip,
  Field,
  Input,
  InputButton,
  Notice,
  PrimaryButton,
  QuantityStepper,
  StickyFooter,
  WH,
  chipTextStyle,
  notify,
  notifyAll,
  s,
} from '../WarehouseUi';

interface Props {
  booking: WarehouseBooking;
  /** Category picked in the open session (applied on Next), else the saved one. */
  category: Partial<WarehouseCategorySelection> | undefined;
  onChangeCategory: () => void;
  onBookingChange: (b: WarehouseBooking) => void;
  onNext: (b: WarehouseBooking) => void;
}

const numOrNull = (v: string): number | null => {
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
};

const numText = (v?: number | null) => (v ? String(v) : '');

/**
 * Step 1 · Item details (web ItemDetailsStep). The storage size + weeks picked
 * in the costing table is what the API prices; weight and dimensions are
 * optional and help choose the pickup vehicle.
 */
export const ItemDetailsStep: React.FC<Props> = ({
  booking,
  category,
  onChangeCategory,
  onBookingChange,
  onNext,
}) => {
  const item = booking.item ?? {};
  const [name, setName] = useState(item.name ?? '');
  const [description, setDescription] = useState(item.description ?? '');
  const [quantity, setQuantity] = useState(item.quantity || 1);
  const [fragile, setFragile] = useState(Boolean(item.fragile));
  const [weight, setWeight] = useState<WarehouseWeightRange | null>(item.weightRange ?? null);
  const [lengthCm, setLengthCm] = useState(numText(item.lengthCm));
  const [widthCm, setWidthCm] = useState(numText(item.widthCm));
  const [heightCm, setHeightCm] = useState(numText(item.heightCm));
  const [sizeTier, setSizeTier] = useState(
    booking.storage?.selectedSizeTier || booking.storage?.sizeTier || '',
  );
  const [startDate, setStartDate] = useState(
    booking.storage?.startDate ? String(booking.storage.startDate).slice(0, 10) : '',
  );
  const [duration, setDuration] = useState<WarehouseDuration | ''>(booking.storage?.duration ?? '');
  const [showDate, setShowDate] = useState(false);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [saving, setSaving] = useState(false);
  const [options, setOptions] = useState<WarehouseStorageOptions | null>(null);

  const clear = (key: string) => setErrors(e => ({ ...e, [key]: undefined }));

  const rootCategoryId = category?.rootCategoryId ?? null;
  const subCategoryId = category?.subCategoryId ?? null;
  const childCategoryId = category?.childCategoryId ?? null;
  const names = category?.names ?? {};
  const categoryLabel = [names.root, names.sub, names.child].filter(Boolean).join(' › ');

  // Sizes and 1/2/4-week storage prices configured in Warehouse Costing.
  useEffect(() => {
    setOptions(null);
    if (!rootCategoryId || !subCategoryId) {
      return undefined;
    }
    let alive = true;
    WarehouseApi.storageOptions({ rootCategoryId, subCategoryId, childCategoryId })
      .then(o => alive && setOptions(o ?? { tiers: [] }))
      .catch(() => alive && setOptions({ tiers: [] }));
    return () => {
      alive = false;
    };
  }, [rootCategoryId, subCategoryId, childCategoryId]);

  const tiers = useMemo(() => options?.tiers ?? [], [options]);
  const activeTier = tiers.find(t => t.sizeTier === sizeTier) ?? null;
  const weeks = DURATION_OPTIONS.find(d => d.value === duration)?.weeks ?? null;
  const endDate = startDate && weeks ? addDaysKey(startDate, weeks * 7) : null;
  const estimate =
    activeTier && duration
      ? { amount: activeTier.prices?.[duration], currency: activeTier.currency || 'AED' }
      : null;

  const pickPrice = (tier: string, d: WarehouseDuration) => {
    setSizeTier(tier);
    setDuration(d);
    clear('sizeTier');
    clear('duration');
  };

  const validate = () => {
    const e: Record<string, string> = {};
    if (!subCategoryId) {
      e.category = rootCategoryId ? 'Choose a sub category' : 'Choose a category and sub category';
    } else if (options?.hasChildCategories && !childCategoryId && !tiers.length) {
      e.category = 'Choose a type';
    }
    if (name.trim().length < 2) {
      e.name = 'Tell us what we are storing';
    }
    if (subCategoryId && !activeTier) {
      e.sizeTier = 'Choose a storage size';
    }
    if (!startDate) {
      e.startDate = 'Choose a start date';
    } else if (startDate < todayKey()) {
      e.startDate = 'The start date cannot be in the past';
    }
    if (!duration) {
      e.duration = 'Choose how long to store';
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const submit = async () => {
    if (!validate()) {
      notify('Please complete the highlighted fields');
      return;
    }
    setSaving(true);
    try {
      const { booking: next, notices } = await WarehouseApi.updateItem(booking._id, {
        rootCategoryId,
        subCategoryId,
        childCategoryId,
        name: name.trim(),
        description: description.trim(),
        quantity,
        fragile,
        sizeTier: activeTier?.sizeTier ?? null,
        weightRange: weight,
        lengthCm: numOrNull(lengthCm),
        widthCm: numOrNull(widthCm),
        heightCm: numOrNull(heightCm),
        startDate,
        duration: duration as WarehouseDuration,
      });
      notifyAll(notices);
      onBookingChange(next);
      onNext(next);
    } catch (error) {
      notify(warehouseErrorMessage(error, 'Could not save the item details'));
    } finally {
      setSaving(false);
    }
  };

  const onDate = (event: DateTimePickerEvent, selected?: Date) => {
    if (Platform.OS === 'android') {
      setShowDate(false);
    }
    if (event.type === 'dismissed' || !selected) {
      return;
    }
    setStartDate(dayKey(selected));
    clear('startDate');
  };

  return (
    <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        {/* Category (design: lavender summary with "Change") */}
        <View>
          <View style={st.category}>
            <View style={s.flex}>
              <Text style={st.categoryLabel}>Category</Text>
              <Text style={st.categoryValue} numberOfLines={2}>
                {categoryLabel || 'Choose a category'}
              </Text>
            </View>
            <Pressable onPress={onChangeCategory} hitSlop={10} accessibilityRole="button">
              <Text style={st.change}>{categoryLabel ? 'Change' : 'Choose'}</Text>
            </Pressable>
          </View>
          {errors.category ? <Text style={st.errorBelow}>{errors.category}</Text> : null}
        </View>

        <Card title="What are we storing?">
          <Field label="Item name" error={errors.name}>
            <Input
              value={name}
              onChangeText={v => {
                setName(v);
                clear('name');
              }}
              placeholder="e.g. 3-seater sofa"
              maxLength={120}
              invalid={Boolean(errors.name)}
            />
          </Field>
          <Field label="Description">
            <Input
              value={description}
              onChangeText={setDescription}
              placeholder="Condition, colour, anything we should know"
              maxLength={1000}
              multiline
              style={st.textarea}
            />
          </Field>
          <View style={st.qtyRow}>
            <Text style={st.qtyLabel}>Quantity</Text>
            <QuantityStepper value={quantity} onChange={setQuantity} />
          </View>
        </Card>

        <Card title="Size & weight" subtitle="Used to pick the right vehicle for pickup">
          <Field label="Approx. weight" optional>
            <View style={st.chipRow}>
              {WEIGHT_OPTIONS.map(o => (
                <Chip
                  key={o.value}
                  selected={weight === o.value}
                  onPress={() => setWeight(weight === o.value ? null : o.value)}
                  style={st.chip4}
                >
                  {o.label}
                </Chip>
              ))}
            </View>
          </Field>
          <Field label="Dimensions (cm)" optional>
            <View style={st.chipRow}>
              <Input value={lengthCm} onChangeText={setLengthCm} placeholder="L" keyboardType="decimal-pad" style={st.dim} maxLength={6} />
              <Input value={widthCm} onChangeText={setWidthCm} placeholder="W" keyboardType="decimal-pad" style={st.dim} maxLength={6} />
              <Input value={heightCm} onChangeText={setHeightCm} placeholder="H" keyboardType="decimal-pad" style={st.dim} maxLength={6} />
            </View>
          </Field>

          {/* Storage sizes & prices (Warehouse Costing) — tapping a price picks size + weeks. */}
          <Field label="Storage size & price" error={errors.sizeTier}>
            {!subCategoryId ? (
              <Notice>Choose a category and sub category to see the storage sizes and prices.</Notice>
            ) : options === null ? (
              <View style={st.loadingRow}>
                <ActivityIndicator color={WH.primary} size="small" />
                <Text style={st.muted}>Loading sizes…</Text>
              </View>
            ) : !tiers.length ? (
              <Notice tone="warn">
                {options.hasChildCategories
                  ? 'Choose a type to see the storage sizes and prices.'
                  : 'No storage sizes are configured for this category yet.'}
              </Notice>
            ) : (
              <View style={{ gap: 10 }}>
                {tiers.map(t => {
                  const active = activeTier?.pricingId === t.pricingId;
                  return (
                    <Pressable
                      key={t.pricingId}
                      onPress={() => {
                        setSizeTier(t.sizeTier);
                        clear('sizeTier');
                      }}
                      style={[st.tier, active && st.tierActive]}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: active }}
                    >
                      <View style={st.tierHead}>
                        <View style={[st.radio, active && st.radioOn]}>
                          {active ? <View style={st.radioDot} /> : null}
                        </View>
                        <Text style={[st.tierName, active && { color: WH.primary }]}>{t.sizeTier}</Text>
                        {t.footprintFrom !== undefined ? (
                          <Text style={st.tierSize}>
                            {t.footprintFrom} – {t.footprintTo} sq ft
                          </Text>
                        ) : null}
                      </View>
                      <View style={st.chipRow}>
                        {DURATION_OPTIONS.map(d => {
                          const chosen = active && duration === d.value;
                          return (
                            <Pressable
                              key={d.value}
                              onPress={() => pickPrice(t.sizeTier, d.value)}
                              style={[st.priceCell, chosen && st.priceCellOn]}
                              accessibilityRole="button"
                              accessibilityLabel={`${t.sizeTier}, ${d.label}, ${money(t.prices?.[d.value], t.currency)}`}
                            >
                              <Text style={[st.priceWeeks, chosen && st.onText]}>{d.label}</Text>
                              <Text style={[st.priceValue, chosen && st.onText]} numberOfLines={1}>
                                {money(t.prices?.[d.value], t.currency)}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </Field>

          <Field label="Photos">
            <WarehousePhotoUploader
              bookingId={booking._id}
              photos={booking.item?.photos ?? []}
              onChange={onBookingChange}
            />
          </Field>
          <Checkbox checked={fragile} onChange={setFragile} label="Fragile — handle with care" />
        </Card>

        <Card title="How long?">
          <Field label="Storage start date" error={errors.startDate}>
            <InputButton
              value={startDate ? formatDay(startDate) : ''}
              placeholder="dd/mm/yyyy"
              icon="calendar-blank-outline"
              onPress={() => setShowDate(true)}
              invalid={Boolean(errors.startDate)}
            />
          </Field>
          <Field label="Number of weeks" error={errors.duration} style={{ marginBottom: 0 }}>
            <View style={st.chipRow}>
              {DURATION_OPTIONS.map(o => {
                const selected = duration === o.value;
                const price = activeTier?.prices?.[o.value];
                return (
                  <Chip
                    key={o.value}
                    selected={selected}
                    onPress={() => {
                      setDuration(o.value);
                      clear('duration');
                    }}
                    style={s.flex}
                  >
                    <Text style={chipTextStyle(selected)}>{o.label}</Text>
                    {price !== undefined && price !== null ? (
                      <Text style={[st.chipSub, selected && { color: WH.primary }]}>
                        {money(price, activeTier?.currency)}
                      </Text>
                    ) : null}
                  </Chip>
                );
              })}
            </View>
          </Field>
          {endDate ? (
            <Text style={st.ends}>
              Ends on <Text style={st.endsStrong}>{formatDay(endDate)}</Text>
              {estimate?.amount !== undefined && estimate?.amount !== null
                ? ` · storage ${money(estimate.amount, estimate.currency)}`
                : ''}
            </Text>
          ) : null}
        </Card>

        <Notice>The pickup price comes from Lalamove after you add your location.</Notice>
      </ScrollView>

      <StickyFooter>
        <PrimaryButton label="Next: Pickup location" onPress={submit} loading={saving} />
      </StickyFooter>

      {showDate ? (
        <DateTimePicker
          value={startDate ? keyToDate(startDate) : new Date()}
          mode="date"
          display={Platform.OS === 'ios' ? 'inline' : 'default'}
          minimumDate={keyToDate(todayKey())}
          maximumDate={keyToDate(addDaysKey(todayKey(), 60))}
          onChange={(e, d) => {
            onDate(e, d);
            if (Platform.OS === 'ios') {
              setShowDate(false);
            }
          }}
        />
      ) : null}
    </KeyboardAvoidingView>
  );
};

const st = StyleSheet.create({
  category: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: WH.primarySoft,
    borderRadius: 18,
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  categoryLabel: { ...appFont('semibold', 13), color: WH.primaryText },
  categoryValue: { ...appFont('bold', 17), color: WH.text, marginTop: 2 },
  change: { ...appFont('bold', 15), color: WH.primary, textDecorationLine: 'underline' },
  errorBelow: { ...appFont('regular', 12), color: WH.danger, marginTop: 6 },
  textarea: { minHeight: 90, textAlignVertical: 'top' },
  qtyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  qtyLabel: { ...appFont('semibold', 15), color: '#2B2F3E' },
  chipRow: { flexDirection: 'row', gap: 8 },
  chip4: { flex: 1, paddingHorizontal: 4 },
  dim: { flex: 1 },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  muted: { ...appFont('regular', 13), color: WH.muted },
  tier: { borderWidth: 1.5, borderColor: WH.border, borderRadius: 14, padding: 12, gap: 10 },
  tierActive: { borderColor: WH.primary, backgroundColor: '#F7F5FF' },
  tierHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: WH.faint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: { borderColor: WH.primary },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: WH.primary },
  tierName: { ...appFont('bold', 15), color: WH.text },
  tierSize: { ...appFont('regular', 12), color: WH.muted, marginLeft: 'auto' },
  priceCell: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: WH.border,
    backgroundColor: WH.bg,
    paddingVertical: 7,
    paddingHorizontal: 4,
    alignItems: 'center',
  },
  priceCellOn: { backgroundColor: WH.primary, borderColor: WH.primary },
  priceWeeks: { ...appFont('regular', 11), color: WH.muted },
  priceValue: { ...appFont('bold', 12), color: WH.text, marginTop: 1 },
  onText: { color: '#FFFFFF' },
  chipSub: { ...appFont('semibold', 11), color: WH.muted, marginTop: 2 },
  ends: { ...appFont('regular', 13), color: WH.muted, marginTop: 12 },
  endsStrong: { ...appFont('bold', 13), color: WH.text },
});
