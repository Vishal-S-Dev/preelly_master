import React from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  ToastAndroid,
  View,
  ViewStyle,
} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { appFont } from '../../../utils/fonts';
import { WAREHOUSE_STEPS } from '../../../utils/warehouseUtils';
import { useStableSafeAreaInsets } from '../../hooks/useStableSafeAreaInsets';

/**
 * Move to Warehouse building blocks, styled after the
 * "Warehouse Move Flow-png-final" designs (violet brand, lavender tints,
 * rounded cards, pill buttons).
 */
export const WH = {
  primary: '#3A00FF',
  primarySoft: '#ECE9FE',
  primaryText: '#2A1F7A',
  text: '#14142B',
  muted: '#6B7080',
  faint: '#9AA0AE',
  border: '#E3E5EE',
  inputBg: '#F1F2F7',
  bg: '#FFFFFF',
  dark: '#14142B',
  danger: '#DC2626',
  dangerSoft: '#FEF2F2',
  warn: '#B45309',
  warnSoft: '#FEF3C7',
  success: '#047857',
};

/** Short, non-blocking message (web uses toast): Android toast, iOS alert. */
export const notify = (message?: string | null, title = 'Move to Warehouse') => {
  if (!message) {
    return;
  }
  if (Platform.OS === 'android') {
    ToastAndroid.show(message, ToastAndroid.LONG);
  } else {
    Alert.alert(title, message);
  }
};

/** Server notices returned with a change (e.g. "Your price changed"). */
export const notifyAll = (messages?: string[]) => {
  const list = (messages ?? []).filter(Boolean);
  if (list.length) {
    notify(list.join('\n'));
  }
};

/** Top bar: back chevron, centred title. */
export const WarehouseHeader: React.FC<{ title: string; onBack?: () => void; right?: React.ReactNode }> = ({
  title,
  onBack,
  right,
}) => {
  const insets = useStableSafeAreaInsets();
  return (
    <View style={[s.header, { paddingTop: insets.top + 6 }]}>
      {onBack ? (
        <Pressable
          onPress={onBack}
          hitSlop={12}
          style={s.headerBtn}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Icon name="chevron-left" size={30} color={WH.text} />
        </Pressable>
      ) : (
        <View style={s.headerBtn} />
      )}
      <Text style={s.headerTitle} numberOfLines={1}>
        {title}
      </Text>
      <View style={s.headerBtn}>{right}</View>
    </View>
  );
};

/** "Step 1 of 3 · Item details   Location · Review" with three bars. */
export const WarehouseStepper: React.FC<{ current: number; allDone?: boolean }> = ({
  current,
  allDone = false,
}) => {
  const rest = WAREHOUSE_STEPS.slice(current + 1).join(' · ');
  return (
    <View style={s.stepper}>
      <View style={s.stepperLabels}>
        <Text style={s.stepperCurrent}>
          Step {current + 1} of {WAREHOUSE_STEPS.length} · {WAREHOUSE_STEPS[current]}
        </Text>
        {rest ? <Text style={s.stepperRest}>{rest}</Text> : null}
      </View>
      <View style={s.stepperBars}>
        {WAREHOUSE_STEPS.map((label, i) => (
          <View
            key={label}
            style={[s.stepperBar, (i <= current || allDone) && s.stepperBarDone]}
          />
        ))}
      </View>
    </View>
  );
};

export const Card: React.FC<{
  title?: React.ReactNode;
  subtitle?: string;
  right?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}> = ({ title, subtitle, right, style, children }) => (
  <View style={[s.card, style]}>
    {title || right ? (
      <View style={s.cardHead}>
        <View style={s.flex}>
          {typeof title === 'string' ? <Text style={s.cardTitle}>{title}</Text> : title}
          {subtitle ? <Text style={s.cardSubtitle}>{subtitle}</Text> : null}
        </View>
        {right}
      </View>
    ) : null}
    {children}
  </View>
);

export const Field: React.FC<{
  label: string;
  optional?: boolean;
  error?: string;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}> = ({ label, optional, error, style, children }) => (
  <View style={[s.field, style]}>
    <Text style={s.label}>
      {label}
      {optional ? <Text style={s.labelOptional}> (optional)</Text> : null}
    </Text>
    {children}
    {error ? <Text style={s.error}>{error}</Text> : null}
  </View>
);

export const Input = React.forwardRef<TextInput, TextInputProps & { invalid?: boolean }>(
  ({ style, invalid, ...props }, ref) => (
    <TextInput
      ref={ref}
      placeholderTextColor={WH.faint}
      style={[s.input, invalid && s.inputInvalid, style]}
      {...props}
    />
  ),
);
Input.displayName = 'WarehouseInput';

