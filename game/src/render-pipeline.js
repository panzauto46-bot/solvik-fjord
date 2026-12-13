import * as THREE from 'three';
import { EffectComposer, OutputPass, RenderPass, ShaderPass, UnrealBloomPass } from 'three-addons';

const VignetteShader = {
  uniforms: {
    tDiffuse: { value: null },
    uStrength: { value: 0.2 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uStrength;
    varying vec2 vUv;
    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec2 d = vUv - 0.5;
      float vig = 1.0 - dot(d, d) * uStrength * 1.45;
      gl_FragColor = vec4(tex.rgb * clamp(vig, 0.55, 1.0), tex.a);
    }
  `,
};

export function createRenderPipeline(renderer, scene, camera) {
  let composer = null;
  let bloomPass = null;
  let vignettePass = null;

  try {
    const dpr = renderer.getPixelRatio();
    const w = Math.max(1, Math.floor(window.innerWidth * dpr));
    const h = Math.max(1, Math.floor(window.innerHeight * dpr));
    const samples = renderer.capabilities.isWebGL2 ? 4 : 0;

    const rt = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      samples,
    });

    composer = new EffectComposer(renderer, rt);
    composer.setPixelRatio(dpr);
    composer.setSize(window.innerWidth, window.innerHeight);

    const renderPass = new RenderPass(scene, camera);
    bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.22,
      0.24,
      1.22
    );
    const outputPass = new OutputPass();
    vignettePass = new ShaderPass(VignetteShader);

    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composer.addPass(outputPass);
    composer.addPass(vignettePass);
  } catch (err) {
    console.warn('EffectComposer init failed, falling back to direct render:', err);
    composer = null;
  }

  return {
    render() {
      if (composer) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }
    },
    resize(width, height, dpr) {
      if (!composer) return;
      composer.setPixelRatio(dpr);
      composer.setSize(width, height);
      if (bloomPass) {
        bloomPass.resolution.set(width, height);
      }
    },
  };
}
