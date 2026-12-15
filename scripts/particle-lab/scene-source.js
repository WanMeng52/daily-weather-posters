// Geographic artwork is withheld until separately cleared for publication.
// Uniform point shell, with no geographic coordinates or wave mask.
export const EARTH_RADIUS = 2.15;
export function sampleEarth(count) {
  const n = Math.max(1, Math.floor(Number(count) || 0));
  const dirs = new Float32Array(n * 3);
  const land = new Float32Array(n).fill(0.52);
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * i + 1) / n;
    const r = Math.sqrt(1 - y * y);
    const a = i * Math.PI * (3 - Math.sqrt(5));
    dirs.set([Math.cos(a) * r, y, Math.sin(a) * r], i * 3);
  }
  return { dirs, land, count: n };
}
export const earthOrientationFor = () => ({ yaw: 0, tilt: 0 });
export const REGION_VIEW_RADIUS = 0, REGION_FRAME_FILL = 1;
export const regionForCity = () => null;
export const sampleRegion = null;
export const prepareScenes = () => {};
export const researchButton = () => null;
export const localVoice = () => null;