/** Tappable box that looks like an input (dates, search). */
export const InputButton: React.FC<{
  value?: string;
  placeholder: string;
  icon?: string;
  leftIcon?: string;
  onPress: () => void;
  invalid?: boolean;
  disabled?: boolean;
}> = ({ value, placeholder, icon, leftIcon, onPress, invalid, disabled }) => (
  <Pressable
    onPress={onPress}
    disabled={disabled}
    style={[s.input, s.inputButton, invalid && s.inputInvalid, disabled && s.disabled]}
    accessibilityRole="button"
  >
    {leftIcon ? <Icon name={leftIcon} size={20} color={WH.muted} /> : null}
    <Text style={[s.inputButtonText, !value && s.placeholder]} numberOfLines={1}>
      {value || placeholder}
    </Text>
    {icon ? <Icon name={icon} size={20} color={WH.text} /> : null}
  </Pressable>
);

export const Chip: React.FC<{
  selected?: boolean;
  onPress: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}> = ({ selected, onPress, disabled, style, children }) => (
  <Pressable
    onPress={onPress}
    disabled={disabled}
    style={[s.chip, selected && s.chipSelected, disabled && s.disabled, style]}
    accessibilityRole="button"
    accessibilityState={{ selected: Boolean(selected), disabled: Boolean(disabled) }}
  >
    {typeof children === 'string' ? (
      <Text style={[s.chipText, selected && s.chipTextSelected]}>{children}</Text>
    ) : (
      children
    )}
  </Pressable>
);

export const chipTextStyle = (selected?: boolean) => [s.chipText, selected && s.chipTextSelected];

export const QuantityStepper: React.FC<{
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
}> = ({ value, onChange, min = 1, max = 50 }) => (
  <View style={s.qty}>
    <Pressable
      onPress={() => onChange(Math.max(min, value - 1))}
      disabled={value <= min}
      hitSlop={8}
      style={s.qtyBtn}
      accessibilityLabel="Decrease quantity"
    >
      <Icon name="minus" size={22} color={value <= min ? WH.faint : WH.text} />
    </Pressable>
    <Text style={s.qtyValue}>{value}</Text>
    <Pressable
      onPress={() => onChange(Math.min(max, value + 1))}
      disabled={value >= max}
      hitSlop={8}
      style={s.qtyBtn}
      accessibilityLabel="Increase quantity"
    >
      <Icon name="plus" size={22} color={value >= max ? WH.faint : WH.text} />
    </Pressable>
  </View>
);

export const Checkbox: React.FC<{ checked: boolean; onChange: (v: boolean) => void; label: string }> = ({
  checked,
  onChange,
  label,
}) => (
  <Pressable
    onPress={() => onChange(!checked)}
    style={s.checkRow}
    accessibilityRole="checkbox"
    accessibilityState={{ checked }}
  >
    <View style={[s.checkBox, checked && s.checkBoxOn]}>
      {checked ? <Icon name="check-bold" size={18} color="#FFFFFF" /> : null}
    </View>
    <Text style={s.checkLabel}>{label}</Text>
  </Pressable>
);

export const PrimaryButton: React.FC<{
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  icon?: string;
  style?: StyleProp<ViewStyle>;
}> = ({ label, onPress, loading, disabled, icon, style }) => (
  <Pressable
    onPress={onPress}
    disabled={disabled || loading}
    style={[s.primaryBtn, (disabled || loading) && s.disabled, style]}
    accessibilityRole="button"
    accessibilityLabel={label}
  >
    {loading ? (
      <ActivityIndicator color="#FFFFFF" />
    ) : (
      <>
        {icon ? <Icon name={icon} size={22} color="#FFFFFF" /> : null}
        <Text style={s.primaryText}>{label}</Text>
      </>
    )}
  </Pressable>
);

export const SecondaryButton: React.FC<{
  label: string;
  onPress: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}> = ({ label, onPress, disabled, style }) => (
  <Pressable
    onPress={onPress}
    disabled={disabled}
    style={[s.secondaryBtn, disabled && s.disabled, style]}
    accessibilityRole="button"
  >
    <Text style={s.secondaryText}>{label}</Text>
  </Pressable>
);

export const LinkButton: React.FC<{
  label: string;
  onPress: () => void;
  disabled?: boolean;
  underline?: boolean;
  style?: StyleProp<ViewStyle>;
}> = ({ label, onPress, disabled, underline, style }) => (
  <Pressable onPress={onPress} disabled={disabled} hitSlop={8} style={[disabled && s.disabled, style]}>
    <Text style={[s.link, underline && s.linkUnderline]}>{label}</Text>
  </Pressable>
);

