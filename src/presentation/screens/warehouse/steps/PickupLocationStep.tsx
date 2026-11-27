import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { WarehouseApi } from '../../../../data/api/WarehouseApi';
import { NearbyWarehouse, WarehouseBooking, WarehousePickupMode } from '../../../../types/warehouse.types';
import { appFont } from '../../../../utils/fonts';
import { getCurrentGpsCoordinates } from '../../../../utils/geolocationService';
import { requestLocationPermission, showLocationPermissionAlert } from '../../../../utils/locationPermissions';
import { resolveGoogleMapsProvider } from '../../../../utils/mapProvider';
import { getMapsNativeModule, MapsNativeModule } from '../../../../utils/mapsNativeModule';
import { PlaceSuggestion, resolvePlaceSelection, searchPlaces } from '../../../../utils/placesSearch';
import { reverseGeocode } from '../../../../utils/reverseGeocode';
import {
  dayKey,
  distanceLabel,
  formatDay,
  keyToDate,
  todayKey,
  warehouseErrorMessage,
} from '../../../../utils/warehouseUtils';
import { useAppSelector } from '../../../hooks/useRedux';
import { WarehousePickerSheet } from '../WarehouseSheets';
import {
  Card,
  Checkbox,
  Chip,
  Field,
  Input,
  InputButton,
  Notice,
  PrimaryButton,
  StickyFooter,
  StopBadge,
  WH,
  notify,
  s,
} from '../WarehouseUi';

interface Props {
  booking: WarehouseBooking;
  onBookingChange: (b: WarehouseBooking) => void;
  onNext: (b: WarehouseBooking) => void;
}

interface PickupPoint {
  lat: number;
  lng: number;
  address: string;
  placeId: string | null;
}

const DUBAI = { latitude: 25.2048, longitude: 55.2708 };
const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Step 2 · Pickup location (web PickupLocationStep): map pin or search for
 * point A, landmark / driver phone, the nearest eligible
 * warehouse as point B, and ASAP or a scheduled pickup time.
 */
