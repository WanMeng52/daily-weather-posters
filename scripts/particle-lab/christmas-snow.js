/* Christmas 9005 — readable snow trail: raycast boot prints + pooled roses.
   No external asset is fetched here. The rose is one merged, vertex-coloured
   procedural mesh (cupped layered petals, ruffled rims, sepals and a calyx),
   shared by every pooled object. All transient state is preallocated. */

const TAU = Math.PI * 2;

function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
function smooth(v) { const t = clamp(v, 0, 1); return t * t * (3 - 2 * t); }

function createFootTexture(THREE) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const x = c.getContext('2d');
  if (!x) return null;
  const ellipse = (cx, cy, rx, ry, rot, fill) => {
    x.beginPath();
    x.ellipse(cx, cy, rx, ry, rot || 0, 0, TAU);
    x.fillStyle = fill;
    x.fill();
  };
  /* Soft raised snow rim (lit upper-left) — not a hard sticker outline. */
  x.save();
  x.shadowColor = 'rgba(192,230,246,0.46)';
  x.shadowBlur = 5;
  ellipse(63, 44, 29, 35, -0.05, 'rgba(206,236,247,0.30)');
  ellipse(64, 96, 23, 22, 0.03, 'rgba(206,236,247,0.26)');
  x.restore();
  /* Recessed sole and separate heel. */
  x.save();
  x.shadowColor = 'rgba(0,5,12,0.85)';
  x.shadowBlur = 8;
  x.shadowOffsetY = 3;
  ellipse(63, 43, 22, 30, -0.045, 'rgba(4,14,24,0.88)');
  ellipse(64, 96, 17, 18, 0.02, 'rgba(4,14,24,0.86)');
  x.restore();
  ellipse(60, 77, 16, 14, -0.10, 'rgba(5,17,28,0.62)');
  /* Brogues / tread ridges read as a boot rather than a dark dot. */
  x.lineCap = 'round';
  x.strokeStyle = 'rgba(95,134,154,0.38)';
  x.lineWidth = 2.2;
  const bars = [[40, 30, 83, 27], [39, 40, 85, 37], [40, 50, 82, 47], [42, 59, 77, 57]];
  for (const b of bars) { x.beginPath(); x.moveTo(b[0], b[1]); x.quadraticCurveTo(64, b[1] + 5, b[2], b[3]); x.stroke(); }
  x.strokeStyle = 'rgba(101,139,158,0.32)';
  for (let i = 0; i < 3; i += 1) {
    x.beginPath(); x.moveTo(51, 91 + i * 6); x.lineTo(77, 89 + i * 6); x.stroke();
  }
  x.strokeStyle = 'rgba(214,240,250,0.30)';
  x.lineWidth = 2.4;
  x.beginPath(); x.ellipse(63, 43, 24, 31, -0.045, Math.PI * 1.04, Math.PI * 1.78); x.stroke();
  x.beginPath(); x.ellipse(64, 96, 19, 19, 0.02, Math.PI * 1.08, Math.PI * 1.72); x.stroke();
  const tex = new THREE.CanvasTexture(c);
  if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function buildRoseGeometry(THREE) {
  const positions = [];
  const colors = [];
  const indices = [];
  const USEG = 6;
  const VSEG = 9;
  const addPatch = (vertexFn, us, vs) => {
    const base = positions.length / 3;
    for (let iv = 0; iv <= vs; iv += 1) {
      const v = iv / vs;
      for (let iu = 0; iu <= us; iu += 1) {
        const u = (iu / us) * 2 - 1;
        const p = vertexFn(u, v);
        positions.push(p[0], p[1], p[2]);
        colors.push(p[3], p[4], p[5]);
      }
    }
    for (let iv = 0; iv < vs; iv += 1) {
      for (let iu = 0; iu < us; iu += 1) {
        const a = base + iv * (us + 1) + iu;
        const b = a + 1;
        const c = a + (us + 1);
        const d = c + 1;
        indices.push(a, b, c, b, d, c);
      }
    }
  };

  /* Eight whorls: tight dark heart → broad, lighter, ruffled guard petals. */
  for (let layer = 0; layer < 8; layer += 1) {
    const t = layer / 7;
    const n = 3 + layer;
    const r0 = 0.010 + 0.012 * t;
    const r1 = 0.052 + 0.165 * Math.pow(t, 0.82);
    const baseY = 0.060 + 0.020 * (1 - t);
    const rise = 0.118 - 0.060 * t;
    const droop = 0.022 + 0.082 * t;
    const span = 0.63 + 0.34 * t;
    const phase = layer * 2.39996 + (layer % 2) * 0.22;
    for (let petal = 0; petal < n; petal += 1) {
      const angle = phase + petal * (TAU / n);
      const variation = 0.82 + 0.26 * ((Math.sin(layer * 33.7 + petal * 17.3) + 1) * 0.5);
      addPatch((u, v) => {
        const w = Math.pow(Math.max(0.002, Math.sin(Math.PI * (0.10 + 0.82 * v))), 0.68);
        const phi = u * span * w * variation;
        const rr = r0 + (r1 - r0) * Math.pow(v, 0.78) + 0.020 * u * u * v * v
          + 0.008 * Math.sin(Math.PI * v) * Math.sin(u * 2.1 + layer);
        const ruffle = Math.sin(u * 4.6 + layer * 1.7 + petal * 2.2) * 0.010 * v * v * (0.35 + t);
        const yy = baseY + rise * Math.sin(Math.PI * 0.78 * v) + 0.030 * (1 - u * u) * v
          - droop * u * u * v * v - 0.020 * t * v * v + ruffle;
        const a = angle + phi;
        const x = rr * Math.sin(a);
        const z = rr * Math.cos(a);
        const front = clamp(0.78 + 0.22 * Math.cos(a - 0.48) + 0.07 * (1 - u * u), 0.50, 1.08);
        const light = front * (0.52 + 0.48 * Math.pow(v, 0.72));
        const tip = Math.pow(v, 2.15);
        let cr = (0.38 + 0.50 * v + 0.16 * t * tip) * light + 0.05 * tip;
        let cg = (0.012 + 0.032 * v + 0.135 * t * tip * tip) * light + 0.018 * tip;
        let cb = (0.025 + 0.052 * v + 0.145 * t * tip * tip) * light + 0.025 * tip;
        cr = clamp(cr, 0, 1); cg = clamp(cg, 0, 1); cb = clamp(cb, 0, 1);
        return [x, yy, z, cr, cg, cb];
      }, USEG, VSEG);
    }
  }

  /* Closed dark heart, so the top is never a bald hole from above. */
  {
    const base = positions.length / 3;
    const apexY = 0.190;
    positions.push(0, apexY, 0); colors.push(0.34, 0.022, 0.040);
    const sides = 10;
    for (let i = 0; i < sides; i += 1) {
      const a = (i / sides) * TAU;
      positions.push(Math.cos(a) * 0.023, 0.112, Math.sin(a) * 0.023);
      colors.push(0.26, 0.010, 0.024);
    }
    for (let i = 0; i < sides; i += 1) {
      indices.push(base, base + 1 + ((i + 1) % sides), base + 1 + i);
    }
  }

  /* Three pointed, folded sepals at the foot — green only, never competing
     with the red bloom. */
  for (let leaf = 0; leaf < 3; leaf += 1) {
    const angle = 0.65 + leaf * (TAU / 3) + leaf * 0.13;
    addPatch((u, v) => {
      const radial = 0.085 + 0.170 * v;
      const half = 0.072 * Math.sin(Math.PI * (0.12 + 0.88 * v));
      const a = angle + (u * half) / (radial + 0.03);
      const x = Math.cos(a) * radial;
      const z = Math.sin(a) * radial;
      const yy = 0.038 + 0.042 * Math.sin(Math.PI * v) - 0.028 * v * v + Math.abs(u) * 0.022 * v;
      const light = 0.72 + 0.28 * Math.cos(a - 0.5) - 0.08 * Math.abs(u);
      return [x, yy, z, clamp((0.045 + 0.10 * v) * light, 0, 1),
        clamp((0.17 + 0.22 * v) * light, 0, 1), clamp((0.075 + 0.08 * v) * light, 0, 1)];
    }, 4, 5);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  geometry.name = 'noel-procedural-rose-head';
  return geometry;
}

export function createChristmasSnow(options) {
  const o = options || {};
  const THREE = o.THREE;
  const scene = o.scene;
  const camera = o.camera;
  const canvas = o.canvas;
  if (!THREE || !scene || !camera || !canvas) return null;

  const mobile = !!o.mobile;
  const reduced = !!o.reduced;
  if (reduced) return null;

  const group = new THREE.Group();
  group.name = 'noel-snow-trail-garden';
  scene.add(group);

  const FOOT_MAX = mobile ? 22 : 46;
  const ROSE_MAX = mobile ? 8 : 16;
  const FOOT_LIFE = mobile ? 7.0 : 9.5;
  const ROSE_LIFE_BASE = mobile ? 6.8 : 7.3;
  const ROSE_LIFE_VAR = 3.0;
  const STEP = mobile ? 0.118 : 0.108;
  const GROUND_Y = 0.032;
  const MIN_R = 0.46;
  const MAX_R = 1.57;

  let time = 0;
  let footCursor = 0;
  let roseCursor = 0;
  let leftFoot = true;
  let roseTravel = 0;
  let nextRoseGap = 0.52 + Math.random() * 0.42;
  let disposed = false;
  let pointerId = null;
  let pointerDown = false;
  let anchorValid = false;
  let lastRoseAt = -10;
  let spawnedFeet = 0;
  let spawnedRoses = 0;
  let pointerType = '';

  const footGeo = new THREE.PlaneGeometry(1, 1, 1, 1);
  footGeo.rotateX(-Math.PI / 2);
  footGeo.name = 'noel-bootprint-quad';
  const footTex = createFootTexture(THREE);
  const footPool = [];
  for (let i = 0; i < FOOT_MAX; i += 1) {
    const mat = new THREE.MeshBasicMaterial({
      map: footTex, transparent: true, opacity: 0, depthWrite: false, depthTest: true,
      toneMapped: false, color: 0xffffff, side: THREE.DoubleSide
    });
    const mesh = new THREE.Mesh(footGeo, mat);
    mesh.visible = false;
    mesh.renderOrder = 3;
    mesh.frustumCulled = false;
    group.add(mesh);
    footPool.push({ mesh, mat, active: false, age: 0, life: FOOT_LIFE });
  }

  const roseGeo = buildRoseGeometry(THREE);
  const roseBaseMat = new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, opacity: 1, depthWrite: false, depthTest: true,
    toneMapped: false, side: THREE.DoubleSide
  });
  const rosePool = [];
  for (let i = 0; i < ROSE_MAX; i += 1) {
    const mat = roseBaseMat.clone();
    mat.opacity = 0;
    const mesh = new THREE.Mesh(roseGeo, mat);
    mesh.visible = false;
    mesh.renderOrder = 4;
    mesh.frustumCulled = true;
    group.add(mesh);
    rosePool.push({
      mesh, mat, active: false, age: 0, life: ROSE_LIFE_BASE, baseScale: 1,
      baseYaw: 0, phase: 0, fade: 1
    });
  }
  roseBaseMat.dispose();

  const raycaster = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -GROUND_Y);
  const ndc = new THREE.Vector2();
  const hit = new THREE.Vector3();
  const anchor = new THREE.Vector3();
  const rect = { left: 0, top: 0, width: 1, height: 1 };
  const listeners = [];

  function listen(target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    listeners.push([target, type, fn, opts]);
  }

  function groundFromEvent(e) {
    const r = canvas.getBoundingClientRect();
    rect.left = r.left; rect.top = r.top;
    rect.width = Math.max(1, r.width); rect.height = Math.max(1, r.height);
    ndc.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -(((e.clientY - rect.top) / rect.height) * 2 - 1)
    );
    raycaster.setFromCamera(ndc, camera);
    if (!raycaster.ray.intersectPlane(plane, hit)) return false;
    const r2 = Math.hypot(hit.x, hit.z);
    if (r2 < MIN_R || r2 > MAX_R) return false;
    hit.y = GROUND_Y;
    return true;
  }

  function spawnFoot(x, z, ux, uz) {
    const entry = footPool[footCursor];
    footCursor = (footCursor + 1) % footPool.length;
    leftFoot = !leftFoot;
    const side = leftFoot ? 1 : -1;
    const fx = x - uz * side * 0.035;
    const fz = z + ux * side * 0.035;
    entry.active = true;
    entry.age = 0;
    entry.life = FOOT_LIFE;
    entry.mesh.visible = true;
    entry.mesh.position.set(fx, GROUND_Y + 0.004, fz);
    entry.mesh.rotation.y = Math.atan2(-ux, -uz) + side * 0.055;
    entry.mesh.scale.set(side * (mobile ? 0.122 : 0.132), 1, mobile ? 0.185 : 0.205);
    entry.mat.opacity = 0.86;
    spawnedFeet += 1;
  }

  function spawnRose(x, z) {
    const entry = rosePool[roseCursor];
    roseCursor = (roseCursor + 1) % rosePool.length;
    const jx = (Math.random() - 0.5) * 0.065;
    const jz = (Math.random() - 0.5) * 0.065;
    let px = x + jx;
    let pz = z + jz;
    const rr = Math.hypot(px, pz);
    if (rr > MAX_R) { px *= MAX_R / rr; pz *= MAX_R / rr; }
    entry.active = true;
    entry.age = 0;
    entry.life = ROSE_LIFE_BASE + Math.random() * ROSE_LIFE_VAR;
    entry.baseScale = mobile ? 0.80 + Math.random() * 0.20 : 0.88 + Math.random() * 0.32;
    entry.baseYaw = Math.random() * TAU;
    entry.phase = Math.random() * TAU;
    entry.fade = 1;
    entry.mesh.visible = true;
    entry.mesh.position.set(px, GROUND_Y + 0.018, pz);
    entry.mesh.rotation.set(0, entry.baseYaw, 0);
    entry.mesh.scale.setScalar(0.04);
    entry.mat.opacity = 0;
    spawnedRoses += 1;
    lastRoseAt = time;
  }

  function onDown(e) {
    if (disposed) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (pointerId !== null && e.pointerId !== pointerId) return;
    pointerId = e.pointerId;
    pointerDown = true;
    pointerType = e.pointerType || 'mouse';
    anchorValid = groundFromEvent(e);
    if (anchorValid) anchor.copy(hit);
  }

  function onMove(e) {
    if (disposed) return;
    const touch = e.pointerType === 'touch' || e.pointerType === 'pen';
    if (touch) {
      if (!pointerDown || e.pointerId !== pointerId) return;
    } else {
      /* Mouse hover leaves prints; while held the engine owns camera orbit. */
      if (e.buttons) return;
      if (pointerDown) return;
    }
    if (!groundFromEvent(e)) { anchorValid = false; return; }
    if (!anchorValid) { anchor.copy(hit); anchorValid = true; return; }
    const totalDx = hit.x - anchor.x;
    const totalDz = hit.z - anchor.z;
    const total = Math.hypot(totalDx, totalDz);
    if (total < 0.012) return;
    if (total > 0.82) { anchor.copy(hit); return; } // teleport / viewport jump
    let guard = 0;
    while (guard < 28) {
      guard += 1;
      const dx = hit.x - anchor.x;
      const dz = hit.z - anchor.z;
      const dist = Math.hypot(dx, dz);
      if (dist < STEP) break;
      const ux = dx / dist;
      const uz = dz / dist;
      anchor.x += ux * STEP;
      anchor.z += uz * STEP;
      spawnFoot(anchor.x, anchor.z, ux, uz);
      roseTravel += STEP;
      if (roseTravel >= nextRoseGap && time - lastRoseAt > 0.42) {
        roseTravel = 0;
        nextRoseGap = 0.56 + Math.random() * 0.62;
        spawnRose(anchor.x, anchor.z);
      }
    }
  }

  function onUp(e) {
    if (disposed) return;
    if (e && e.pointerId != null && pointerId != null && e.pointerId !== pointerId) return;
    pointerId = null;
    pointerDown = false;
    pointerType = '';
    anchorValid = false;
  }

  function onLeave(e) {
    if (disposed) return;
    if (e && e.pointerType === 'touch' && pointerDown) return;
    if (pointerId === null) anchorValid = false;
  }

  listen(canvas, 'pointerdown', onDown, { passive: true });
  listen(canvas, 'pointermove', onMove, { passive: true });
  listen(canvas, 'pointerup', onUp, { passive: true });
  listen(canvas, 'pointercancel', onUp, { passive: true });
  listen(canvas, 'pointerleave', onLeave, { passive: true });
  if (typeof window !== 'undefined') {
    listen(window, 'blur', () => onUp(null));
  }

  function update(dt) {
    if (disposed) return;
    const step = clamp(Number(dt) || 0, 0, 0.06);
    time += step;
    for (let i = 0; i < footPool.length; i += 1) {
      const f = footPool[i];
      if (!f.active) continue;
      f.age += step;
      if (f.age >= f.life) {
        f.active = false;
        f.mesh.visible = false;
        f.mat.opacity = 0;
        continue;
      }
      const fade = 1 - smooth((f.age - f.life * 0.42) / (f.life * 0.58));
      f.mat.opacity = 0.86 * fade;
    }
    for (let i = 0; i < rosePool.length; i += 1) {
      const r = rosePool[i];
      if (!r.active) continue;
      r.age += step;
      if (r.age >= r.life) {
        r.active = false;
        r.mesh.visible = false;
        r.mat.opacity = 0;
        continue;
      }
      const bloom = smooth(r.age / 0.86);
      const pop = 1 + 0.09 * Math.sin(Math.PI * clamp(r.age / 1.15, 0, 1));
      const fade = 1 - smooth((r.age - (r.life - 2.05)) / 2.05);
      r.fade = fade;
      const sway = Math.sin(time * 1.24 + r.phase) * 0.065 + Math.sin(time * 0.71 + r.phase * 2.3) * 0.028;
      r.mesh.rotation.y = r.baseYaw + Math.sin(time * 0.83 + r.phase) * 0.10;
      r.mesh.rotation.z = sway * bloom;
      r.mesh.rotation.x = Math.sin(time * 0.77 + r.phase * 1.4) * 0.045 * bloom;
      r.mesh.scale.setScalar(Math.max(0.03, r.baseScale * bloom * pop * (0.88 + 0.12 * fade)));
      r.mesh.position.y = GROUND_Y + 0.018 - (1 - fade) * 0.036 * r.baseScale;
      r.mat.opacity = Math.min(1, r.age / 0.34) * fade;
    }
  }

  function reset() {
    for (let i = 0; i < footPool.length; i += 1) {
      const f = footPool[i]; f.active = false; f.age = 0; f.mesh.visible = false; f.mat.opacity = 0;
    }
    for (let i = 0; i < rosePool.length; i += 1) {
      const r = rosePool[i]; r.active = false; r.age = 0; r.mesh.visible = false; r.mat.opacity = 0;
    }
    pointerId = null; pointerDown = false; anchorValid = false;
    roseTravel = 0; lastRoseAt = -10;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const l of listeners) l[0].removeEventListener(l[1], l[2], l[3]);
    listeners.length = 0;
    if (group.parent) group.parent.remove(group);
    for (const f of footPool) f.mat.dispose();
    for (const r of rosePool) r.mat.dispose();
    footGeo.dispose();
    if (footTex) footTex.dispose();
    roseGeo.dispose();
    footPool.length = 0;
    rosePool.length = 0;
  }

  function getDebug() {
    return {
      type: 'raycast-snow-trail', footprints: footPool.length, roses: rosePool.length,
      activeFootprints: footPool.reduce((n, f) => n + (f.active ? 1 : 0), 0),
      activeRoses: rosePool.reduce((n, r) => n + (r.active ? 1 : 0), 0),
      spawnedFeet, spawnedRoses, pointerType, reduced: false, mobile,
      roseVertices: roseGeo.getAttribute('position').count,
      roseSource: 'procedural-cupped-petal-mesh'
    };
  }

  return { update, reset, dispose, getDebug };
}
