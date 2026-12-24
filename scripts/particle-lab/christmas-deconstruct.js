/* Christmas 9011 (motion core 9007) — long-press deconstruction with damped spring recall.
   9007: wider radial/normal throw, stronger prop tumble, indexed stardust
   trails; the vertex budget is unchanged (no bigger points, no yellow wash).
   The tree's 80k/30k/15k field is displaced in its existing vertex program;
   floating aurora props use transform wrappers (parents unchanged), and
   instanced ornaments / mini gifts / ribbons / snow crystals are rewritten
   immediately after Aurora writes their base matrices. Nothing is allocated
   per frame; all effect state springs back to the untouched base when the
   pointer is released. */

const TAU = Math.PI * 2;

function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

/* Applied by the engine to CHRISTMAS_VERT at material creation. Anchors are
   deliberately exact; if a future shader renames them the extra uniforms are
   inert and the JS-side props still animate, instead of breaking the field. */
export function enhanceChristmasVertexShader(source) {
  let out = String(source || '');
  out = out.replace('uniform float uScatter;', 'uniform float uScatter;\nuniform float uDecon;\nuniform float uDeconTime;');
  out = out.replace('  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);', [
    '  float decon = clamp(uDecon, 0.0, 1.25);',
    '  if (decon > 0.0001) {',
    '    float sideSign = aSeed > 0.5 ? 1.0 : -1.0;',
    '    vec2 deconDir = normalize(p.xz + vec2(sin(seed * 91.0), cos(seed * 57.0)) * 0.052 + vec2(0.001));',
    '    float reach = decon * (0.34 + 1.46 * seed) * (0.78 + 0.30 * (1.0 - height));',
    '    float ang = decon * (0.58 + 1.28 * seed) * sideSign;',
    '    float ca = cos(ang); float sa = sin(ang);',
    '    vec2 deconSwirl = vec2(deconDir.x * ca - deconDir.y * sa, deconDir.x * sa + deconDir.y * ca);',
    '    p.xz += (deconDir * 0.62 + deconSwirl * 0.52) * reach;',
    '    p.y += decon * (0.22 + 0.78 * seed - 0.12 * height) + sin(uDeconTime * 1.25 + seed * 31.0) * 0.085 * decon;',
    '    p.xz += vec2(sin(uDeconTime * 0.77 + seed * 23.0), cos(uDeconTime * 0.69 + seed * 17.0)) * 0.048 * decon;',
    '  }',
    '  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);'
  ].join('\n'));
  out = out.replace('  vColor = clamp(col, vec3(0.0), vec3(1.12));', [
    '  col = mix(col, mix(vec3(1.0, 0.88, 0.68), vec3(0.74, 0.92, 1.0), step(0.5, seed)) * 1.04, clamp(decon * 0.17, 0.0, 0.22));',
    '  vColor = clamp(col, vec3(0.0), vec3(1.12));'
  ].join('\n'));
  /* 9007 tree balance: deeper teal needles with less yellow-green lift,
     larger dark bough/twig cues, and brighter but tamer warm bulbs. */
  out = out.replace('    col = mix(vec3(0.105, 0.375, 0.200), uColorMint, 0.30 + 0.36 * seed);', '    col = mix(vec3(0.030, 0.205, 0.150), uColorMint, 0.26 + 0.30 * seed);');
  out = out.replace('    col = mix(col, uColorLime, smoothstep(0.34, 0.94, height) * 0.42);', '    col = mix(col, uColorLime, smoothstep(0.46, 0.98, height) * 0.15);');
  out = out.replace('    sizeMul = 1.10 + 0.16 * seed;', '    sizeMul = 1.34 + 0.22 * seed;');
  out = out.replace('    col = mix(vec3(0.075, 0.265, 0.155), uColorMint, 0.28 + 0.20 * seed);', '    col = mix(vec3(0.042, 0.190, 0.140), uColorMint, 0.24 + 0.18 * seed);');
  out = out.replace('    sizeMul = 0.94;', '    sizeMul = 1.08;');
  out = out.replace('    sizeMul = 0.82;', '    sizeMul = 0.96;');
  out = out.replace('  if (kind > 1.5 && kind < 2.5) px *= 1.0 + 0.12 * sin(uTime * 2.15 + seed * 6.28318);', '  if (kind > 1.5 && kind < 2.5) px *= (1.0 + 0.12 * sin(uTime * 2.15 + seed * 6.28318)) * 1.22;');
  out = out.replace('  if (kind > 4.5 && kind < 5.5) px *= 0.92;', '  if (kind > 4.5 && kind < 5.5) px *= 0.92;\n  if (kind > 3.5 && kind < 4.5) px *= 1.09;');
  /* Keep pinch attraction and burst recolour cool: the old lime lift pushed
     clustered needles and ornaments into yellow-green mush. */
  out = out.replace('  col = mix(col, uColorLime, pin * 0.42);', '  col = mix(col, uColorLime, pin * 0.18);');
  out = out.replace('clamp(uBurst * 0.42 + reach * 0.34 + burstForce * 0.20, 0.0, 0.72)', 'clamp(uBurst * 0.30 + reach * 0.22 + burstForce * 0.16, 0.0, 0.50)');
  /* Do not inflate points while exploding: keeps stardust crisp, not a fog. */
  out = out.replace('gl_PointSize = clamp(px, 1.0, 56.0 * uPixelRatio);', 'gl_PointSize = clamp(px, 1.0, 54.0 * uPixelRatio);');
  return out;
}

