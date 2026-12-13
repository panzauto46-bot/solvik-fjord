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

export function sampleWaveSlope(x, z, time, chop = 0.7) {
  let dhx = 0;
  let dhz = 0;
  for (let i = 0; i < WAVE_PARAMS.length; i++) {
    const w = WAVE_PARAMS[i];
    const phase = (x * w.dx + z * w.dz) * w.freq + time * w.speed;
    const c = Math.cos(phase) * w.amp * chop * w.freq;
    dhx += w.dx * c;
    dhz += w.dz * c;
  }
  return { dhx, dhz };
}

export function createWaterSystem(scene, pbrAssets) {
  const geometry = new THREE.PlaneGeometry(340, 340, 170, 170);
  geometry.rotateX(-Math.PI / 2);

  const ripples = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, -999, 0));
  const obstacles = Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 1, 0));

  const fallbackEnv = new THREE.DataTexture(new Uint8Array([36, 58, 76, 255]), 1, 1, THREE.RGBAFormat);
  fallbackEnv.colorSpace = THREE.SRGBColorSpace;
  fallbackEnv.needsUpdate = true;

  const uniforms = {
    uTime: { value: 0 },
    uChop: { value: 0.7 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.25, -0.88).normalize() },
    uSunColor: { value: new THREE.Color(0xffb56b) },
    uSkyZenith: { value: new THREE.Color(0x1f2f54) },
    uSkyHorizon: { value: new THREE.Color(0xeb8d5a) },
    uAuroraStrength: { value: 0.0 },
    uShallowColor: { value: new THREE.Color(0x145e62) },
    uDeepColor: { value: new THREE.Color(0x051624) },
    uFogColor: { value: new THREE.Color(0x8b6f7a) },
    uFogDensity: { value: 0.0085 },
    uRipples: { value: ripples },
    uObstacles: { value: obstacles },
    uCastTarget: { value: new THREE.Vector3(0, 0, -16) },
    uShowAimReticle: { value: 1.0 },
    uNormalMap: { value: pbrAssets.waterNormalMap },
    uEnvMap: { value: fallbackEnv },
    uHasEnvMap: { value: 0.0 },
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
        pos.x += dirs[i].x * c * a * 0.42;
        pos.z += dirs[i].y * c * a * 0.42;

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
          float band = exp(-pow(dist - radius, 2.0) * 1.65) * exp(-age * 0.85) * rip.w;
          float wave = sin((dist - radius) * 6.4) * band * 0.13;
          pos.y += wave;
          float dw = cos((dist - radius) * 6.4) * 6.4 * band * 0.13;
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
      vNormalW = normalize(cross(bino, tang) + vec3(0.0, 1e-5, 0.0));
      vCrest = displaced.y;

      gl_Position = projectionMatrix * viewMatrix * vec4(displaced, 1.0);
    }
  `;

  const fragmentShader = /* glsl */ `
    uniform float uTime;
    uniform float uChop;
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
    uniform vec4 uObstacles[6];
    uniform vec3 uCastTarget;
    uniform float uShowAimReticle;
    uniform sampler2D uNormalMap;
    uniform sampler2D uEnvMap;
    uniform float uHasEnvMap;

    varying vec3 vWorldPos;
    varying vec3 vNormalW;
    varying float vCrest;

    float hash21(vec2 p) {
      p = fract(p * vec2(127.1, 311.7));
      p += dot(p, p + 41.23);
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

    vec2 equirectUv(vec3 dir) {
      // Match scene.backgroundRotation.y = +PI/2 so u = 0.5 faces -Z
      vec3 r = vec3(-dir.z, dir.y, dir.x);
      float u = atan(r.z, r.x) * 0.15915494 + 0.5;
      float v = asin(clamp(r.y, -0.999, 0.999)) * 0.31830989 + 0.5;
      return vec2(u, v);
    }

    mat2 rot2(float a) {
      float c = cos(a);
      float s = sin(a);
      return mat2(c, -s, s, c);
    }

    void main() {
      vec3 viewVec = cameraPosition - vWorldPos;
      float viewDist = length(viewVec);
      vec3 V = viewVec / max(viewDist, 0.001);

      // Multi-angle scrolling normal map layers for zero-grid liquid wavelets
      float distAtten = 1.0 / (1.0 + viewDist * 0.025);
      vec2 uvA = vWorldPos.xz * 0.075 + vec2(uTime * 0.028, -uTime * 0.019);
      vec2 uvB = (rot2(0.65) * vWorldPos.xz) * 0.19 + vec2(-uTime * 0.038, uTime * 0.031);
      vec2 uvC = (rot2(-0.92) * vWorldPos.xz) * 0.44 + vec2(uTime * 0.052, uTime * 0.041);

      vec3 nA = texture2D(uNormalMap, uvA).xyz * 2.0 - 1.0;
      vec3 nB = texture2D(uNormalMap, uvB).xyz * 2.0 - 1.0;
      vec3 nC = texture2D(uNormalMap, uvC).xyz * 2.0 - 1.0;

      float chopScale = (0.48 + uChop * 0.42) * distAtten;
      vec2 rippleTilt = (nA.xy * 0.5 + nB.xy * 0.36 + nC.xy * 0.22) * chopScale;
      vec3 N = normalize(vNormalW + vec3(-rippleTilt.x, 0.0, -rippleTilt.y) + vec3(0.0, 1e-5, 0.0));

      // Beer-Lambert fjord water depth scattering
      float distFromPier = max(0.0, 5.5 - vWorldPos.z);
      float depthFactor = clamp(distFromPier / 34.0, 0.0, 1.0);
      vec3 waterBody = mix(uShallowColor, uDeepColor, pow(max(0.0001, depthFactor), 0.72));

      // Backlit wave crest subsurface scattering
      float backLight = pow(max(0.0001, dot(V, -uSunDir) * 0.5 + 0.5), 2.6);
      float crestSSS = smoothstep(-0.04, 0.22, vCrest) * backLight;
      waterBody += vec3(0.05, 0.32, 0.31) * crestSSS * (0.5 + (1.0 - depthFactor) * 0.5);

      // Subtle animated shallow caustics near pier
      float caustic = pow(max(0.0001, noise2(vWorldPos.xz * 0.72 + vec2(uTime * 0.38, uTime * 0.24))), 3.4);
      waterBody += vec3(0.06, 0.2, 0.19) * caustic * (1.0 - depthFactor) * 0.65;

      // Photographic equirectangular reflection bent across liquid wavelets
      vec3 R = reflect(-V, N);
      R.y = max(0.015, abs(R.y));
      R = normalize(R + vec3(1e-5));
      vec3 envRefl;
      if (uHasEnvMap > 0.5) {
        envRefl = texture2D(uEnvMap, equirectUv(R)).rgb;
      } else {
        float skyMix = clamp(R.y * 1.45, 0.0, 1.0);
        envRefl = mix(uSkyHorizon, uSkyZenith, pow(max(0.0001, skyMix), 0.62));
      }

      // Schlick Fresnel (F0 = 0.02 for water)
      float F0 = 0.02;
      float cosTheta = max(dot(N, V), 0.0);
      float fresnel = F0 + (1.0 - F0) * pow(max(0.0001, 1.0 - cosTheta), 5.0);

      // Crisp HDR specular sun/moon glints (exceeds 1.08 bloom threshold for selective sparkle)
      vec3 H = normalize(uSunDir + V + vec3(1e-5));
      float ndh = max(dot(N, H), 0.0);
      float specSparkle = pow(max(0.0001, ndh), 640.0) * 5.2;
      float specTight = pow(max(0.0001, ndh), 140.0) * 0.95;
      float specBroad = pow(max(0.0001, ndh), 24.0) * 0.14;
      vec3 sunGlint = uSunColor * (specSparkle + specTight + specBroad);

      vec3 color = mix(waterBody, envRefl * 1.05, clamp(fresnel * 0.94 + 0.04, 0.0, 0.96)) + sunGlint;

      // Organic shoreline, rock-collar, and crest foam
      float foamNoise = noise2(vWorldPos.xz * 2.1 + vec2(uTime * 0.22, -uTime * 0.14));
      float foamDetail = smoothstep(0.36, 0.78, foamNoise * 0.62 + noise2(vWorldPos.xz * 5.2) * 0.38);

      float shoreMask = 1.0 - smoothstep(0.0, 4.2, abs(vWorldPos.z - 5.2));
      float obstacleFoam = 0.0;
      for (int k = 0; k < 6; k++) {
        vec4 obs = uObstacles[k];
        if (obs.w > 0.5) {
          float od = length(vWorldPos.xz - obs.xy) - obs.z;
          float band = 1.0 - smoothstep(-0.25, 2.1, od);
          obstacleFoam = max(obstacleFoam, band * 0.88);
        }
      }

      float crestFoam = smoothstep(0.15, 0.28, vCrest) * 0.22;
      float totalFoam = clamp((shoreMask * 0.45 + obstacleFoam + crestFoam) * foamDetail, 0.0, 0.85);

      // Crisp 3-ring expanding ripples around bobber & breaching fish
      float rippleGlow = 0.0;
      for (int r = 0; r < 8; r++) {
        vec4 rip = uRipples[r];
        float age = uTime - rip.z;
        if (age > 0.0 && age < 4.5 && rip.w > 0.0) {
          float d = length(vWorldPos.xz - rip.xy);
          float rad = age * 4.4;
          float ring1 = exp(-pow(d - rad, 2.0) * 28.0) * exp(-age * 0.85) * rip.w;
          float ring2 = exp(-pow(d - rad * 0.66, 2.0) * 36.0) * exp(-age * 0.95) * rip.w * 0.8;
          float ring3 = exp(-pow(d - rad * 0.36, 2.0) * 44.0) * exp(-age * 1.1) * rip.w * 0.62;
          rippleGlow += ring1 + ring2 + ring3;
        }
      }
      totalFoam = clamp(totalFoam + rippleGlow * 0.88, 0.0, 0.94);
      vec3 foamTint = mix(vec3(0.86, 0.92, 0.96), envRefl * 0.7 + 0.35, 0.35);
      color = mix(color, foamTint, totalFoam);

      // Subtle aim reticle ring when ready to cast
      if (uShowAimReticle > 0.5) {
        float aimD = length(vWorldPos.xz - uCastTarget.xz);
        float aimRing = exp(-pow(aimD - 0.65, 2.0) * 75.0);
        float aimDot = exp(-aimD * aimD * 22.0) * 0.45;
        color += vec3(0.45, 0.88, 0.95) * (aimRing * 0.65 + aimDot);
      }

      // Smooth horizon fade blending far water edge seamlessly into panorama shoreline
      float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * viewDist * viewDist);
      float horizonFade = smoothstep(55.0, 145.0, viewDist);
      float blendAmt = clamp(max(fogFactor, horizonFade), 0.0, 1.0);
      vec3 horizonDir = normalize(vec3(vWorldPos.x, 0.002, vWorldPos.z - 25.0));
      vec3 horizonCol = uHasEnvMap > 0.5
        ? texture2D(uEnvMap, equirectUv(horizonDir)).rgb
        : uFogColor;
      vec3 farBlend = mix(uFogColor, horizonCol, 0.78);
      color = mix(color, farBlend, blendAmt);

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
    setObstacles(list) {
      for (let i = 0; i < obstacles.length; i++) {
        const item = list[i];
        if (item) {
          obstacles[i].set(item.x, item.z, item.r, 1.0);
        } else {
          obstacles[i].set(0, 0, 1, 0.0);
        }
      }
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

      const skyTex = pbrAssets.skies[mood.id];
      if (skyTex) {
        uniforms.uEnvMap.value = skyTex;
        uniforms.uHasEnvMap.value = 1.0;
      }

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
