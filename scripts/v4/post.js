/* ==========================================================================
   V4 · POST PIPELINE
   scene RT (HDR + depth) → bright → separable bloom (2 mips) → composite
   composite does DOF (depth), chromatic aberration, ACES, vignette, grain.
   ========================================================================== */

import { fsVert, brightFrag, blurFrag, compositeFrag } from './shaders.js';

export class PostPipeline {
  constructor(THREE, renderer, options = {}) {
    this.THREE = THREE;
    this.renderer = renderer;
    this.width = 1;
    this.height = 1;
    this.dof = options.dof !== false;
    this.bloomOn = options.bloomOn !== false;
    this.bloomMips = options.bloomMips != null ? options.bloomMips : 2;
    this.bloomStrength = options.bloomStrength != null ? options.bloomStrength : 0.5;
    this.threshold = options.threshold != null ? options.threshold : 0.85;
    this.intro = 1;

    /* RGBA16F is not renderable on every WebGL2 device. Fall back to LDR
       targets instead of producing a silently black framebuffer. */
    let hdr = false;
    try {
      const gl = renderer.getContext();
      hdr = !!(gl && (gl.getExtension('EXT_color_buffer_float') ||
        gl.getExtension('EXT_color_buffer_half_float')));
    } catch (e) { hdr = false; }
    this.hdrType = hdr ? THREE.HalfFloatType : THREE.UnsignedByteType;

    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);

    this.brightMat = new THREE.ShaderMaterial({
      vertexShader: fsVert,
      fragmentShader: brightFrag,
      uniforms: { tDiffuse: { value: null }, uThreshold: { value: 0.85 } },
      depthTest: false, depthWrite: false
    });

    this.blurMat = new THREE.ShaderMaterial({
      vertexShader: fsVert,
      fragmentShader: blurFrag,
      uniforms: { tDiffuse: { value: null }, uDir: { value: new THREE.Vector2() } },
      depthTest: false, depthWrite: false
    });

    this.compositeMat = new THREE.ShaderMaterial({
      vertexShader: fsVert,
      fragmentShader: compositeFrag,
      uniforms: {
        tScene: { value: null },
        tBloom1: { value: null },
        tBloom2: { value: null },
        tDepth: { value: null },
        uRes: { value: new THREE.Vector2(1, 1) },
        uTime: { value: 0 },
        uNear: { value: .1 },
        uFar: { value: 100 },
        uFocus: { value: 7.4 },
        uBloom: { value: this.bloomStrength },
        uBloomMips: { value: this.bloomMips >= 2 ? 1 : 0 },
        uDof: { value: this.dof ? 1 : 0 },
        uChroma: { value: .32 },
        uGrain: { value: .024 },
        uVignette: { value: .9 },
        uExposure: { value: 1.08 },
        uBlack: { value: .014 },
        uIntro: { value: 1 }
      },
      depthTest: false, depthWrite: false
    });

