import { MapRegion } from '../types/mapRegion.types';

export const DEFAULT_MAP_REGION_DELTA = {
  latitudeDelta: 0.008,
  longitudeDelta: 0.008,
};

export const buildMapRegion = (
  latitude: number,
  longitude: number,
  latitudeDelta = DEFAULT_MAP_REGION_DELTA.latitudeDelta,
  longitudeDelta = DEFAULT_MAP_REGION_DELTA.longitudeDelta,
): MapRegion => ({
  latitude,
  longitude,
  latitudeDelta,
  longitudeDelta,
});

export const isDefaultListingCoordinates = (latitude: number, longitude: number): boolean =>
  Math.abs(latitude - 24.4539) < 0.0001 && Math.abs(longitude - 54.3773) < 0.0001;

/** The API's (and web map's) default start point — api/utils/geo.js DEFAULT_MAP_CENTER. */
const API_DEFAULT_MAP_POINT = { latitude: 25.2048, longitude: 55.2708 };

/**
 * True when the seller actually placed the listing pin. The pin is the Lalamove
 * courier's pickup point for Pick & Drop, so neither this app's default start
 * (Abu Dhabi) nor the API's default (Dubai) counts — same rule as web
 * LocationMapPicker `isPinPlaced` and the API's `isDefaultMapPoint`.
 */
export const isPinPlaced = (latitude?: number | null, longitude?: number | null): boolean => {
  if (typeof latitude !== 'number' || typeof longitude !== 'number') {
    return false;
  }
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return false;
  }
  if (latitude === 0 && longitude === 0) {
    return false;
  }
  if (isDefaultListingCoordinates(latitude, longitude)) {
    return false;
  }
  return !(
    Math.abs(latitude - API_DEFAULT_MAP_POINT.latitude) < 1e-5 &&
    Math.abs(longitude - API_DEFAULT_MAP_POINT.longitude) < 1e-5
  );
};
