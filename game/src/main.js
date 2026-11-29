// TIDEBOUND — the tide is the timer and the eraser.
// Boot, game state, input, the run loop and the staged screenshot scenes.
(function () {
  'use strict';
  const TB = window.TB;
  const params = new URLSearchParams(window.location.search);
  const seed = ((parseInt(params.get('seed') || '7', 10) || 7) >>> 0) || 7;
  const shot = params.get('shot');

  const NEEDED = TB.PEARL_COUNT;
  const PERIOD = 180;
  const HALF = PERIOD / 2;

  const canvas = document.getElementById('game');
  const stage = new TB.Stage(canvas);
  const hud = new TB.Hud();
  const world = new TB.World(seed);
  const tide = new TB.Tide(stage.scene, stage.sunDir);
  const pearls = new TB.Pearls(stage.scene, world, seed);
  const particles = new TB.Particles(stage.scene);
  const player = new TB.Player(stage.scene, stage.camera, world);
  const audio = new TB.Audio();

  stage.scene.add(world.group);
  world.buildMesh();
  hud.setSeed(seed);

  const BLOCK_CHOICES = [5, 6, 2];
  const state = {
    mode: 'title',
    shot: shot,
    elapsed: 0,
    renderTime: 0,
    fixedTime: 12,
    tideLevel: tide.low,
    rising: true,
    pearls: 0,
    oxygen: 100,
    paused: false,
    selected: 5,
    mineCd: 0,
    started: false,
    tides: 1,
    lastRising: true,
    loseCause: '',
  };

  const keys = { forward: false, back: false, left: false, right: false, jump: false };
  const tmpEye = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();

  // ---- time / tide ------------------------------------------------------

  function tideAt(t) {
    const phase = (((t % PERIOD) + PERIOD) % PERIOD) / PERIOD;
    let s;
    if (phase < 0.5) s = phase * 2;
    else s = (1 - phase) * 2;
    return tide.low + (tide.high - tide.low) * TB.smoothstep(s);
  }

  function tideInfo(t) {
    const phase = (((t % PERIOD) + PERIOD) % PERIOD) / PERIOD;
    const rising = phase < 0.5;
    const left = HALF - (((t % HALF) + HALF) % HALF);
    return { level: tideAt(t), rising: rising, left: left };
  }

  // ---- highlight --------------------------------------------------------

  const highlight = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1.012, 1.012, 1.012)),
    new THREE.LineBasicMaterial({ color: 0xffefc4, transparent: true, opacity: 0.85 }),
  );
  highlight.visible = false;
  highlight.renderOrder = 7;
  stage.scene.add(highlight);

  // ---- audio init on any gesture ---------------------------------------

  function wakeAudio() {
    audio.init();
    audio.resume();
  }
  window.addEventListener('pointerdown', wakeAudio, { once: true });
  window.addEventListener('keydown', wakeAudio, { once: true });

  // ---- run control ------------------------------------------------------

  function resetRun() {
    world.generate(seed);
    world.buildMesh();
    pearls.build(world, seed);
    particles.clear();
    player.respawn();
    state.elapsed = 0;
    state.renderTime = 0;
    state.tides = 1;
    state.pearls = 0;
    state.oxygen = 100;
    state.mineCd = 0;
    state.lastRising = true;
    state.loseCause = '';
    clearShotDecor();
    state.rising = true;
    state.tideLevel = tide.low;
    tide.setLevel(tide.low);
    hud.reset();
    hud.setSeed(seed);
    hud.setSelected(state.selected);
    player.setHeldColor(TB.BLOCKS[state.selected].color);
    highlight.visible = false;
  }

  function begin() {
    resetRun();
    state.mode = 'playing';
    state.paused = false;
    state.started = true;
    hud.showTitle(false);
    hud.showHud(true);
    hud.showPause(false);
    player.showHeld(true);
    hud.toast('LOW TIDE — THE REEF IS OPEN', 3000);
    if (!shot) {
      try {
        const p = canvas.requestPointerLock();
        if (p && p.catch) p.catch(function () {});
      } catch (e) {
        /* pointer lock is a nicety; the game still runs */
      }
    }
  }

  function restart() {
    if (shot) return;
    if (state.mode === 'title') {
      begin();
      return;
    }
    begin();
  }

  function win() {
    if (state.mode !== 'playing') return;
    state.mode = 'won';
    player.showHeld(false);
    document.exitPointerLock && document.exitPointerLock();
    hud.showWin({ time: state.elapsed, tides: state.tides });
    audio.win();
    window.__tidebound = { mode: 'won', pearls: NEEDED, time: state.elapsed };
  }

  function lose(cause) {
    if (state.mode !== 'playing') return;
    state.mode = 'lost';
    state.loseCause = cause;
    player.showHeld(false);
    document.exitPointerLock && document.exitPointerLock();
    hud.showLose({ cause: cause, pearls: state.pearls, time: state.elapsed });
    audio.lose();
    window.__tidebound = { mode: 'lost', cause: cause, pearls: state.pearls, time: state.elapsed };
  }

  // ---- mining / building ------------------------------------------------

  function targetBlock() {
    stage.camera.getWorldDirection(tmpDir);
    return world.raycast(stage.camera.position, tmpDir, 6.5);
  }

  function blockIntersectsPlayer(cx, cy, cz) {
    const r = 0.32;
    return (
      Math.abs(cx - player.pos.x) < 0.5 + r &&
      Math.abs(cz - player.pos.z) < 0.5 + r &&
      cy + 0.5 > player.pos.y + 0.02 &&
      cy - 0.5 < player.pos.y + 1.76
    );
  }

  function mine() {
    if (state.mode !== 'playing' || state.paused || state.mineCd > 0) return;
    const hit = targetBlock();
    if (!hit) return;
    const type = world.get(hit.x, hit.y, hit.z);
    if (!type || type === 1) return;
    const def = TB.BLOCKS[type] || TB.BLOCKS[5];
    world.set(hit.x, hit.y, hit.z, 0, false);
    state.mineCd = 0.17;
    player.swing();
    audio.mine(def.name);
    particles.spawn(hit.point.x, hit.point.y, hit.point.z, def.color, 12, 0.34, 3.1, 0.75, 8);
  }

  function place() {
    if (state.mode !== 'playing' || state.paused || state.mineCd > 0) return;
    const hit = targetBlock();
    if (!hit) return;
    const tx = hit.x + hit.nx;
    const ty = hit.y + hit.ny;
    const tz = hit.z + hit.nz;
    if (!world.inBounds(tx, ty, tz) || world.get(tx, ty, tz)) return;
    const wx = tx - TB.WORLD.W / 2 + 0.5;
    const wz = tz - TB.WORLD.D / 2 + 0.5;
    if (blockIntersectsPlayer(wx, ty + 0.5, wz)) return;
    world.set(tx, ty, tz, state.selected, true);
    state.mineCd = 0.15;
    player.swing();
    audio.place();
    const def = TB.BLOCKS[state.selected];
    particles.spawn(wx, ty + 0.5, wz, def.color, 5, 0.2, 1.1, 0.45, 4);
  }

  function selectBlock(type) {
    if (BLOCK_CHOICES.indexOf(type) === -1) return;
    state.selected = type;
    hud.setSelected(type);
    player.setHeldColor(TB.BLOCKS[type].color);
  }
  hud.setSelectHandler(selectBlock);

  // ---- simulation -------------------------------------------------------

  function simulate(dt) {
    state.elapsed += dt;
    state.mineCd = Math.max(0, state.mineCd - dt);
    const info = tideInfo(state.elapsed);
    state.tideLevel = info.level;
    state.rising = info.rising;
    state.tides = Math.floor(state.elapsed / PERIOD) + 1;
    tide.setLevel(info.level);
    tide.update(dt, state.renderTime);

    world.updateErosion(dt, info.level, function (x, y, z, type) {
      const def = TB.BLOCKS[type] || TB.BLOCKS[5];
      if (Math.random() < 0.32) particles.spawn(x, y, z, def.color, 3, 0.3, 1.2, 1.1, 5);
    });

    keys.tideRising = info.rising;
    player.update(dt, keys, info.level);

    if (!state.lastRising && info.rising) {
      hud.toast('LOW TIDE — PEARLS ARE EXPOSED', 2800);
    }
    if (state.lastRising && !info.rising) {
      hud.toast('HIGH TIDE — THE SEA IS EATING THE ISLAND', 3200);
      audio.tideWarn();
    }
    state.lastRising = info.rising;

    const eye = player.eyePos(tmpEye);
    const idx = pearls.update(dt, state.renderTime, info.level, eye);
    if (idx >= 0) {
      const at = pearls.take(idx);
      state.pearls = pearls.collected;
      audio.pearl();
      if (at) particles.spawn(at.x, at.y, at.z, 0xffd27a, 30, 0.5, 5.2, 1.5, 1.2);
      hud.toast('PEARL CLAIMED — ' + state.pearls + ' OF ' + NEEDED, 2200);
      if (state.pearls >= NEEDED) {
        win();
        return;
      }
    }

    if (player.headUnder) state.oxygen = Math.max(0, state.oxygen - 8.4 * dt);
    else state.oxygen = Math.min(100, state.oxygen + 24 * dt);
    if (state.oxygen <= 0) {
      lose('drowned');
      return;
    }

    const reach = Math.hypot(player.pos.x, player.pos.z);
    if (reach > 31 || player.pos.y < -8) {
      lose('swept');
      return;
    }

    stage.setUnderwater(player.headUnder);
    hud.setUnderwater(player.headUnder);
    hud.setOxygen(state.oxygen, player.headUnder || state.oxygen < 99.5);
    hud.setPearls(state.pearls);

    const norm = (info.level - tide.low) / (tide.high - tide.low);
    hud.updateTide(norm, info.rising, info.left);
    hud.setWarning(info.rising && norm > 0.66);

    const near = pearls.nearest(eye);
    if (near) {
      const dx = near.pearl.base.x - stage.camera.position.x;
      const dz = near.pearl.base.z - stage.camera.position.z;
      const yaw = player.yaw;
      const fwd = dx * -Math.sin(yaw) + dz * -Math.cos(yaw);
      const right = dx * Math.cos(yaw) + dz * -Math.sin(yaw);
      hud.setCompass(Math.atan2(right, fwd), near.dist);
    } else {
      hud.setCompass(0, 0);
    }

    window.__tidebound = {
      mode: 'playing',
      pearls: state.pearls,
      oxygen: Math.round(state.oxygen),
      tide: Math.round(state.tideLevel * 100) / 100,
      rising: state.rising,
      x: Math.round(player.pos.x * 10) / 10,
      y: Math.round(player.pos.y * 10) / 10,
      z: Math.round(player.pos.z * 10) / 10,
    };
  }

  // ---- camera for the title and end screens -----------------------------

  function titleCamera(t) {
    const a = t * 0.055 + 0.55;
    stage.camera.position.set(Math.cos(a) * 30, 13.5 + Math.sin(t * 0.2) * 0.6, Math.sin(a) * 34);
    stage.camera.lookAt(0, 6.2, 0);
  }

  function endCamera(t) {
    const a = t * 0.045 + 0.4;
    stage.camera.position.set(Math.cos(a) * 25, 15.5, Math.sin(a) * 28);
    stage.camera.lookAt(0, 7, 0);
  }

  // ---- staged screenshots -----------------------------------------------

  const shotDecor = [];

  function clearShotDecor() {
    for (const obj of shotDecor) {
      stage.scene.remove(obj);
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) obj.material.dispose();
    }
    shotDecor.length = 0;
  }

  function addBeacon(wx, wy, wz, colorHex, size) {
    const mat = new THREE.SpriteMaterial({
      map: TB.softDiscTexture(),
      color: colorHex,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(wx, wy, wz);
    sprite.scale.set(size, size, 1);
    sprite.renderOrder = 6;
    stage.scene.add(sprite);
    shotDecor.push(sprite);
    return sprite;
  }

  function buildCoverTower() {
    // A player-made watchtower crossing the flood line, plus a drowned stump
    // of an older one, for the cover composition.
    const lx = world.localX(2.5);
    const lz = world.localZ(3.5);
    const base = world.surfaceLocal(lx, lz);
    for (let y = base + 1; y <= 12; y++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          if (Math.abs(dx) === 1 && Math.abs(dz) === 1 && (y + dx + dz) % 3 !== 0) continue;
          const type = y % 4 === 0 ? 6 : (y + dx + dz) % 7 === 0 ? 7 : 5;
          world.set(lx + dx, y, lz + dz, type, true);
        }
      }
    }
    for (let y = 13; y <= 16; y++) {
      for (let dx = 0; dx <= 1; dx++) {
        for (let dz = 0; dz <= 1; dz++) {
          world.set(lx + dx, y, lz + dz, y === 15 ? 7 : 5, true);
        }
      }
    }
    for (let dx = -2; dx <= 3; dx++) {
      for (let dz = -2; dz <= 3; dz++) {
        const edge = dx === -2 || dx === 3 || dz === -2 || dz === 3;
        world.set(lx + dx, 17, lz + dz, edge ? 6 : 5, true);
      }
    }
    world.set(lx, 18, lz, 7, true);
    world.set(lx + 1, 18, lz + 1, 6, true);
    world.set(lx, 19, lz, 6, true);
    addBeacon(2.5, 20.3, 3.5, 0xffd27a, 6.5);

    // A broken old tower, most of it already eaten, visible through the water.
    const bx = world.localX(-8.5);
    const bz = world.localZ(8.5);
    const bbase = world.surfaceLocal(bx, bz);
    for (let y = bbase + 1; y <= 14; y++) {
      world.set(bx, y, bz, y === 14 ? 6 : 8, true);
      world.set(bx + 1, y, bz, 8, true);
      if (y < 11) world.set(bx, y, bz + 1, 8, true);
    }
    addBeacon(-8, 15.2, 9, 0x7fe6d8, 3.4);
    world.buildMesh();
  }

  function applyShot(name) {
    document.body.classList.add('shot');
    state.fixedTime = 11.5;
    state.renderTime = state.fixedTime;
    player.showHeld(false);

    if (name === 'title') {
      state.mode = 'title';
      tide.setLevel(8.4);
      hud.showTitle(true);
      hud.showHud(false);
      pearls.setCollected(0);
      stage.camera.position.set(24, 15.5, 32);
      stage.camera.lookAt(-1, 6.2, 0);
      hud.setSeed(seed);
    } else if (name === 'cover') {
      state.mode = 'paused';
      buildCoverTower();
      state.pearls = 6;
      pearls.setCollected(6);
      tide.setLevel(13.0);
      state.tideLevel = 13.0;
      hud.showTitle(false);
      hud.showHud(true);
      hud.setPearls(6);
      hud.updateTide(0.94, true, 16);
      hud.setOxygen(100, false);
      hud.setWarning(true);
      hud.setCompass(0.5, 6);
      stage.camera.position.set(16.5, 15.2, 19.5);
      stage.camera.lookAt(1.2, 12.4, 3.2);
    } else if (name === 'play') {
      state.mode = 'paused';
      state.pearls = 3;
      pearls.setCollected(3);
      tide.setLevel(2.45);
      state.tideLevel = 2.45;
      hud.showTitle(false);
      hud.showHud(true);
      hud.setPearls(3);
      hud.updateTide(0.06, false, 71);
      hud.setOxygen(100, false);
      hud.setWarning(false);
      hud.setCompass(-0.25, 9);
      const sx = -10.5;
      const sz = 8.5;
      const sy = world.surfaceWorld(sx, sz);
      stage.camera.position.set(sx, sy + 1.66, sz);
      stage.camera.rotation.order = 'YXZ';
      stage.camera.lookAt(14, 3.1, 14);
      player.showHeld(true);
      player.held.visible = true;
    } else if (name === 'win') {
      state.mode = 'won';
      state.pearls = NEEDED;
      pearls.setCollected(NEEDED);
      tide.setLevel(3.2);
      hud.showTitle(false);
      hud.showHud(false);
      hud.showWin({ time: 328, tides: 2 });
      stage.camera.position.set(19, 15.5, 25);
      stage.camera.lookAt(0, 6.8, 0);
    }
    hud.showPause(false);
    hud.el.underwater.classList.remove('on');
  }

  // ---- input ------------------------------------------------------------

  window.addEventListener('keydown', function (e) {
    if (e.repeat) {
      if (e.code === 'Space') e.preventDefault();
      return;
    }
    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        keys.forward = true;
        break;
      case 'KeyS':
      case 'ArrowDown':
        keys.back = true;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        keys.left = true;
        break;
      case 'KeyD':
      case 'ArrowRight':
        keys.right = true;
        break;
      case 'Space':
        keys.jump = true;
        e.preventDefault();
        break;
      case 'Digit1':
        selectBlock(5);
        break;
      case 'Digit2':
        selectBlock(6);
        break;
      case 'Digit3':
        selectBlock(2);
        break;
      case 'KeyR':
        restart();
        break;
      case 'Enter':
        if (state.mode === 'title') begin();
        break;
      default:
        break;
    }
  });

  window.addEventListener('keyup', function (e) {
    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        keys.forward = false;
        break;
      case 'KeyS':
      case 'ArrowDown':
        keys.back = false;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        keys.left = false;
        break;
      case 'KeyD':
      case 'ArrowRight':
        keys.right = false;
        break;
      case 'Space':
        keys.jump = false;
        break;
      default:
        break;
    }
  });

  window.addEventListener('mousemove', function (e) {
    if (state.mode !== 'playing' || state.paused) return;
    if (document.pointerLockElement !== canvas) return;
    player.yaw -= e.movementX * 0.0022;
    player.pitch = TB.clamp(player.pitch - e.movementY * 0.0022, -1.42, 1.42);
  });

  canvas.addEventListener('mousedown', function (e) {
    if (state.mode !== 'playing') return;
    if (state.paused) {
      requestLock();
      return;
    }
    if (document.pointerLockElement !== canvas && !state.shot) {
      requestLock();
      return;
    }
    if (e.button === 0) mine();
    else if (e.button === 2) place();
  });

  canvas.addEventListener('contextmenu', function (e) {
    e.preventDefault();
  });

  window.addEventListener('wheel', function (e) {
    if (state.mode !== 'playing') return;
    const i = BLOCK_CHOICES.indexOf(state.selected);
    const next = BLOCK_CHOICES[(i + (e.deltaY > 0 ? 1 : BLOCK_CHOICES.length - 1)) % BLOCK_CHOICES.length];
    selectBlock(next);
  }, { passive: true });

  function requestLock() {
    if (state.shot || state.mode !== 'playing') return;
    try {
      const p = canvas.requestPointerLock();
      if (p && p.catch) p.catch(function () {});
    } catch (e) {
      /* ignore */
    }
  }

  document.addEventListener('pointerlockchange', function () {
    if (state.mode !== 'playing' || state.shot) return;
    if (document.pointerLockElement === canvas) {
      state.paused = false;
      hud.showPause(false);
    } else {
      state.paused = true;
      hud.showPause(true);
    }
  });

  canvas.addEventListener('click', function () {
    if (state.mode === 'playing' && state.paused) requestLock();
  });

  document.getElementById('start-btn').addEventListener('click', function (e) {
    e.stopPropagation();
    begin();
  });
  document.getElementById('win-restart').addEventListener('click', function (e) {
    e.stopPropagation();
    restart();
  });
  document.getElementById('lose-restart').addEventListener('click', function (e) {
    e.stopPropagation();
    restart();
  });

  // Keep a click on the pause card from locking the pointer twice.
  document.getElementById('pause').addEventListener('click', function () {
    if (state.mode === 'playing') requestLock();
  });

  // ---- frame loop -------------------------------------------------------

  let last = performance.now();
  let frameCount = 0;

  function tick(now) {
    const raw = Math.min((now - last) / 1000, 0.06);
    last = now;
    const dt = raw;

    if (state.shot) {
      state.renderTime = state.fixedTime;
      tide.update(0, state.renderTime);
      pearls.update(0, state.renderTime, tide.level, null);
      particles.update(0);
      stage.sky.position.copy(stage.camera.position);
      stage.setUnderwater(stage.camera.position.y < tide.level - 0.02);
      stage.render();
      frameCount++;
      if (frameCount >= 6) {
        window.__shotReady = true;
        return;
      }
      requestAnimationFrame(tick);
      return;
    }

    state.renderTime += dt;
    tide.update(dt, state.renderTime);
    stage.sky.position.copy(stage.camera.position);

    if (state.mode === 'playing') {
      if (!state.paused) simulate(dt);
      else pearls.update(dt, state.renderTime, tide.level, null);
      if (state.mode === 'playing') {
        // Keep the held block and the camera in sync even while paused.
      }
    } else if (state.mode === 'title') {
      titleCamera(state.renderTime);
      tide.setLevel(7.9 + Math.sin(state.renderTime * 0.25) * 0.7);
      state.tideLevel = tide.level;
      pearls.update(dt, state.renderTime, tide.level, null);
      stage.setUnderwater(false);
    } else if (state.mode === 'won' || state.mode === 'lost') {
      endCamera(state.renderTime);
      pearls.update(dt, state.renderTime, tide.level, null);
      stage.setUnderwater(stage.camera.position.y < tide.level - 0.02);
    }

    particles.update(state.paused ? 0 : dt);

    if (state.mode === 'playing' && !state.paused) {
      const hit = targetBlock();
      if (hit && world.get(hit.x, hit.y, hit.z) !== 1) {
        highlight.visible = true;
        highlight.position.set(
          hit.x - TB.WORLD.W / 2 + 0.5,
          hit.y + 0.5,
          hit.z - TB.WORLD.D / 2 + 0.5,
        );
      } else {
        highlight.visible = false;
      }
      stage.setUnderwater(player.headUnder);
    } else {
      highlight.visible = false;
    }

    stage.render();
    requestAnimationFrame(tick);
  }

  // ---- boot -------------------------------------------------------------

  if (shot) {
    applyShot(shot);
  } else {
    hud.setSelected(state.selected);
    player.setHeldColor(TB.BLOCKS[state.selected].color);
    player.showHeld(false);
    titleCamera(0);
    tide.setLevel(7.9);
    hud.showTitle(true);
    hud.showHud(false);
    window.__tidebound = { mode: 'title', seed: seed };
  }

  window.addEventListener('error', function (e) {
    window.__tideboundError = String((e && e.message) || e);
  });

  window.__tbDebug = { stage: stage, world: world, pearls: pearls, player: player, tide: tide, state: state };

  requestAnimationFrame(tick);
})();
