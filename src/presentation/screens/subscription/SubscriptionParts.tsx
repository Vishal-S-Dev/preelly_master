import React from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { UserSubscription } from '../../../types/subscription.types';
import { formatDate } from '../../../utils/subscriptionUtils';
import { useAppTheme } from '../../hooks/useAppTheme';
import { useCreatePostStyles } from '../../hooks/useCreatePostStyles';
import { useStableSafeAreaInsets } from '../../hooks/useStableSafeAreaInsets';
import { SUB_COLORS, subStyles as s } from './subscriptionStyles';

/** Watermark art used on the app's package cards (AdPackageCard). */
export const PREELLY_ELEMENT = require('../../../../assets/icons/preelly_element.png');

/**
 * Same header as the app's purchase flow (CreatePostHeader): chevron back,
 * centred title, one icon action on the right.
 */
export const SubscriptionHeader: React.FC<{
  title: string;
  onBack: () => void;
  rightIcon?: string;
  rightLabel?: string;
  onRight?: () => void;
}> = ({ title, onBack, rightIcon = 'help-circle-outline', rightLabel = 'Help', onRight }) => {
  const theme = useAppTheme();
  const styles = useCreatePostStyles();
  const insets = useStableSafeAreaInsets();
  return (
    <View style={{ backgroundColor: SUB_COLORS.bg, paddingTop: insets.top }}>
      <View style={styles.header}>
        <Pressable
          onPress={onBack}
          style={styles.headerBtn}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Icon name="chevron-left" size={28} color={theme.text} />
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {title}
        </Text>
        {onRight ? (
          <Pressable
            onPress={onRight}
            style={styles.headerHelpBtn}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel={rightLabel}
          >
            <Icon name={rightIcon} size={26} color={theme.text} />
          </Pressable>
        ) : (
          <View style={styles.headerHelpBtn} />
        )}
      </View>
    </View>
  );
};

/** Empty / error / info state — app style (icon bubble, title, message, text action). */
export const StateView: React.FC<{
  icon: string;
  title: string;
  message?: string;
  tone?: 'default' | 'error';
  actionLabel?: string;
  onAction?: () => void;
}> = ({ icon, title, message, tone = 'default', actionLabel, onAction }) => (
  <View style={s.centerWrap}>
    <View style={[s.stateIcon, tone === 'error' && s.stateIconError]}>
      <Icon
        name={icon}
        size={30}
        color={tone === 'error' ? SUB_COLORS.danger : SUB_COLORS.primary}
      />
    </View>
    <Text style={s.stateTitle}>{title}</Text>
    {message ? <Text style={s.stateMessage}>{message}</Text> : null}
    {actionLabel && onAction ? (
      <Pressable onPress={onAction} hitSlop={8} accessibilityRole="button">
        <Text style={s.retryText}>{actionLabel}</Text>
      </Pressable>
    ) : null}
  </View>
);

/** Fixed bottom bar with the app's pill button (PlaceAnAd / BuyPackage footer). */
export const FooterButton: React.FC<{
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  icon?: string;
  note?: string;
  error?: string;
}> = ({ label, onPress, loading, disabled, icon, note, error }) => {
  const insets = useStableSafeAreaInsets();
  return (
    <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, 14) }]}>
      <Pressable
        onPress={onPress}
        disabled={disabled || loading}
        style={[s.primaryBtn, (disabled || loading) && s.btnDisabled]}
        accessibilityRole="button"
        accessibilityLabel={label}
      >
        {loading ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <>
            {icon ? <Icon name={icon} size={18} color="#FFFFFF" /> : null}
            <Text style={s.primaryBtnText}>{label}</Text>
          </>
        )}
      </Pressable>
      {error ? <Text style={s.footerError}>{error}</Text> : null}
      {!error && note ? <Text style={s.footerNote}>{note}</Text> : null}
    </View>
  );
};

/** "You already have an active Growth subscription for … until …" */
export const ActiveSubscriptionNote: React.FC<{ subscription: UserSubscription | null }> = ({
  subscription,
}) => {
  if (!subscription) {
    return null;
  }
  const scheduled = subscription.status === 'scheduled';
  return (
    <View style={s.note}>
      <Icon name="information-outline" size={18} color={SUB_COLORS.blueText} />
      <Text style={s.noteText}>
        You already have {scheduled ? 'an upcoming' : 'an active'}{' '}
        <Text style={s.noteStrong}>{subscription.planName}</Text> plan for{' '}
        {subscription.pricingGroupLabel} until {formatDate(subscription.expiryDate)}. A new
        purchase starts when it ends.
      </Text>
    </View>
  );
};

export const LoadingCards: React.FC<{ count?: number }> = ({ count = 3 }) => (
  <View style={{ paddingTop: 4 }}>
    {Array.from({ length: count }).map((_, i) => (
      <View key={i} style={s.skeletonCard} />
    ))}
    <ActivityIndicator color={SUB_COLORS.primary} style={{ marginTop: 4 }} />
  </View>
);
