// The tide surface. One shader-driven plane whose height is the game's clock:
// the sea climbs for ninety seconds, hangs at the flood line, then falls away
// to uncover the pearl reef.
(function () {
  'use strict';
  const TB = (window.TB = window.TB || {});

  const VERT = `
    uniform float uTime;
    varying vec3 vWorld;
    varying float vWave;
    varying vec3 vNormalW;
    void main() {
      vec3 p = position;
      float w =
        sin(p.x * 0.32 + uTime * 1.10) * 0.12 +
        sin(p.y * 0.21 - uTime * 0.83) * 0.10 +
        sin((p.x + p.y) * 0.11 + uTime * 0.47) * 0.07;
      p.z += w;
      vec4 world = modelMatrix * vec4(p, 1.0);
      vWorld = world.xyz;
      vWave = w;
      vNormalW = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0));
      gl_Position = projectionMatrix * viewMatrix * world;
    }
  `;

  const FRAG = `
    uniform vec3 uDeep;
    uniform vec3 uShallow;
    uniform vec3 uFoam;
    uniform vec3 uSun;
    uniform float uTime;
    uniform float uOpacity;
    varying vec3 vWorld;
    varying float vWave;
    varying vec3 vNormalW;
    void main() {
      vec3 viewDir = normalize(cameraPosition - vWorld);
      vec3 n = normalize(vNormalW);
      float f = 1.0 - clamp(dot(n, viewDir), 0.0, 1.0);
      float fres = f * f * f;
      float crest = smoothstep(0.09, 0.27, vWave);
      float bands = 0.5 + 0.5 * sin((vWorld.x * 0.42 + vWorld.z * 0.31) * 1.6 - uTime * 1.15 + vWave * 9.0);
      vec3 col = mix(uDeep, uShallow, 0.3 + crest * 0.55);
      col = mix(col, uFoam, crest * 0.18 + fres * 0.10);
      vec3 sun = normalize(uSun);
      float sp = max(dot(reflect(-sun, n), viewDir), 0.0);
      float sp2 = sp * sp;
      float sp8 = sp2 * sp2 * sp2 * sp2;
      float spec = sp8 * sp8 * sp8 * sp8 * sp8 * 0.5;
      col += uFoam * spec * 0.85;
      col += vec3(0.03, 0.07, 0.06) * bands;
      gl_FragColor = vec4(col, uOpacity + crest * 0.07 + fres * 0.05);
    }
  `;

  class Tide {
    constructor(scene, sunDir) {
      this.low = 2.2;
      this.high = 13.4;
      this.level = this.low;
      const geo = new THREE.PlaneGeometry(520, 520, 64, 64);
      this.uniforms = {
        uTime: { value: 0 },
        uDeep: { value: new THREE.Color(0x07394f) },
        uShallow: { value: new THREE.Color(0x1fa9a4) },
        uFoam: { value: new THREE.Color(0xdffbf3) },
        uSun: { value: sunDir.clone() },
        uOpacity: { value: 0.6 },
      };
      const mat = new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: VERT,
        fragmentShader: FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.mesh = new THREE.Mesh(geo, mat);
      this.mesh.rotation.x = -Math.PI / 2;
      this.mesh.position.y = this.level;
      this.mesh.renderOrder = 4;
      this.mesh.frustumCulled = false;
      this.mesh.name = 'tide';
      scene.add(this.mesh);
    }

    setLevel(y) {
      this.level = y;
      this.mesh.position.y = y;
    }

    update(dt, time) {
      this.uniforms.uTime.value = time;
    }
  }

  TB.Tide = Tide;
})();
