import { getServerEnv } from "@/lib/env";
import type { DeliveryEtaResult } from "@/types/commerce";

const EARTH_RADIUS_KM = 6371;

export interface CoordinatePair {
  latitude: number | null | undefined;
  longitude: number | null | undefined;
}

export function isValidCoordinatePair(
  coords: CoordinatePair | null | undefined,
): coords is { latitude: number; longitude: number } {
  if (!coords) {
    return false;
  }
  const { latitude, longitude } = coords;
  if (
    typeof latitude !== "number" ||
    typeof longitude !== "number" ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude)
  ) {
    return false;
  }
  return latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180;
}

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function calculateHaversineDistanceKm(
  from: { latitude: number; longitude: number },
  to: { latitude: number; longitude: number },
): number {
  if (!isValidCoordinatePair(from) || !isValidCoordinatePair(to)) {
    throw new Error("Invalid latitude or longitude coordinates.");
  }

  const dLat = toRadians(to.latitude - from.latitude);
  const dLon = toRadians(to.longitude - from.longitude);
  const lat1 = toRadians(from.latitude);
  const lat2 = toRadians(to.latitude);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return EARTH_RADIUS_KM * c;
}

export function getDeliveryConfig(): {
  averageSpeedKmPerHour: number;
  deliveryBufferMinutes: number;
} {
  const env = getServerEnv();
  return {
    averageSpeedKmPerHour: env.DELIVERY_AVG_SPEED_KMH,
    deliveryBufferMinutes: env.DELIVERY_BUFFER_MINUTES,
  };
}

export function calculateDeliveryEta(params: {
  restaurant: CoordinatePair;
  user: CoordinatePair | null | undefined;
  prepMinutes: number | null | undefined;
  averageSpeedKmPerHour?: number;
  deliveryBufferMinutes?: number;
}): DeliveryEtaResult {
  const config = getDeliveryConfig();
  const averageSpeedKmPerHour =
    params.averageSpeedKmPerHour ?? config.averageSpeedKmPerHour;
  const deliveryBufferMinutes =
    params.deliveryBufferMinutes ?? config.deliveryBufferMinutes;

  const prepMinutes =
    typeof params.prepMinutes === "number" &&
    Number.isFinite(params.prepMinutes) &&
    params.prepMinutes >= 0
      ? params.prepMinutes
      : null;

  if (
    params.user?.latitude === null ||
    params.user?.latitude === undefined ||
    params.user?.longitude === null ||
    params.user?.longitude === undefined
  ) {
    return {
      available: false,
      reason: "User delivery coordinates are unavailable.",
      distanceKm: null,
      prepMinutes,
      travelMinutes: null,
      deliveryBufferMinutes,
      averageSpeedKmPerHour,
      etaMinutes: null,
    };
  }

  if (!isValidCoordinatePair(params.restaurant) || !isValidCoordinatePair(params.user)) {
    return {
      available: false,
      reason: "Invalid restaurant or user coordinates.",
      distanceKm: null,
      prepMinutes,
      travelMinutes: null,
      deliveryBufferMinutes,
      averageSpeedKmPerHour,
      etaMinutes: null,
    };
  }

  if (prepMinutes === null) {
    return {
      available: false,
      reason: "Preparation time is unavailable.",
      distanceKm: null,
      prepMinutes: null,
      travelMinutes: null,
      deliveryBufferMinutes,
      averageSpeedKmPerHour,
      etaMinutes: null,
    };
  }

  const rawDistanceKm = calculateHaversineDistanceKm(params.restaurant, params.user);
  const rawTravelMinutes = (rawDistanceKm / averageSpeedKmPerHour) * 60;
  const etaMinutes = Math.ceil(prepMinutes + rawTravelMinutes + deliveryBufferMinutes);

  return {
    available: true,
    distanceKm: Number(rawDistanceKm.toFixed(2)),
    prepMinutes,
    travelMinutes: Number(rawTravelMinutes.toFixed(1)),
    deliveryBufferMinutes,
    averageSpeedKmPerHour,
    etaMinutes,
  };
}
