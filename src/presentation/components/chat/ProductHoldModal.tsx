import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';

/** The exact copy the backend sends back; mirrors web's `productHold.js`. */
export const PRODUCT_HOLD_MESSAGE =
  'The seller is currently in the process of finalizing a deal with another buyer. This item is temporarily reserved. Please check back in 10 minutes if it becomes available.';

interface Props {
  visible: boolean;
  message?: string;
  onClose: () => void;
}

/** Shown to a buyer who tries to accept/checkout a listing already held by another
 * buyer's accepted offer — mirrors web's centered "Item temporarily reserved" dialog
 * (amber clock icon, bold title, gray body, full-width blue "Okay" button). */
export const ProductHoldModal: React.FC<Props> = ({ visible, message, onClose }) => (
  <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
    <Pressable style={styles.backdrop} onPress={onClose}>
      <Pressable style={styles.card} onPress={() => undefined}>
        <View style={styles.iconCircle}>
          <Icon name="clock-outline" size={28} color="#F59E0B" />
        </View>
        <Text style={styles.title}>Item temporarily reserved</Text>
        <Text style={styles.message}>{message || PRODUCT_HOLD_MESSAGE}</Text>
        <Pressable style={styles.okButton} onPress={onClose}>
          <Text style={styles.okButtonText}>Okay</Text>
        </Pressable>
      </Pressable>
    </Pressable>
  </Modal>
);

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 24,
    paddingVertical: 24,
    alignItems: 'center',
  },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FFFBEB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    marginTop: 16,
    fontSize: 17,
    fontWeight: '800',
    color: '#111827',
    textAlign: 'center',
  },
  message: {
    marginTop: 8,
    fontSize: 14,
    color: '#4B5563',
    textAlign: 'center',
    lineHeight: 20,
  },
  okButton: {
    marginTop: 24,
    width: '100%',
    borderRadius: 999,
    backgroundColor: '#0000FF',
    paddingVertical: 14,
    alignItems: 'center',
  },
  okButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
});
