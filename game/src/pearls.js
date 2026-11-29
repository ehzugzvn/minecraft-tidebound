// Twelve pearls on the sea floor, the reason to leave the tower and explore.
// They glow through the shallows at low tide and dim under the flood.
(function () {
  'use strict';
  const TB = (window.TB = window.TB || {});

  const COUNT = 12;

  class Pearls {
    constructor(scene, world, seed) {
      this.world = world;
      this.group = new THREE.Group();
      this.group.name = 'pearls';
      scene.add(this.group);
      this.items = [];
      this.collected = 0;
      this.build(world, seed);
    }

    build(world, seed) {
      while (this.group.children.length > 0) this.group.remove(this.group.children[0]);
      this.items.length = 0;
      this.collected = 0;
      const rng = TB.makeRng((seed ^ 0x51ed270b) >>> 0);
      const sphere = new THREE.SphereGeometry(0.34, 18, 12);
      const used = [];
      for (let i = 0; i < COUNT; i++) {
        const ang = (i / COUNT) * Math.PI * 2 + (rng() - 0.5) * 0.55;
        const ring = 8 + (i % 4) * 3.8 + rng() * 2.4;
        let px = Math.cos(ang) * ring;
        let pz = Math.sin(ang) * ring;
        let localX = world.localX(px);
        let localZ = world.localZ(pz);
        // Prefer a low, open patch of sand so the pearl sits on the sea bed.
        let top = -1;
        for (let attempt = 0; attempt < 24; attempt++) {
          const ax = localX + Math.round((rng() - 0.5) * 6);
          const az = localZ + Math.round((rng() - 0.5) * 6);
          const sy = world.surfaceLocal(ax, az);
          const clear = !world.get(ax, sy + 1, az) && !world.get(ax, sy + 2, az);
          const farEnough = used.every((u) => Math.hypot(u.x - ax, u.z - az) > 3.2);
          if (sy >= 2 && sy <= 3 && clear && farEnough) {
            localX = ax;
            localZ = az;
            top = sy;
            break;
          }
          if (attempt === 23) {
            localX = ax;
            localZ = az;
            top = Math.max(2, sy);
          }
        }
        if (top < 2) top = 2;
        used.push({ x: localX, z: localZ });
        px = localX - TB.WORLD.W / 2 + 0.5;
        pz = localZ - TB.WORLD.D / 2 + 0.5;
        const py = top + 1.55;

        const mat = new THREE.MeshPhongMaterial({
          color: 0xfff4d6,
          emissive: 0xffc35e,
          emissiveIntensity: 0.85,
          shininess: 110,
          specular: 0xffffff,
        });
        const orb = new THREE.Mesh(sphere, mat);
        orb.position.set(px, py, pz);

        const haloMat = new THREE.SpriteMaterial({
          map: TB.softDiscTexture(),
          color: 0xffcf78,
          transparent: true,
          opacity: 0.9,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const halo = new THREE.Sprite(haloMat);
        halo.scale.set(2.6, 2.6, 1);
        halo.position.copy(orb.position);
        halo.renderOrder = 5;

        // A faint vertical shaft of light so pearls still read through the
        // flood water when the reef is deep.
        const beamMat = new THREE.SpriteMaterial({
          map: TB.softDiscTexture(),
          color: 0xffcf78,
          transparent: true,
          opacity: 0.3,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const beam = new THREE.Sprite(beamMat);
        beam.scale.set(1.1, 4.6, 1);
        beam.position.set(px, py + 1.6, pz);
        beam.renderOrder = 4;

        this.group.add(orb);
        this.group.add(halo);
        this.group.add(beam);
        this.items.push({
          orb: orb,
          halo: halo,
          beam: beam,
          base: new THREE.Vector3(px, py, pz),
          phase: rng() * Math.PI * 2,
          taken: false,
          glow: 0.9,
        });
      }
    }

    update(dt, time, tideLevel, playerPos) {
      let found = -1;
      for (let i = 0; i < this.items.length; i++) {
        const p = this.items[i];
        if (p.taken) continue;
        const bob = Math.sin(time * 1.5 + p.phase) * 0.12;
        p.orb.position.set(p.base.x, p.base.y + bob, p.base.z);
        p.orb.rotation.y = time * 1.2 + p.phase;
        p.halo.position.copy(p.orb.position);
        const pulse = 1.9 + Math.sin(time * 2.2 + p.phase) * 0.28;
        const submerged = tideLevel > p.base.y + 0.2;
        const near = playerPos ? p.base.distanceTo(playerPos) : 99;
        const excited = near < 5 ? 1.22 : 1;
        p.halo.scale.set(pulse * excited, pulse * excited, 1);
        p.halo.material.opacity = (submerged ? 0.72 : 0.94) * (0.85 + 0.15 * Math.sin(time * 2 + p.phase));
        p.beam.position.set(p.base.x, p.base.y + 1.5 + bob, p.base.z);
        p.beam.material.opacity = (submerged ? 0.34 : 0.16) * (0.8 + 0.2 * Math.sin(time * 1.7 + p.phase));
        p.orb.material.emissiveIntensity = (submerged ? 0.55 : 1.0) + Math.sin(time * 2 + p.phase) * 0.12;
        if (near < 1.75) found = i;
      }
      return found;
    }

    take(index) {
      const p = this.items[index];
      if (!p || p.taken) return null;
      p.taken = true;
      p.orb.visible = false;
      p.halo.visible = false;
      p.beam.visible = false;
      this.collected++;
      return p.base.clone();
    }

    setCollected(n) {
      this.collected = 0;
      for (let i = 0; i < this.items.length; i++) {
        const taken = i < n;
        this.items[i].taken = taken;
        this.items[i].orb.visible = !taken;
        this.items[i].halo.visible = !taken;
        this.items[i].beam.visible = !taken;
        if (taken) this.collected++;
      }
    }

    nearest(pos) {
      let best = null;
      let bestD = Infinity;
      for (const p of this.items) {
        if (p.taken) continue;
        const d = p.base.distanceTo(pos);
        if (d < bestD) {
          bestD = d;
          best = p;
        }
      }
      return best ? { pearl: best, dist: bestD } : null;
    }
  }

  TB.Pearls = Pearls;
  TB.PEARL_COUNT = COUNT;
})();
