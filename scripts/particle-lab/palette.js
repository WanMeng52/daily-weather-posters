// Display RGB, matching the custom point shaders' direct framebuffer output.
const colors = {
  clear:  'E8E4DC C5B49A D9AD72 FFF0CD',
  clouds: 'E2E4E7 A1A8B4 687582 D0D9E2',
  rain:   'DCE2E6 8297A9 527D9C A6E5EF',
  snow:   'F5F7FA D3E3ED 9ABACC E5F7FF',
  storm:  'DDE5E2 90ABA3 518F88 B4E3D1',
  fog:    'E4E0E8 B0A6BD 82798F DED0E8'
};
const ramps = new Map(Object.entries(colors).map(([wx, hex]) =>
  [wx, hex.split(' ').map(c => c.match(/../g).map(x => parseInt(x, 16) / 255))]));

function tint(slot, rgb, k) {
  if (!slot) return;
  const c = slot.value;
  c.r += (rgb[0] - c.r) * k;
  c.g += (rgb[1] - c.g) * k;
  c.b += (rgb[2] - c.b) * k;
}

export function applyPalette(u, wx, dt, instant) {
  const ramp = ramps.get(wx) || ramps.get('clouds');
  const k = instant ? 1 : 1 - Math.exp(-2.4 * dt);
  tint(u.uColorCore, ramp[0], k);
  tint(u.uColorMist || u.uColorWarm, ramp[1], k);
  tint(u.uColorEdge, ramp[2], k);
  tint(u.uColorAccent, ramp[3], k);
}
