/* Christmas 9006 — readable snow trail: raycast boot prints + pooled roses.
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

function buildRoseGeometry(THREE, mobile) {
  const positions = [];
  const colors = [];
  const indices = [];
  const USEG = mobile ? 3 : 4;
  const VSEG = mobile ? 5 : 6;
  const LAYERS = mobile ? 6 : 8;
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
  for (let layer = 0; layer < LAYERS; layer += 1) {
    const t = layer / (LAYERS - 1);
    const n = mobile ? 2 + Math.floor(layer * 0.8) : 3 + layer;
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
  const THREE = o.THREE, scene = o.scene, camera = o.camera, canvas = o.canvas;
  if (!THREE || !scene || !camera || !canvas) return null;
  const mobile = !!o.mobile;
  if (!!o.reduced) return null;

  const group = new THREE.Group();
  group.name = 'noel-snow-trail-garden';
  scene.add(group);

  /* Object pools stay fixed; InstancedMesh keeps all prints in one draw call
     and every rose in a second draw call. Per-item alpha rides aTint. */
  const FOOT_MAX = mobile ? 56 : 112;
  const ROSE_MAX = mobile ? 15 : 30;
  const FOOT_LIFE = mobile ? 6.6 : 9.0;
  const ROSE_LIFE_BASE = mobile ? 6.8 : 7.3;
  const ROSE_LIFE_VAR = 3.0;
  const STEP = mobile ? 0.118 : 0.108;
  const GROUND_Y = 0.032;
  const MIN_R = 0.48;
  const MAX_R = mobile ? 4.9 : 5.9;
  const CABIN = mobile ? { x: 2.86, z: -1.56, rx: 0.95, rz: 0.84 } : { x: 3.88, z: -1.68, rx: 1.23, rz: 1.04 };
  const heightAt = typeof o.heightAt === 'function' ? o.heightAt : null;

  let time = 0, footCursor = 0, roseCursor = 0, leftFoot = true;
  let roseTravel = 0, nextRoseGap = 0.48 + Math.random() * 0.38;
  let disposed = false, pointerId = null, pointerDown = false, anchorValid = false;
  let lastRoseAt = -10, spawnedFeet = 0, spawnedRoses = 0, pointerType = '';

  const dummy = new THREE.Object3D();
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const footGeo = new THREE.PlaneGeometry(1, 1, 1, 1);
  footGeo.rotateX(-Math.PI / 2);
  footGeo.name = 'noel-bootprint-instanced-quad';
  const footTex = createFootTexture(THREE);
  const footTint = new THREE.InstancedBufferAttribute(new Float32Array(FOOT_MAX * 4), 4);
  footTint.setUsage(THREE.DynamicDrawUsage);
  footGeo.setAttribute('aTint', footTint);
  const footMat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: footTex } },
    vertexShader: [
      'attribute vec4 aTint; varying vec2 vUv; varying vec4 vTint;',
      'void main(){ vUv=uv; vTint=aTint; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0); }'
    ].join('\n'),
    fragmentShader: [
      'uniform sampler2D uMap; varying vec2 vUv; varying vec4 vTint;',
      'void main(){ vec4 t=texture2D(uMap,vUv); gl_FragColor=vec4(t.rgb, t.a*vTint.a); }'
    ].join('\n'),
    transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide
  });
  const footMesh = new THREE.InstancedMesh(footGeo, footMat, FOOT_MAX);
  footMesh.name = 'noel-bootprints-instanced';
  footMesh.frustumCulled = false; footMesh.renderOrder = 3;
  footMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < FOOT_MAX; i += 1) footMesh.setMatrixAt(i, zero);
  group.add(footMesh);

  const roseGeo = buildRoseGeometry(THREE, mobile);
  const roseTint = new THREE.InstancedBufferAttribute(new Float32Array(ROSE_MAX * 4), 4);
  roseTint.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < ROSE_MAX; i += 1) {
    const ti = i * 4;
    roseTint.array[ti] = 1; roseTint.array[ti + 1] = 1; roseTint.array[ti + 2] = 1; roseTint.array[ti + 3] = 0;
  }
  roseGeo.setAttribute('aTint', roseTint);
  const roseMat = new THREE.ShaderMaterial({
    vertexShader: [
      'attribute vec4 aTint; attribute vec3 color; varying vec3 vColor; varying vec4 vTint;',
      'void main(){ vColor=color; vTint=aTint; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0); }'
    ].join('\n'),
    fragmentShader: [
      'varying vec3 vColor; varying vec4 vTint;',
      'void main(){ gl_FragColor=vec4(vColor*vTint.rgb, vTint.a); }'
    ].join('\n'),
    transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide
  });
  const roseMesh = new THREE.InstancedMesh(roseGeo, roseMat, ROSE_MAX);
  roseMesh.name = 'noel-roses-instanced';
  roseMesh.frustumCulled = false; roseMesh.renderOrder = 4;
  roseMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < ROSE_MAX; i += 1) roseMesh.setMatrixAt(i, zero);
  group.add(roseMesh);

  const footPool = [], rosePool = [];
  for (let i = 0; i < FOOT_MAX; i += 1) footPool.push({ active: false, age: 0, life: FOOT_LIFE });
  for (let i = 0; i < ROSE_MAX; i += 1) rosePool.push({ active: false, age: 0, life: ROSE_LIFE_BASE, phase: 0, baseYaw: 0, baseScale: 1, fade: 1, y: GROUND_Y });

  const raycaster = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -GROUND_Y);
  const ndc = new THREE.Vector2(), hit = new THREE.Vector3(), anchor = new THREE.Vector3();
  const result = { x: 0, z: 0 };
  const rect = { left: 0, top: 0, width: 1, height: 1 };
  const listeners = [];

  function listen(target, type, fn, opts) { target.addEventListener(type, fn, opts); listeners.push([target, type, fn, opts]); }
  function insideCabin(x, z) {
    const dx = (x - CABIN.x) / CABIN.rx, dz = (z - CABIN.z) / CABIN.rz;
    return dx * dx + dz * dz < 1.12;
  }
  function allowed(x, z) {
    const rr = Math.hypot(x, z);
    return rr >= MIN_R && rr <= MAX_R && !insideCabin(x, z);
  }
  function groundFromEvent(e) {
    const r = canvas.getBoundingClientRect();
    rect.left = r.left; rect.top = r.top; rect.width = Math.max(1, r.width); rect.height = Math.max(1, r.height);
    ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -(((e.clientY - rect.top) / rect.height) * 2 - 1));
    raycaster.setFromCamera(ndc, camera);
    plane.constant = -GROUND_Y;
    if (!raycaster.ray.intersectPlane(plane, hit)) return false;
    /* Two fixed-point refinements project onto the actual drift surface rather
       than a flat plane (important around the raised cabin outer ring). */
    if (heightAt) {
      for (let pass = 0; pass < 2; pass += 1) {
        const h = Number(heightAt(hit.x, hit.z));
        if (!Number.isFinite(h)) break;
        plane.constant = -h;
        if (!raycaster.ray.intersectPlane(plane, hit)) return false;
      }
    }
    if (!allowed(hit.x, hit.z)) return false;
    hit.y = GROUND_Y;
    return true;
  }
  function hideFoot(i) {
    footPool[i].active = false; footPool[i].age = 0;
    footMesh.setMatrixAt(i, zero); footTint.array[i * 4 + 3] = 0;
  }
  function hideRose(i) {
    rosePool[i].active = false; rosePool[i].age = 0;
    roseMesh.setMatrixAt(i, zero); roseTint.array[i * 4 + 3] = 0;
  }
  function snowY(x, z, lift) {
    if (!heightAt) return GROUND_Y + lift;
    const h = Number(heightAt(x, z));
    return (Number.isFinite(h) ? h : GROUND_Y - 0.022) + lift;
  }
  function spawnFoot(x, z, ux, uz) {
    if (!allowed(x, z)) return false;
    const i = footCursor; footCursor = (footCursor + 1) % FOOT_MAX;
    leftFoot = !leftFoot; const side = leftFoot ? 1 : -1;
    const fx = x - uz * side * 0.035, fz = z + ux * side * 0.035;
    const e = footPool[i]; e.active = true; e.age = 0; e.life = FOOT_LIFE;
    dummy.position.set(fx, snowY(fx, fz, 0.022), fz);
    dummy.rotation.set(0, Math.atan2(-ux, -uz) + side * 0.055, 0);
    dummy.scale.set(side * (mobile ? 0.122 : 0.132), 1, mobile ? 0.185 : 0.205);
    dummy.updateMatrix(); footMesh.setMatrixAt(i, dummy.matrix);
    footTint.array[i * 4 + 3] = 0.86;
    spawnedFeet += 1; return true;
  }
  function spawnRose(x, z) {
    let px = x, pz = z;
    let rr = Math.hypot(px, pz);
    if (rr > MAX_R - 0.04) { const k = (MAX_R - 0.04) / (rr || 1); px *= k; pz *= k; }
    if (rr < MIN_R + 0.05) { const k = (MIN_R + 0.05) / (rr || 1); px *= k; pz *= k; }
    if (insideCabin(px, pz)) {
      const dx = px - CABIN.x, dz = pz - CABIN.z;
      const k = 1.16 / (Math.hypot(dx / CABIN.rx, dz / CABIN.rz) || 1);
      px = CABIN.x + dx * k; pz = CABIN.z + dz * k;
    }
    const i = roseCursor; roseCursor = (roseCursor + 1) % ROSE_MAX;
    const e = rosePool[i]; e.active = true; e.age = 0; e.life = ROSE_LIFE_BASE + Math.random() * ROSE_LIFE_VAR;
    e.x = px; e.z = pz; e.y = snowY(px, pz, 0.018);
    e.baseScale = mobile ? 0.80 + Math.random() * 0.20 : 0.88 + Math.random() * 0.32;
    e.baseYaw = Math.random() * TAU; e.phase = Math.random() * TAU; e.fade = 1;
    dummy.position.set(px, e.y, pz); dummy.rotation.set(0, e.baseYaw, 0); dummy.scale.setScalar(0.04);
    dummy.updateMatrix(); roseMesh.setMatrixAt(i, dummy.matrix);
    roseTint.array[i * 4 + 3] = 0;
    spawnedRoses += 1; lastRoseAt = time; return true;
  }
  function onDown(e) {
    if (disposed || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (pointerId !== null && e.pointerId !== pointerId) return;
    pointerId = e.pointerId; pointerDown = true; pointerType = e.pointerType || 'mouse';
    anchorValid = groundFromEvent(e); if (anchorValid) anchor.copy(hit);
  }
  function onMove(e) {
    if (disposed) return;
    const touch = e.pointerType === 'touch' || e.pointerType === 'pen';
    if (touch) { if (!pointerDown || e.pointerId !== pointerId) return; }
    else { if (!pointerDown && e.buttons) return; }
    if (!groundFromEvent(e)) { anchorValid = false; return; }
    if (!anchorValid) { anchor.copy(hit); anchorValid = true; return; }
    const total = Math.hypot(hit.x - anchor.x, hit.z - anchor.z);
    if (total < 0.012) return;
    if (total > 0.82) { anchor.copy(hit); return; }
    let guard = 0;
    while (guard < 34) {
      guard += 1;
      const dx = hit.x - anchor.x, dz = hit.z - anchor.z, dist = Math.hypot(dx, dz);
      if (dist < STEP) break;
      const ux = dx / dist, uz = dz / dist;
      anchor.x += ux * STEP; anchor.z += uz * STEP;
      spawnFoot(anchor.x, anchor.z, ux, uz);
      roseTravel += STEP;
      if (roseTravel >= nextRoseGap && time - lastRoseAt > 0.36) {
        roseTravel = 0; nextRoseGap = 0.50 + Math.random() * 0.54; spawnRose(anchor.x, anchor.z);
      }
    }
  }
  function onUp(e) {
    if (disposed || (e && e.pointerId != null && pointerId != null && e.pointerId !== pointerId)) return;
    pointerId = null; pointerDown = false; pointerType = ''; anchorValid = false;
  }
  function onLeave(e) { if (!disposed && !(e && e.pointerType === 'touch' && pointerDown) && pointerId === null) anchorValid = false; }

  listen(canvas, 'pointerdown', onDown, { passive: true });
  listen(canvas, 'pointermove', onMove, { passive: true });
  listen(canvas, 'pointerup', onUp, { passive: true });
  listen(canvas, 'pointercancel', onUp, { passive: true });
  listen(canvas, 'pointerleave', onLeave, { passive: true });
  if (typeof window !== 'undefined') listen(window, 'blur', function () { onUp(null); });

  function clickAt(clientX, clientY) {
    if (disposed || !groundFromEvent({ clientX, clientY })) return null;
    const gx = hit.x, gz = hit.z, rr = Math.hypot(gx, gz) || 1, ux = gx / rr, uz = gz / rr;
    spawnFoot(gx - ux * 0.055, gz - uz * 0.055, ux, uz);
    spawnFoot(gx + ux * 0.060, gz + uz * 0.060, ux, uz);
    spawnRose(gx - uz * 0.10, gz + ux * 0.10);
    result.x = gx; result.z = gz; return result;
  }
  function clusterAt(clientX, clientY, count) {
    if (disposed || !groundFromEvent({ clientX, clientY })) return null;
    const gx = hit.x, gz = hit.z, n = Math.max(3, Math.min(8, Number(count) || (mobile ? 4 : 6)));
    const block = (Math.hypot(gx, gz) > MAX_R - 0.55 || insideCabin(gx, gz)) ? 0 : 1;
    for (let i = 0; i < n; i += 1) {
      const a = i * 2.39996 + gx * 0.7, rad = 0.11 + Math.sqrt(i + 0.4) * 0.070;
      spawnRose(gx + Math.cos(a) * rad, gz + Math.sin(a) * rad);
    }
    if (block) for (let i = 0; i < 3; i += 1) spawnFoot(gx + (i - 1) * 0.06, gz - 0.13, 0, -1);
    result.x = gx; result.z = gz; return result;
  }
  function clusterPoint(gx, gz, count) {
    if (disposed) return null;
    const n = Math.max(3, Math.min(8, Number(count) || (mobile ? 4 : 6)));
    for (let i = 0; i < n; i += 1) {
      const a = i * 2.39996 + gx * 0.7, rad = 0.11 + Math.sqrt(i + 0.4) * 0.070;
      spawnRose(gx + Math.cos(a) * rad, gz + Math.sin(a) * rad);
    }
    for (let i = 0; i < 3; i += 1) spawnFoot(gx + (i - 1) * 0.06, gz - 0.13, 0, -1);
    result.x = gx; result.z = gz; return result;
  }

  function update(dt) {
    if (disposed) return;
    const step = clamp(Number(dt) || 0, 0, 0.06);
    time += step;
    let footDirty = false, roseDirty = false;
    for (let i = 0; i < FOOT_MAX; i += 1) {
      const f = footPool[i]; if (!f.active) continue;
      footDirty = true; f.age += step;
      if (f.age >= f.life) { hideFoot(i); continue; }
      const fade = 1 - smooth((f.age - f.life * 0.42) / (f.life * 0.58));
      const tint = footTint.array; tint[i * 4 + 3] = 0.86 * fade;
    }
    for (let i = 0; i < ROSE_MAX; i += 1) {
      const r = rosePool[i]; if (!r.active) continue;
      roseDirty = true; r.age += step;
      if (r.age >= r.life) { hideRose(i); continue; }
      const bloom = smooth(r.age / 0.86);
      const pop = 1 + 0.09 * Math.sin(Math.PI * clamp(r.age / 1.15, 0, 1));
      const fade = 1 - smooth((r.age - (r.life - 2.05)) / 2.05);
      r.fade = fade;
      const sway = Math.sin(time * 1.24 + r.phase) * 0.065 + Math.sin(time * 0.71 + r.phase * 2.3) * 0.028;
      dummy.position.set(r.x + Math.sin(time * 1.57 + r.phase) * 0.006, r.y - (1 - fade) * 0.036 * r.baseScale, r.z + Math.cos(time * 1.31 + r.phase) * 0.004);
      dummy.rotation.set(Math.sin(time * 0.77 + r.phase * 1.4) * 0.045 * bloom, r.baseYaw + Math.sin(time * 0.83 + r.phase) * 0.10, sway * bloom);
      dummy.scale.setScalar(Math.max(0.03, r.baseScale * bloom * pop * (0.88 + 0.12 * fade)));
      dummy.updateMatrix(); roseMesh.setMatrixAt(i, dummy.matrix);
      roseTint.array[i * 4 + 3] = Math.min(1, r.age / 0.34) * fade;
    }
    if (footDirty) { footMesh.instanceMatrix.needsUpdate = true; footTint.needsUpdate = true; }
    if (roseDirty) { roseMesh.instanceMatrix.needsUpdate = true; roseTint.needsUpdate = true; }
  }

  function reset() {
    for (let i = 0; i < FOOT_MAX; i += 1) hideFoot(i);
    for (let i = 0; i < ROSE_MAX; i += 1) hideRose(i);
    footMesh.instanceMatrix.needsUpdate = true; footTint.needsUpdate = true;
    roseMesh.instanceMatrix.needsUpdate = true; roseTint.needsUpdate = true;
    pointerId = null; pointerDown = false; anchorValid = false; roseTravel = 0; lastRoseAt = -10;
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const l of listeners) l[0].removeEventListener(l[1], l[2], l[3]);
    listeners.length = 0;
    if (group.parent) group.parent.remove(group);
    footMesh.dispose(); roseMesh.dispose(); footGeo.dispose(); roseGeo.dispose(); footMat.dispose(); roseMat.dispose();
    if (footTex) footTex.dispose();
    footPool.length = 0; rosePool.length = 0;
  }
  function getDebug() {
    return {
      type: 'raycast-snow-trail-instanced', footprints: FOOT_MAX, roses: ROSE_MAX,
      activeFootprints: footPool.reduce(function (n, f) { return n + (f.active ? 1 : 0); }, 0),
      activeRoses: rosePool.reduce(function (n, r) { return n + (r.active ? 1 : 0); }, 0),
      spawnedFeet, spawnedRoses, pointerType, reduced: false, mobile,
      drawCalls: 2, instanced: true, minRadius: MIN_R, maxRadius: MAX_R,
      coversCabinOuterRing: true, cabinExcluded: true,
      roseVertices: roseGeo.getAttribute('position').count, roseSource: 'procedural-cupped-petal-mesh-fallback'
    };
  }
  reset();
  return { update, reset, dispose, getDebug, clickAt, clusterAt, clusterPoint };
}
