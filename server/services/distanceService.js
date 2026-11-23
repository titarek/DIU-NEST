import { query } from '../db.js';
import { DIU_CAMPUS_COORDS, findLocationCoords } from '../../shared/bdLocations.js';

export function categorizeDistance(distanceKm) {
  const km = Number(distanceKm);
  if (km < 20) return 'Inside Dhaka';
  if (km <= 50) return 'Near Dhaka';
  return 'Outside Dhaka';
}

export function haversineDistanceKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(2));
}

/**
 * Compute road distance from DIU Smart City (23.8769, 90.3204) using OSRM
 * with PostgreSQL `distance_cache` and Haversine fallback.
 */
export async function calculateCampusDistance(district, upazila) {
  if (!district) {
    return { distanceKm: null, distanceCategory: null, provider: null };
  }

  const normalizedDistrict = String(district).trim();
  const normalizedUpazila = String(upazila || district).trim();

  // 1. Check DB cache first
  const { rows: cached } = await query(
    `SELECT distance_km, distance_category, provider
     FROM distance_cache
     WHERE LOWER(district) = LOWER($1) AND LOWER(upazila) = LOWER($2)
     LIMIT 1`,
    [normalizedDistrict, normalizedUpazila]
  );

  if (cached.length > 0) {
    return {
      distanceKm: Number(cached[0].distance_km),
      distanceCategory: cached[0].distance_category,
      provider: cached[0].provider
    };
  }

  const coords = findLocationCoords(normalizedDistrict, normalizedUpazila);
  if (!coords) {
    return { distanceKm: null, distanceCategory: null, provider: null };
  }

  let distanceKm = null;
  let provider = 'osrm';

  // 2. Call free OSRM driving route API
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${DIU_CAMPUS_COORDS.lng},${DIU_CAMPUS_COORDS.lat};${coords.lng},${coords.lat}?overview=false`;
    const response = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (response.ok) {
      const data = await response.json();
      if (data?.code === 'Ok' && data.routes?.[0]?.distance != null) {
        distanceKm = Number((data.routes[0].distance / 1000).toFixed(2));
      }
    }
  } catch {
    // Fallback to Haversine below
  }

  if (distanceKm === null) {
    distanceKm = haversineDistanceKm(
      DIU_CAMPUS_COORDS.lat,
      DIU_CAMPUS_COORDS.lng,
      coords.lat,
      coords.lng
    );
    provider = 'haversine-fallback';
  }

  const distanceCategory = categorizeDistance(distanceKm);

  await query(
    `INSERT INTO distance_cache (district, upazila, distance_km, distance_category, provider)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (district, upazila) DO UPDATE
     SET distance_km = EXCLUDED.distance_km,
         distance_category = EXCLUDED.distance_category,
         provider = EXCLUDED.provider,
         cached_at = NOW()`,
    [normalizedDistrict, normalizedUpazila, distanceKm, distanceCategory, provider]
  );

  return { distanceKm, distanceCategory, provider };
}
