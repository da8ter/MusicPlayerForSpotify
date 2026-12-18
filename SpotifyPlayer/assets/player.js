/* Musikplayer für Spotify – Player wie in den Musik-Apps: Mini-Player über den Reitern bzw. unten
   im Inhalt; ein Tipp öffnet „Läuft gerade“ mit großem Cover, Steuerung, Lautstärke, Geräteauswahl
   (Spotify Connect) und der Warteschlange. Breit steht die Warteschlange daneben. */
(function () {
  'use strict';
  const AMP = window.AMP;
  const ui = window.AMPUI;
  const { $, T, esc, fmt, notice } = ui;
  const svg = window.AMPIcons.svg;
  // Gefüllter Teil der eigenen Schieberegler (CSS: --fill)
  const setFill = el => el.style.setProperty('--fill', ((el.value - el.min) / (el.max - el.min) * 100) + '%');
  const DEVICE_ICONS = { Computer: 'laptop', Smartphone: 'mobile', Tablet: 'tablet', Speaker: 'speaker', TV: 'tv', AVR: 'speaker', STB: 'tv', AudioDongle: 'speaker', GameConsole: 'gamepad', CastVideo: 'tv', CastAudio: 'speaker', Automobile: 'car', tile: 'house' };
  let seeking = false;
  let queueShown = false;

  // ── Name der Kachel als Spotify-Connect-Gerät: selbst vergeben (je Browser bzw. App gespeichert)
  // oder Instanzname plus Gerätetyp („Symcon · iPhone“); den echten Gerätenamen geben Browser nicht heraus ──
  const NAME_KEY = 'symconSpotifyDeviceName';
  const storedName = () => { try { return String(localStorage.getItem(NAME_KEY) || '').trim(); } catch (e) { return ''; } };
  function platform() {
    const ua = navigator.userAgent || '';
    if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad';
    if (/iPhone|iPod/.test(ua)) return 'iPhone';
    if (/Android/.test(ua)) return 'Android';
    if (/CrOS/.test(ua)) return 'ChromeOS';
    if (/Windows/.test(ua)) return 'Windows';
    if (/Macintosh/.test(ua)) return 'Mac';
    if (/Linux/.test(ua)) return 'Linux';
    return '';
  }
  async function autoName() {
    let kind = platform();
    // Android: Chrome und Edge nennen auf Nachfrage das Modell („Pixel 8“)
    if (kind === 'Android' && navigator.userAgentData && navigator.userAgentData.getHighEntropyValues) {
      try { kind = (await navigator.userAgentData.getHighEntropyValues(['model'])).model || kind; } catch (e) { /* Typ genügt */ }
    }
    const base = AMP.cfg.playerName || 'Symcon';
    return kind ? base + ' · ' + kind : base;
  }
  async function deviceName() { return (storedName() || await autoName()).slice(0, 64); }

  // Spotify übernimmt den Namen nur beim Verbinden des Players, also beim nächsten Laden der Visualisierung
  async function renameDevice() {
    const sheet = $('sheet');
    sheet.innerHTML = '';
    const box = document.createElement('div');
    box.className = 'sheet-box';
    box.innerHTML = '<div class="sheet-title">' + esc(T('Name this device')) + '</div>';
    const form = document.createElement('div');
    form.className = 'sheet-new';
    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 64;
    input.value = storedName();
    input.placeholder = await autoName();
    form.appendChild(input);
    const save = document.createElement('button');
    save.className = 'primary';
    save.textContent = T('Save');
    save.onclick = () => {
      try {
        if (input.value.trim()) localStorage.setItem(NAME_KEY, input.value.trim());
        else localStorage.removeItem(NAME_KEY);
        notice(T('The new name applies after reloading the visualization'));
      } catch (e) { notice(T('Could not save')); }
      sheet.hidden = true;
    };
    form.appendChild(save);
    box.appendChild(form);
    box.insertAdjacentHTML('beforeend', '<p class="empty">' + esc(T('Leave empty for the automatic name')) + '</p>');
    const cancel = document.createElement('button');
    cancel.className = 'sheet-item sheet-cancel';
    cancel.textContent = T('Cancel');
    cancel.onclick = () => { sheet.hidden = true; };
    box.appendChild(cancel);
    sheet.appendChild(box);
    if (window.AMPScroll) window.AMPScroll.bind(box);
    sheet.onclick = e => { if (e.target === sheet) sheet.hidden = true; };
    sheet.hidden = false;
    input.focus();
  }

  // ── Öffnen und Schließen ──
  function openPlayer() {
    $('np').classList.add('open');
    $('np').setAttribute('aria-hidden', 'false');
    updateLove(loveWanted);
    renderQueue(true);
  }
  function closePlayer() {
    $('np').classList.remove('open');
    $('np').setAttribute('aria-hidden', 'true');
  }
  function showQueue(on) {
    queueShown = on;
    $('np').classList.toggle('show-queue', on);
    $('bQueue').classList.toggle('on', on);
    renderQueue(true);
  }

  // ── Gefällt mir (gespeicherter Titel) für den laufenden Titel ──
  let loveFor = '';
  let loved = false;
  function renderLove() {
    $('bLove').classList.toggle('on', loved);
    $('bLove').setAttribute('aria-pressed', loved ? 'true' : 'false');
  }
  let loveWanted = '';
  function updateLove(id) {
    $('bLove').hidden = !id;
    $('bMore').hidden = !id;
    loveWanted = id;
    // Erst fragen, wenn „Läuft gerade“ offen ist: sonst eine Abfrage je Titelwechsel in jeder Kachel
    if (id === loveFor || (id && !$('np').classList.contains('open'))) return;
    loveFor = id;
    loved = false;
    renderLove();
    if (id) window.AMPActions.inLibrary({ type: 'track', id, uri: 'spotify:track:' + id }).then(value => { if (loveFor === id) { loved = value === true; renderLove(); } });
  }

  // ── Zustand zeichnen ──
  let coverShown = null;
  let playShown = null;
  let lastState = AMP.state();
  function renderState() {
    const s = AMP.state();
    lastState = s;
    const item = s.item;
    const title = item ? item.name || '' : T('Nothing playing');
    const sub = item ? [item.artist, item.album].filter(Boolean).join(' · ') : '';
    $('title').textContent = title;
    $('subtitle').textContent = sub;
    $('miniTitle').textContent = title;
    $('miniSub').textContent = item ? item.artist || '' : '';
    // Ohne Titel kein Mini-Player (wie in der App)
    document.documentElement.classList.toggle('no-mini', !item);
    const art = AMP.artwork(item && item.images, 640);
    if (art !== coverShown) {
      coverShown = art;
      const css = art ? 'url("' + art.replace(/"/g, '%22') + '")' : '';
      $('cover').style.backgroundImage = css;
      $('npBackdrop').style.backgroundImage = css;
      $('miniCover').style.backgroundImage = art ? 'url("' + AMP.artwork(item.images, 96).replace(/"/g, '%22') + '")' : '';
      ui.coverColor(item && item.images).then(color => {
        if (coverShown !== art) return;
        if (color) document.documentElement.style.setProperty('--np-color', color);
        else document.documentElement.style.removeProperty('--np-color');
      });
    }
    if (playShown !== s.playing) {
      playShown = s.playing;
      const playIcon = svg(s.playing ? 'pause' : 'play');
      $('bPlay').innerHTML = playIcon;
      $('miniPlay').innerHTML = playIcon;
      $('bPlay').title = $('miniPlay').title = T(s.playing ? 'Pause' : 'Play');
    }
    $('np').classList.toggle('playing', s.playing);
    // Lautstärke nur, wenn das Gerät eine meldet (iPhone und iPad lassen Webseiten nicht an die eigene)
    document.documentElement.classList.toggle('no-volume', s.volume === null);
    if (s.volume !== null && document.activeElement !== $('volume')) $('volume').value = s.volume;
    setFill($('volume'));
    // Geräteknopf mit dem üblichen Streaming-Symbol, daneben der Name des Geräts (eigene Kachel ohne Namen)
    $('deviceIcon').innerHTML = svg('stream');
    $('deviceName').textContent = s.deviceId && !s.local ? s.deviceName : '';
    $('bDevices').classList.toggle('on', !!s.deviceId && !s.local);
    // Seitenleiste: wo es gerade spielt (eigene Kachel als „Diese Kachel“)
    $('sideDevicesLabel').textContent = s.deviceId && !s.local ? s.deviceName : s.local ? T('This tile') : T('Devices');
    $('sideDevices').classList.toggle('on', !!s.deviceId && !s.local);
    $('topDevices').classList.toggle('on', !!s.deviceId && !s.local);
    $('topDevices').title = $('sideDevicesLabel').textContent;
    updateLove(item && item.type === 'track' ? item.id : '');
    renderTime();
  }

  // Fortschritt aus dem letzten Zustand plus verstrichener Zeit
  function renderTime() {
    if (seeking) return;
    const s = lastState;
    const position = Math.min(s.duration, s.position + (s.playing ? Date.now() - s.at : 0));
    $('tCur').textContent = fmt(position / 1000);
    $('tDur').textContent = '-' + fmt(Math.max(0, s.duration - position) / 1000);
    $('seek').value = s.duration ? Math.round(position / s.duration * 1000) : 0;
    setFill($('seek'));
    // Mini-Player: Zeitleiste; beim Titelwechsel ohne Übergang zurück an den Anfang
    const bar = $('miniTime');
    const ratio = s.duration ? Math.min(1, position / s.duration) : 0;
    bar.style.transition = ratio < lastRatio ? 'none' : '';
    bar.style.transform = 'scaleX(' + ratio.toFixed(4) + ')';
    lastRatio = ratio;
  }
  let lastRatio = 0;

  // ── Warteschlange: „Als Nächstes“ mit Zufall und Wiederholen im Kopf (Spotify liefert sie nur lesend) ──
  // Abgefragt wird sie nur, wenn sie zu sehen ist und sich Titel, Kontext, Zufall oder Gerät geändert haben:
  // Zustandsmeldungen kommen oft, das Abruflimit teilen sich alle Installationen.
  let queueBusy = false;
  let queueFor = '';
  const queueKey = s => [s.item && s.item.id, s.context, s.shuffle, s.repeat, s.deviceId, !!s.sonos].join('|');
  async function renderQueue(force) {
    const head = $('queueHead');
    const list = $('queueList');
    if (!$('np').classList.contains('open') || queueBusy || !ui.signedIn() || !$('queue').getClientRects().length) return;
    const s = AMP.state();
    const key = queueKey(s);
    if (!force && key === queueFor) return;
    queueFor = key;
    head.innerHTML = '<b>' + esc(T('Up Next')) + '</b>';
    const shuffle = document.createElement('button');
    shuffle.className = 'queue-toggle' + (s.shuffle ? ' on' : '');
    shuffle.title = T('Shuffle');
    shuffle.innerHTML = svg('shuffle');
    shuffle.onclick = () => AMP.run('shuffle', { value: !AMP.state().shuffle });
    const repeat = document.createElement('button');
    repeat.className = 'queue-toggle' + (s.repeat !== 0 ? ' on' : '');
    repeat.title = T('Repeat');
    repeat.innerHTML = svg(s.repeat === 2 ? 'repeatOne' : 'repeat');
    // aus → alle → Titel → aus (Symcon-Werte 0, 1, 2)
    repeat.onclick = () => AMP.run('repeat', { value: (AMP.state().repeat + 1) % 3 });
    head.appendChild(shuffle);
    head.appendChild(repeat);
    queueBusy = true;
    try {
      // Sonos-Raum als Ziel: dessen Warteschlange (Kennungen vom Modul, Namen und Cover dazu von Spotify)
      let data;
      if (AMP.state().sonos) {
        const ids = await AMP.sonosQueue();
        data = { queue: ids.length ? (await AMP.api('/v1/tracks', { ids: ids.join(',') })).tracks || [] : [] };
      } else data = await AMP.call('GET', '/v1/me/player/queue');
      const scroll = list.scrollTop;
      list.innerHTML = '';
      const now = AMP.state();
      const nowId = now.item && now.repeat !== 2 ? now.item.id : '';
      // Podcast-Folgen ohne Menü: Favorit und „In Spotify öffnen“ kennen nur Titel
      ui.renderList((data.queue || []).filter(t => t && t.id && t.id !== nowId).map(t => ({
        name: t.name || '', sub: t.type === 'episode' ? (t.show && t.show.name) || '' : (t.artists || []).map(a => a.name).join(', '), art: ui.imagesOf(t),
        ref: t.type === 'episode' ? null : { type: 'track', id: String(t.id), uri: t.uri, name: t.name || '' },
        onClick: e => { if (t.type !== 'episode' && e.target instanceof Element && e.target.closest('.more')) window.AMPActions.menu({ type: 'track', id: String(t.id), uri: t.uri, name: t.name || '' }); },
      })), T('The queue is empty'), list);
      list.scrollTop = scroll;
    } catch (e) {
      list.innerHTML = '<p class="empty">' + esc(T('The queue is empty')) + '</p>';
      queueFor = ''; // beim nächsten Mal wieder versuchen
    }
    queueBusy = false;
  }

  // ── Geräte (Spotify Connect): Liste mit Symbol, Tipp holt die Wiedergabe dorthin ──
  async function pickDevice() {
    const sheet = document.getElementById('sheet');
    const [devices, ghosts] = await Promise.all([AMP.devices(), AMP.ghosts()]);
    // In der App gibt es den Player erst auf Wunsch: bis dahin steht „Diese Kachel“ als Platzhalter in der Liste
    const sdk = AMP.sdkDevice() || (AMP.canPlayHere() ? AMP.TILE_ID : '');
    const current = AMP.state();
    sheet.innerHTML = '';
    const box = document.createElement('div');
    box.className = 'sheet-box';
    const head = document.createElement('div');
    head.className = 'sheet-title';
    head.textContent = T('Devices');
    box.appendChild(head);
    // Getrennte eigene Player (Geister) ausblenden, außer Spotify hält eins für aktiv
    const list = devices.filter(d => d && d.id && !d.is_restricted && (d.is_active || d.id === sdk || ghosts.indexOf(d.id) < 0));
    if (sdk && !list.some(d => d.id === sdk)) list.unshift({ id: sdk, name: T('This tile'), type: 'tile' });
    // Sonos-Räume aus dem Heimnetz: Spotify nennt sie nicht, das Modul spielt dort über den Lautsprecher selbst
    AMP.sonosRooms().forEach(r => list.push({ id: 'sonos:' + r.id, name: r.name, type: 'Speaker', sonos: true }));
    // Aktiv ist, was Spotify als aktiv meldet; nur wenn die Liste keins nennt, das Gerät des Zustands
    const listed = list.some(d => d.is_active);
    const isActive = d => current.sonos || !listed ? d.id === current.deviceId : !!d.is_active;
    // Formular „Geräteauswahl der Kachel“: Arten, Namensmuster, einzelne Geräte; aktives Gerät und „Diese Kachel“ bleiben
    const f = AMP.cfg.deviceFilter || {};
    const hidden = Array.isArray(f.hidden) ? f.hidden : [], hide = Array.isArray(f.hide) ? f.hide : [];
    const roomHidden = d => { const room = AMP.sonosRooms().filter(r => 'sonos:' + r.id === d.id)[0]; const ids = room && room.members.length ? room.members.map(m => m.id) : [d.id.slice(6)]; return ids.every(id => hidden.indexOf('sonos:' + id) >= 0); };
    const shown = list.filter(d => d.id === sdk || isActive(d) || ((d.sonos ? f.sonos !== false : f.connect !== false)
      && !(d.sonos ? roomHidden(d) : hidden.indexOf('name:' + d.name) >= 0) && !hide.some(h => String(d.name || '').toLowerCase().indexOf(h) >= 0)));
    shown.forEach(d => {
      const b = document.createElement('button');
      const active = isActive(d);
      b.className = 'sheet-item device' + (active ? ' active' : '');
      b.innerHTML = svg(DEVICE_ICONS[d.type] || 'speaker') + '<span>' + esc(d.id === sdk ? T('This tile') : d.name) + (d.id === sdk && d.name && d.name !== T('This tile') ? '<small>' + esc(d.name) + '</small>' : '') + (d.sonos ? '<small>Sonos</small>' : '') + '</span>' + (active ? svg('check', 'check') : '');
      b.onclick = async () => {
        sheet.hidden = true;
        if (active) return;
        if (!(await AMP.run('transfer', { id: d.id, play: current.playing || !current.item, name: d.name, type: d.type }))) notice(T('Could not switch the device'));
        else notice(T('Playing on') + ' ' + (d.id === sdk ? T('This tile') : d.name));
      };
      box.appendChild(b);
    });
    if (!shown.length) box.insertAdjacentHTML('beforeend', '<p class="empty">' + esc(T('No device available: open the tile in a browser or start Spotify on a device')) + '</p>');
    groupRows(box, sheet, current);
    if (AMP.canPlayHere()) {
      const rename = document.createElement('button');
      rename.className = 'sheet-item';
      rename.textContent = T('Name this device') + ' …';
      rename.onclick = renameDevice;
      box.appendChild(rename);
    }
    const cancel = document.createElement('button');
    cancel.className = 'sheet-item sheet-cancel';
    cancel.textContent = T('Cancel');
    cancel.onclick = () => { sheet.hidden = true; };
    box.appendChild(cancel);
    sheet.appendChild(box);
    if (window.AMPScroll) window.AMPScroll.bind(box);
    sheet.onclick = e => { if (e.target === sheet) sheet.hidden = true; };
    sheet.hidden = false;
  }

  // Spielt ein Sonos-Raum: jeder Raum mit Häkchen, Tipp holt ihn zur Gruppe oder löst ihn (der führende bleibt)
  function groupRows(box, sheet, current) {
    if (!current.sonos) return;
    const rooms = AMP.sonosRooms();
    const target = rooms.filter(r => 'sonos:' + r.id === current.deviceId)[0];
    const all = [].concat.apply([], rooms.map(r => r.members));
    if (!target || all.length < 2) return;
    const head = document.createElement('div');
    head.className = 'sheet-title';
    head.textContent = T('Group');
    box.appendChild(head);
    all.forEach(m => {
      const inGroup = target.members.some(x => x.id === m.id);
      const lead = m.id === target.id;
      const b = document.createElement('button');
      b.className = 'sheet-item device' + (inGroup ? ' active' : '');
      b.innerHTML = svg('speaker') + '<span>' + esc(m.name) + '</span>' + (inGroup ? svg('check', 'check') : '');
      b.onclick = () => { sheet.hidden = true; if (!lead) AMP.sonosGroup(m.id, !inGroup); };
      box.appendChild(b);
    });
  }

  // ── Bedienung ──
  function bind() {
    $('bPrev').innerHTML = svg('previous');
    $('bNext').innerHTML = svg('next');
    $('miniPrev').innerHTML = svg('previous');
    $('miniNext').innerHTML = svg('next');
    $('volIcon').innerHTML = svg('volume');
    $('bLove').innerHTML = svg('heart');
    $('bMore').innerHTML = svg('more');
    $('bQueue').innerHTML = svg('queue');
    $('npClose').innerHTML = svg('down');
    $('bLove').title = T('Like');
    $('bQueue').title = T('Up Next');
    $('bDevices').title = T('Devices');
    $('npClose').title = T('Close');
    $('miniNext').title = T('Next');
    $('bLove').onclick = () => {
      const id = loveFor;
      if (!id) return;
      const next = !loved;
      loved = next;
      renderLove();
      window.AMPActions.setLibrary({ type: 'track', id, uri: 'spotify:track:' + id }, next).catch(() => {
        if (loveFor === id) { loved = !next; renderLove(); }
        notice(T('Could not save'));
      });
    };
    $('bMore').onclick = () => {
      const item = AMP.state().item;
      if (item && loveFor) window.AMPActions.menu({ type: 'track', id: loveFor, uri: item.uri, name: item.name || '' });
    };
    const toggle = () => AMP.run(AMP.state().playing ? 'pause' : 'play');
    $('bPlay').onclick = toggle;
    $('bPrev').onclick = () => AMP.run('previous');
    $('bNext').onclick = () => AMP.run('next');
    $('miniPlay').onclick = e => { e.stopPropagation(); toggle(); };
    $('miniPrev').onclick = e => { e.stopPropagation(); AMP.run('previous'); };
    $('miniNext').onclick = e => { e.stopPropagation(); AMP.run('next'); };
    $('mini').onclick = openPlayer;
    $('mini').onkeydown = e => { if (e.target === $('mini') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openPlayer(); } };
    $('npClose').onclick = closePlayer;
    $('bQueue').onclick = () => showQueue(!queueShown);
    $('bDevices').onclick = pickDevice;
    $('sideDevices').insertAdjacentHTML('afterbegin', svg('stream', 'side-icon'));
    $('sideDevices').title = T('Devices');
    $('sideDevices').onclick = pickDevice;
    $('topDevices').innerHTML = svg('stream');
    $('topDevices').onclick = pickDevice;
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('np').classList.contains('open') && $('sheet').hidden) closePlayer(); });
    // Titel und Interpret öffnen das Album des laufenden Titels
    ['title', 'subtitle'].forEach(id => { $(id).onclick = () => { closePlayer(); window.AMPDetails.openNowPlayingAlbum(); }; });
    // Beim Ziehen nur alle 150 ms setzen (an ein Connect-Gerät alle 500 ms: jeder Schritt ist ein Abruf bei Spotify)
    let volumeTimer = 0;
    const applyVolume = () => { clearTimeout(volumeTimer); volumeTimer = 0; AMP.run('volume', { value: Number($('volume').value) }); };
    $('volume').oninput = () => { setFill($('volume')); if (!volumeTimer) volumeTimer = setTimeout(applyVolume, AMP.state().local ? 150 : 500); };
    $('volume').onchange = applyVolume;
    $('seek').oninput = () => {
      seeking = true;
      setFill($('seek'));
      const duration = lastState.duration || 0;
      const at = Number($('seek').value) / 1000 * duration;
      $('tCur').textContent = fmt(at / 1000);
      $('tDur').textContent = '-' + fmt(Math.max(0, duration - at) / 1000);
    };
    $('seek').onchange = () => {
      seeking = false;
      const duration = lastState.duration || 0;
      if (duration) AMP.run('seek', { value: Number($('seek').value) / 1000 * duration });
    };
  }

  // ── Gesten: Mini-Player waagerecht wischen = Weiter/Zurück, nach oben = „Läuft gerade“; dort das Cover
  // waagerecht wischen = Weiter/Zurück, nach unten ziehen = schließen. Ein Wisch schluckt den folgenden Klick. ──
  function swipe(el, handlers, follow) {
    let start = null;
    let swallow = false;
    el.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      start = { x: e.clientX, y: e.clientY, id: e.pointerId, axis: '' };
    });
    el.addEventListener('pointermove', e => {
      if (!start || e.pointerId !== start.id) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (!start.axis && Math.max(Math.abs(dx), Math.abs(dy)) > 10) {
        start.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
        try { el.setPointerCapture(e.pointerId); } catch (err) { /* ohne Erfassung */ }
      }
      if (start.axis && follow) follow(start.axis === 'x' ? dx : 0, start.axis === 'y' ? dy : 0, false);
    });
    const end = e => {
      if (!start || e.pointerId !== start.id) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y, axis = start.axis;
      start = null;
      if (follow) follow(0, 0, true);
      if (!axis || e.type === 'pointercancel') return;
      swallow = true;
      setTimeout(() => { swallow = false; }, 0);
      if (axis === 'x' && Math.abs(dx) > 50) (dx < 0 ? handlers.left : handlers.right)();
      else if (axis === 'y' && dy < -40 && handlers.up) handlers.up();
      else if (axis === 'y' && dy > 90 && handlers.down) handlers.down();
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('click', e => { if (swallow) { e.stopPropagation(); e.preventDefault(); } }, true);
  }
  // Mitgehen beim Ziehen: Text bzw. Cover folgt dem Finger, „Läuft gerade“ folgt nach unten
  const drag = (el, dx, dy, done) => {
    el.style.transition = done ? '' : 'none';
    el.style.transform = done ? '' : 'translate(' + Math.round(dx * 0.6) + 'px,' + Math.round(Math.max(0, dy)) + 'px)';
  };
  function bindGestures() {
    const next = () => AMP.run('next'), previous = () => AMP.run('previous');
    swipe($('mini'), { left: next, right: previous, up: openPlayer }, (dx, dy, done) => drag(document.querySelector('.mini-txt'), dx, 0, done));
    swipe(document.querySelector('.np-art'), { left: next, right: previous, down: closePlayer }, (dx, dy, done) => {
      if (document.documentElement.classList.contains('compact')) return;
      drag($('cover'), dx, 0, done);
      const np = $('np');
      np.style.transition = done ? '' : 'none';
      np.style.transform = done || !dy ? '' : 'translateY(' + Math.max(0, dy) + 'px)';
    });
  }

  // ── Tasten (Kachel im Fokus): Leertaste Abspielen/Pause, Umschalt+←/→ Zurück/Weiter,
  // Umschalt+↑/↓ lauter/leiser, „/“ Suchen. Nicht in Eingabefeldern und nicht auf Knöpfen (die Leertaste klickt sie). ──
  function bindKeys() {
    document.addEventListener('keydown', e => {
      const t = e.target;
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || (t && /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(t.tagName))) return;
      const s = AMP.state();
      let done = true;
      if (e.key === ' ' && !e.shiftKey) AMP.run(s.playing ? 'pause' : 'play');
      else if (e.key === 'ArrowRight' && e.shiftKey) AMP.run('next');
      else if (e.key === 'ArrowLeft' && e.shiftKey) AMP.run('previous');
      else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && e.shiftKey && s.volume !== null) {
        const v = Math.max(0, Math.min(100, (s.volume || 0) + (e.key === 'ArrowUp' ? 5 : -5)));
        $('volume').value = v;
        setFill($('volume'));
        AMP.run('volume', { value: v });
      } else if (e.key === '/' && !$('np').classList.contains('open')) ui.select('search');
      else done = false;
      if (done) e.preventDefault();
    });
  }

  AMP.onChange(kind => {
    if (kind === 'state' || kind === 'ready') { renderState(); renderQueue(); }
  });
  setInterval(() => { if (document.visibilityState === 'visible') renderTime(); }, 1000);

  bind();
  bindGestures();
  bindKeys();
  window.AMPPlayer = { open: openPlayer, close: closePlayer, deviceName, refreshQueue: () => renderQueue(true) };
})();