function makeDustTexture(THREE) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 32; c.height = 32;
  const x = c.getContext('2d');
  if (!x) return null;
  const g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,250,235,1)');
  g.addColorStop(0.28, 'rgba(255,226,172,0.92)');
  g.addColorStop(0.58, 'rgba(190,225,255,0.36)');
  g.addColorStop(1, 'rgba(160,210,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 32, 32);
  const tex = new THREE.CanvasTexture(c);
  if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  return tex;
}

export function createChristmasDeconstruct(options) {
  const o = options || {};
  const THREE = o.THREE;
  if (!THREE) return null;
  const mobile = !!o.mobile;
  const reduced = !!o.reduced;
  const uniforms = o.uniforms || null;
  const points = o.points || null;
  const aurora = o.aurora || null;
  const root = aurora && typeof aurora.getRoot === 'function' ? aurora.getRoot() : null;
  const shaderPatched = !!(uniforms && uniforms.uDecon && uniforms.uDeconTime);
  const baseY = new THREE.Vector3(0, 1, 0);

  const state = {
    value: 0, velocity: 0, target: 0, held: false, cooldown: 0,
    clock: 0, active: false, triggers: 0, releases: 0,
    wrappers: 0, instanced: 0, instanceCount: 0, dustCount: 0, disposed: false,
    decorRound: 0, reconfigures: 0, reconfigured: false
  };
  const wrappers = [];
  const instanced = [];
  /* 9007: each head owns a short analytic arc of trail samples, so the
     stardust writes a comet tail without any per-frame geometry allocation. */
  const dustCount = mobile ? 96 : 190;
  const dustTrail = mobile ? 3 : 4;
  const dustStride = dustTrail + 1;
  const dustPoints = dustCount * dustStride;
  const dustSeeds = new Float32Array(dustCount * 4);
  const dustPositions = new Float32Array(dustPoints * 3);
  const dustColors = new Float32Array(dustPoints * 3);
  for (let i = 0; i < dustCount; i += 1) {
    dustSeeds[i * 4] = Math.random() * TAU;             // angle
    dustSeeds[i * 4 + 1] = 0.22 + Math.random() * 1.28; // radius
    dustSeeds[i * 4 + 2] = 0.28 + Math.random() * 3.55; // height
    dustSeeds[i * 4 + 3] = 0.45 + Math.random() * 1.45; // speed
    for (let k = 0; k < dustStride; k += 1) {
      const j = (i * dustStride + k) * 3;
      const fade = k === 0 ? 1 : Math.pow(0.56, k);
      dustColors[j] = 1.0 * fade;
      dustColors[j + 1] = (0.91 - 0.07 * k) * fade;
      dustColors[j + 2] = (0.76 + 0.06 * k) * fade;
    }
  }

  let dust = null;
  let dustMat = null;
  let dustGeo = null;
  let dustTex = null;
  const off = 0;

  if (root) {
    /* Collect first; do not mutate the tree while traversing it. */
    const toWrap = [];
    root.traverse((obj) => {
      if (!obj || !obj.name || !obj.parent) return;
      if (/^noel-gift-|^noel-galaxy-orbit-|^noel-wish-card-/.test(obj.name)) toWrap.push(obj);
      if (obj.isInstancedMesh && /^noel-ornaments-|^noel-galaxy-mini-(gifts|ribbons)$|^noel-3d-snow-crystals$|^noel-galaxy-(ice|shard|crystal)/.test(obj.name)) {
        const count = obj.count || 0;
        const hashes = new Float32Array(count);
        for (let i = 0; i < count; i += 1) {
          const h = Math.sin((i + 1) * 12.9898 + (instanced.length + 3) * 78.233) * 43758.5453;
          hashes[i] = h - Math.floor(h);
        }
        instanced.push({ mesh: obj, count, hashes, name: obj.name });
        state.instanceCount += count;
      }
    });
    for (let i = 0; i < toWrap.length; i += 1) {
      const child = toWrap[i];
      const parent = child.parent;
      if (!parent || !child.parent) continue;
      /* A child selected twice would only happen on a malformed tree. */
      if (wrappers.some((w) => w.child === child)) continue;
      const wrapper = new THREE.Group();
      wrapper.name = 'noel-decon-wrap-' + i;
      parent.remove(child);
      parent.add(wrapper);
      wrapper.add(child);
      const seed = (Math.sin((i + 1) * 37.719) * 43758.5453) % 1;
      wrappers.push({
        child, parent, wrapper,
        seed: Math.abs(seed) < 0.02 ? 0.31 : Math.abs(seed),
        phase: i * 1.73,
        base: new THREE.Vector3(),
        axis: new THREE.Vector3(),
        swirl: new THREE.Quaternion()
      });
    }
    state.wrappers = wrappers.length;
    state.instanced = instanced.length;

    try {
      dustGeo = new THREE.BufferGeometry();
      dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
      dustGeo.setAttribute('color', new THREE.BufferAttribute(dustColors, 3));
      dustGeo.setDrawRange(0, dustPoints);
      dustTex = makeDustTexture(THREE);
      dustMat = new THREE.PointsMaterial({
        color: 0xffffff, size: mobile ? 0.042 : 0.050, sizeAttenuation: true,
        map: dustTex, vertexColors: true, transparent: true, opacity: 0, depthWrite: false,
        depthTest: true, blending: THREE.AdditiveBlending, toneMapped: false
      });
      dust = new THREE.Points(dustGeo, dustMat);
      dust.name = 'noel-decon-stardust';
      dust.frustumCulled = false;
      dust.renderOrder = 9;
      dust.visible = false;
      root.add(dust);
    } catch (err) {
      dust = null; dustMat = null; dustGeo = null; dustTex = null;
    }
  }

  const _m = new THREE.Matrix4();
  const _outM = new THREE.Matrix4();
  const _p = new THREE.Vector3();
  const _baseP = new THREE.Vector3();
  const _s = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _swirlQ = new THREE.Quaternion();
  const _tiltAxis = new THREE.Vector3();
  const _tmpAxis = new THREE.Vector3();

  function applyTree(s) {
    if (!uniforms || !uniforms.uDecon || !uniforms.uDeconTime) return;
    uniforms.uDecon.value = s;
    uniforms.uDeconTime.value = state.clock;
  }

  function applyWrappers(s) {
    if (!wrappers.length) return;
    /* Reset before asking Aurora's current local transforms for world bases. */
    for (let i = 0; i < wrappers.length; i += 1) {
      const w = wrappers[i];
      w.wrapper.position.set(0, 0, 0);
      w.wrapper.quaternion.identity();
    }
    if (s <= 0.0001) return;
    root.updateMatrixWorld(true);
    for (let i = 0; i < wrappers.length; i += 1) {
      const w = wrappers[i];
      const e = w.child.matrixWorld.elements;
      const bx = e[12], by = e[13], bz = e[14];
      const rr = Math.hypot(bx, bz);
      const dirX = rr > 0.02 ? bx / rr : Math.cos(w.phase);
      const dirZ = rr > 0.02 ? bz / rr : Math.sin(w.phase);
      const push = s * (0.42 + 0.88 * w.seed) * (mobile ? 0.9 : 1);
      const wobble = Math.sin(state.clock * 1.35 + w.phase) * 0.060 * s;
      w.wrapper.position.set(
        dirX * push - dirZ * push * 0.28 + wobble,
        push * (0.36 + 0.42 * w.seed) + Math.cos(state.clock * 1.1 + w.phase) * 0.045 * s,
        dirZ * push + dirX * push * 0.28 - wobble * 0.6
      );
      w.axis.set(dirZ * 0.24, 1, -dirX * 0.24).normalize();
      w.wrapper.quaternion.setFromAxisAngle(w.axis, s * (0.50 + 0.82 * w.seed));
    }
  }

  function applyInstanced(s) {
    if (s <= 0.0001) return; // Aurora just wrote exact base matrices this frame.
    for (let e = 0; e < instanced.length; e += 1) {
      const entry = instanced[e];
      const mesh = entry.mesh;
      const arr = mesh.instanceMatrix.array;
      let touched = false;
      for (let i = 0; i < entry.count; i += 1) {
        const a = i * 16 + off;
        _m.fromArray(arr, a);
        _m.decompose(_p, _q, _s);
        _baseP.copy(_p);
        const h = entry.hashes[i];
        const rr = Math.hypot(_baseP.x, _baseP.z);
        const dirX = rr > 0.02 ? _baseP.x / rr : Math.cos(i * 1.37 + e);
        const dirZ = rr > 0.02 ? _baseP.z / rr : Math.sin(i * 1.37 + e);
        const push = s * (0.30 + 0.84 * h) * (mobile ? 0.88 : 1);
        const swirlAngle = s * (0.48 + 0.90 * h) * (h >= 0.5 ? 1 : -1);
        _swirlQ.setFromAxisAngle(baseY, swirlAngle);
        _p.applyQuaternion(_swirlQ);
        _p.x += dirX * push - dirZ * push * 0.30 + Math.sin(state.clock * 1.5 + h * 21) * 0.030 * s;
        _p.y += push * (0.26 + 0.42 * h) + Math.sin(state.clock * 1.75 + h * 19) * 0.034 * s;
        _p.z += dirZ * push + dirX * push * 0.30 + Math.cos(state.clock * 1.3 + h * 17) * 0.030 * s;
        _q.premultiply(_swirlQ);
        _tiltAxis.set(dirZ * 0.30 + (h - 0.5) * 0.18, 0.6, -dirX * 0.30).normalize();
        _swirlQ.setFromAxisAngle(_tiltAxis, s * (0.72 + 1.05 * h));
        _q.premultiply(_swirlQ);
        _outM.compose(_p, _q, _s);
        _outM.toArray(arr, a);
        touched = true;
      }
      if (touched) mesh.instanceMatrix.needsUpdate = true;
    }
  }

  function applyDust(s) {
    if (!dust || !dustGeo) return;
    if (s <= 0.002) { dust.visible = false; dustMat.opacity = 0; return; }
    const clock = state.clock;
    for (let i = 0; i < dustCount; i += 1) {
      const a0 = dustSeeds[i * 4];
      const r0 = dustSeeds[i * 4 + 1];
      const y0 = dustSeeds[i * 4 + 2];
      const speed = dustSeeds[i * 4 + 3];
      const lift = 0.12 + 0.72 * ((i * 0.6180339) % 1);
      for (let k = 0; k < dustStride; k += 1) {
        const t = (clock - k * 0.10) * speed;
        const angle = a0 + t * 0.52 + s * 0.92;
        const radius = r0 * (0.55 + s * 1.02) + Math.sin(t * 0.9 + i) * 0.045 * s;
        const j = (i * dustStride + k) * 3;
        dustPositions[j] = Math.cos(angle) * radius;
        dustPositions[j + 1] = 0.25 + y0 + s * lift + Math.sin(t * 1.24 + a0) * 0.09 * s;
        dustPositions[j + 2] = Math.sin(angle) * radius;
      }
    }
    dustGeo.attributes.position.needsUpdate = true;
    dustMat.opacity = clamp(s * 0.92, 0, 0.9);
    dust.visible = true;
  }

  function trigger() {
    if (state.disposed || reduced) return false;
    if (state.held || state.cooldown > 0 || state.value > 0.06 || Math.abs(state.velocity) > 0.10) return false;
    state.held = true;
    state.target = 1;
    state.cooldown = 0.95;
    state.clock = 0;
    state.triggers += 1;
    state.active = true;
    state.reconfigured = false;
    return true;
  }

  function release() {
    if (state.disposed || !state.held) return;
    state.held = false;
    state.target = 0;
    state.cooldown = Math.max(state.cooldown, 0.55);
    state.releases += 1;
  }

  function update(dt) {
    if (state.disposed) return;
    const step = clamp(Number(dt) || 0, 0, 0.06);
    if (state.cooldown > 0) state.cooldown = Math.max(0, state.cooldown - step);
    const moving = state.held || state.target !== 0 || Math.abs(state.value) > 0.0002 || Math.abs(state.velocity) > 0.0002;
    if (!moving) {
      if (state.active) {
        state.active = false;
        state.value = 0; state.velocity = 0;
        applyTree(0);
        applyWrappers(0);
        applyDust(0);
      }
      return;
    }
    state.clock += step;
    /* Two or more semi-implicit substeps keep 30fps mobile frames stable. */
    const substeps = Math.max(1, Math.ceil(step / 0.010));
    const h = step / substeps;
    for (let n = 0; n < substeps; n += 1) {
      /* 9007: slightly firmer damping lets the wider throw gather back without
         ringing; the 0.55 s release cooldown and reduced-motion guard remain. */
      const accel = (state.target - state.value) * 90 - state.velocity * 10.4;
      state.velocity += accel * h;
      state.value += state.velocity * h;
      if (!state.held && state.value < 0) { state.value = 0; state.velocity = 0; break; }
    }
    if (!state.held && Math.abs(state.value) < 0.00035 && Math.abs(state.velocity) < 0.004) {
      state.value = 0; state.velocity = 0;
    }
    state.active = true;
    const s = state.value;
    if (!state.reconfigured && s >= 0.90) {
      state.reconfigured = true;
      state.reconfigures += 1;
      state.decorRound = state.reconfigures;
      if (aurora && typeof aurora.reconfigureDecor === 'function') {
        try { aurora.reconfigureDecor(state.decorRound); } catch (err) { /* decoration keeps its previous layout */ }
      }
    }
    applyTree(s);
    applyWrappers(s);
    applyInstanced(s);
    applyDust(s);
  }

  function dispose() {
    if (state.disposed) return;
    state.disposed = true;
    state.held = false;
    if (uniforms && uniforms.uDecon) uniforms.uDecon.value = 0;
    /* Restore every wrapper's child to the original parent before disposal. */
    for (let i = wrappers.length - 1; i >= 0; i -= 1) {
      const w = wrappers[i];
      w.wrapper.position.set(0, 0, 0);
      w.wrapper.quaternion.identity();
      if (w.child.parent === w.wrapper) w.wrapper.remove(w.child);
      if (w.wrapper.parent) w.wrapper.parent.remove(w.wrapper);
      if (w.parent && !w.child.parent) {
        try { w.parent.add(w.child); } catch (err) { /* aurora disposal will clean up */ }
      }
    }
    wrappers.length = 0;
    if (dust && dust.parent) dust.parent.remove(dust);
    if (dustGeo) dustGeo.dispose();
    if (dustMat) dustMat.dispose();
    if (dustTex) dustTex.dispose();
    dust = null; dustGeo = null; dustMat = null; dustTex = null;
    instanced.length = 0;
  }

  function getDebug() {
    return {
      type: 'longpress-deconstruction', value: +state.value.toFixed(4),
      velocity: +state.velocity.toFixed(4), target: state.target, held: state.held,
      cooldown: +state.cooldown.toFixed(3), active: state.active,
      triggers: state.triggers, releases: state.releases,
      wrappers: state.wrappers, instancedMeshes: state.instanced, instanceCount: state.instanceCount,
      dustCount, dustTrail, dustPoints, shaderPatched, reduced, mobile,
      reconfigured: state.reconfigured, reconfigures: state.reconfigures, decorRound: state.decorRound
    };
  }

  return { trigger, release, update, dispose, getDebug, state };
}
