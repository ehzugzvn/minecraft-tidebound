// Look and light: a warm dusk sky over a cold sea, with fog for depth.
(function () {
  'use strict';
  const TB = (window.TB = window.TB || {});

  const SKY_VERT = `
    varying vec3 vDir;
    void main() {
      vDir = normalize(position);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `;

  const SKY_FRAG = `
    uniform vec3 uSun;
    uniform vec3 uTop;
    uniform vec3 uMid;
    uniform vec3 uHorizon;
    uniform vec3 uSunColor;
    varying vec3 vDir;
    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }
    void main() {
      float y = vDir.y;
      vec3 col = mix(uHorizon, uMid, smoothstep(-0.02, 0.24, y));
      col = mix(col, uTop, smoothstep(0.16, 0.72, y));
      float sd = max(dot(vDir, normalize(uSun)), 0.0);
      float s2 = sd * sd;
      float s4 = s2 * s2;
      float s8 = s4 * s4;
      float disc = smoothstep(0.9975, 0.9995, sd);
      col += uSunColor * disc * 1.4;
      col += uSunColor * (s8 * s8 * s8 * s8) * 0.5;
      float band = smoothstep(0.34, 0.0, abs(y - 0.03));
      col = mix(col, uSunColor * 0.75, band * s4 * 0.22);
      // A few early stars high above the afterglow.
      vec2 cell = floor(vDir.xz * 240.0 + vDir.y * 47.0);
      float star = step(0.9975, hash(cell)) * smoothstep(0.28, 0.75, y);
      col += vec3(0.75, 0.86, 1.0) * star * 0.85;
      gl_FragColor = vec4(col, 1.0);
    }
  `;

  class Stage {
    constructor(canvas) {
      this.canvas = canvas;
      this.renderer = new THREE.WebGLRenderer({
        canvas: canvas,
        antialias: false,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true,
      });
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(window.innerWidth, window.innerHeight, false);
      // Keep linear output: the authored dusk palette stays saturated instead
      // of being lifted into pastel by an extra sRGB pass.
      this.renderer.outputEncoding = THREE.LinearEncoding;

      this.scene = new THREE.Scene();
      this.fogSea = new THREE.Color(0x1d3c53);
      this.fogUnder = new THREE.Color(0x0a3a47);
      this.scene.fog = new THREE.FogExp2(this.fogSea.getHex(), 0.0055);

      this.camera = new THREE.PerspectiveCamera(62, 1, 0.08, 900);
      this.camera.position.set(0, 12, 20);

      this.sunDir = new THREE.Vector3(0.32, 0.2, -0.93).normalize();

      const skyGeo = new THREE.SphereGeometry(420, 24, 14);
      this.skyUniforms = {
        uSun: { value: this.sunDir.clone() },
        uTop: { value: new THREE.Color(0x061529) },
        uMid: { value: new THREE.Color(0x2b4f76) },
        uHorizon: { value: new THREE.Color(0xffae74) },
        uSunColor: { value: new THREE.Color(0xffdda6) },
      };
      const skyMat = new THREE.ShaderMaterial({
        uniforms: this.skyUniforms,
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      });
      this.sky = new THREE.Mesh(skyGeo, skyMat);
      this.sky.frustumCulled = false;
      this.sky.renderOrder = -10;
      this.scene.add(this.sky);

      this.hemi = new THREE.HemisphereLight(0x8ec8e0, 0x1b2a35, 0.7);
      this.scene.add(this.hemi);

      this.sun = new THREE.DirectionalLight(0xffd0a0, 1.12);
      this.sun.position.copy(this.sunDir).multiplyScalar(120);
      this.scene.add(this.sun);

      this.rim = new THREE.DirectionalLight(0x3fb9c9, 0.24);
      this.rim.position.set(40, 20, -60);
      this.scene.add(this.rim);

      this.underwater = false;
      this.resize();
      window.addEventListener('resize', () => this.resize());
    }

    resize() {
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }

    setUnderwater(on) {
      if (on === this.underwater) return;
      this.underwater = on;
      this.scene.fog.color.copy(on ? this.fogUnder : this.fogSea);
      this.scene.fog.density = on ? 0.05 : 0.0055;
      this.sky.visible = !on;
      this.renderer.setClearColor(on ? 0x0b3c49 : 0x0b1a2c, 1);
    }

    render() {
      this.renderer.render(this.scene, this.camera);
    }
  }

  TB.Stage = Stage;
})();