    this.rtScene = null;
    this.rtBright = null;
    this.rtA = null;
    this.rtB = null;
    this.rtC = null;
    this.rtD = null;
    this._createTargets(1, 1);
  }

  _hdr(w, h) {
    const THREE = this.THREE;
    return new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), {
      type: this.hdrType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false
    });
  }

  _createTargets(w, h) {
    const THREE = this.THREE;
    this.disposeTargets();

    const sceneTarget = new THREE.WebGLRenderTarget(w, h, {
      type: this.hdrType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false
    });
    const depth = new THREE.DepthTexture(w, h);
    depth.format = THREE.DepthFormat;
    depth.type = THREE.UnsignedIntType;
    depth.minFilter = THREE.NearestFilter;
    depth.magFilter = THREE.NearestFilter;
    sceneTarget.depthTexture = depth;

    this.rtScene = sceneTarget;
    this.rtBright = this._hdr(Math.max(1, Math.floor(w / 2)), Math.max(1, Math.floor(h / 2)));
    this.rtA = this._hdr(Math.max(1, Math.floor(w / 2)), Math.max(1, Math.floor(h / 2)));
    this.rtB = this._hdr(Math.max(1, Math.floor(w / 2)), Math.max(1, Math.floor(h / 2)));
    this.rtC = this._hdr(Math.max(1, Math.floor(w / 4)), Math.max(1, Math.floor(h / 4)));
    this.rtD = this._hdr(Math.max(1, Math.floor(w / 4)), Math.max(1, Math.floor(h / 4)));

    this.width = w;
    this.height = h;
    this.compositeMat.uniforms.uRes.value.set(w, h);
  }

  setSize(w, h) {
    w = Math.max(1, Math.floor(w));
    h = Math.max(1, Math.floor(h));
    /* While suspended there is no pool to resize: record the size and let
       resume() build it once, at the size the frame actually needs. */
    if (!this.rtScene) {
      this.width = w;
      this.height = h;
      this.compositeMat.uniforms.uRes.value.set(w, h);
      return;
    }
    if (w === this.width && h === this.height) return;
    this._createTargets(w, h);
  }

  /* The cover stays in the DOM after the visitor enters the site, so its
     target pool can otherwise sit on tens of MB for the whole visit. Releasing
     it keeps the materials (and their compiled shaders) so resume() restores an
     identical pipeline and re-entry does not pay a recompile. */
  suspend() {
    if (!this.rtScene) return;
    this.disposeTargets();
  }

  resume() {
    if (this.rtScene) return;
    this._createTargets(Math.max(1, this.width), Math.max(1, this.height));
  }

  setQuality(preset) {
    const u = this.compositeMat.uniforms;
    this.dof = !!preset.dof;                       // ULTRA only
    // ECO switches the bloom chain off entirely: no bright pass, no blurs.
    this.bloomOn = preset.bloomOn !== false && (preset.bloom || 0) > 0.001;
    this.bloomMips = Math.max(1, Math.min(2, preset.bloomMips || 1));
    this.threshold = preset.bloomThreshold != null ? preset.bloomThreshold : .85;
    this.brightMat.uniforms.uThreshold.value = this.threshold;
    u.uDof.value = this.dof ? 1 : 0;
    u.uBloom.value = this.bloomOn ? preset.bloom : 0;
    u.uBloomMips.value = this.bloomOn && this.bloomMips >= 2 ? 1 : 0;
    // Colour work is a per-tier property now; ECO keeps none of it (req V4.0.3).
    u.uChroma.value = preset.chroma != null ? preset.chroma : .10;
    u.uGrain.value = preset.grain != null ? preset.grain : .014;
    // Keep the toe crushed on the cheaper tiers: without floating-point bloom
    // the faint lift is what used to make deep space look grey.
    u.uBlack.value = preset.key === 'ECO' ? .018 : .014;
  }

  _pass(material, target) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.camera);
  }

  render(scene, camera, params = {}) {
    /* Suspended pool (cover hidden): rebuild it at the recorded size, so a
       single offscreen render still works without a separate resume call. */
    if (!this.rtScene) this.resume();
    const r = this.renderer;
    const time = params.time || 0;
    const intro = params.intro != null ? params.intro : 1;

    r.setRenderTarget(this.rtScene);
    r.clear();
    r.render(scene, camera);

    // Bloom chain: bright pass + separable blur. ECO skips all of it.
    const useBloom = this.bloomOn;
    const useMip2 = useBloom && this.bloomMips >= 2;
    if (useBloom) {
      this.brightMat.uniforms.tDiffuse.value = this.rtScene.texture;
      this.brightMat.uniforms.uThreshold.value =
        params.threshold != null ? params.threshold : this.threshold;
      this._pass(this.brightMat, this.rtBright);

      // mip 1: horizontal + vertical
      this.blurMat.uniforms.tDiffuse.value = this.rtBright.texture;
      this.blurMat.uniforms.uDir.value.set(1 / this.rtBright.width, 0);
      this._pass(this.blurMat, this.rtA);
      this.blurMat.uniforms.tDiffuse.value = this.rtA.texture;
      this.blurMat.uniforms.uDir.value.set(0, 1 / this.rtA.height);
      this._pass(this.blurMat, this.rtB);

      // mip 2 is optional: HIGH/BALANCED skip both downsample passes.
      if (useMip2) {
        this.blurMat.uniforms.tDiffuse.value = this.rtB.texture;
        this.blurMat.uniforms.uDir.value.set(1.6 / this.rtC.width, 0);
        this._pass(this.blurMat, this.rtC);
        this.blurMat.uniforms.tDiffuse.value = this.rtC.texture;
        this.blurMat.uniforms.uDir.value.set(0, 1.6 / this.rtC.height);
        this._pass(this.blurMat, this.rtD);
      }
    }

    const u = this.compositeMat.uniforms;
    u.tScene.value = this.rtScene.texture;
    // Never leave a dangling / uninitialised sampler bound: fall back to a
    // live target when bloom or its second mip is switched off.
    u.tBloom1.value = useBloom ? this.rtB.texture : this.rtScene.texture;
    u.tBloom2.value = useMip2 ? this.rtD.texture
      : (useBloom ? this.rtB.texture : this.rtScene.texture);
    u.uBloomMips.value = useMip2 ? 1 : 0;
    u.tDepth.value = this.rtScene.depthTexture;
    u.uTime.value = time;
    u.uNear.value = camera.near;
    u.uFar.value = camera.far;
    u.uFocus.value = params.focus != null ? params.focus : Math.abs(camera.position.z);
    u.uIntro.value = intro;

    this.quad.material = this.compositeMat;
    r.setRenderTarget(null);
    r.render(this.scene, this.camera);
  }

  disposeTargets() {
    const list = [this.rtScene, this.rtBright, this.rtA, this.rtB, this.rtC, this.rtD];
    list.forEach((rt) => {
      if (!rt) return;
      if (rt.depthTexture) rt.depthTexture.dispose();
      rt.dispose();
    });
    this.rtScene = this.rtBright = this.rtA = this.rtB = this.rtC = this.rtD = null;
  }

  dispose() {
    this.disposeTargets();
    [this.brightMat, this.blurMat, this.compositeMat].forEach((m) => m && m.dispose());
    if (this.quad) {
      if (this.quad.geometry) this.quad.geometry.dispose();
      this.quad.material = null;
    }
    this.scene.clear();
  }
}
