// A small additive particle pool: block chips, dissolving silt and the burst
// when a pearl is claimed.
(function () {
  'use strict';
  const TB = (window.TB = window.TB || {});

  const MAX = 420;

  class Particles {
    constructor(scene) {
      this.items = [];
      this.pos = new Float32Array(MAX * 3);
      this.col = new Float32Array(MAX * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
      geo.setDrawRange(0, 0);
      const mat = new THREE.PointsMaterial({
        size: 0.26,
        map: TB.softDiscTexture(),
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
      });
      this.points = new THREE.Points(geo, mat);
      this.points.frustumCulled = false;
      this.points.renderOrder = 6;
      scene.add(this.points);
      this.geometry = geo;
    }

    spawn(x, y, z, colorHex, count, spread, speed, ttl, gravity) {
      const c = new THREE.Color(colorHex);
      for (let i = 0; i < count && this.items.length < MAX; i++) {
        const a = Math.random() * Math.PI * 2;
        const b = (Math.random() - 0.5) * Math.PI;
        const r = spread * (0.4 + Math.random() * 0.6);
        const v = speed * (0.35 + Math.random() * 0.85);
        this.items.push({
          x: x + Math.cos(a) * Math.cos(b) * r,
          y: y + Math.sin(b) * r,
          z: z + Math.sin(a) * Math.cos(b) * r,
          vx: Math.cos(a) * Math.cos(b) * v,
          vy: Math.sin(b) * v + speed * 0.45,
          vz: Math.sin(a) * Math.cos(b) * v,
          life: ttl,
          ttl: ttl,
          r: c.r,
          g: c.g,
          b: c.b,
          gravity: gravity === undefined ? 9 : gravity,
          drag: 1.6,
        });
      }
    }

    update(dt) {
      const list = this.items;
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i];
        p.life -= dt;
        if (p.life <= 0) {
          list[i] = list[list.length - 1];
          list.pop();
          continue;
        }
        const damp = Math.exp(-p.drag * dt);
        p.vx *= damp;
        p.vz *= damp;
        p.vy = p.vy * damp + p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
      }
      const n = Math.min(list.length, MAX);
      for (let i = 0; i < n; i++) {
        const p = list[i];
        const fade = Math.max(0, p.life / p.ttl);
        this.pos[i * 3] = p.x;
        this.pos[i * 3 + 1] = p.y;
        this.pos[i * 3 + 2] = p.z;
        this.col[i * 3] = p.r * fade;
        this.col[i * 3 + 1] = p.g * fade;
        this.col[i * 3 + 2] = p.b * fade;
      }
      this.geometry.setDrawRange(0, n);
      this.geometry.attributes.position.needsUpdate = true;
      this.geometry.attributes.color.needsUpdate = true;
    }

    clear() {
      this.items.length = 0;
      this.geometry.setDrawRange(0, 0);
    }
  }

  TB.Particles = Particles;
})();