export const PickupLocationStep: React.FC<Props> = ({ booking, onBookingChange, onNext }) => {
  const user = useAppSelector(state => state.auth.user);
  const p = booking.pickup ?? {};
  const [point, setPoint] = useState<PickupPoint | null>(() =>
    Number.isFinite(p.latitude) && Number.isFinite(p.longitude)
      ? {
          lat: p.latitude as number,
          lng: p.longitude as number,
          address: p.address ?? '',
          placeId: p.placeId ?? null,
        }
      : null,
  );
  // Flat / house no. and floor are no longer asked for on this screen. The API
  // (warehouseBookingService.updateLocation) still requires both, so keep any
  // saved value and otherwise send "N/A".
  const flatNo = p.flatNo?.trim() || 'N/A';
  const floor = String(p.floor ?? '').trim() || 'N/A';
  const [landmark, setLandmark] = useState(p.landmark ?? '');
  const [lift, setLift] = useState(p.liftAvailable !== false);
  const [contactPhone, setContactPhone] = useState(p.contactPhone || user?.phone || '');
  const [mode, setMode] = useState<WarehousePickupMode>(p.mode ?? 'ASAP');
  const [schedule, setSchedule] = useState<Date | null>(p.scheduledAt ? new Date(p.scheduledAt) : null);
  const [picker, setPicker] = useState<'date' | 'time' | null>(null);

  const [warehouses, setWarehouses] = useState<NearbyWarehouse[]>([]);
  const [loadingWarehouses, setLoadingWarehouses] = useState(false);
  const [warehouseError, setWarehouseError] = useState('');
  const [warehouseId, setWarehouseId] = useState<string | null>(booking.storage?.warehouseId ?? null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);

  // Address search
  const [query, setQuery] = useState(p.address ?? '');
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchAbort = useRef<AbortController | null>(null);
  const geocodeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const mapsModule = useMemo(() => getMapsNativeModule(), []);
  const mapProvider = useMemo(() => resolveGoogleMapsProvider(), []);
  const mapRef = useRef<InstanceType<MapsNativeModule['default']> | null>(null);

  const startKey = booking.storage?.startDate ? String(booking.storage.startDate).slice(0, 10) : null;

  const applyPoint = useCallback((next: PickupPoint, animate = true) => {
    setPoint(next);
    setQuery(next.address);
    setErrors(e => ({ ...e, address: undefined }));
    if (animate) {
      mapRef.current?.animateToRegion(
        { latitude: next.lat, longitude: next.lng, latitudeDelta: 0.012, longitudeDelta: 0.012 },
        350,
      );
    }
  }, []);

  /** Pin moved on the map → reverse geocode the address (debounced). */
  const onPinMoved = useCallback(
    (coord: { latitude: number; longitude: number }) => {
      setPoint(prev => ({
        lat: coord.latitude,
        lng: coord.longitude,
        address: prev?.address ?? '',
        placeId: null,
      }));
      if (geocodeTimer.current) {
        clearTimeout(geocodeTimer.current);
      }
      geocodeTimer.current = setTimeout(async () => {
        const geo = await reverseGeocode(coord.latitude, coord.longitude);
        applyPoint(
          {
            lat: coord.latitude,
            lng: coord.longitude,
            address: geo?.formattedAddress ?? '',
            placeId: null,
          },
          false,
        );
      }, 400);
    },
    [applyPoint],
  );

  const locateMe = useCallback(async () => {
    const status = await requestLocationPermission();
    if (status !== 'granted') {
      showLocationPermissionAlert(status);
      return;
    }
    setLocating(true);
    try {
      const gps = await getCurrentGpsCoordinates();
      const geo = await reverseGeocode(gps.latitude, gps.longitude);
      applyPoint({
        lat: gps.latitude,
        lng: gps.longitude,
        address: geo?.formattedAddress ?? '',
        placeId: null,
      });
    } catch {
      notify('Could not get your location. Search for your address instead.');
    } finally {
      setLocating(false);
    }
  }, [applyPoint]);

  // First visit without a saved point: start from the phone's location.
  useEffect(() => {
    if (!point) {
      void locateMe();
    }
    return () => {
      if (searchTimer.current) {
        clearTimeout(searchTimer.current);
      }
      if (geocodeTimer.current) {
        clearTimeout(geocodeTimer.current);
      }
      searchAbort.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onType = (text: string) => {
    setQuery(text);
    setSearchOpen(true);
    if (searchTimer.current) {
      clearTimeout(searchTimer.current);
    }
    if (text.trim().length < 3) {
      setSuggestions([]);
      return;
    }
    searchTimer.current = setTimeout(async () => {
      searchAbort.current?.abort();
      const controller = new AbortController();
      searchAbort.current = controller;
      setSearching(true);
      try {
        const rows = await searchPlaces(text, controller.signal);
        if (!controller.signal.aborted) {
          setSuggestions(rows);
        }
      } catch {
        if (!controller.signal.aborted) {
          setSuggestions([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setSearching(false);
        }
      }
    }, 350);
  };

  const choose = async (sug: PlaceSuggestion) => {
    setSearchOpen(false);
    setSuggestions([]);
    const label = [sug.primaryText, sug.secondaryText].filter(Boolean).join(', ');
    setQuery(label);
    const place = await resolvePlaceSelection(sug).catch(() => null);
    if (!place) {
      notify('Could not locate that address. Try another search or drop the pin on the map.');
      return;
    }
    applyPoint({
      lat: place.latitude,
      lng: place.longitude,
      address: place.formattedAddress || label,
      placeId: sug.source === 'google' ? sug.placeId ?? null : null,
    });
  };

  // Eligible warehouses for the pinned pickup point (active, open, with space, in range).
  const lat = point?.lat;
  const lng = point?.lng;
  useEffect(() => {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return undefined;
    }
    let alive = true;
    setLoadingWarehouses(true);
    setWarehouseError('');
    const t = setTimeout(async () => {
      try {
        const rows = await WarehouseApi.nearbyWarehouses(booking._id, lat as number, lng as number);
        if (!alive) {
          return;
        }
        setWarehouses(rows);
        setWarehouseId(current =>
          current && rows.some(w => String(w._id) === String(current)) ? current : rows[0]?._id ?? null,
        );
        if (!rows.length) {
          setWarehouseError(
            'No warehouse can take this item from this address right now. Try another address or contact support.',
          );
        }
      } catch (error) {
        if (!alive) {
          return;
        }
        setWarehouses([]);
        setWarehouseId(null);
        setWarehouseError(warehouseErrorMessage(error, 'Could not find warehouses for this address'));
      } finally {
        if (alive) {
          setLoadingWarehouses(false);
        }
      }
    }, 300);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [lat, lng, booking._id]);

  const selected = useMemo(
    () => warehouses.find(w => String(w._id) === String(warehouseId)) ?? null,
    [warehouses, warehouseId],
  );

  const validate = () => {
    const e: Record<string, string> = {};
    if (!point || !Number.isFinite(point.lat)) {
      e.address = 'Choose your pickup address on the map or by search';
    } else if (!point.address || point.address.length < 5) {
      e.address = 'We could not read this address. Search for it instead.';
    }
    if (String(contactPhone).replace(/\D/g, '').length < 7) {
      e.contactPhone = 'Enter a mobile number the driver can call';
    }
    if (!selected) {
      e.warehouse = 'Choose a warehouse';
    }
    if (mode === 'SCHEDULED') {
      if (!schedule) {
        e.schedule = 'Choose a pickup date and time';
      } else if (schedule.getTime() < Date.now() + 30 * 60 * 1000) {
        e.schedule = 'Choose a time at least 30 minutes from now';
      } else if (startKey && dayKey(schedule) > startKey) {
        e.schedule = 'The pickup must be on or before your storage start date';
      }
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const submit = async () => {
    if (!validate() || !point || !selected) {
      notify('Please complete the highlighted fields');
      return;
    }
    setSaving(true);
    try {
      const next = await WarehouseApi.updateLocation(booking._id, {
        address: point.address,
        placeId: point.placeId,
        latitude: point.lat,
        longitude: point.lng,
        flatNo,
        floor,
        landmark: landmark.trim(),
        liftAvailable: lift,
        warehouseId: selected._id,
        mode,
        scheduledAt: mode === 'SCHEDULED' && schedule ? schedule.toISOString() : null,
        contactName: user?.name || null,
        contactPhone: String(contactPhone).trim(),
      });
      onBookingChange(next);
      onNext(next);
    } catch (error) {
      notify(warehouseErrorMessage(error, 'Could not save the pickup location'));
    } finally {
      setSaving(false);
    }
  };

  const onPickSchedule = (event: DateTimePickerEvent, value?: Date) => {
    const which = picker;
    if (Platform.OS === 'android' || event.type === 'dismissed') {
      setPicker(null);
    }
    if (event.type === 'dismissed' || !value) {
      return;
    }
    const base = schedule ?? new Date(Date.now() + 60 * 60 * 1000);
    const next = new Date(base);
    if (which === 'date') {
      next.setFullYear(value.getFullYear(), value.getMonth(), value.getDate());
    } else {
      next.setHours(value.getHours(), value.getMinutes(), 0, 0);
    }
    setSchedule(next);
    setErrors(e => ({ ...e, schedule: undefined }));
    if (Platform.OS === 'ios') {
      setPicker(null);
    }
  };

  const MapView = mapsModule?.default;
  const Marker = mapsModule?.Marker;
  const center = point ? { latitude: point.lat, longitude: point.lng } : DUBAI;

  return (
    <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 140 }}>
        {/* Map with the pickup pin */}
        <View style={st.mapWrap}>
          {MapView && Marker ? (
            <MapView
              ref={mapRef}
              style={StyleSheet.absoluteFill}
              provider={mapProvider}
              initialRegion={{ ...center, latitudeDelta: 0.012, longitudeDelta: 0.012 }}
              onPress={e => onPinMoved(e.nativeEvent.coordinate)}
              showsUserLocation={false}
              showsMyLocationButton={false}
              toolbarEnabled={false}
              loadingEnabled
            >
              {point ? (
                <Marker
                  coordinate={{ latitude: point.lat, longitude: point.lng }}
                  draggable
                  pinColor={WH.primary}
                  onDragEnd={e => onPinMoved(e.nativeEvent.coordinate)}
                />
              ) : null}
            </MapView>
          ) : (
            <View style={[StyleSheet.absoluteFill, st.mapFallback]}>
              <Icon name="map-marker" size={40} color={WH.primary} />
              <Text style={st.mapFallbackText}>Search for your address below</Text>
            </View>
          )}
          <Pressable
            onPress={locateMe}
            disabled={locating}
            style={st.locate}
            accessibilityRole="button"
          >
            {locating ? (
              <ActivityIndicator size="small" color={WH.primary} />
            ) : (
              <Icon name="crosshairs-gps" size={20} color={WH.primary} />
            )}
            <Text style={st.locateText}>Use current location</Text>
          </Pressable>
        </View>

        <View style={[s.content, { paddingBottom: 0 }]}>
          <Card
            title={
              <View style={st.stopTitle}>
                <StopBadge letter="A" />
                <Text style={st.stopTitleText}>Pickup from you</Text>
              </View>
            }
          >
            <View style={[st.search, errors.address && st.searchInvalid]}>
              {searching ? (
                <ActivityIndicator size="small" color={WH.muted} />
              ) : (
                <Icon name="magnify" size={22} color={WH.muted} />
              )}
              <Input
                value={query}
                onChangeText={onType}
                onFocus={() => suggestions.length && setSearchOpen(true)}
                placeholder="Search your pickup address"
                style={st.searchInput}
                accessibilityLabel="Pickup address"
              />
            </View>
            {searchOpen && suggestions.length ? (
              <View style={st.suggestions}>
                {suggestions.slice(0, 6).map(sug => (
                  <Pressable key={sug.id} onPress={() => choose(sug)} style={st.suggestion}>
                    <Icon name="map-marker-outline" size={18} color={WH.faint} />
                    <View style={s.flex}>
                      <Text style={st.sugPrimary} numberOfLines={1}>
                        {sug.primaryText}
                      </Text>
                      {sug.secondaryText ? (
                        <Text style={st.sugSecondary} numberOfLines={1}>
                          {sug.secondaryText}
                        </Text>
                      ) : null}
                    </View>
                  </Pressable>
                ))}
              </View>
            ) : null}
            {errors.address ? <Text style={st.err}>{errors.address}</Text> : null}

            <Field label="Landmark" optional style={{ marginTop: 14 }}>
              <Input value={landmark} onChangeText={setLandmark} placeholder="Near..." maxLength={150} />
            </Field>
            <Field label="Mobile number for the driver" error={errors.contactPhone}>
              <Input
                value={contactPhone}
                onChangeText={setContactPhone}
                placeholder="e.g. +971 50 123 4567"
                keyboardType="phone-pad"
                maxLength={25}
                invalid={Boolean(errors.contactPhone)}
              />
            </Field>
            <Checkbox checked={lift} onChange={setLift} label="Lift available in building" />
          </Card>

          <Card
            title={
              <View style={st.stopTitle}>
                <StopBadge letter="B" dark />
                <Text style={st.stopTitleText}>Drop at warehouse</Text>
              </View>
            }
            right={selected?.recommended ? <Text style={st.nearest}>Nearest</Text> : null}
          >
            {loadingWarehouses ? (
              <View style={st.loadingRow}>
                <ActivityIndicator size="small" color={WH.primary} />
                <Text style={st.muted}>Finding the nearest warehouse…</Text>
              </View>
            ) : selected ? (
              <View style={st.warehouse}>
                <View style={st.warehouseIcon}>
                  <Icon name="warehouse" size={26} color={WH.text} />
                </View>
                <View style={s.flex}>
                  <Text style={st.warehouseName}>{selected.name}</Text>
                  <Text style={st.muted}>
                    {[selected.fullAddress, distanceLabel(selected)].filter(Boolean).join(' · ')}
                  </Text>
                </View>
              </View>
            ) : warehouseError ? (
              <Notice tone="warn">{warehouseError}</Notice>
            ) : (
              <Text style={st.muted}>Add your pickup address to see the nearest warehouse.</Text>
            )}
            {warehouses.length > 1 ? (
              <Pressable onPress={() => setPickerOpen(true)} style={{ marginTop: 14 }} hitSlop={6}>
                <Text style={st.link}>Choose another warehouse</Text>
              </Pressable>
            ) : null}
            {errors.warehouse && !warehouseError ? <Text style={st.err}>{errors.warehouse}</Text> : null}
          </Card>

          <Card title="Pickup time">
            <View style={st.modeRow}>
              <Chip selected={mode === 'ASAP'} onPress={() => setMode('ASAP')} style={st.modeChip}>
                As soon as possible
              </Chip>
              <Chip selected={mode === 'SCHEDULED'} onPress={() => setMode('SCHEDULED')} style={st.modeChip}>
                Schedule
              </Chip>
            </View>
            {mode === 'SCHEDULED' ? (
              <View style={[st.twoCol, { marginTop: 14 }]}>
                <Field label="Date" style={s.flex}>
                  <InputButton
                    value={schedule ? formatDay(dayKey(schedule)) : ''}
                    placeholder="Pick a date"
                    icon="calendar-blank-outline"
                    onPress={() => setPicker('date')}
                  />
                </Field>
                <Field label="Time" style={s.flex}>
                  <InputButton
                    value={
                      schedule ? `${pad(schedule.getHours())}:${pad(schedule.getMinutes())}` : ''
                    }
                    placeholder="Pick a time"
                    icon="clock-outline"
                    onPress={() => setPicker('time')}
                  />
                </Field>
              </View>
            ) : null}
            {errors.schedule ? <Text style={st.err}>{errors.schedule}</Text> : null}
          </Card>
        </View>
      </ScrollView>

      <StickyFooter>
        <PrimaryButton label="Get price" onPress={submit} loading={saving} disabled={loadingWarehouses} />
      </StickyFooter>

      {picker ? (
        <DateTimePicker
          value={schedule ?? new Date(Date.now() + 60 * 60 * 1000)}
          mode={picker}
          display={Platform.OS === 'ios' ? (picker === 'date' ? 'inline' : 'spinner') : 'default'}
          minimumDate={picker === 'date' ? keyToDate(todayKey()) : undefined}
          maximumDate={picker === 'date' && startKey ? keyToDate(startKey) : undefined}
          minuteInterval={15}
          onChange={onPickSchedule}
        />
      ) : null}

      <WarehousePickerSheet
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        warehouses={warehouses}
        selectedId={warehouseId}
        onSelect={w => setWarehouseId(w._id)}
      />
    </KeyboardAvoidingView>
  );
};

const st = StyleSheet.create({
  mapWrap: { height: 230, backgroundColor: '#E4E8E4' },
  mapFallback: { alignItems: 'center', justifyContent: 'center', gap: 6 },
  mapFallbackText: { ...appFont('semibold', 13), color: WH.muted },
  locate: {
    position: 'absolute',
    right: 14,
    bottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 11,
    shadowColor: '#0F172A',
    shadowOpacity: 0.15,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  locateText: { ...appFont('bold', 14), color: WH.text },
  stopTitle: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stopTitleText: { ...appFont('bold', 17), color: WH.text },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: WH.inputBg,
    borderRadius: 12,
    paddingLeft: 12,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  searchInvalid: { borderColor: '#FCA5A5' },
  searchInput: { flex: 1, backgroundColor: 'transparent', paddingLeft: 4, borderWidth: 0 },
  suggestions: {
    marginTop: 6,
    borderWidth: 1,
    borderColor: WH.border,
    borderRadius: 12,
    overflow: 'hidden',
  },
  suggestion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: WH.border,
  },
  sugPrimary: { ...appFont('semibold', 14), color: WH.text },
  sugSecondary: { ...appFont('regular', 12), color: WH.muted },
  err: { ...appFont('regular', 12), color: WH.danger, marginTop: 6 },
  twoCol: { flexDirection: 'row', gap: 12 },
  nearest: {
    ...appFont('bold', 13),
    color: WH.primary,
    backgroundColor: WH.primarySoft,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
    overflow: 'hidden',
  },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  muted: { ...appFont('regular', 13), color: WH.muted, marginTop: 2 },
  warehouse: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  warehouseIcon: {
    width: 52,
    height: 52,
    borderRadius: 14,
    backgroundColor: WH.inputBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  warehouseName: { ...appFont('bold', 16), color: WH.text, textTransform: 'uppercase' },
  link: { ...appFont('bold', 15), color: WH.primary },
  modeRow: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  modeChip: { paddingHorizontal: 18 },
});
