import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { WarehouseApi } from '../../../data/api/WarehouseApi';
import {
  NearbyWarehouse,
  WarehouseCategory,
  WarehouseCategorySelection,
  WarehouseCoupon,
} from '../../../types/warehouse.types';
import { appFont } from '../../../utils/fonts';
import { distanceLabel, formatDay, money } from '../../../utils/warehouseUtils';
import { useStableSafeAreaInsets } from '../../hooks/useStableSafeAreaInsets';
import { WH } from './WarehouseUi';

/** Bottom sheet shell: title, close, scrollable body. */
export const Sheet: React.FC<{
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ visible, title, onClose, children }) => {
  const insets = useStableSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={st.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={[st.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <View style={st.handle} />
          <View style={st.sheetHead}>
            <Text style={st.sheetTitle}>{title}</Text>
            <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Close">
              <Icon name="close" size={24} color={WH.text} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={st.sheetBody} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const LEVEL_TITLES = ['Choose a category', 'Choose a sub category', 'Choose a type'];

/**
 * Walks the warehouse categories (only those with storage pricing):
 * main → sub → type. Warehouse pricing is configured per root › sub (› child),
 * so the walk stops at the third level (web CategoryPickerModal).
 */
export const CategoryPickerSheet: React.FC<{
  visible: boolean;
  onClose: () => void;
  onSelect: (c: WarehouseCategorySelection) => void;
  initialRootId?: string | null;
}> = ({ visible, onClose, onSelect, initialRootId }) => {
  const [path, setPath] = useState<Array<{ _id: string; name: string }>>([]);
  const [levels, setLevels] = useState<WarehouseCategory[][]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (parentId: string | null, depth: number) => {
    setLoading(true);
    setError('');
    try {
      const rows = await WarehouseApi.categories(parentId);
      setLevels(prev => [...prev.slice(0, depth), rows]);
      return rows;
    } catch {
      setError('Could not load categories. Please try again.');
      return [];
    } finally {
      setLoading(false);
    }
  }, []);

  const finish = useCallback(
    (chosen: Array<{ _id: string; name: string }>) => {
      onSelect({
        rootCategoryId: chosen[0]?._id ?? null,
        subCategoryId: chosen[1]?._id ?? null,
        childCategoryId: chosen[2]?._id ?? null,
        names: {
          root: chosen[0]?.name ?? null,
          sub: chosen[1]?.name ?? null,
          child: chosen[2]?.name ?? null,
        },
      });
      onClose();
    },
    [onClose, onSelect],
  );

  const choose = useCallback(
    async (cat: WarehouseCategory, depth: number, basePath: Array<{ _id: string; name: string }>) => {
      const chosen = [...basePath.slice(0, depth), { _id: cat._id, name: cat.name }];
      setPath(chosen);
      const hasChildren = Number(cat.isChild) === 1;
      // Root always needs a sub category; deeper levels stop at a leaf or the third level.
      if (depth === 0 || (hasChildren && depth < 2)) {
        const rows = await load(cat._id, depth + 1);
        if (!rows.length && depth > 0) {
          finish(chosen);
        }
        return;
      }
      finish(chosen);
    },
    [finish, load],
  );

  useEffect(() => {
    if (!visible) {
      return;
    }
    setPath([]);
    setLevels([]);
    load(null, 0).then(roots => {
      const root = initialRootId ? roots.find(r => String(r._id) === String(initialRootId)) : null;
      if (root) {
        void choose(root, 0, []);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const depth = path.length;
  const options = levels[depth] ?? [];

  return (
    <Sheet visible={visible} title={LEVEL_TITLES[Math.min(depth, 2)]} onClose={onClose}>
      {depth > 0 ? (
        <Pressable onPress={() => setPath(path.slice(0, -1))} style={st.crumb} hitSlop={6}>
          <Icon name="chevron-left" size={18} color={WH.primary} />
          <Text style={st.crumbText} numberOfLines={1}>
            {path.map(p => p.name).join(' › ')}
          </Text>
        </Pressable>
      ) : null}
      {loading ? (
        <ActivityIndicator color={WH.primary} style={st.loader} />
      ) : error ? (
        <Text style={st.errorText}>{error}</Text>
      ) : !options.length ? (
        <Text style={st.emptyText}>
          {depth === 0
            ? 'Storage isn’t available for any category yet. Please check back soon.'
            : 'No categories here.'}
        </Text>
      ) : depth === 0 ? (
        <View style={st.grid}>
          {options.map(cat => (
            <Pressable
              key={cat._id}
              onPress={() => choose(cat, 0, path)}
              style={st.gridCard}
              accessibilityRole="button"
            >
              <View style={st.gridIcon}>
                <Icon name="package-variant-closed" size={22} color={WH.text} />
              </View>
              <Text style={st.gridText} numberOfLines={2}>
                {cat.name}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : (
        <View style={st.list}>
          {options.map((cat, i) => (
            <Pressable
              key={cat._id}
              onPress={() => choose(cat, depth, path)}
              style={[st.listRow, i > 0 && st.listDivider]}
              accessibilityRole="button"
            >
              <Text style={st.listText}>{cat.name}</Text>
              {Number(cat.isChild) === 1 && depth < 2 ? (
                <Icon name="chevron-right" size={20} color={WH.faint} />
              ) : null}
            </Pressable>
          ))}
        </View>
      )}
    </Sheet>
  );
};

/** "Choose another warehouse" — only warehouses the API says can take this item. */
export const WarehousePickerSheet: React.FC<{
  visible: boolean;
  onClose: () => void;
  warehouses: NearbyWarehouse[];
  selectedId: string | null;
  onSelect: (w: NearbyWarehouse) => void;
}> = ({ visible, onClose, warehouses, selectedId, onSelect }) => (
  <Sheet visible={visible} title="Choose a warehouse" onClose={onClose}>
    {!warehouses.length ? (
      <Text style={st.emptyText}>No other warehouse can take this item from your pickup address.</Text>
    ) : (
      warehouses.map(w => {
        const selected = String(w._id) === String(selectedId);
        return (
          <Pressable
            key={w._id}
            onPress={() => {
              onSelect(w);
              onClose();
            }}
            style={[st.option, selected && st.optionSelected]}
            accessibilityRole="button"
            accessibilityState={{ selected }}
          >
            <View style={st.optionIcon}>
              <Icon name="warehouse" size={22} color={WH.text} />
            </View>
            <View style={{ flex: 1 }}>
              <View style={st.optionTitleRow}>
                <Text style={st.optionTitle} numberOfLines={1}>
                  {w.name}
                </Text>
                {w.recommended ? <Text style={st.pill}>Nearest</Text> : null}
              </View>
              {w.fullAddress ? <Text style={st.optionSub}>{w.fullAddress}</Text> : null}
              <Text style={st.optionMeta}>
                {[
                  distanceLabel(w),
                  w.availableCapacity !== null && w.availableCapacity !== undefined
                    ? `${Math.floor(w.availableCapacity)} sq ft free`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
            {selected ? <Icon name="check-bold" size={20} color={WH.primary} /> : null}
          </Pressable>
        );
      })
    )}
  </Sheet>
);

/** Coupons the API offers for this booking, with eligibility and saving. */
export const CouponListSheet: React.FC<{
  visible: boolean;
  onClose: () => void;
  coupons: WarehouseCoupon[] | null;
  currency: string;
  appliedId?: string | null;
  busy?: boolean;
  onApply: (code: string) => void;
}> = ({ visible, onClose, coupons, currency, appliedId, busy, onApply }) => (
  <Sheet visible={visible} title="Available coupons" onClose={onClose}>
    {coupons === null ? (
      <ActivityIndicator color={WH.primary} style={st.loader} />
    ) : !coupons.length ? (
      <Text style={st.emptyText}>No coupons are available for this booking right now.</Text>
    ) : (
      coupons.map(c => {
        const isApplied = appliedId === c.couponId;
        return (
          <View key={c.couponId} style={st.option}>
            <View style={{ flex: 1 }}>
              <Text style={st.couponCode}>{c.couponCode}</Text>
              {c.couponName ? <Text style={st.optionSub}>{c.couponName}</Text> : null}
              {c.description ? <Text style={st.optionMeta}>{c.description}</Text> : null}
              <Text style={st.optionMeta}>
                {c.discountType === 'percentage'
                  ? `${c.discountValue}% off storage`
                  : `${money(c.discountValue, currency)} off storage`}
                {c.endDate ? ` · until ${formatDay(c.endDate)}` : ''}
              </Text>
              {c.eligible ? (
                <Text style={st.save}>You save {money(c.discountAmount, currency)}</Text>
              ) : c.reason ? (
                <Text style={st.reason}>{c.reason}</Text>
              ) : null}
            </View>
            <Pressable
              onPress={() => onApply(c.couponCode)}
              disabled={!c.eligible || busy || isApplied}
              style={[st.applyBtn, (!c.eligible || isApplied) && st.applyBtnOff]}
              accessibilityRole="button"
            >
              <Text style={[st.applyText, (!c.eligible || isApplied) && st.applyTextOff]}>
                {isApplied ? 'Applied' : 'Apply'}
              </Text>
            </Pressable>
          </View>
        );
      })
    )}
  </Sheet>
);

const st = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(15,17,35,0.45)', justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '85%',
    backgroundColor: WH.bg,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  handle: {
    alignSelf: 'center',
    width: 42,
    height: 5,
    borderRadius: 3,
    backgroundColor: WH.border,
    marginTop: 8,
  },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  sheetTitle: { ...appFont('bold', 18), color: WH.text },
  sheetBody: { paddingHorizontal: 20, paddingBottom: 12, gap: 10 },
  loader: { marginVertical: 32 },
  errorText: { ...appFont('regular', 14), color: WH.danger, textAlign: 'center', marginVertical: 24 },
  emptyText: { ...appFont('regular', 14), color: WH.muted, textAlign: 'center', marginVertical: 24 },
  crumb: { flexDirection: 'row', alignItems: 'center', gap: 2, marginBottom: 4 },
  crumbText: { ...appFont('semibold', 14), color: WH.primary, flex: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  gridCard: {
    width: '48%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1.5,
    borderColor: WH.border,
    borderRadius: 16,
    padding: 12,
  },
  gridIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: WH.inputBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridText: { ...appFont('bold', 15), color: WH.text, flex: 1 },
  list: { borderWidth: 1, borderColor: WH.border, borderRadius: 14 },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 15,
  },
  listDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: WH.border },
  listText: { ...appFont('semibold', 15), color: WH.text, flex: 1 },
  option: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    borderWidth: 1,
    borderColor: WH.border,
    borderRadius: 16,
    padding: 14,
  },
  optionSelected: { borderWidth: 2, borderColor: WH.primary, backgroundColor: WH.primarySoft },
  optionIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: WH.inputBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  optionTitle: { ...appFont('bold', 15), color: WH.text, flexShrink: 1 },
  optionSub: { ...appFont('regular', 13), color: WH.muted, marginTop: 2 },
  optionMeta: { ...appFont('regular', 12), color: WH.muted, marginTop: 4 },
  pill: {
    ...appFont('bold', 12),
    color: WH.primary,
    backgroundColor: WH.primarySoft,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  couponCode: { ...appFont('bold', 15), color: WH.text, letterSpacing: 0.5 },
  save: { ...appFont('semibold', 13), color: WH.success, marginTop: 4 },
  reason: { ...appFont('regular', 12), color: WH.warn, marginTop: 4 },
  applyBtn: {
    borderRadius: 999,
    backgroundColor: WH.primary,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  applyBtnOff: { backgroundColor: WH.border },
  applyText: { ...appFont('bold', 13), color: '#FFFFFF' },
  applyTextOff: { color: WH.muted },
});