/** Fixed bottom bar for the step's main action. */
export const StickyFooter: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const insets = useStableSafeAreaInsets();
  return <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, 14) }]}>{children}</View>;
};

export const Notice: React.FC<{ tone?: 'info' | 'warn' | 'error'; children: React.ReactNode }> = ({
  tone = 'info',
  children,
}) => (
  <View
    style={[
      s.notice,
      tone === 'warn' && { backgroundColor: WH.warnSoft },
      tone === 'error' && { backgroundColor: WH.dangerSoft },
    ]}
  >
    <Icon
      name={tone === 'info' ? 'information-outline' : 'alert-circle-outline'}
      size={18}
      color={tone === 'warn' ? WH.warn : tone === 'error' ? WH.danger : WH.primaryText}
    />
    <Text
      style={[
        s.noticeText,
        tone === 'warn' && { color: WH.warn },
        tone === 'error' && { color: WH.danger },
      ]}
    >
      {children}
    </Text>
  </View>
);

/** A/B stop badge on the pickup screen. */
export const StopBadge: React.FC<{ letter: string; dark?: boolean }> = ({ letter, dark }) => (
  <View style={[s.stop, dark && { backgroundColor: WH.dark }]}>
    <Text style={s.stopText}>{letter}</Text>
  </View>
);

export const s = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: WH.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingBottom: 8,
    backgroundColor: WH.bg,
  },
  headerBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { ...appFont('bold', 19), flex: 1, textAlign: 'center', color: WH.text },
  stepper: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: WH.border,
  },
  stepperLabels: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  stepperCurrent: { ...appFont('semibold', 13), color: WH.primary },
  stepperRest: { ...appFont('semibold', 13), color: WH.muted },
  stepperBars: { flexDirection: 'row', gap: 6 },
  stepperBar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: WH.border },
  stepperBarDone: { backgroundColor: WH.primary },
  content: { padding: 16, paddingBottom: 140, gap: 16 },
  card: {
    borderWidth: 1,
    borderColor: WH.border,
    borderRadius: 18,
    padding: 16,
    backgroundColor: WH.bg,
  },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 12 },
  cardTitle: { ...appFont('bold', 17), color: WH.text },
  cardSubtitle: { ...appFont('regular', 13), color: WH.muted, marginTop: 3 },
  field: { marginBottom: 14 },
  label: { ...appFont('semibold', 14), color: '#2B2F3E', marginBottom: 7 },
  labelOptional: { ...appFont('regular', 13), color: WH.muted },
  error: { ...appFont('regular', 12), color: WH.danger, marginTop: 5 },
  input: {
    ...appFont('regular', 15),
    backgroundColor: WH.inputBg,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    color: WH.text,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  inputInvalid: { borderColor: '#FCA5A5' },
  inputButton: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  inputButtonText: { ...appFont('regular', 15), flex: 1, color: WH.text },
  placeholder: { color: WH.faint },
  chip: {
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: WH.border,
    backgroundColor: WH.bg,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  chipSelected: { borderColor: WH.primary, backgroundColor: WH.primarySoft },
  chipText: { ...appFont('semibold', 14), color: WH.text, textAlign: 'center' },
  chipTextSelected: { color: WH.primary },
  qty: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: WH.inputBg,
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 14,
  },
  qtyBtn: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  qtyValue: { ...appFont('bold', 18), color: WH.text, minWidth: 22, textAlign: 'center' },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  checkBox: {
    width: 26,
    height: 26,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: WH.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkBoxOn: { backgroundColor: WH.primary, borderColor: WH.primary },
  checkLabel: { ...appFont('semibold', 15), color: WH.text, flex: 1 },
  primaryBtn: {
    minHeight: 54,
    borderRadius: 999,
    backgroundColor: WH.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 20,
  },
  primaryText: { ...appFont('bold', 17), color: '#FFFFFF' },
  secondaryBtn: {
    minHeight: 54,
    borderRadius: 999,
    backgroundColor: WH.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  secondaryText: { ...appFont('bold', 17), color: WH.primaryText },
  link: { ...appFont('bold', 15), color: WH.primary },
  linkUnderline: { textDecorationLine: 'underline' },
  disabled: { opacity: 0.5 },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: WH.bg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: WH.border,
  },
  notice: {
    flexDirection: 'row',
    gap: 8,
    borderRadius: 12,
    backgroundColor: WH.primarySoft,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  noticeText: { ...appFont('regular', 13), lineHeight: 18, color: WH.primaryText, flex: 1 },
  stop: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: WH.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopText: { ...appFont('bold', 15), color: '#FFFFFF' },
  row: { flexDirection: 'row', alignItems: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
});
