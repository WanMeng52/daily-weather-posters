// Public preview only. Dimensionless control points for the same contour sampler.
export const boundary = '程序化几何外框，非测绘数据，非标准地图';
export const OUTLINE_ANCHOR_XZ = Array.from({ length: 32 }, (_, i) => {
  const t = Math.PI * 2 * i / 32;
  return { x: 1.22 * Math.cos(t), z: 1.16 * Math.sin(t) };
});
const points = list => list.map(([x, z]) => ({ x, z }));
export const RIDGES = [
  [[-0.77, 0.38], [-0.54, -0.35], [-0.28, -0.68]],
  [[-0.65, 0.52], [0.05, 0.76], [0.61, 0.54]],
  [[0.66, 0.37], [0.79, -0.16], [0.44, -0.58]],
  [[-0.08, -0.3], [0.24, -0.05], [0.46, 0.3]],
  [[-0.43, 0.01], [-0.17, 0.19], [0, 0.44]],
  [[-0.38, -0.78], [0.14, -0.82]]
].map((line, i) => ({
  name: 'ridge-' + i, seed: i * 3.17 + 1.31, pts: points(line),
  height: [0.94, 0.82, 0.92, 0.60, 0.58, 0.66][i],
  width: [0.19, 0.18, 0.17, 0.14, 0.13, 0.16][i]
}));
export const RIVER = { carve: 0.30, width: 0.14, pts: points([[-0.32, 0.65], [0.04, 0.08], [0.3, -0.71]]) };
