import * as THREE from 'three';

const WAVE_PARAMS = [
  { dx: 0.85, dz: 0.52, amp: 0.14, freq: 0.28, speed: 1.15 },
  { dx: -0.45, dz: 0.89, amp: 0.09, freq: 0.46, speed: 1.48 },
  { dx: 0.25, dz: -0.96, amp: 0.055, freq: 0.85, speed: 1.95 },
  { dx: -0.92, dz: -0.39, amp: 0.032, freq: 1.45, speed: 2.4 },
];

export function sampleWaveHeight(x, z, time, chop = 0.7) {
  let y = 0;
  for (let i = 0; i < WAVE_PARAMS.length; i++) {
    const w = WAVE_PARAMS[i];
    const phase = (x * w.dx + z * w.dz) * w.freq + time * w.speed;
    y += Math.sin(phase) * w.amp * chop;
  }
  return y;
}

export function createWaterSystem(scene) {
  const geometry = new THREE.PlaneGeometry(220, 220, 150, 150);
  geometry.rotateX(-Math.PI / 2);

  const ripples = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, -999, 0));

  const uniforms = {
    uTime: { value: 0 },
    uChop: { value: 0.7 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.25, -0.88).normalize() },
    uSunColor: { value: new THREE.Color(0xffb56b) },
    uSkyZenith: { value: new THREE.Color(0x1f2f54) },
    uSkyHorizon: { value: new THREE.Color(0xeb8d5a) },
    uAuroraStrength: { value: 0.0 },
    uShallowColor: { value: new THREE.Color(0x1b6d6c) },
    uDeepColor: { value: new THREE.Color(0x071d31) },
    uFogColor: { value: new THREE.Color(0x8b6f7a) },
    uFogDensity: { value: 0.0095 },
    uRipples: { value: ripples },
    uObstaclePos: { value: new THREE.Vector3(-8.5, 0, -14.0) },
    uCastTarget: { value: new THREE.Vector3(0, 0, -16) },
    uShowAimReticle: { value: 1.0 },
  };

  const vertexShader = /* glsl */ `
    uniform float uTime;
    uniform float uChop;
    uniform vec4 uRipples[8];

    varying vec3 vWorldPos;
    varying vec3 vNormalW;
    varying float vCrest;

    vec3 gerstnerOffset(vec2 xz, float t, float chop, out vec3 tangent, out vec3 binormal) {
      vec3 pos = vec3(xz.x, 0.0, xz.y);
      tangent = vec3(1.0, 0.0, 0.0);
      binormal = vec3(0.0, 0.0, 1.0);

      vec2 dirs[4];
      dirs[0] = vec2(0.85, 0.52);
      dirs[1] = vec2(-0.45, 0.89);
      dirs[2] = vec2(0.25, -0.96);
      dirs[3] = vec2(-0.92, -0.39);

      float amps[4];
      amps[0] = 0.14 * chop;
      amps[1] = 0.09 * chop;
      amps[2] = 0.055 * chop;
      amps[3] = 0.032 * chop;

      float freqs[4];
      freqs[0] = 0.28;
      freqs[1] = 0.46;
      freqs[2] = 0.85;
      freqs[3] = 1.45;

      float speeds[4];
      speeds[0] = 1.15;
      speeds[1] = 1.48;
      speeds[2] = 1.95;
      speeds[3] = 2.40;

      for (int i = 0; i < 4; i++) {
        float phase = dot(xz, dirs[i]) * freqs[i] + t * speeds[i];
        float s = sin(phase);
        float c = cos(phase);
        float a = amps[i];
        float f = freqs[i];

        pos.y += s * a;
        pos.x += dirs[i].x * c * a * 0.45;
        pos.z += dirs[i].y * c * a * 0.45;

        float dHdX = dirs[i].x * f * a * c;
        float dHdZ = dirs[i].y * f * a * c;
        tangent.y += dHdX;
        binormal.y += dHdZ;
      }

      for (int r = 0; r < 8; r++) {
        vec4 rip = uRipples[r];
        float age = t - rip.z;
        if (age > 0.0 && age < 4.5 && rip.w > 0.0) {
          vec2 d = xz - rip.xy;
          float dist = length(d) + 0.001;
          float radius = age * 4.4;
          float band = exp(-pow(dist - radius, 2.0) * 1.45) * exp(-age * 0.85) * rip.w;
          float wave = sin((dist - radius) * 5.8) * band * 0.14;
          pos.y += wave;
          float dw = cos((dist - radius) * 5.8) * 5.8 * band * 0.14;
          tangent.y += (d.x / dist) * dw;
          binormal.y += (d.y / dist) * dw;
        }
      }

      return pos;
    }

    void main() {
      vec4 worldBase = modelMatrix * vec4(position, 1.0);
      vec3 tang;
      vec3 bino;
      vec3 displaced = gerstnerOffset(worldBase.xz, uTime, uChop, tang, bino);

      vWorldPos = displaced;
      vNormalW = normalize(cross(bino, tang));
      vCrest = displaced.y;

      gl_Position = projectionMatrix * viewMatrix * vec4(displaced, 1.0);
    }
  `;

  const fragmentShader = /* glsl */ `
    uniform float uTime;
    uniform vec3 uSunDir;
    uniform vec3 uSunColor;
    uniform vec3 uSkyZenith;
    uniform vec3 uSkyHorizon;
    uniform float uAuroraStrength;
    uniform vec3 uShallowColor;
    uniform vec3 uDeepColor;
    uniform vec3 uFogColor;
    uniform float uFogDensity;
    uniform vec4 uRipples[8];
    uniform vec3 uObstaclePos;
    uniform vec3 uCastTarget;
    uniform float uShowAimReticle;

    varying vec3 vWorldPos;
    varying vec3 vNormalW;
    varying float vCrest;

    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    float noise2(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      float a = hash21(i);
      float b = hash21(i + vec2(1.0, 0.0));
      float c = hash21(i + vec2(0.0, 1.0));
      float d = hash21(i + vec2(1.0, 1.0));
      return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
    }

    void main() {
      vec3 viewVec = cameraPosition - vWorldPos;
      float viewDist = length(viewVec);
      vec3 V = viewVec / max(viewDist, 0.001);

      // Micro-ripple normal perturbation for realistic water glitter
      vec2 uv1 = vWorldPos.xz * 0.42 + vec2(uTime * 0.16, -uTime * 0.11);
      vec2 uv2 = vWorldPos.xz * 0.95 + vec2(-uTime * 0.21, uTime * 0.18);
      float n1 = noise2(uv1);
      float n2 = noise2(uv2);
      vec3 microPerturb = vec3((n1 - 0.5) * 0.15, 0.0, (n2 - 0.5) * 0.15);
      vec3 N = normalize(vNormalW + microPerturb);

      // Beer-Lambert depth absorption from shallow pier zone toward deep fjord
      float distFromPier = max(0.0, 5.5 - vWorldPos.z);
      float depthFactor = clamp(distFromPier / 34.0, 0.0, 1.0);
      vec3 waterBody = mix(uShallowColor, uDeepColor, pow(depthFactor, 0.72));

      // Subtle animated underwater caustics in shallow water
      float caustic = pow(noise2(vWorldPos.xz * 0.55 + vec2(uTime * 0.35, uTime * 0.22)), 3.0);
      waterBody += vec3(0.08, 0.22, 0.21) * caustic * (1.0 - depthFactor) * 0.85;

      // Schlick Fresnel sky reflection
      vec3 R = reflect(-V, N);
      float skyMix = clamp(R.y * 1.45, 0.0, 1.0);
      vec3 skyRefl = mix(uSkyHorizon, uSkyZenith, pow(skyMix, 0.65));

      if (uAuroraStrength > 0.01) {
        float aurBand = sin(R.x * 5.2 + uTime * 0.35) * cos(R.z * 3.1 - uTime * 0.22);
        vec3 aurCol = mix(vec3(0.12, 0.88, 0.62), vec3(0.25, 0.62, 0.98), 0.5 + 0.5 * sin(R.x * 3.0));
        skyRefl += aurCol * smoothstep(0.15, 0.95, aurBand) * uAuroraStrength * 0.55 * (1.0 - skyMix * 0.4);
      }

      float F0 = 0.025;
      float cosTheta = max(dot(N, V), 0.0);
      float fresnel = F0 + (1.0 - F0) * pow(1.0 - cosTheta, 5.0);

      // Sun/moon specular path
      vec3 H = normalize(uSunDir + V);
      float specTight = pow(max(dot(N, H), 0.0), 220.0) * 2.4;
      float specBroad = pow(max(dot(N, H), 0.0), 28.0) * 0.32;
      vec3 sunGlint = uSunColor * (specTight + specBroad);

      vec3 color = mix(waterBody, skyRefl, clamp(fresnel * 0.92 + 0.06, 0.0, 0.96)) + sunGlint;

      // Crisp shoreline, pier-piling, and ripple-ring foam highlights
      float shoreMask = 1.0 - smoothstep(0.0, 5.2, abs(vWorldPos.z - 5.2));
      float rockDist = length(vWorldPos.xz - uObstaclePos.xz);
      float rockFoam = (1.0 - smoothstep(2.2, 5.0, rockDist)) * 0.55;
      float crestFoam = smoothstep(0.13, 0.26, vCrest) * 0.24;
      float foamNoise = smoothstep(0.42, 0.78, noise2(vWorldPos.xz * 1.4 + uTime * 0.25));
      float totalFoam = clamp((shoreMask * 0.55 + rockFoam + crestFoam) * foamNoise, 0.0, 0.85);

      // Bright expanding concentric rings on ripples
      float rippleGlow = 0.0;
      for (int r = 0; r < 8; r++) {
        vec4 rip = uRipples[r];
        float age = uTime - rip.z;
        if (age > 0.0 && age < 4.5 && rip.w > 0.0) {
          float d = length(vWorldPos.xz - rip.xy);
          float rad = age * 4.4;
          float ring = exp(-pow(d - rad, 2.0) * 16.0) * exp(-age * 0.85) * rip.w;
          float ring2 = exp(-pow(d - rad * 0.64, 2.0) * 22.0) * exp(-age * 0.95) * rip.w * 0.8;
          float ring3 = exp(-pow(d - rad * 0.34, 2.0) * 28.0) * exp(-age * 1.1) * rip.w * 0.65;
          rippleGlow += ring + ring2 + ring3;
        }
      }
      totalFoam = clamp(totalFoam + rippleGlow * 0.95, 0.0, 0.98);
      color = mix(color, vec3(0.9, 0.96, 0.99) + uSunColor * 0.16, totalFoam);

      // Subtle aim reticle ring when ready to cast
      if (uShowAimReticle > 0.5) {
        float aimD = length(vWorldPos.xz - uCastTarget.xz);
        float aimRing = exp(-pow(aimD - 0.65, 2.0) * 65.0);
        float aimDot = exp(-aimD * aimD * 18.0) * 0.5;
        color += vec3(0.45, 0.88, 0.95) * (aimRing * 0.65 + aimDot);
      }

      // Exponential squared atmospheric fog matching scene FogExp2
      float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * viewDist * viewDist);
      color = mix(color, uFogColor, clamp(fogFactor, 0.0, 1.0));

      gl_FragColor = vec4(color, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `;

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  scene.add(mesh);

  let rippleCursor = 0;

  return {
    mesh,
    uniforms,
    addRipple(x, z, time, strength = 1.0) {
      ripples[rippleCursor].set(x, z, time, strength);
      rippleCursor = (rippleCursor + 1) % ripples.length;
    },
    update(time, mood, spot, aimTarget, showReticle) {
      uniforms.uTime.value = time;
      uniforms.uChop.value = spot.chop;
      uniforms.uShallowColor.value.setHex(spot.waterTintShallow);
      uniforms.uDeepColor.value.setHex(spot.waterTintDeep);
      uniforms.uSkyZenith.value.setHex(mood.skyZenith);
      uniforms.uSkyHorizon.value.setHex(mood.skyHorizon);
      uniforms.uSunColor.value.setHex(mood.sunColor);
      uniforms.uAuroraStrength.value = mood.auroraStrength;
      uniforms.uFogColor.value.setHex(mood.fogColor);
      uniforms.uFogDensity.value = mood.fogDensity;

      const elev = mood.sunElevation;
      const azim = mood.sunAzimuth;
      uniforms.uSunDir.value
        .set(Math.sin(azim) * Math.cos(elev), Math.sin(elev), -Math.cos(azim) * Math.cos(elev))
        .normalize();

      uniforms.uCastTarget.value.set(aimTarget.x, 0, aimTarget.z);
      uniforms.uShowAimReticle.value = showReticle ? 1.0 : 0.0;
    },
  };
}
