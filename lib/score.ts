import type { GPSPoint } from "./db";

export interface Runway {
  lat: number;
  lng: number;
  alt_ft: number;
  heading: number;
}

const NM_TO_FT = 6076.12;
const DEG_TO_RAD = Math.PI / 180;
const EARTH_RADIUS_NM = 3440.065;

/** Haversine distance in nautical miles */
function distanceNm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const dLat = (b.lat - a.lat) * DEG_TO_RAD;
  const dLng = (b.lng - a.lng) * DEG_TO_RAD;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(a.lat * DEG_TO_RAD) * Math.cos(b.lat * DEG_TO_RAD) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_NM * Math.asin(Math.sqrt(h));
}

/** Normalize heading difference to -180..180 */
function headingDiff(a: number, b: number): number {
  let d = ((a - b + 540) % 360) - 180;
  return d;
}

/**
 * Score an approach from 0-100.
 *
 * Filters GPS points to final approach segment:
 *   - within 2 nm of runway
 *   - heading within 20 degrees of runway heading
 *   - speed between 40 and 120 kts
 *   - descending (each point lower or equal altitude to previous)
 *
 * Scores based on deviation from ideal 3-degree glidepath
 * (318 ft per nm above runway threshold elevation).
 */
export function scoreApproach(points: GPSPoint[], runway: Runway): number {
  // Filter to final approach points
  const finalApproach: GPSPoint[] = [];

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const dist = distanceNm(p, runway);
    const hdgDiff = Math.abs(headingDiff(p.heading, runway.heading));
    const inRange = dist <= 2;
    const alignedHeading = hdgDiff <= 20;
    const speedOk = p.speed_kts >= 40 && p.speed_kts <= 120;
    const descending =
      i === 0 || p.alt_ft <= points[i - 1].alt_ft;

    if (inRange && alignedHeading && speedOk && descending) {
      finalApproach.push(p);
    }
  }

  if (finalApproach.length < 8) return 0;

  // Calculate glidepath deviation for each point
  let totalDeviation = 0;

  for (const p of finalApproach) {
    const dist = distanceNm(p, runway);
    // Ideal altitude: runway elevation + 318 ft per nm
    const idealAlt = runway.alt_ft + dist * 318;
    const deviation = Math.abs(p.alt_ft - idealAlt);
    totalDeviation += deviation;
  }

  const avgDeviation = totalDeviation / finalApproach.length;

  // Convert deviation to score: 0 deviation = 100, 318+ ft deviation = 0
  const raw = Math.max(0, 100 - (avgDeviation / 318) * 100);
  return Math.min(100, Math.max(0, Math.round(raw)));
}

/** Score airspeed consistency on final (target: 65 kts for light GA) */
export function scoreAirspeed(points: GPSPoint[], targetKts: number = 65): number {
  const final = points.filter((p) => p.speed_kts >= 40 && p.speed_kts <= 120);
  if (final.length < 8) return 0;

  let totalDev = 0;
  for (const p of final) {
    totalDev += Math.abs(p.speed_kts - targetKts);
  }
  const avg = totalDev / final.length;
  const raw = Math.max(0, 100 - (avg / 20) * 100);
  return Math.min(100, Math.max(0, Math.round(raw)));
}

/** Score pattern consistency (heading changes should be smooth ~90 deg turns) */
export function scorePattern(points: GPSPoint[]): number {
  if (points.length < 8) return 0;

  let sharpTurns = 0;
  for (let i = 1; i < points.length; i++) {
    const diff = Math.abs(headingDiff(points[i].heading, points[i - 1].heading));
    if (diff > 5) sharpTurns++;
  }

  const turnRate = sharpTurns / points.length;
  // Moderate turn rate is expected; too many sharp turns = bad
  const raw = Math.max(0, 100 - turnRate * 200);
  return Math.min(100, Math.max(0, Math.round(raw)));
}

/** Score landing (smoothness of final few points) */
export function scoreLanding(points: GPSPoint[], runway: Runway): number {
  // Last 10 points before touchdown
  const near = points
    .filter((p) => distanceNm(p, runway) < 0.5)
    .slice(-10);

  if (near.length < 3) return 0;

  let totalVsi = 0;
  for (let i = 1; i < near.length; i++) {
    const dt = (near[i].ts - near[i - 1].ts) / 60000; // minutes
    if (dt <= 0) continue;
    const fpm = (near[i - 1].alt_ft - near[i].alt_ft) / dt;
    totalVsi += Math.abs(fpm);
  }

  const avgFpm = totalVsi / (near.length - 1);
  // Ideal touchdown: ~300-500 fpm. Penalize > 800 fpm
  const raw = avgFpm <= 500 ? 100 : Math.max(0, 100 - ((avgFpm - 500) / 500) * 100);
  return Math.min(100, Math.max(0, Math.round(raw)));
}
