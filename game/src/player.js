// The player: a first-person walker and swimmer with simple AABB collision,
// one-block step assist, a held block, and the drift that comes with a rising
// tide. No physics library, just voxel tests.
(function () {
  'use strict';
  const TB = (window.TB = window.TB || {});

  const RADIUS = 0.3;
  const HEIGHT = 1.78;
  const EYE = 1.64;

  class Player {
    constructor(scene, camera, world) {
      this.scene = scene;
      this.camera = camera;
      this.world = world;
      this.pos = new THREE.Vector3(0.5, 14, 0.5);
      this.vel = new THREE.Vector3();
      this.yaw = 0;
      this.pitch = -0.08;
      this.onGround = false;
      this.inWater = false;
      this.headUnder = false;
      this.walkPhase = 0;
      this.swingClock = 0;
      this.sway = 0;
      this.held = this.makeHeld();
      scene.add(camera);
      this.respawn();
    }

    makeHeld() {
      const mat = new THREE.MeshLambertMaterial({ color: 0x93a1bc });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.22), mat);
      mesh.position.set(0.46, -0.4, -0.98);
      mesh.rotation.set(0.34, 0.6, 0.18);
      mesh.renderOrder = 9;
      mesh.frustumCulled = false;
      this.camera.add(mesh);
      return mesh;
    }

    setHeldColor(hex) {
      this.held.material.color.setHex(hex);
    }

    showHeld(on) {
      this.held.visible = on;
    }

    swing() {
      this.swingClock = 0.22;
    }

    respawn() {
      const y = this.world.surfaceWorld(0.5, 0.5);
      this.pos.set(0.5, y + 0.08, 0.5);
      this.vel.set(0, 0, 0);
      this.yaw = 0;
      this.pitch = -0.08;
      this.onGround = true;
    }

    eyePos(out) {
      const v = out || new THREE.Vector3();
      return v.set(this.pos.x, this.pos.y + EYE, this.pos.z);
    }

    collidesAt(px, py, pz) {
      const w = this.world;
      const x0 = Math.floor(px - RADIUS + TB.WORLD.W / 2);
      const x1 = Math.floor(px + RADIUS + TB.WORLD.W / 2);
      const z0 = Math.floor(pz - RADIUS + TB.WORLD.D / 2);
      const z1 = Math.floor(pz + RADIUS + TB.WORLD.D / 2);
      const y0 = Math.floor(py + 0.02);
      const y1 = Math.floor(py + HEIGHT - 0.02);
      for (let y = y0; y <= y1; y++) {
        for (let z = z0; z <= z1; z++) {
          for (let x = x0; x <= x1; x++) {
            if (w.get(x, y, z)) return true;
          }
        }
      }
      return false;
    }

    update(dt, input, tide) {
      const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      let wishX = 0;
      let wishZ = 0;
      if (input.forward) {
        wishX += forward.x;
        wishZ += forward.z;
      }
      if (input.back) {
        wishX -= forward.x;
        wishZ -= forward.z;
      }
      if (input.right) {
        wishX += right.x;
        wishZ += right.z;
      }
      if (input.left) {
        wishX -= right.x;
        wishZ -= right.z;
      }
      const wishLen = Math.hypot(wishX, wishZ);
      if (wishLen > 0.001) {
        wishX /= wishLen;
        wishZ /= wishLen;
      }

      this.inWater = tide > this.pos.y + 0.32;
      const speed = this.inWater ? 3.3 : 5.3;
      const grip = this.inWater ? 5.5 : this.onGround ? 15 : 4.5;
      const blend = Math.min(1, dt * grip);
      this.vel.x += (wishX * speed - this.vel.x) * blend;
      this.vel.z += (wishZ * speed - this.vel.z) * blend;

      if (this.inWater) {
        this.vel.y -= 3.4 * dt;
        if (input.jump) this.vel.y += 21 * dt;
        this.vel.y = TB.clamp(this.vel.y, -3.6, 4.4);
        this.vel.y *= Math.pow(0.22, dt);
      } else {
        this.vel.y -= 27 * dt;
        if (input.jump && this.onGround) {
          this.vel.y = 8.4;
          this.onGround = false;
        }
      }

      // Gentle outward current while the flood is rising: standing in the sea
      // during high tide is how you get swept away.
      if (this.inWater && (input.tideRising || false)) {
        const d = Math.hypot(this.pos.x, this.pos.z);
        if (d > 0.6) {
          const push = 0.42 * dt;
          this.pos.x += (this.pos.x / d) * push;
          this.pos.z += (this.pos.z / d) * push;
        }
      }

      this.moveAxis('x', this.vel.x * dt);
      this.moveAxis('z', this.vel.z * dt);

      const beforeY = this.pos.y;
      this.pos.y += this.vel.y * dt;
      if (this.collidesAt(this.pos.x, this.pos.y, this.pos.z)) {
        this.pos.y = beforeY;
        if (this.vel.y < 0) {
          this.onGround = true;
        }
        this.vel.y = 0;
      } else {
        this.onGround = false;
      }
      if (!this.onGround && this.vel.y <= 0 && this.collidesAt(this.pos.x, this.pos.y - 0.06, this.pos.z)) {
        this.onGround = true;
      }

      const moving = wishLen > 0.01 && this.onGround;
      this.walkPhase += dt * (moving ? 10.5 : 2.5);
      this.sway = Math.sin(this.walkPhase) * (moving ? 1 : 0.25);
      this.headBob = moving ? Math.abs(Math.sin(this.walkPhase)) * 0.045 : Math.sin(this.walkPhase) * 0.006;
      this.swingClock = Math.max(0, this.swingClock - dt);

      this.headUnder = tide > this.pos.y + EYE;

      const eye = this.eyePos(this._eye || (this._eye = new THREE.Vector3()));
      this.camera.position.copy(eye);
      this.camera.position.y += this.headBob;
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.y = this.yaw;
      this.camera.rotation.x = this.pitch;
      this.camera.rotation.z = Math.sin(this.walkPhase * 0.5) * (moving ? 0.012 : 0);

      const swing = this.swingClock > 0 ? Math.sin((1 - this.swingClock / 0.22) * Math.PI) : 0;
      this.held.position.set(0.46, -0.4 - swing * 0.05, -0.98 - swing * 0.06);
      this.held.rotation.set(0.34 + swing * 0.7, 0.6 - swing * 0.2, 0.18);
    }

    moveAxis(axis, delta) {
      if (Math.abs(delta) < 1e-7) return;
      const old = this.pos[axis];
      this.pos[axis] += delta;
      if (!this.collidesAt(this.pos.x, this.pos.y, this.pos.z)) return;
      // Try a one-block step up so the voxel shore is walkable.
      if (this.onGround) {
        const oldY = this.pos.y;
        this.pos.y += 1.02;
        if (!this.collidesAt(this.pos.x, this.pos.y, this.pos.z)) return;
        this.pos.y = oldY;
      }
      this.pos[axis] = old;
      this.vel[axis] = 0;
    }
  }

  TB.Player = Player;
})();
