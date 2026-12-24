/*
 * Screens, input and the turn loop.
 */
(function () {
  'use strict';
  const E = window.RTEngine;
  const { TRACKS, DIFFICULTY } = window.RTTracks;
  const { Game, CRASH_RULES, ITEMS } = window.RTGame;
  const ITEM_ICONS = { nitro: '⚡', oil: '🛢️', mine: '💣', jammer: '📡', shield: '🛡️', rocket: '🚀' };
  const { Renderer, drawThumb, moveLabel } = window.RTRender;
  const I18N = window.RTI18N;
  const t = I18N.t;
  /** Singular or plural, e.g. plural(n, '1 lap', '{n} laps'). */
  const plural = (n, one, many) => (n === 1 ? t(one) : t(many, { n }));
  const lapsText = (n) => plural(n, '1 lap', '{n} laps');

  const PLAYER_COLORS = ['#1d6fd8', '#e8590c', '#2a9d4b', '#8e44c9'];
  const TYPES = [
    ['off', 'Not racing'],
    ['human', 'Human'],
    ['easy', 'CPU: Easy'],
    ['medium', 'CPU: Medium'],
    ['hard', 'CPU: Hard'],
  ];
  const TYPE_SHORT = { human: '', easy: 'CPU easy', medium: 'CPU medium', hard: 'CPU hard' };
  const ARROWS = { '-1,-1': '↖', '0,-1': '↑', '1,-1': '↗', '-1,0': '←', '0,0': '•', '1,0': '→', '-1,1': '↙', '0,1': '↓', '1,1': '↘' };
  const KEYS = {
    KeyQ: [-1, -1], KeyW: [0, -1], KeyE: [1, -1],
    KeyA: [-1, 0], KeyS: [0, 0], KeyD: [1, 0],
    KeyZ: [-1, 1], KeyX: [0, 1], KeyC: [1, 1],
    Numpad7: [-1, -1], Numpad8: [0, -1], Numpad9: [1, -1],
    Numpad4: [-1, 0], Numpad5: [0, 0], Numpad6: [1, 0],
    Numpad1: [-1, 1], Numpad2: [0, 1], Numpad3: [1, 1],
    // the digit row works like the number pad, matching the move numbers
    Digit7: [-1, -1], Digit8: [0, -1], Digit9: [1, -1],
    Digit4: [-1, 0], Digit5: [0, 0], Digit6: [1, 0],
    Digit1: [-1, 1], Digit2: [0, 1], Digit3: [1, 1],
  };

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ------------------------------------------------------------ persistence

  const store = {
    get(key, fallback) {
      try { const v = localStorage.getItem('racetrack.' + key); return v ? JSON.parse(v) : fallback; }
      catch (e) { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem('racetrack.' + key, JSON.stringify(value)); } catch (e) { /* private mode */ }
    },
  };

  const defaults = {
    trackId: TRACKS[0].id,
    laps: 1,
    crashRule: 'soft',
    assist: 1,
    features: true,
    slipstream: false,
    bumping: false,
    items: false,
    hazards: true,
    rotateTwo: true,
    moveNumbers: false,
    panelFolded: false,
    players: [
      { name: 'Player 1', type: 'human' },
      { name: 'Player 2', type: 'medium' },
      { name: 'Player 3', type: 'off' },
      { name: 'Player 4', type: 'off' },
    ],
  };
  /** Stored settings may be old or damaged: keep only what makes sense. */
  function loadSettings() {
    const raw = store.get('settings', {});
    const s = Object.assign({}, defaults, raw && typeof raw === 'object' ? raw : {});
    if (!TRACKS.some((t) => t.id === s.trackId)) s.trackId = defaults.trackId;
    s.laps = [1, 2, 3].includes(Number(s.laps)) ? Number(s.laps) : defaults.laps;
    if (!Object.prototype.hasOwnProperty.call(CRASH_RULES, s.crashRule)) s.crashRule = defaults.crashRule;
    s.assist = [0, 1, 2].includes(Number(s.assist)) ? Number(s.assist) : defaults.assist;
    for (const k of ['features', 'slipstream', 'bumping', 'items', 'hazards', 'rotateTwo', 'moveNumbers', 'panelFolded']) s[k] = typeof s[k] === 'boolean' ? s[k] : defaults[k];
    const players = Array.isArray(s.players) && s.players.length === 4 ? s.players : defaults.players;
    s.players = players.map((p, i) => ({
      name: p && p.name != null ? String(p.name).slice(0, 16) : defaults.players[i].name,
      type: p && TYPES.some((t) => t[0] === p.type) ? p.type : defaults.players[i].type,
    }));
    return s;
  }
  const settings = loadSettings();
  const records = (() => {
    const r = store.get('records', {});
    const out = {};
    if (r && typeof r === 'object' && !Array.isArray(r)) {
      for (const [k, v] of Object.entries(r)) if (v && Number.isFinite(v.time)) out[k] = { time: v.time, name: String(v.name || '') };
    }
    return out;
  })();

  // ---------------------------------------------------------- track cache

  const cache = {};
  function getTrack(id, features = settings.features) {
    const key = id + (features ? '' : ':plain');
    if (!cache[key]) {
      const track = E.buildTrack(TRACKS.find((t) => t.id === id), { features });
      cache[key] = { track, solver: E.solve(track) };
    }
    return cache[key];
  }

  const FEATURE_NAMES = { boost: 'boost pads', oil: 'oil', ice: 'ice', gravel: 'gravel', pillar: 'tyre stacks', ramp: 'jump' };
  function featureList(def) {
    const set = new Set(def.path.filter((c) => c[0] === 'F').map((c) => c[1]));
    return Object.keys(FEATURE_NAMES).filter((k) => set.has(k)).map((k) => t(FEATURE_NAMES[k]));
  }

  const HAZARD_NAMES = { train: 'trains', boulder: 'boulders', sheep: 'sheep' };
  function hazardList(def) {
    const set = new Set(def.path.filter((c) => c[0] === 'H').map((c) => c[1]));
    return Object.keys(HAZARD_NAMES).filter((k) => set.has(k)).map((k) => t(HAZARD_NAMES[k]));
  }

  /** Records depend on the track, the laps and whether its features and hazards were on. */
  function recordKey(id, laps) {
    const def = TRACKS.find((t) => t.id === id);
    return id + ':' + laps + (featureList(def).length && !settings.features ? ':plain' : '') +
      (hazardList(def).length && !settings.hazards ? ':calm' : '') +
      (settings.items ? ':items' : '') + (settings.slipstream ? ':tow' : '') + (settings.bumping ? ':bump' : '');
  }

  // ------------------------------------------------------------ setup UI

  function renderTrackList() {
    const list = $('track-list');
    list.innerHTML = '';
    for (const def of TRACKS) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'track-card';
      card.setAttribute('role', 'option');
      card.dataset.id = def.id;
      card.innerHTML = `
        <canvas></canvas>
        <div class="info">
          <div class="name-row"><span class="name">${esc(t(def.name))}</span>
            <span class="diff diff-${def.difficulty}">${t(DIFFICULTY[def.difficulty])}</span></div>
          <div class="blurb">${esc(t(def.blurb))}</div>
          ${featureList(def).length || hazardList(def).length ? `<div class="chips">${featureList(def).map((f) => `<span class="chip">${f}</span>`).join('')}${hazardList(def).map((f) => `<span class="chip chip-hazard">${f}</span>`).join('')}</div>` : ''}
          <div class="stats"><span>${t('Par <b class="par">…</b> moves/lap')}</span><span class="rec"></span></div>
        </div>`;
      card.addEventListener('click', () => { settings.trackId = def.id; saveSettings(); updateTrackSelection(); });
      list.appendChild(card);
    }
    updateTrackSelection();
    drawThumbs();
  }

  /** Draw previews one at a time so the page appears immediately. */
  function drawThumbs() {
    const list = $('track-list');
    list.classList.toggle('plain', !settings.features);
    list.classList.toggle('calm', !settings.hazards);
    let i = 0;
    (function next() {
      if (i >= TRACKS.length) return;
      const def = TRACKS[i++];
      const card = list.querySelector(`[data-id="${def.id}"]`);
      const { track, solver } = getTrack(def.id);
      drawThumb(card.querySelector('canvas'), track);
      card.querySelector('.par').textContent = solver.par;
      setTimeout(next, 0);
    })();
  }

  function updateStartSummary() {
    const def = TRACKS.find((t) => t.id === settings.trackId) || TRACKS[0];
    const n = settings.players.filter((p) => p.type !== 'off').length;
    $('start-summary').textContent = `${t(def.name)} · ${lapsText(settings.laps)} · ${plural(n, '1 driver', '{n} drivers')}`;
    // who moves first only needs a choice with two cars: with three or four, rotating never gives anyone two moves in a row
    $('rotate-field').hidden = n !== 2;
  }

  function updateTrackSelection() {
    updateStartSummary();
    for (const card of document.querySelectorAll('.track-card')) {
      card.setAttribute('aria-selected', card.dataset.id === settings.trackId ? 'true' : 'false');
      const rec = records[recordKey(card.dataset.id, settings.laps)];
      card.querySelector('.rec').innerHTML = rec
        ? t('Best ({laps}) <b>{time}</b> by {name}', { laps: lapsText(settings.laps), time: num(rec.time), name: esc(rec.name) })
        : '';
    }
  }

  /** Default names follow the language; names the player typed stay as they are. */
  const DEFAULT_NAME = /^(Player|Spieler) ([1-4])$/;
  function shownName(p, i) {
    const m = DEFAULT_NAME.exec(p.name);
    return m && Number(m[2]) === i + 1 ? t('Player {n}', { n: i + 1 }) : p.name;
  }

  function renderPlayers() {
    const list = $('player-list');
    list.innerHTML = '';
    settings.players.forEach((p, i) => {
      const row = document.createElement('div');
      row.className = 'player-row' + (p.type === 'off' ? ' off' : '');
      row.innerHTML = `
        <span class="swatch" style="background:${PLAYER_COLORS[i]}"></span>
        <input type="text" maxlength="16" aria-label="${t('Name of driver {n}', { n: i + 1 })}" value="${esc(shownName(p, i))}">
        <select aria-label="${t('Driver {n}', { n: i + 1 })}">${TYPES.map(([v, l]) => `<option value="${v}"${v === p.type ? ' selected' : ''}>${t(l)}</option>`).join('')}</select>`;
      const input = row.querySelector('input');
      const select = row.querySelector('select');
      input.addEventListener('input', () => { p.name = input.value; saveSettings(); });
      select.addEventListener('change', () => {
        p.type = select.value;
        row.classList.toggle('off', p.type === 'off');
        saveSettings();
        updateStartSummary();
      });
      list.appendChild(row);
    });
  }

  function renderRules() {
    for (const b of document.querySelectorAll('#laps button')) {
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(Number(b.dataset.laps) === settings.laps));
    }
    const sel = $('crash-rule');
    sel.innerHTML = Object.entries(CRASH_RULES).map(([k, r]) => `<option value="${k}"${k === settings.crashRule ? ' selected' : ''}>${I18N.tk('rule:' + k, r.label)}</option>`).join('');
    $('assist').value = String(settings.assist);
    $('opt-features').checked = settings.features;
    $('opt-slipstream').checked = settings.slipstream;
    $('opt-bumping').checked = settings.bumping;
    $('opt-items').checked = settings.items;
    $('opt-hazards').checked = settings.hazards;
    $('opt-rotate').checked = settings.rotateTwo;
    $('opt-numbers').checked = settings.moveNumbers;
  }

  function saveSettings() { store.set('settings', settings); }

  $('laps').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    settings.laps = Number(b.dataset.laps);
    saveSettings();
    renderRules();
    updateTrackSelection();
  });
  $('crash-rule').addEventListener('change', (e) => { settings.crashRule = e.target.value; saveSettings(); });
  $('opt-features').addEventListener('change', (e) => {
    settings.features = e.target.checked;
    saveSettings();
    drawThumbs();
    updateTrackSelection();
  });
  $('opt-hazards').addEventListener('change', (e) => {
    settings.hazards = e.target.checked;
    saveSettings();
    $('track-list').classList.toggle('calm', !settings.hazards);
    updateTrackSelection();
  });
  $('opt-rotate').addEventListener('change', (e) => { settings.rotateTwo = e.target.checked; saveSettings(); });
  $('opt-numbers').addEventListener('change', (e) => {
    settings.moveNumbers = e.target.checked;
    view.numbers = settings.moveNumbers;
    saveSettings();
  });
  for (const k of ['slipstream', 'bumping', 'items']) {
    $('opt-' + k).addEventListener('change', (e) => { settings[k] = e.target.checked; saveSettings(); });
  }
  $('assist').addEventListener('change', (e) => {
    settings.assist = Number(e.target.value);
    saveSettings();
    view.assist = settings.assist;
  });

  // ------------------------------------------------------------- race

  const canvas = $('board');
  const renderer = new Renderer(canvas);
  let game = null;
  let entrants = [];
  let timer = null;
  let busy = false;
  const view = { game: null, options: null, hover: null, hint: null, anim: null, assist: settings.assist, numbers: settings.moveNumbers };

  let setupError = '';

  function startRace() {
    const active = settings.players
      .map((p, i) => ({ ...p, color: PLAYER_COLORS[i], slot: i }))
      .filter((p) => p.type !== 'off');
    if (!active.length) {
      setupError = 'Add at least one driver.';
      $('setup-error').textContent = t(setupError);
      return;
    }
    setupError = '';
    $('setup-error').textContent = '';
    entrants = active.map((p, i) => ({
      name: shownName(p, p.slot).trim() || (p.type === 'human' ? t('Player {n}', { n: p.slot + 1 }) : 'CPU ' + (p.slot + 1)),
      color: p.color,
      type: p.type,
    }));
    newGame();
  }

  function newGame() {
    clearTimeout(timer);
    const { track, solver } = getTrack(settings.trackId);
    game = new Game(track, solver, {
      laps: settings.laps, crashRule: settings.crashRule, players: entrants,
      slipstream: settings.slipstream, bumping: settings.bumping, items: settings.items,
      hazards: settings.hazards,
      order: entrants.length === 2 && !settings.rotateTwo ? 'fixed' : 'rotate',
    });
    $('item-slot').hidden = !settings.items;
    game.hadHumans = entrants.some((p) => p.type === 'human');
    view.game = game;
    view.anim = null;
    view.blast = null;
    view.rocket = null;
    view.rocketHover = null;
    view.assist = settings.assist;
    view.numbers = settings.moveNumbers;
    $('log').innerHTML = '';
    $('setup').hidden = true;
    $('race').hidden = false;
    $('dlg-results').open && $('dlg-results').close();
    $('race').classList.toggle('folded', settings.panelFolded);
    document.body.classList.toggle('board-only', settings.panelFolded);
    fitBoard(track);
    renderer.setTrack(track);
    window.scrollTo(0, 0);
    followCar(game.player, false);
    updateRaceMeta();
    log(t('Lights out on <b>{track}</b>! {laps}, par {par} moves a lap.', { track: esc(t(track.name)), laps: lapsText(settings.laps), par: solver.par }));
    beginTurn();
  }

  function updateRaceMeta() {
    if (game) $('race-meta').textContent = `${t(game.track.name)} · ${lapsText(game.laps)}`;
  }

  function showSetup() {
    clearTimeout(timer);
    game = null;
    view.game = null;
    view.blast = null;
    view.rocket = null;
    view.rocketHover = null;
    $('race').hidden = true;
    $('setup').hidden = false;
    if (thumbsStale) { thumbsStale = false; renderTrackList(); }
    document.body.classList.remove('board-only');
    if ($('dlg-results').open) $('dlg-results').close();
    updateTrackSelection();
    window.scrollTo(0, 0);
  }

  /** True when every remaining car is computer driven and a human was racing. */
  function fastForward() {
    return game.hadHumans && !game.players.some((p) => p.type === 'human' && game.isActive(p));
  }

  function beginTurn() {
    view.rocket = null;
    view.rocketHover = null;
    view.hint = null;
    view.hover = null;
    view.options = null;
    if (game.over) {
      busy = true;
      updateSide();
      render();
      showResults();
      return;
    }
    const p = game.player;
    if (p.type === 'human') {
      view.options = game.options(p);
      busy = false;
    } else {
      busy = true;
      timer = setTimeout(() => {
        const use = game.aiUseItem(p);
        if (use) { describeUse(use); updateSide(); render(); }
        const o = game.chooseAI(p);
        timer = setTimeout(() => doMove(o.ax, o.ay), use && !fastForward() ? 350 : 0);
      }, fastForward() ? 40 : 320);
    }
    updateSide();
    render();
    followCar(p);
  }

  function doMove(ax, ay) {
    const p = game.player;
    let ev;
    try { ev = game.move(ax, ay); }
    catch (e) { return; }
    busy = true;
    view.options = null;
    view.hover = null;
    view.hint = null;
    describe(ev);
    const len = Math.hypot(ev.to.x - ev.from.x, ev.to.y - ev.from.y) + (ev.impact ? 2 : 0);
    const dur = fastForward() ? 90 : Math.min(520, 200 + len * 30);
    animate(p, ev, dur, () => {
      const skipped = game.advance();
      for (const e of game.takeEvents()) describeHazardHit(e);
      for (const s of skipped) log(t('{p} sits out a turn.', { p: who(s) }));
      beginTurn();
    });
  }

  function animate(p, ev, dur, done) {
    const start = performance.now();
    view.anim = { player: p, from: ev.from, impact: ev.impact, to: ev.to, f: 0, bump: ev.bump || null };
    updateSide();
    function frame(now) {
      if (!game || view.game !== game || !view.anim) return;
      const f = Math.min(1, (now - start) / dur);
      view.anim.f = 1 - (1 - f) * (1 - f);
      render();
      if (f < 1) requestAnimationFrame(frame);
      else { view.anim = null; render(); done(); }
    }
    requestAnimationFrame(frame);
  }

  function render() { renderer.draw(view); }

  function setFolded(folded) {
    settings.panelFolded = folded;
    saveSettings();
    $('race').classList.toggle('folded', folded);
    document.body.classList.toggle('board-only', folded);
    const btn = $('btn-fold');
    btn.setAttribute('aria-expanded', String(!folded));
    btn.title = folded ? t('Show the side panel (P)') : t('Hide the side panel (P)');
    if (game) { fitBoard(game.track); renderer.resize(); render(); followCar(game.player, false); }
  }

  const TOUCH_CELL = 16; // smallest grid square on narrow screens, in CSS pixels

  /**
   * On narrow screens the grid squares stay big enough to tap: the board takes
   * the track's aspect ratio up to most of the screen height, and pans (it follows
   * the car whose turn it is) when the track doesn't fit.
   */
  function fitBoard(track) {
    const wrap = document.querySelector('.board-wrap');
    const narrow = window.matchMedia('(max-width: 980px)').matches;
    renderer.minCell = narrow ? TOUCH_CELL : 0;
    document.querySelector('.board').classList.toggle('pan', narrow);
    if (narrow && !settings.panelFolded) {
      const inner = wrap.clientWidth - 4;
      const cell = Math.max(TOUCH_CELL, inner / track.W);
      wrap.style.height = Math.round(Math.min(track.H * cell, window.innerHeight * 0.58) + 4) + 'px';
    } else {
      wrap.style.height = '';
    }
  }

  /** Scroll a panning board so that the current car and its ghost point are in view. */
  function followCar(p, smooth = true) {
    const board = document.querySelector('.board');
    if (!board.classList.contains('pan')) return;
    const c = renderer.cell;
    const gx = renderer.ox + (p.x + p.vx * 0.75) * c, gy = renderer.oy + (p.y + p.vy * 0.75) * c;
    const w = board.clientWidth, h = board.clientHeight;
    const inX = gx - board.scrollLeft, inY = gy - board.scrollTop;
    const margin = Math.max(3 * c, Math.hypot(p.vx, p.vy) * c * 0.6 + 2 * c);
    if (inX > margin && inX < w - margin && inY > margin && inY < h - margin) return;
    board.scrollTo({ left: gx - w / 2, top: gy - h / 2, behavior: smooth ? 'smooth' : 'auto' });
  }

  // -------------------------------------------------------------- log text

  function who(p) { return `<b style="color:${p.color}">${esc(p.name)}</b>`; }

  function log(html) {
    const li = document.createElement('li');
    li.innerHTML = html;
    $('log').prepend(li);
  }

  function penaltyText(ev) {
    if (ev.shielded) return t(', but the shield takes it. 🛡️');
    if (ev.dnf) return t(' and is out of the race.');
    if (game.crashRule === 'damage') return t(': {lives} left, misses {turns}.', { lives: livesText(ev.lives), turns: turnsText(ev.skip) });
    return ev.skip ? t(' and misses {turns}.', { turns: turnsText(ev.skip) }) : '.';
  }

  const livesText = (n) => plural(n, '1 life', '{n} lives');
  const turnsText = (n) => plural(n, 'a turn', '{n} turns');
  /** Numbers with one decimal, with the language's decimal sign. */
  function num(x) {
    const s = x.toFixed(1);
    return I18N.lang === 'de' ? s.replace('.', ',') : s;
  }

  /** A car hit between rounds, standing in the way of a train or boulder. */
  function describeHazardHit(e) {
    const what = e.hazard === 'train' ? '{p} is hit by the train 🚂' : '{p} is flattened by a boulder 🪨';
    log(t(what, { p: who(e.player) }) + penaltyText(e));
  }

  function describeUse(u) {
    const p = u.player;
    if (u.item === 'nitro') log(t('{p} fires up the nitro! ⚡', { p: who(p) }));
    else if (u.item === 'oil') log(t('{p} drops an oil slick. 🛢️', { p: who(p) }));
    else if (u.item === 'mine') log(t('{p} lays a mine. 💣', { p: who(p) }));
    else if (u.item === 'jammer') log(t('{p} jams {q}: no steering next move! 📡', { p: who(p), q: who(u.target) }));
    else if (u.item === 'rocket') {
      if (!u.hits.length) log(t('{p} fires a rocket 🚀 … and hits nothing.', { p: who(p) }));
      for (const h of u.hits) log(t("{q} is hit by {p}'s rocket 🚀", { p: who(p), q: who(h.car) }) + penaltyText(h));
      blast(u);
    }
  }

  /** The rocket's flight and explosion, drawn over the board for a moment. */
  function blast(u) {
    const start = performance.now(), dur = fastForward() ? 200 : 700;
    view.blast = { from: u.from, x: u.target.x, y: u.target.y, f: 0 };
    const owner = game;
    (function frame(now) {
      if (!view.blast) return;
      if (game !== owner) { view.blast = null; return; }
      view.blast.f = Math.min(1, (now - start) / dur);
      if (view.blast.f >= 1) view.blast = null;
      render();
      if (view.blast) requestAnimationFrame(frame);
    })(start);
  }

  function aiming() { return !!view.rocket; }

  function stopAiming() {
    if (!view.rocket) return;
    view.rocket = null;
    view.rocketHover = null;
    updateSide();
    render();
  }

  function fireRocket(target) {
    const p = game.player;
    const u = game.useItem(target);
    view.rocket = null;
    view.rocketHover = null;
    if (!u) { updateSide(); render(); return; }
    describeUse(u);
    if (game.over) { beginTurn(); return; }
    view.options = game.options(p);
    view.hint = null;
    view.hover = null;
    updateSide();
    render();
  }

  function useItem() {
    if (!game || busy || game.over || game.player.type !== 'human') return;
    if (game.player.item === 'rocket') {
      // the rocket needs a target: show where it can go off
      if (aiming()) { stopAiming(); return; }
      if (!game.canUseItem(game.player)) return;
      view.rocket = game.rocketTargets(game.player);
      view.rocketHover = null;
      view.hover = null;
      updateSide();
      render();
      return;
    }
    const u = game.useItem();
    if (!u) return;
    describeUse(u);
    view.options = game.options(game.player);
    view.hint = null;
    view.hover = null;
    updateSide();
    render();
  }

  const PICKUP = { nitro: 'a nitro', oil: 'an oil drop', mine: 'a mine', jammer: 'a jammer', shield: 'a shield', rocket: 'a rocket' };

  function describe(ev) {
    const p = ev.player;
    const P = who(p);
    if (ev.pickup) log(t('{p} picks up {item} {icon}', { p: P, item: t(PICKUP[ev.pickup]), icon: ITEM_ICONS[ev.pickup] }));
    if (ev.mine) log(t('{p} drives over a mine! 💣', { p: P }));
    if (ev.shielded) log(t("{p}'s shield takes the hit. 🛡️", { p: P }));
    if (ev.bump && ev.bump.shielded) log(t("{p}'s shield takes the hit. 🛡️", { p: who(ev.bump.car) }));
    if (ev.jumped) log(t('{p} flies over the gap!', { p: P }));
    if (ev.tow) log(t("{p} catches {q}'s slipstream: +1 speed.", { p: P, q: who(ev.tow) }));
    if (ev.bump) {
      const b = ev.bump, Q = who(b.car);
      if (b.off) {
        const where = b.mine ? 'onto a mine 💣' : b.into ? 'into the ' + b.into : 'off the track';
        log(t('{p} shoves {q} {where}!', { p: P, q: Q, where: t(where) }) + (b.dnf ? t(' {q} is out.', { q: Q }) : ''));
      }
      if (b.finished) log(t('{q} is shoved over the line and takes the chequered flag! 🏁', { q: Q }));
      else log(t(b.dnf ? '{p} bumps {q}, who is out of lives.' : '{p} bumps {q}.', { p: P, q: Q }));
      if (b.selfOut) log(t('{p} is out of lives too.', { p: P }));
      if (!b.off && b.surface === E.SURF.gravel) log(t('{q} is shoved into the gravel.', { q: Q }));
    }
    if (ev.surface === E.SURF.boost) log(t('{p} hits a boost pad.', { p: P }));
    else if (ev.surface === E.SURF.gravel) log(t('{p} beaches it in the gravel.', { p: P }));
    else if (ev.surface === E.SURF.oil && (p.vx || p.vy)) log(t('{p} slides onto oil.', { p: P }));
    if (ev.finished) {
      log(t('{p} takes the chequered flag after {t} moves!', { p: P, t: num(p.finishTime) }));
    } else {
      for (const l of ev.laps) log(t('{p} completes lap {l} of {n}.', { p: P, l, n: game.laps }));
    }
    if (ev.hazard === 'train') log(t('{p} drives into the passing train! 🚂', { p: P }));
    else if (ev.hazard === 'boulder') log(t('{p} runs into a boulder! 🪨', { p: P }));
    else if (ev.hazard === 'sheep') log(t('{p} hits a sheep! 🐑 It trots off, unharmed.', { p: P }));
    if (ev.crash && !ev.finished && !ev.shielded) {
      const s = num(Math.hypot(ev.ghost.x - ev.from.x, ev.ghost.y - ev.from.y));
      if (ev.dnf) log(t(ev.hazard || ev.mine ? '{p} crashes at speed {s} and is out of the race.' : '{p} hits the wall at speed {s} and is out of the race.', { p: P, s }));
      else if (game.crashRule === 'damage') log(t('{p} crashes at speed {s}: {lives} left, misses {turns}.', { p: P, s, lives: livesText(ev.lives), turns: turnsText(ev.skip) }));
      else log(t('{p} crashes at speed {s} and misses {turns}.', { p: P, s, turns: turnsText(ev.skip) }));
    }
  }

  // ---------------------------------------------------------- side panel

  /** The compact turn strip shown on the board while the side panel is folded away. */
  function updateMini() {
    const mini = $('mini-banner');
    const p = game.player;
    if (game.over) {
      const w = game.standings()[0];
      mini.style.borderLeftColor = w.finished ? w.color : 'var(--ink)';
      mini.innerHTML = `<b>${w.finished ? t('{name} wins!', { name: esc(w.name) }) : t('Race over')}</b>`;
      return;
    }
    mini.style.borderLeftColor = p.color;
    const st = t('lap {l}/{n} · speed ({vx}, {vy})', { l: Math.min(p.lap + 1, game.laps), n: game.laps, vx: p.vx, vy: p.vy });
    const head = p.type === 'human' && !view.anim ? t('{name}, your move', { name: esc(p.name) }) : esc(p.name);
    const note = p.type === 'human' && !view.anim ? surfaceNote(p) : '';
    const item = game.items && p.type === 'human' && (p.item || p.nitro)
      ? ` · ${p.nitro ? t('⚡ nitro on') : ITEM_ICONS[p.item] + ' ' + t(ITEMS[p.item].label) + (p.item === 'shield' ? '' : ' (U)')}` : '';
    mini.innerHTML = `<b style="color:${p.color}">${head}</b> · ${st}${item}${note ? `<div class="note">${note}</div>` : ''}`;
  }

  function surfaceNote(p) {
    const s = E.surfaceAt(game.track, p.x, p.y);
    if (p.jammed && (p.vx || p.vy)) return t("You've been jammed: no steering this turn!");
    if ((s === E.SURF.oil || game.oilAt(p.x, p.y)) && (p.vx || p.vy)) return t("You're on oil: no steering this turn!");
    if (s === E.SURF.ice) return t("You're on ice: no diagonal steering.");
    if (s === E.SURF.ramp) return t("You're on the ramp: fast enough and you fly over the gap.");
    for (const v of game.hazardView()) {
      const f = v.h.f;
      const near = Math.hypot(p.x - f.cx, p.y - f.cy) < 16;
      if (v.h.type === 'train' && near) {
        if (v.closed) return plural(v.change, 'Train passing: the crossing opens in 1 round.', 'Train passing: the crossing opens in {n} rounds.');
        if (v.change <= 2) return t(v.change === 1 ? 'Train coming! The crossing closes next round.' : 'Train coming! The crossing closes in 2 rounds.');
      }
      if (v.h.type === 'boulder' && (v.at || v.next) && p.vx * f.hx + p.vy * f.hy >= 0) {
        const b = v.at || v.next;
        if (Math.hypot(p.x - b.x, p.y - b.y) < 14) return t('Boulder rolling your way: the dashed ring shows where it will be next round.');
      }
    }
    return '';
  }

  function statusLine(p) {
    if (p.finished) return `<span class="good">${t('Finished in {t}', { t: num(p.finishTime) })}</span> · ${plural(p.crashes, '1 crash', '{n} crashes')}`;
    if (p.dnf) return `<span class="bad">${t('Out of the race')}</span>`;
    const parts = [t('Lap {l}/{n}', { l: Math.min(p.lap + 1, game.laps), n: game.laps }), t('speed {s}', { s: num(Math.hypot(p.vx, p.vy)) }), plural(p.turns, '1 move', '{n} moves')];
    if (p.skip) parts.push(`<span class="bad">${plural(p.skip, 'misses 1 turn', 'misses {n} turns')}</span>`);
    if (game.crashRule === 'damage') parts.unshift(`<span class="lives">${'♥'.repeat(p.lives)}${'♡'.repeat(Math.max(0, 3 - p.lives))}</span>`);
    return parts.join(' · ');
  }

  function updateSide() {
    if (!game) return;
    const banner = $('turn-banner');
    const p = game.player;
    if (game.over) {
      const winner = game.standings()[0];
      banner.style.borderLeftColor = winner.finished ? winner.color : 'var(--ink)';
      banner.innerHTML = winner.finished
        ? `<div class="who">${t('{name} wins!', { name: esc(winner.name) })}</div><div class="what">${t('Race over.')}</div>`
        : `<div class="who">${t('Race over')}</div><div class="what">${t('Nobody made it to the finish.')}</div>`;
    } else {
      banner.style.borderLeftColor = p.color;
      const lap = t('Lap {l} of {n}', { l: Math.min(p.lap + 1, game.laps), n: game.laps });
      const speed = t('speed ({vx}, {vy})', { vx: p.vx, vy: p.vy });
      if (view.anim) {
        banner.innerHTML = `<div class="who" style="color:${p.color}">${esc(p.name)}</div><div class="what">${lap} · ${speed}</div>`;
      } else if (p.type === 'human') {
        const note = surfaceNote(p);
        banner.innerHTML = `<div class="who" style="color:${p.color}">${t('{name}, your move', { name: esc(p.name) })}</div><div class="what">${lap} · ${speed}</div>` +
          (note ? `<div class="note">${note}</div>` : '');
      } else {
        banner.innerHTML = `<div class="who" style="color:${p.color}">${esc(p.name)}</div><div class="what">${t('{type} is thinking… · {lap}', { type: t(TYPE_SHORT[p.type]), lap })}</div>`;
      }
    }

    updateMini();

    $('standings').innerHTML = game.standings().map((q, i) => `
      <li class="${q === p && !game.over ? 'current' : ''}">
        <span class="pos">${q.dnf ? '–' : i + 1}</span>
        <span class="dot" style="background:${q.color}"></span>
        <span><div class="nm">${esc(q.name)}${q.item ? `<span class="it" title="${t(ITEMS[q.item].label)}">${ITEM_ICONS[q.item]}</span>` : ''}<small>${t(TYPE_SHORT[q.type])}</small></div>
        <div class="st">${statusLine(q)}</div></span>
      </li>`).join('');

    updatePad();
    updateItemSlot();
    const human = !game.over && p.type === 'human' && !busy;
    $('btn-hint').disabled = !human || view.assist === 0;
    canvas.classList.toggle('pick', human);
  }

  function updateItemSlot() {
    const mini = $('btn-use-mini');
    if (!game.items) { mini.hidden = true; return; }
    const p = game.player;
    const slot = $('item-slot');
    const it = p.item ? ITEMS[p.item] : null;
    slot.classList.toggle('empty', !it && !p.nitro);
    $('item-icon').textContent = p.nitro ? '⚡' : it ? ITEM_ICONS[p.item] : '?';
    $('item-name').textContent = p.nitro ? t('Nitro on!') : it ? t(it.label) : t('No item');
    $('item-help').textContent = p.nitro ? t('This move you can steer by up to 2 squares.') : it ? t(it.help) : t('Drive through a ? box to get one.');
    const human = !game.over && p.type === 'human' && !busy;
    $('btn-use').hidden = !it || p.item === 'shield';
    $('btn-use').disabled = !human || !game.canUseItem(p);
    $('btn-use-label').textContent = aiming() ? t('Cancel') : t('Use');
    if (aiming()) $('item-help').textContent = t('Click a highlighted point to fire. Every car on it or next to it crashes.');
    else if (p.item === 'rocket' && !game.canUseItem(p)) {
      $('item-help').textContent = p.vx || p.vy ? t('Nothing to aim at: the track ends right in front of you.') : t('Fires along your direction of travel, so get moving first.');
    }
    if (aiming() && pointerType === 'touch') $('item-help').textContent = t('Tap a highlighted point to see the blast, tap it again to fire.');
    // the same button on the board, for when the side panel is folded away
    mini.hidden = $('btn-use').hidden || !human;
    mini.disabled = $('btn-use').disabled;
    $('btn-use-mini-icon').textContent = it ? ITEM_ICONS[p.item] : '';
    $('btn-use-mini-label').textContent = aiming() ? t('Cancel') : t(it ? it.label : 'Use');
    mini.title = $('item-help').textContent;
  }

  function renderPad() {
    const pad = $('pad');
    pad.innerHTML = '';
    for (let ay = -1; ay <= 1; ay++) {
      for (let ax = -1; ax <= 1; ax++) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = ARROWS[ax + ',' + ay];
        const num = document.createElement('span');
        num.className = 'pad-num';
        num.textContent = moveLabel(ax, ay);
        b.appendChild(num);
        b.dataset.ax = ax;
        b.dataset.ay = ay;
        b.setAttribute('aria-label', ax === 0 && ay === 0 ? t('Keep speed') : t('Steer {a}', { a: ARROWS[ax + ',' + ay] }));
        b.addEventListener('click', () => pick(ax, ay));
        b.addEventListener('mouseenter', () => {
          const o = findOption(ax, ay);
          if (o && !o.locked && !o.occupied) { view.hover = o; render(); }
        });
        b.addEventListener('mouseleave', () => { view.hover = null; render(); });
        pad.appendChild(b);
      }
    }
  }

  function findOption(ax, ay) {
    return view.options ? view.options.find((o) => o.ax === ax && o.ay === ay) : null;
  }

  function updatePad() {
    $('pad').classList.toggle('numbered', !!view.numbers);
    for (const b of $('pad').children) {
      const o = findOption(Number(b.dataset.ax), Number(b.dataset.ay));
      b.disabled = !o || busy || o.occupied || o.locked;
      b.classList.toggle('crash', !!o && o.crash && view.assist >= 1);
      b.classList.toggle('doomed', !!o && o.doomed && view.assist >= 2);
      b.classList.toggle('hint', !!o && !!view.hint && view.hint.ax === o.ax && view.hint.ay === o.ay);
      b.classList.toggle('bump', !!o && !!o.bump);
      b.classList.toggle('tow', !!o && !!o.tow && !o.crash);
    }
  }

  function pick(ax, ay) {
    if (!game || busy || game.over || game.player.type !== 'human') return;
    const o = findOption(ax, ay);
    if (!o || o.occupied || o.locked) return;
    if (aiming()) { view.rocket = null; view.rocketHover = null; }
    doMove(ax, ay);
  }

  // ------------------------------------------------------------ results

  function showResults() {
    const st = game.standings();
    const track = game.track;
    $('results-title').textContent = st[0].finished ? t('{name} wins!', { name: st[0].name }) : t('Race over');
    $('results-sub').textContent = t('{track} · {laps} · par {par} moves', { track: t(track.name), laps: lapsText(game.laps), par: game.solver.par * game.laps });
    $('results-body').innerHTML = st.map((p, i) => `
      <tr><td>${p.finished ? i + 1 : '–'}</td>
      <td><span class="dot" style="background:${p.color}"></span>${esc(p.name)} <small style="color:var(--muted)">${t(TYPE_SHORT[p.type])}</small></td>
      <td>${p.finished ? t('{t} moves', { t: num(p.finishTime) }) : t('DNF')}</td>
      <td>${p.crashes}</td></tr>`).join('');

    // Track records (human drivers only).
    const key = recordKey(track.id, game.laps);
    const best = st.filter((p) => p.finished && p.type === 'human')[0];
    let note = '';
    if (best) {
      const old = records[key];
      if (!old || best.finishTime < old.time - 1e-9) {
        records[key] = { time: best.finishTime, name: best.name };
        store.set('records', records);
        note = old
          ? t('🏆 New best human time: {t} by {name} (old: {o} by {oname}).', { t: num(best.finishTime), name: best.name, o: num(old.time), oname: old.name })
          : t('🏆 {name} sets the first best human time on this track: {t}.', { name: best.name, t: num(best.finishTime) });
      } else {
        note = t('Best human time on this track: {o} by {oname}.', { o: num(old.time), oname: old.name });
      }
    }
    $('results-note').textContent = note;
    setTimeout(() => { if (game && game.over && !$('dlg-results').open) $('dlg-results').showModal(); }, 500);
  }

  // ------------------------------------------------------------- events

  function optionAt(e) {
    const rect = canvas.getBoundingClientRect();
    const g = renderer.toGrid(e.clientX - rect.left, e.clientY - rect.top);
    let best = null, bd = 0.5;
    for (const o of view.options || []) {
      const d = Math.hypot(o.x - g.x, o.y - g.y);
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }

  function rocketTargetAt(e) {
    const rect = canvas.getBoundingClientRect();
    const g = renderer.toGrid(e.clientX - rect.left, e.clientY - rect.top);
    let best = null, bd = 0.6;
    for (const q of view.rocket.points) {
      const d = Math.hypot(q.x - g.x, q.y - g.y);
      if (d < bd) { bd = d; best = q; }
    }
    return best;
  }

  // a tap also sends a mouse move: remember what kind of pointer is in use
  let pointerType = 'mouse';
  for (const ev of ['pointerdown', 'pointermove']) canvas.addEventListener(ev, (e) => { pointerType = e.pointerType || 'mouse'; });

  canvas.addEventListener('mousemove', (e) => {
    if (aiming() && !busy) {
      if (pointerType === 'touch') return;
      const q = rocketTargetAt(e);
      if (q !== view.rocketHover) { view.rocketHover = q; render(); }
      return;
    }
    if (!view.options || busy) return;
    const o = optionAt(e);
    if (o !== view.hover) { view.hover = o && !o.occupied && !o.locked ? o : null; render(); }
  });
  canvas.addEventListener('mouseleave', () => {
    if (pointerType === 'touch') return;
    if (view.hover || view.rocketHover) { view.hover = null; view.rocketHover = null; render(); }
  });
  canvas.addEventListener('click', (e) => {
    if (aiming() && !busy) {
      const q = rocketTargetAt(e);
      if (!q) return;
      // with a mouse the blast preview follows the pointer; a finger first picks the point, then fires
      if (pointerType === 'touch' && view.rocketHover !== q) { view.rocketHover = q; render(); return; }
      fireRocket(q);
      return;
    }
    if (!view.options || busy) return;
    const o = optionAt(e);
    if (o) pick(o.ax, o.ay);
  });

  function showHint() {
    if (!game || busy || game.over || game.player.type !== 'human' || view.assist === 0) return;
    view.hint = game.bestOption();
    updatePad();
    render();
  }

  document.addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (document.querySelector('dialog[open]')) return;
    if (e.target.closest('input, select, textarea')) return;
    if ($('race').hidden) return;
    if (e.code === 'KeyH') { showHint(); e.preventDefault(); return; }
    if (e.code === 'KeyP') { setFolded(!settings.panelFolded); e.preventDefault(); return; }
    if (e.code === 'KeyU') { useItem(); e.preventDefault(); return; }
    if (e.code === 'Escape' && aiming()) { stopAiming(); e.preventDefault(); return; }
    const k = KEYS[e.code];
    if (k) { pick(k[0], k[1]); e.preventDefault(); }
  });

  $('btn-start').addEventListener('click', startRace);
  $('btn-fold').addEventListener('click', () => setFolded(!settings.panelFolded));
  $('btn-hint').addEventListener('click', showHint);
  $('btn-use').addEventListener('click', useItem);
  $('btn-use-mini').addEventListener('click', useItem);
  /**
   * Restart and New race throw a race away: while a human is still racing,
   * the first click only arms the button ("Sure?") for a few seconds.
   */
  function guarded(btn, action) {
    let armed = null;
    const label = () => I18N.tk(btn.dataset.i18n, btn.dataset.en || btn.textContent);
    btn.addEventListener('click', () => {
      const racing = game && !game.over && game.players.some((p) => p.type === 'human' && p.turns > 0 && game.isActive(p));
      if (!racing || armed) {
        clearTimeout(armed); armed = null;
        btn.innerHTML = label(); btn.classList.remove('armed');
        action();
        return;
      }
      btn.textContent = t('Sure?');
      btn.classList.add('armed');
      armed = setTimeout(() => { armed = null; btn.innerHTML = label(); btn.classList.remove('armed'); }, 2500);
    });
    // a language switch rewrites the label: disarm, so the next click asks again
    I18N.onChange(() => { clearTimeout(armed); armed = null; btn.classList.remove('armed'); btn.innerHTML = label(); });
  }
  guarded($('btn-restart'), newGame);
  guarded($('btn-new'), showSetup);
  document.querySelector('.brand').addEventListener('click', (e) => {
    e.preventDefault();
    if (!game) return;
    if (settings.panelFolded && !game.over) setFolded(false); // so the "Sure?" can be seen
    $('btn-new').click(); // asks "Sure?" mid-race
  });
  $('btn-results-again').addEventListener('click', () => { $('dlg-results').close(); newGame(); });
  $('btn-results-new').addEventListener('click', showSetup);
  $('btn-results-view').addEventListener('click', () => $('dlg-results').close());
  $('btn-rules').addEventListener('click', () => $('dlg-rules').showModal());
  $('btn-rules-close').addEventListener('click', () => $('dlg-rules').close());
  for (const d of document.querySelectorAll('dialog')) {
    d.addEventListener('click', (e) => {
      if (e.target !== d) return;
      const r = d.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
    });
  }

  let resizeQueued = false, lastW = window.innerWidth, lastH = window.innerHeight, thumbTimer = null;
  window.addEventListener('resize', () => {
    const w = window.innerWidth, h = window.innerHeight;
    // on phones the URL bar comes and goes while scrolling: ignore small height-only changes
    const narrow = window.matchMedia('(max-width: 980px)').matches;
    if (narrow && w === lastW && Math.abs(h - lastH) < 160) return;
    const widthChanged = w !== lastW;
    lastW = w; lastH = h;
    if (!game) {
      if (widthChanged && !$('setup').hidden) { clearTimeout(thumbTimer); thumbTimer = setTimeout(drawThumbs, 150); }
      return;
    }
    if (resizeQueued) return;
    resizeQueued = true;
    requestAnimationFrame(() => {
      resizeQueued = false;
      if (!game) return;
      fitBoard(game.track); renderer.resize(); render(); followCar(game.player, false);
    });
  });

  // ------------------------------------------------------------- language

  let thumbsStale = false;

  /**
   * Key caps in the help text show what is printed on the player's keyboard
   * (moves are bound to key positions: QWE/ASD/ZXC on QWERTY is QWE/ASD/YXC on
   * a German keyboard).
   */
  let layout = null;
  function updateKeyLabels() {
    for (const k of document.querySelectorAll('kbd[data-code]')) {
      const c = k.dataset.code;
      const label = layout && layout.get(c);
      k.textContent = label ? label.toUpperCase() : c === 'KeyZ' && I18N.lang === 'de' ? 'Y' : c.slice(3);
    }
  }
  if (navigator.keyboard && navigator.keyboard.getLayoutMap) {
    navigator.keyboard.getLayoutMap().then((m) => { layout = m; updateKeyLabels(); }, () => {});
  }

  function updateLangButton() {
    const other = I18N.lang === 'de' ? 'en' : 'de';
    const b = $('btn-lang');
    b.textContent = I18N.LANGS[other];
    b.lang = other;
    b.setAttribute('aria-label', other === 'de' ? 'Auf Deutsch umstellen' : 'Switch to English');
    b.dataset.lang = other;
  }
  $('btn-lang').addEventListener('click', () => I18N.setLang($('btn-lang').dataset.lang));
  I18N.onChange(() => {
    updateLangButton();
    updateKeyLabels();
    view.hover = null;
    // previews can't be measured while the setup screen is hidden: redraw them when it's back
    if ($('setup').hidden) thumbsStale = true;
    else renderTrackList();
    if (setupError) $('setup-error').textContent = t(setupError);
    renderPlayers();
    renderRules();
    renderPad();
    $('btn-fold').title = settings.panelFolded ? t('Show the side panel (P)') : t('Hide the side panel (P)');
    if (game) { updateRaceMeta(); updateSide(); }
  });

  // --------------------------------------------------------------- init

  I18N.apply();
  updateLangButton();
  updateKeyLabels();
  $('btn-fold').title = t('Hide the side panel (P)');
  renderTrackList();
  renderPlayers();
  renderRules();
  renderPad();
  if (!store.get('seenRules', false)) {
    store.set('seenRules', true);
    $('dlg-rules').showModal();
  }
})();
