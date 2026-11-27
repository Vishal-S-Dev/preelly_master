import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { appFont } from '../../../utils/fonts';
import { WH } from '../../screens/warehouse/WarehouseUi';

/**
 * "Not ready to sell?" card under the Add Post category grid (design
 * "1 · Add Post — Categories"). Opens the Move to Warehouse booking flow.
 */
export const MoveToWarehousePromo: React.FC<{ onMove: () => void }> = ({ onMove }) => (
  <View style={st.card}>
    <View style={st.top}>
      <View style={st.icon}>
        <Icon name="warehouse" size={30} color={WH.primary} />
      </View>
      <View style={st.copy}>
        <Text style={st.title}>Not ready to sell?</Text>
        <Text style={st.body}>We pick it up and keep it safe in our warehouse, billed by the week.</Text>
      </View>
    </View>
    <Pressable onPress={onMove} style={st.btn} accessibilityRole="button" accessibilityLabel="Move to Warehouse">
      <Icon name="truck-outline" size={22} color="#FFFFFF" />
      <Text style={st.btnText}>Move to Warehouse</Text>
    </Pressable>
  </View>
);

const st = StyleSheet.create({
  card: {
    marginTop: 18,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: WH.border,
    borderRadius: 20,
    padding: 16,
    backgroundColor: '#FFFFFF',
  },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  icon: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: WH.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: { flex: 1 },
  title: { ...appFont('bold', 18), color: WH.text },
  body: { ...appFont('regular', 14), lineHeight: 20, color: WH.muted, marginTop: 4 },
  btn: {
    marginTop: 16,
    minHeight: 52,
    borderRadius: 999,
    backgroundColor: WH.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  btnText: { ...appFont('bold', 17), color: '#FFFFFF' },
});
