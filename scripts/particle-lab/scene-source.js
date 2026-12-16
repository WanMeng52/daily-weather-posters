// Abstract, low-resolution continent silhouettes for the EARTH particle shell.
// These are artistic landmass masks only: no national, provincial, regional or
// disputed boundaries, and no survey-grade coastline claims.
export const EARTH_RADIUS = 2.15;

/* [lon, lat] rings, ordered around each landmass. Deliberately coarse. */
const LAND_MASSES = [
  /* North America + Central America */
  [-168, 66, -155, 70, -130, 70, -110, 69, -95, 72, -80, 73, -65, 68,
   -60, 58, -55, 50, -65, 45, -70, 42, -75, 35, -81, 25, -84, 30, -90, 29,
   -97, 26, -97, 20, -90, 19, -87, 21, -83, 15, -78, 9, -82, 8, -86, 12,
   -92, 15, -96, 16, -105, 20, -110, 25, -117, 32, -124, 40, -125, 48,
   -135, 56, -150, 60, -162, 58, -165, 63],
  /* South America */
  [-81, 12, -75, 11, -70, 12, -62, 10, -52, 5, -49, 0, -42, -5, -35, -8,
   -37, -15, -40, -23, -48, -28, -54, -35, -58, -42, -65, -55, -70, -55,
   -73, -45, -72, -30, -75, -15, -80, -5, -82, 3],
  /* Africa */
  [-17, 36, -5, 36, 9, 37, 11, 33, 25, 32, 33, 31, 35, 22, 43, 12, 51, 11,
   42, -2, 40, -12, 35, -22, 30, -31, 20, -35, 15, -30, 12, -18, 9, -5,
   5, 5, -8, 5, -17, 15, -17, 25],
  /* Europe + Asia */
  [-10, 36, -9, 43, -2, 48, 2, 51, 5, 54, 8, 57, 12, 55, 18, 55, 22, 60,
   30, 62, 28, 70, 40, 70, 60, 72, 80, 74, 100, 75, 120, 73, 140, 72,
   160, 68, 170, 65, 178, 64, 178, 60, 160, 58, 155, 50, 140, 45, 135, 35,
   125, 30, 122, 22, 110, 20, 105, 10, 100, 3, 95, 5, 90, 22, 80, 10,
   75, 8, 72, 20, 65, 25, 60, 22, 55, 15, 45, 12, 43, 20, 50, 30, 48, 38,
   40, 40, 35, 36, 30, 40, 25, 40, 20, 40, 15, 40, 12, 45, 8, 44, 3, 43,
   -2, 36],
  /* Oceania - Australia */
  [113, -22, 114, -34, 119, -35, 129, -32, 138, -35, 146, -38, 151, -33,
   153, -28, 146, -19, 142, -11, 136, -12, 130, -11, 124, -16],
  /* Greenland */
  [-55, 83, -20, 80, -18, 70, -35, 60, -50, 62, -60, 75],
  /* Madagascar */
  [44, -16, 50, -15, 50, -25, 45, -26, 43, -22],
  /* Japan */
  [130, 31, 135, 34, 141, 40, 145, 44, 142, 46, 138, 42, 133, 35, 129, 33],
  /* Antarctica (coastline emphasis stays off at this scale) */
  [-180, -72, 180, -72, 180, -90, -180, -90]
];
const NO_COAST = new Set([LAND_MASSES.length - 1]);

function insideRing(lon, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const xi = ring[i], yi = ring[i + 1];
    const xj = ring[j], yj = ring[j + 1];
    if ((yi > lat) !== (yj > lat) &&
        lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function segmentDistance(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  const qx = ax + dx * t - px, qy = ay + dy * t - py;
  return Math.sqrt(qx * qx + qy * qy);
}

function landCoastAt(lon, lat) {
  let land = 0;
  let coast = 0;
  const cl = Math.max(0.05, Math.cos(lat * Math.PI / 180));
  for (let m = 0; m < LAND_MASSES.length; m++) {
    const ring = LAND_MASSES[m];
    if (insideRing(lon, lat, ring)) land = 1;
    if (NO_COAST.has(m)) continue;
    let best = 4;
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const d = segmentDistance(lon * cl, lat, ring[j] * cl, ring[j + 1],
        ring[i] * cl, ring[i + 1]);
      if (d < best) best = d;
    }
    if (best < 1.35) {
      const c = Math.pow(1 - best / 1.35, 1.5);
      if (c > coast) coast = c;
    }
  }
  return [land, coast];
}

export function sampleEarth(count) {
  const n = Math.max(1, Math.floor(Number(count) || 0));
  const dirs = new Float32Array(n * 3);
  const land = new Float32Array(n);
  const coast = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * i + 1) / n;
    const r = Math.sqrt(1 - y * y);
    const a = i * Math.PI * (3 - Math.sqrt(5));
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    dirs.set([x, y, z], i * 3);
    const lat = Math.asin(Math.max(-1, Math.min(1, y))) * 180 / Math.PI;
    const lon = Math.atan2(x, z) * 180 / Math.PI;
    const [l, c] = landCoastAt(lon, lat);
    land[i] = l;
    coast[i] = c;
  }
  return { dirs, land, coast, count: n };
}
export const earthOrientationFor = () => ({ yaw: 0, tilt: 0 });
export const REGION_VIEW_RADIUS = 0, REGION_FRAME_FILL = 1;
export const regionForCity = () => null;
export const sampleRegion = null;
export const prepareScenes = () => {};
export const researchButton = () => null;
export const localVoice = () => null;
