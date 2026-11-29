// The island itself: a small voxel volume, its generation, its mesh, its
// raycast and the rule that makes TIDEBOUND what it is — every block the sea
// covers starts to dissolve.
(function () {
  'use strict';
  const TB = (window.TB = window.TB || {});

  const W = 56;
  const D = 56;
  const H = 30;
  const CENTER_X = W / 2;
  const CENTER_Z = D / 2;
  const MAX_INSTANCES = 26000;

  // One entry per block kind. Colours are dusk-palette, deliberately not
  // Minecraft's: warm bone sand, sea-green turf, cold slate, coral neon.
  const BLOCKS = {
    1: { name: 'bedrock', color: 0x232c46, dissolve: false },
    2: { name: 'sand', color: 0xf0d49c, dissolve: true },
    3: { name: 'turf', color: 0x3f9e5c, dissolve: true },
    4: { name: 'loam', color: 0x80512f, dissolve: true },
    5: { name: 'slate', color: 0x93a1bc, dissolve: true },
    6: { name: 'coral', color: 0xff5b8c, dissolve: true },
    7: { name: 'amber coral', color: 0xff9c2e, dissolve: true },
    8: { name: 'old stone', color: 0x4e6068, dissolve: true },
    9: { name: 'kelp', color: 0x26845f, dissolve: true },
  };
  TB.BLOCKS = BLOCKS;
  TB.WORLD = { W: W, D: D, H: H };

  function blockTexture() {
    const size = 8;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(size, size);
    for (let i = 0; i < size * size; i++) {
      const v = 218 + Math.floor(Math.random() * 37);
      img.data[i * 4] = v;
      img.data[i * 4 + 1] = v;
      img.data[i * 4 + 2] = v;
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    return tex;
  }

  class World {
    constructor(seed) {
      this.data = new Uint8Array(W * H * D);
      this.solids = new Set();
      this.placed = new Set();
      this.eroding = new Map();
      this.scanClock = 0;
      this.dirty = true;
      this.seed = seed | 0;
      this.group = new THREE.Group();
      this.group.name = 'island';
      this.mesh = null;
      this._capacity = MAX_INSTANCES;
      this.generate(this.seed);
    }

    idx(x, y, z) {
      return (y * D + z) * W + x;
    }

    inBounds(x, y, z) {
      return x >= 0 && x < W && y >= 0 && y < H && z >= 0 && z < D;
    }

    get(x, y, z) {
      if (!this.inBounds(x, y, z)) return 0;
      return this.data[this.idx(x, y, z)];
    }

    // world position (block centred at integer + 0.5 for x/z) -> local cell
    localX(wx) {
      return Math.floor(wx + W / 2);
    }

    localZ(wz) {
      return Math.floor(wz + D / 2);
    }

    solidAtWorld(wx, wy, wz) {
      return this.get(this.localX(wx), Math.floor(wy), this.localZ(wz)) !== 0;
    }

    set(x, y, z, type, byPlayer) {
      if (!this.inBounds(x, y, z)) return false;
      const i = this.idx(x, y, z);
      this.data[i] = type;
      if (type) this.solids.add(i);
      else this.solids.delete(i);
      this.eroding.delete(i);
      if (byPlayer && type) this.placed.add(i);
      this.dirty = true;
      return true;
    }

    surfaceLocal(x, z) {
      for (let y = H - 1; y >= 0; y--) {
        if (this.get(x, y, z)) return y;
      }
      return 0;
    }

    surfaceWorld(wx, wz) {
      return this.surfaceLocal(this.localX(wx), this.localZ(wz)) + 1;
    }

    // Fill a rounded hill of turf/loam/slate on top of the existing seafloor.
    raiseIsland(cx, cz, radius, height, seedOff, flora) {
      const rng = TB.makeRng(this.seed + seedOff * 977);
      for (let x = Math.max(0, Math.floor(cx - radius - 2)); x < Math.min(W, Math.ceil(cx + radius + 2)); x++) {
        for (let z = Math.max(0, Math.floor(cz - radius - 2)); z < Math.min(D, Math.ceil(cz + radius + 2)); z++) {
          const dx = x + 0.5 - cx;
          const dz = z + 0.5 - cz;
          const d = Math.hypot(dx, dz);
          const ang = Math.atan2(dz, dx);
          const edge =
            radius +
            Math.sin(ang * 3 + seedOff * 0.7) * (radius * 0.18) +
            (TB.fbm(Math.cos(ang) * 2 + 11, Math.sin(ang) * 2 + 11, this.seed + 40) - 0.5) * radius * 0.28;
          if (d >= edge) continue;
          const base = 2;
          const fall = 1 - d / edge;
          const bump = (TB.fbm(x * 0.17, z * 0.17, this.seed + 71) - 0.5) * 1.7;
          let top = Math.round(base + Math.pow(fall, 1.28) * height + bump);
          top = TB.clamp(top, base + 1, H - 3);
          for (let y = base + 1; y <= top; y++) {
            const type = y === top ? 3 : y >= top - 2 ? 4 : 5;
            this.set(x, y, z, type, false);
          }
          // A little reef colour on the crown, seeded per column.
          if (flora && top >= 5 && rng() < 0.055) this.set(x, top, z, rng() < 0.5 ? 6 : 7, false);
          // Sandy skirt where the hill meets the sea floor.
          if (top <= base + 1 && rng() < 0.5) this.set(x, top + 1, z, 2, false);
        }
      }
    }

    generate(seed) {
      this.seed = seed | 0;
      this.data.fill(0);
      this.solids.clear();
      this.placed.clear();
      this.eroding.clear();
      const rng = TB.makeRng((seed ^ 0x9e3779b9) >>> 0);

      // Deep slate floor and a dune-shaped sand seabed.
      for (let x = 0; x < W; x++) {
        for (let z = 0; z < D; z++) {
          for (let y = 0; y < 2; y++) this.set(x, y, z, 1, false);
          const dune = TB.fbm(x * 0.075, z * 0.075, this.seed + 3);
          const grit = TB.fbm(x * 0.19, z * 0.19, this.seed + 29);
          const floorY = 2 + (dune > 0.5 ? 1 : 0) + (grit > 0.68 ? 1 : 0);
          for (let y = 2; y <= floorY; y++) this.set(x, y, z, 2, false);
        }
      }

      // The main island, a small satellite islet, and two sea stacks.
      this.raiseIsland(CENTER_X, CENTER_Z, 11.4, 8.4, 1, true);
      this.raiseIsland(CENTER_X + 15.5, CENTER_Z - 11, 4.6, 5.8, 2, true);

      this.seaStack(CENTER_X - 17, CENTER_Z + 13, 8, 1.7);
      this.seaStack(CENTER_X + 21, CENTER_Z + 12, 6, 1.2);

      // A broken arch on the island crown gives the eye something to find.
      const ax = Math.round(CENTER_X + 4);
      const az = Math.round(CENTER_Z + 3);
      const ay = this.surfaceLocal(ax, az);
      if (ay > 4) {
        for (let y = ay + 1; y <= ay + 4; y++) {
          this.set(ax, y, az, 8, false);
          this.set(ax + 3, y, az, 8, false);
        }
        for (let x = ax + 1; x <= ax + 2; x++) this.set(x, ay + 4, az, 8, false);
        this.set(ax + 1, ay + 3, az, 8, false);
      }

      // Kelp and coral gardens on the open sand, landmarks while pearl diving.
      for (let i = 0; i < 120; i++) {
        const ang = rng() * Math.PI * 2;
        const rad = 7 + rng() * 19;
        const x = Math.round(CENTER_X + Math.cos(ang) * rad);
        const z = Math.round(CENTER_Z + Math.sin(ang) * rad);
        const floorY = this.surfaceLocal(x, z);
        if (floorY < 2 || floorY > 4) continue;
        if (this.get(x, floorY + 1, z)) continue;
        const kind = rng() < 0.35 ? 9 : rng() < 0.5 ? 6 : 7;
        this.set(x, floorY + 1, z, kind, false);
        if (rng() < 0.3) this.set(x, floorY + 2, z, 9, false);
      }

      this.dirty = true;
    }

    seaStack(x, z, top, radius) {
      for (let dx = -Math.ceil(radius); dx <= radius; dx++) {
        for (let dz = -Math.ceil(radius); dz <= radius; dz++) {
          const d = Math.hypot(dx, dz);
          if (d > radius) continue;
          const h = Math.round(top - d * 1.5);
          for (let y = 2; y <= h; y++) this.set(x + dx, y, z + dz, y === h ? 6 : 5, false);
        }
      }
    }

    // Start the dissolve clock on blocks the water has swallowed. Placed
    // blocks resist longer than natural ground, but nothing is permanent.
    updateErosion(dt, waterY, onDissolve) {
      this.scanClock -= dt;
      if (this.scanClock <= 0) {
        this.scanClock = 0.4;
        for (const i of this.solids) {
          const y = Math.floor(i / (W * D));
          if (y < 2) continue;
          const rem = i - y * W * D;
          const z = Math.floor(rem / W);
          const x = rem - z * W;
          if (y + 1 > waterY) continue;
          if (this.eroding.has(i)) continue;
          const placed = this.placed.has(i);
          const jitter = TB.hash2(x * 31 + z, y * 17 + this.seed, this.seed + 5);
          this.eroding.set(i, placed ? 24 + jitter * 12 : 9 + jitter * 8);
        }
      }
      if (this.eroding.size === 0) return;
      let removed = 0;
      const gone = [];
      for (const [i, timer] of this.eroding) {
        const y = Math.floor(i / (W * D));
        if (y + 1 > waterY) {
          this.eroding.delete(i);
          continue;
        }
        const next = timer - dt;
        if (next <= 0) gone.push(i);
        else this.eroding.set(i, next);
      }
      for (let k = 0; k < gone.length; k++) {
        const i = gone[k];
        const y = Math.floor(i / (W * D));
        const rem = i - y * W * D;
        const z = Math.floor(rem / W);
        const x = rem - z * W;
        const type = this.data[i];
        this.data[i] = 0;
        this.solids.delete(i);
        this.placed.delete(i);
        this.eroding.delete(i);
        removed++;
        if (onDissolve) {
          onDissolve(
            x - W / 2 + 0.5,
            y + 0.5,
            z - D / 2 + 0.5,
            type,
          );
        }
      }
      if (removed > 0) this.dirty = true;
    }

    raycast(origin, dir, maxDist) {
      const ox = origin.x + W / 2;
      const oy = origin.y;
      const oz = origin.z + D / 2;
      let ix = Math.floor(ox);
      let iy = Math.floor(oy);
      let iz = Math.floor(oz);
      const stepX = dir.x >= 0 ? 1 : -1;
      const stepY = dir.y >= 0 ? 1 : -1;
      const stepZ = dir.z >= 0 ? 1 : -1;
      const inf = Infinity;
      const dx = Math.abs(dir.x) < 1e-6 ? inf : Math.abs(1 / dir.x);
      const dy = Math.abs(dir.y) < 1e-6 ? inf : Math.abs(1 / dir.y);
      const dz = Math.abs(dir.z) < 1e-6 ? inf : Math.abs(1 / dir.z);
      let tx = dx === inf ? inf : (stepX > 0 ? ix + 1 - ox : ox - ix) * dx;
      let ty = dy === inf ? inf : (stepY > 0 ? iy + 1 - oy : oy - iy) * dy;
      let tz = dz === inf ? inf : (stepZ > 0 ? iz + 1 - oz : oz - iz) * dz;
      let nx = 0;
      let ny = 0;
      let nz = 0;
      let t = 0;
      for (let guard = 0; guard < 128 && t <= maxDist; guard++) {
        if (this.get(ix, iy, iz)) {
          return {
            x: ix,
            y: iy,
            z: iz,
            nx,
            ny,
            nz,
            dist: t,
            point: new THREE.Vector3(ix - W / 2 + 0.5 + nx * 0.5, iy + 0.5 + ny * 0.5, iz - D / 2 + 0.5 + nz * 0.5),
          };
        }
        if (tx < ty && tx < tz) {
          ix += stepX;
          t = tx;
          tx += dx;
          nx = -stepX;
          ny = 0;
          nz = 0;
        } else if (ty < tz) {
          iy += stepY;
          t = ty;
          ty += dy;
          nx = 0;
          ny = -stepY;
          nz = 0;
        } else {
          iz += stepZ;
          t = tz;
          tz += dz;
          nx = 0;
          ny = 0;
          nz = -stepZ;
        }
      }
      return null;
    }

    buildMesh() {
      if (!this.mesh) {
        const geo = new THREE.BoxGeometry(1, 1, 1);
        const mat = new THREE.MeshLambertMaterial({ map: blockTexture() });
        this.mesh = new THREE.InstancedMesh(geo, mat, this._capacity);
        this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.mesh.frustumCulled = false;
        this.mesh.count = 0;
        this.group.add(this.mesh);
      }
      if (this.solids.size > this._capacity) {
        this._capacity = Math.ceil(this.solids.size * 1.4);
        const old = this.mesh;
        const geo = old.geometry;
        const mat = old.material;
        this.group.remove(old);
        old.dispose();
        this.mesh = new THREE.InstancedMesh(geo, mat, this._capacity);
        this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.mesh.frustumCulled = false;
        this.mesh.count = 0;
        this.group.add(this.mesh);
      }

      const matrix = new THREE.Matrix4();
      const color = new THREE.Color();
      let n = 0;
      for (const i of this.solids) {
        const y = Math.floor(i / (W * D));
        const rem = i - y * W * D;
        const z = Math.floor(rem / W);
        const x = rem - z * W;
        const def = BLOCKS[this.data[i]] || BLOCKS[5];
        matrix.makeTranslation(x - W / 2 + 0.5, y + 0.5, z - D / 2 + 0.5);
        this.mesh.setMatrixAt(n, matrix);
        const shade = 0.82 + TB.hash2(x + z * 7, y * 13 + z, this.seed + 9) * 0.3;
        color.setHex(def.color);
        color.multiplyScalar(shade);
        this.mesh.setColorAt(n, color);
        n++;
      }
      this.mesh.count = n;
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
      this.dirty = false;
    }
  }

  TB.World = World;
})();
