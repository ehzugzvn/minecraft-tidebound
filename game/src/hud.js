// The interface layer. Keeps the DOM cheap: writes only when a value changes,
// and never owns game logic.
(function () {
  'use strict';
  const TB = (window.TB = window.TB || {});

  function fmtTime(seconds) {
    const s = Math.max(0, Math.floor(seconds));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m + ':' + String(r).padStart(2, '0');
  }

  class Hud {
    constructor() {
      const $ = (id) => document.getElementById(id);
      this.el = {
        hud: $('hud'),
        pearl: $('pearl-count'),
        phase: $('tide-phase'),
        time: $('tide-time'),
        fill: $('tide-fill'),
        caption: $('tide-caption'),
        compassArrow: $('compass-arrow'),
        compassDist: $('compass-dist'),
        warning: $('warning'),
        oxygen: $('oxygen-panel'),
        oxyFill: $('oxy-fill'),
        oxyValue: $('oxy-value'),
        toast: $('toast'),
        title: $('title-screen'),
        seed: $('seed-label'),
        win: $('win-screen'),
        winTime: $('win-time'),
        winTides: $('win-tides'),
        lose: $('lose-screen'),
        loseTitle: $('lose-title'),
        loseCopy: $('lose-copy'),
        losePearls: $('lose-pearls'),
        loseTime: $('lose-time'),
        loseCause: $('lose-cause'),
        underwater: $('underwater-fx'),
        pause: $('pause'),
        crosshair: $('crosshair'),
        hint: $('hint'),
        slots: Array.from(document.querySelectorAll('#hotbar .slot')),
      };
      this._cache = {};
      this._toastTimer = 0;
      this._selected = 5;
      this.el.slots.forEach((slot) => {
        slot.addEventListener('click', (e) => {
          e.stopPropagation();
          this.onSelectBlock(Number(slot.dataset.type));
        });
      });
      this.onSelectBlock = null;
      this._bindHotbar();
    }

    _bindHotbar() {
      this.setSelected = (type) => {
        this._selected = type;
        this.el.slots.forEach((slot) => slot.classList.toggle('selected', Number(slot.dataset.type) === type));
      };
    }

    setSelectHandler(fn) {
      this.onSelectBlock = fn;
    }

    setSeed(seed) {
      this.el.seed.textContent = 'SEED ' + seed;
    }

    set(key, value, target, prop) {
      if (this._cache[key] === value) return;
      this._cache[key] = value;
      target[prop || 'textContent'] = value;
    }

    showTitle(show) {
      this.el.title.classList.toggle('hidden', !show);
      if (show) this.el.hud.classList.add('hidden');
    }

    showHud(show) {
      this.el.hud.classList.toggle('hidden', !show);
    }

    reset() {
      this._cache = {};
      this.el.win.classList.add('hidden');
      this.el.lose.classList.add('hidden');
      this.el.pause.classList.add('hidden');
      this.el.warning.classList.remove('show');
      this.el.oxygen.classList.remove('show');
      this.el.underwater.classList.remove('on');
      this.setPearls(0);
      this.setOxygen(100, false);
      this.setWarning(false);
      this.el.toast.classList.remove('show');
      this.setSelected(5);
    }

    setPearls(n) {
      this.set('pearls', String(n), this.el.pearl);
    }

    updateTide(normalized, rising, secondsLeft) {
      const width = Math.round(TB.clamp(normalized, 0, 1) * 1000) / 10 + '%';
      this.set('tideWidth', width, this.el.fill.style, 'width');
      const label = rising ? 'RISING' : 'FALLING';
      this.set('tidePhase', label, this.el.phase);
      this.el.phase.classList.toggle('flood', rising);
      this.set('tideTime', fmtTime(secondsLeft), this.el.time);
      let caption;
      if (normalized < 0.22) caption = 'Low water. The reef is open — go find pearls.';
      else if (normalized < 0.55) caption = rising ? 'The sea is climbing. Keep a tower above it.' : 'Water is draining. Pearls are surfacing.';
      else if (normalized < 0.85) caption = rising ? 'Flood warning: submerged blocks are dissolving.' : 'The tide is turning back.';
      else caption = rising ? 'Peak flood. Nothing you build below stays.' : 'Peak flood is breaking.';
      this.set('tideCaption', caption, this.el.caption);
    }

    setOxygen(value, visible) {
      const v = Math.round(TB.clamp(value, 0, 100));
      this.el.oxygen.classList.toggle('show', visible);
      this.set('oxyWidth', v + '%', this.el.oxyFill.style, 'width');
      this.set('oxyText', v + '%', this.el.oxyValue);
      this.el.oxyFill.classList.toggle('low', v < 35);
    }

    setCompass(angleRad, dist) {
      const deg = Math.round((angleRad * 180) / Math.PI);
      this.set('compassDeg', 'rotate(' + deg + 'deg)', this.el.compassArrow.style, 'transform');
      this.set('compassDist', Math.max(0, Math.round(dist)) + 'm', this.el.compassDist);
    }

    setWarning(on) {
      this.el.warning.classList.toggle('show', !!on);
    }

    setUnderwater(on) {
      this.el.underwater.classList.toggle('on', !!on);
    }

    toast(text, ms) {
      this.el.toast.textContent = text;
      this.el.toast.classList.add('show');
      clearTimeout(this._toastTimer);
      this._toastTimer = setTimeout(() => this.el.toast.classList.remove('show'), ms || 2600);
    }

    showPause(on) {
      this.el.pause.classList.toggle('hidden', !on);
    }

    showWin(stats) {
      this.el.hud.classList.add('hidden');
      this.el.winTime.textContent = fmtTime(stats.time);
      this.el.winTides.textContent = String(stats.tides);
      this.el.win.classList.remove('hidden');
    }

    showLose(stats) {
      this.el.hud.classList.add('hidden');
      this.el.loseTitle.innerHTML = stats.cause === 'swept' ? 'THE CURRENT<br>TOOK YOU.' : 'YOUR LUNGS<br>RAN OUT.';
      this.el.loseCopy.textContent =
        stats.cause === 'swept'
          ? 'The flood current pulled you off the shelf and out into open water. Keep land under your feet when the tide turns.'
          : 'The flood caught you under the surface. Next time, raise a tower above the high-water line before you dive.';
      this.el.losePearls.textContent = stats.pearls + ' / 12';
      this.el.loseTime.textContent = fmtTime(stats.time);
      this.el.loseCause.textContent = stats.cause === 'swept' ? 'SWEPT AWAY' : 'DROWNED';
      this.el.lose.classList.remove('hidden');
    }
  }

  TB.Hud = Hud;
  TB.fmtTime = fmtTime;
})();
