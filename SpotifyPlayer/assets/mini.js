/* Mini-Player über der Visualisierung (nur mit der Browser-Erweiterung „Visu-Erweiterung für Symcon“).
   Erscheint, wenn die Seite mit der Player-Kachel verlassen ist und ein Titel geladen ist; frei verschiebbar
   wie die Klebezettel, die Lage merkt sich der Browser je Instanz. Ein Tipp aufs Cover führt ab Symcon 9.1
   zurück zur Kachel. Die Datei ist in beiden Musik-Modulen gleich; agent.js ruft
     window.SymconMiniPlayer({ key, texts, send, tile, openObject, pages, warp })
   auf und meldet den Zustand mit update({ playing, title, artist, cover, position?, duration?, at? }) (Millisekunden;
   at = Zeitpunkt der Position, fehlt er, gilt der Aufruf). Ohne Dauer bleibt die Zeitleiste verborgen.
   send(command) mit 'previous' | 'toggle' | 'next'; tile() liefert { at, accent } der zuletzt sichtbaren Kachel
   (accent = Akzentfarbe der Visu, die nur die Kachel kennt; der Mini-Player merkt sie sich im Browser).
   Meldet das Modul keinen Titel mehr (Spotify beendet eine lange Pause, Visu neu geladen), bleibt der zuletzt
   gespielte Titel pausiert stehen; der Browser merkt ihn sich auch über das Neuladen. clear() beim Abmelden.
   warp: false lässt den Verdrängungs-Ring weg (Einstellung der Instanz). */
(function () {
  'use strict';
  if (window.SymconMiniPlayer) return;
  var w = window, d = document;
  var HIDE_AFTER = 2500; // so lange nach dem letzten Lebenszeichen der Kachel gilt sie als sichtbar (beim Verlassen meldet sie sich sofort ab)

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  /* Font-Awesome-Icons über den geteilten Platz window.__symconIcons (siehe Vorlage der Visu-Erweiterung). */
  function icons(done) {
    var slot = w.__symconIcons;
    if (!slot) {
      if (w.FontAwesome || w.FontAwesomeConfig) return;
      slot = w.__symconIcons = { v: 1, fa: null, css: '', fehler: false };
      w.FontAwesomeConfig = { autoReplaceSvg: false, observeMutations: false, autoAddCss: false };
      var s = d.createElement('script');
      s.src = '/icons.js';
      s.onload = function () {
        s.onload = s.onerror = null;
        if (w.FontAwesome && w.FontAwesome.dom) { slot.css = w.FontAwesome.dom.css(); slot.fa = w.FontAwesome; } else slot.fehler = true;
      };
      s.onerror = function () { s.onload = s.onerror = null; slot.fehler = true; };
      (d.head || d.documentElement).appendChild(s);
    }
    var tries = 0;
    (function wait() {
      if (slot.fa) done(slot.fa, slot.css);
      else if (!slot.fehler && ++tries <= 100) w.setTimeout(wait, 100);
    })();
  }

  w.SymconMiniPlayer = function (o) {
    var T = function (k) { return (o.texts && o.texts[k]) || k; };
    var KEY = 'symconMini.' + o.key;
    var state = { playing: false, title: '', artist: '', cover: '', position: 0, duration: 0, at: 0 };
    try {
      var last = JSON.parse(w.localStorage.getItem(KEY + '.last') || 'null');
      if (last && typeof last.title === 'string' && last.title) {
        state = { playing: false, title: last.title, artist: String(last.artist || ''), cover: /^https:\/\//.test(last.cover) ? last.cover : '',
          position: Number(last.position) >= 0 ? Number(last.position) : 0, duration: Number(last.duration) > 0 ? Number(last.duration) : 0, at: Date.now() };
      }
    } catch (e) { /* ohne Speicher */ }
    var remembered = '';
    /* Letzten Titel im Browser merken, nur bei Wechsel von Titel, Cover oder Wiedergabe (dann mit der Position). */
    function remember() {
      var mark = [state.title, state.artist, state.cover, state.playing].join('\n');
      if (!state.title || mark === remembered) return;
      remembered = mark;
      var position = Math.min(state.duration || Infinity, state.position + (state.playing ? Date.now() - state.at : 0));
      try { w.localStorage.setItem(KEY + '.last', JSON.stringify({ title: state.title, artist: state.artist, cover: state.cover, position: position, duration: state.duration })); } catch (e) { /* ohne Speicher */ }
    }
    var root = null, img = null, title = null, artist = null, bPlay = null, fa = null, bar = null, bulge = null;
    var OUT = 94 / 4; // eingeklappt ragt die Kugel (Cover, 94 px) zu einem Viertel links aus dem Fenster
    var pos = load();
    var small = false; // minimiert: nur das Cover, ragt zu einem Viertel links aus dem Fenster
    try { small = w.localStorage.getItem(KEY + '.min') === '1'; } catch (e) { /* ohne Speicher */ }

    function load() {
      try { var p = JSON.parse(w.localStorage.getItem(KEY + '.pos') || 'null'); if (p && typeof p.x === 'number' && typeof p.y === 'number') return p; } catch (e) { /* ohne Speicher */ }
      return { x: 0.5, y: 0.9 }; // Mitte des Kastens relativ zum Fenster: unten mittig
    }
    function save() { try { w.localStorage.setItem(KEY + '.pos', JSON.stringify(pos)); } catch (e) { /* ohne Speicher */ } }
    function setSmall(on) {
      small = on;
      try { w.localStorage.setItem(KEY + '.min', on ? '1' : '0'); } catch (e) { /* ohne Speicher */ }
      if (!root) return;
      var first = root.classList.contains('smp-on') ? box() : null;
      root.classList.add('smp-anim');
      root.classList.toggle('smp-min', on);
      img.title = on ? T('Expand') : coverTitle();
      place();
      bounce(first);
    }
    function box() { return { left: root.offsetLeft, top: root.offsetTop, width: root.offsetWidth }; }
    /* Ein- und Ausklappen federnd und in einem leichten Bogen: Lage und Breite laufen aus der Ruhe an, schwingen über das
       Ziel hinaus und pendeln sich ein (gedämpfte Schwingung, abgetastet). Der Bogen wächst mit der Strecke und geht nach
       oben, am oberen Fensterrand nach unten. Ohne Web Animations oder mit „weniger Bewegung“ springt er wie bisher. */
    function bounce(first) {
      var calm = w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (!first || !root.animate || calm) { root.classList.remove('smp-anim'); placeWarp(); return; }
      var last = box(), frames = [], N = 60, arc = Math.min(90, Math.abs(last.left - first.left) * 0.16);
      if (Math.min(first.top, last.top) - arc < 4) arc = -arc;
      function swing(t, z, f) { return t === 1 ? 1 : 1 - Math.exp(-z * t) * (Math.cos(f * t) + z / f * Math.sin(f * t)); }
      for (var i = 0; i <= N; i++) {
        // Lage schwingt höchstens 12 px links über die Ziel-Lage hinaus, die Breite nie unter die der Kugel (sonst wäre das Cover angeschnitten)
        var q = swing(i / N, 6, 7.5), p = swing(i / N, 9, 10);
        frames.push({ left: Math.max(Math.min(first.left, last.left) - 12, first.left + (last.left - first.left) * q) + 'px', top: first.top + (last.top - first.top) * q - arc * Math.sin(Math.PI * q) + 'px', width: Math.max(Math.min(first.width, last.width), first.width + (last.width - first.width) * p) + 'px' });
      }
      var a = root.animate(frames, { duration: 900, easing: 'linear' });
      a.onfinish = a.oncancel = function () { root.classList.remove('smp-anim'); placeWarp(); };
      (function follow() { placeWarp(); if (a.playState === 'running') w.requestAnimationFrame(follow); })(); // der Verdrängungs-Ring läuft mit
    }

    function icon(name, fallback) {
      if (fa) {
        var def = fa.findIconDefinition({ prefix: 'fal', iconName: name }) || fa.findIconDefinition({ prefix: 'fas', iconName: name });
        if (def) return fa.icon(def).html.join('');
      }
      return '<span>' + fallback + '</span>';
    }
    function button(label, iconName, fallback, fn) {
      var b = d.createElement('button');
      b.type = 'button';
      b.className = 'smp-b';
      b.title = label;
      b.setAttribute('aria-label', label);
      b.innerHTML = icon(iconName, fallback);
      b.dataset.icon = iconName;
      b.dataset.fallback = fallback;
      b.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); });
      b.addEventListener('click', function (ev) { ev.stopPropagation(); fn(); });
      return b;
    }
    function paintIcons() {
      if (!root) return;
      Array.prototype.forEach.call(root.querySelectorAll('.smp-b'), function (b) { b.innerHTML = icon(b.dataset.icon, b.dataset.fallback); });
    }

    function build() {
      var style = d.createElement('style');
      style.textContent = '.smp{position:fixed;z-index:2147483001;display:none;align-items:center;gap:10px;box-sizing:border-box;width:min(408px,calc(100vw - 16px));'
        + 'padding:0 14px 0 0;border-radius:999px;border:1px solid rgba(255,255,255,.2);background:rgba(0,0,0,.35);color:#fff;-webkit-backdrop-filter:blur(14.4px) saturate(180%);backdrop-filter:blur(14.4px) saturate(180%);'
        + 'box-shadow:0 6px 24px rgba(0,0,0,.18),0 1px 2px rgba(0,0,0,.10);text-shadow:0 1px 2px rgba(0,0,0,.35);font:14px/1.25 system-ui,-apple-system,"Segoe UI",sans-serif;touch-action:none;user-select:none;-webkit-user-select:none;cursor:grab;transition:left .25s ease}'
        + '.smp.smp-on{display:flex}.smp.smp-drag{cursor:grabbing;transition:none}.smp.smp-anim{transition:none;overflow:hidden}'
        + '.smp.smp-min{width:auto;padding:0;border:0;background:none;box-shadow:none;-webkit-backdrop-filter:none;backdrop-filter:none}.smp.smp-min>:not(.smp-c):not(.smp-p){display:none!important}'
        + '.smp.smp-min .smp-p{position:absolute;left:29px;top:50%;margin-top:-18px;background:rgba(0,0,0,.45)}.smp.smp-min .smp-c{box-shadow:0 6px 24px rgba(0,0,0,.35),0 1px 2px rgba(0,0,0,.2)}'
        // Der Player verdrängt den Hintergrund: Ring hinter ihm, der die Visu nach außen schiebt (siehe warp())
        + '.smp-warp{position:fixed;z-index:2147483000;display:none;pointer-events:none}'
        + '.smp-c{flex:0 0 94px;width:94px;height:94px;border-radius:50%;background:#3a3a3c center/cover no-repeat;cursor:pointer}.smp-flat:not(.smp-min) .smp-c{cursor:inherit}'
        + '.smp-t{flex:1;min-width:0}.smp-t div{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.smp-a{opacity:.72;font-size:13px;margin-top:2px}'
        + '.smp-b{flex:0 0 auto;width:36px;height:36px;border:0;border-radius:50%;background:none;color:inherit;padding:0;display:flex;align-items:center;justify-content:center;cursor:pointer;font-size:16px}'
        + '.smp-b:active{background:rgba(255,255,255,.15)}.smp-b svg{width:18px;height:18px}'
        // Aufgeklappt: Cover ohne Abstand zum Rand links über zwei Zeilen, rechts oben Titel und Interpret (daneben Minimieren), darunter die Knöpfe
        + '.smp.smp-on:not(.smp-min){display:grid;grid-template-columns:104px repeat(3,1fr) auto;grid-template-rows:1fr 1fr;grid-template-areas:"c t t t r" "c pv pl nx r";column-gap:4px;row-gap:2px;align-items:center}'
        + '.smp:not(.smp-min) .smp-c{grid-area:c}.smp:not(.smp-min) .smp-t{grid-area:t;align-self:end;padding-top:2px}.smp-t div:first-child{font-size:16px}'
        + '.smp-pv{grid-area:pv;justify-self:center}.smp:not(.smp-min) .smp-p{grid-area:pl;justify-self:center}.smp-nx{grid-area:nx;justify-self:center}'
        // Knöpfe oben in ihrer Zeile, damit Luft zur Zeitleiste bleibt
        + '.smp:not(.smp-min) .smp-pv,.smp:not(.smp-min) .smp-p,.smp:not(.smp-min) .smp-nx{align-self:start;margin-top:-4px}'
        + '.smp-mi{grid-area:r;align-self:center;justify-self:center;width:22px;height:28px;opacity:.75}'
        // Zeitleiste wie in der Kachel: dünn am unteren Rand, beginnt bündig mit dem Titel (Cover 94 + Abstand 10 + Spaltenabstand 4)
        + '.smp-tm{position:absolute;left:108px;right:48px;bottom:5px;height:3px;border-radius:2px;overflow:hidden;pointer-events:none;background:rgba(255,255,255,.2)}'
        + '.smp-tm i{display:block;height:100%;border-radius:inherit;background:#00cdab;transform:scaleX(0);transform-origin:left}';
      d.head.appendChild(style);
      root = d.createElement('div');
      root.className = 'smp';
      root.setAttribute('data-symcon-mini', o.key);
      img = d.createElement('div');
      img.className = 'smp-c';
      img.title = coverTitle();
      if (!(o.openObject > 0)) root.classList.add('smp-flat'); // aufgeklappt ist das Cover ohne Funktion, siehe openTile
      var text = d.createElement('div');
      text.className = 'smp-t';
      title = d.createElement('div');
      artist = d.createElement('div');
      artist.className = 'smp-a';
      text.appendChild(title);
      text.appendChild(artist);
      root.appendChild(img);
      root.appendChild(text);
      var prev = button(T('Previous'), 'backward-step', '⏮', function () { o.send('previous'); });
      prev.classList.add('smp-pv');
      root.appendChild(prev);
      bPlay = button(T('Play'), 'play', '▶', function () { state.playing = !state.playing; paintPlay(); o.send('toggle'); });
      bPlay.classList.add('smp-p');
      root.appendChild(bPlay);
      var next = button(T('Next'), 'forward-step', '⏭', function () { o.send('next'); });
      next.classList.add('smp-nx');
      root.appendChild(next);
      // Gegenstück zum Ausklappen: derselbe schmale Pfeil, nach links
      var minimize = button(T('Minimize'), 'chevron-left', '‹', function () { setSmall(true); });
      minimize.classList.add('smp-mi');
      root.appendChild(minimize);
      bar = d.createElement('div');
      bar.className = 'smp-tm';
      bar.appendChild(d.createElement('i'));
      root.appendChild(bar);
      root.classList.toggle('smp-min', small);
      if (small) img.title = T('Expand');
      root.addEventListener('pointerdown', startDrag);
      d.body.appendChild(root);
      warp();
      icons(function (lib, css) {
        fa = lib;
        if (css && !d.getElementById('symcon-fa-css')) { var s = d.createElement('style'); s.id = 'symcon-fa-css'; s.textContent = css; d.head.appendChild(s); }
        paintIcons();
        paintPlay();
      });
      w.addEventListener('resize', place);
    }

    /* Verdrängungs-Ring: backdrop-filter mit SVG-Filter (feDisplacementMap), eingeklappt um die Kugel, aufgeklappt um
       die Kapsel. Die Karte zeichnet ein Canvas je Höhe einmal: Rot = x, Grün = y, 128 = keine Verschiebung; im Ring
       liest jeder Punkt näher an der Form (Kreis bzw. Kapsel = Strecke mit Radius), zum Außenrand hin immer weniger.
       Sie besteht aus linkem Ende, dehnbarer Mitte und rechtem Ende: So folgt der Ring auch beim Federn jedem Bild,
       ohne neu zu zeichnen.
       Das Ring-Element endet am Fensterrand (dahinter gäbe es nichts zu verschieben), die Karte rückt entsprechend.
       Ohne Unterstützung (Firefox, Safari) oder mit „weniger Bewegung“ kein Ring. */
    var RING = 30, PUSH = 32, SCALE = 2 * PUSH + 4, mapHeight = 0, feImages = null, feFilter = null;
    function warp() {
      if (o.warp === false || !w.CSS || !CSS.supports('backdrop-filter', 'url(#x)') || (w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
      var svg = d.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('width', '0');
      svg.setAttribute('height', '0');
      svg.setAttribute('aria-hidden', 'true');
      svg.style.position = 'absolute';
      var id = 'smp-bulge-' + Math.random().toString(36).slice(2); // eigener Filter je Player: zwei mit gleicher ID nähmen beide den ersten
      svg.innerHTML = '<filter id="' + id + '" x="0" y="0" width="1" height="1" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">'
        + ['c', 'l', 'r'].map(function (n) { return '<feImage x="0" y="0" width="1" height="1" preserveAspectRatio="none" result="' + n + '"/>'; }).join('')
        + '<feMerge result="m"><feMergeNode in="c"/><feMergeNode in="l"/><feMergeNode in="r"/></feMerge>'
        + '<feDisplacementMap in="SourceGraphic" in2="m" scale="' + SCALE + '" xChannelSelector="R" yChannelSelector="G"/></filter>';
      d.body.appendChild(svg);
      feFilter = svg.querySelector('filter');
      feImages = svg.querySelectorAll('feImage');
      bulge = d.createElement('div');
      bulge.className = 'smp-warp';
      bulge.style.backdropFilter = 'url(#' + id + ')';
      d.body.appendChild(bulge);
      root.addEventListener('transitionend', placeWarp);
    }
    /* Ein Stück der Karte, width breit und 2 * half hoch; from = Abstand der linken Kante zur Mitte des Halbkreises, null = Mitte der Kapsel. */
    function bulgeMap(width, half, from) {
      var c = d.createElement('canvas'), g = c.getContext('2d'), rc = half - RING;
      if (!g) return '';
      c.width = width;
      c.height = 2 * half;
      var map = g.createImageData(width, 2 * half);
      for (var y = 0; y < 2 * half; y++) {
        for (var x = 0; x < width; x++) {
          var dx = from === null ? 0 : from + x + 0.5, dy = y + 0.5 - half, r = Math.sqrt(dx * dx + dy * dy), ox = 0, oy = 0;
          if (r < half) { var t = Math.max(0, (r - rc) / RING), k = -PUSH * (1 - t) * (1 - t) / Math.max(r, 1); ox = dx * k; oy = dy * k; }
          var i = (y * width + x) * 4;
          map.data[i] = Math.round(128 + ox / SCALE * 255); map.data[i + 1] = Math.round(128 + oy / SCALE * 255); map.data[i + 2] = 128; map.data[i + 3] = 255;
        }
      }
      g.putImageData(map, 0, 0);
      return c.toDataURL();
    }
    function attr(el, name, value) { value = String(value); if (el.getAttribute(name) !== value) el.setAttribute(name, value); }
    /* Ring nur, solange der Player sichtbar ist; folgt ihm beim Verschieben und beim Federn. */
    function placeWarp() {
      if (!bulge) return;
      // Minimiert ist nur die Kugel zu sehen, auch solange der Kasten beim Federn noch breiter ist
      var bh = root.offsetHeight, bw = small ? bh : root.offsetWidth, on = root.classList.contains('smp-on') && bw > 0 && bh > 0;
      bulge.style.display = on ? 'block' : 'none';
      if (!on) return;
      var half = Math.ceil(bh / 2) + RING, H = 2 * half, W = Math.max(bw + 2 * RING, H);
      if (mapHeight !== H) {
        mapHeight = H;
        attr(feImages[0], 'href', bulgeMap(1, half, null));
        attr(feImages[1], 'href', bulgeMap(half, half, -half));
        attr(feImages[2], 'href', bulgeMap(half, half, 0));
      }
      var x0 = Math.round(root.offsetLeft + (bw - W) / 2), y0 = Math.round(root.offsetTop + bh / 2) - half;
      var left = Math.max(0, x0), top = Math.max(0, y0), width = Math.max(1, Math.min(w.innerWidth, x0 + W) - left), height = Math.max(1, Math.min(w.innerHeight, y0 + H) - top);
      bulge.style.left = left + 'px';
      bulge.style.top = top + 'px';
      bulge.style.width = width + 'px';
      bulge.style.height = height + 'px';
      attr(feFilter, 'width', width);
      attr(feFilter, 'height', height);
      // Die Mitte reicht 2 px unter die Enden, damit an den Nähten keine Lücke entsteht
      [[half - 2, W - H + 4], [0, half], [W - half, half]].forEach(function (part, i) {
        attr(feImages[i], 'x', x0 - left + part[0]);
        attr(feImages[i], 'y', y0 - top);
        attr(feImages[i], 'width', part[1]);
        attr(feImages[i], 'height', H);
      });
    }

    function paintPlay() {
      if (!bPlay) return;
      var name = state.playing ? 'pause' : 'play';
      bPlay.dataset.icon = name;
      bPlay.dataset.fallback = state.playing ? '❚❚' : '▶';
      bPlay.title = T(state.playing ? 'Pause' : 'Play');
      bPlay.setAttribute('aria-label', bPlay.title);
      bPlay.innerHTML = icon(name, bPlay.dataset.fallback);
    }

    function paint() {
      title.textContent = state.title;
      artist.textContent = state.artist;
      img.style.backgroundImage = state.cover ? 'url("' + state.cover.replace(/["\\\n]/g, '') + '")' : '';
      paintPlay();
      paintTime();
      place();
    }

    var accent = '';
    try { accent = w.localStorage.getItem('symconMini.accent') || ''; } catch (e) { /* ohne Speicher */ }
    function paintAccent(color) {
      if (color && color !== accent && w.CSS && CSS.supports('color', color)) {
        accent = color;
        try { w.localStorage.setItem('symconMini.accent', color); } catch (e) { /* ohne Speicher */ }
      }
      if (bar && accent && CSS.supports('color', accent)) bar.firstChild.style.background = accent;
    }

    function paintTime() {
      if (!bar) return;
      bar.style.display = state.duration > 0 ? '' : 'none';
      if (!(state.duration > 0)) return;
      var position = state.position + (state.playing ? Date.now() - state.at : 0);
      bar.firstChild.style.transform = 'scaleX(' + clamp(position / state.duration, 0, 1).toFixed(4) + ')';
    }

    function place() {
      if (!root || !root.classList.contains('smp-on')) return;
      var W = w.innerWidth, H = w.innerHeight, bw = root.offsetWidth, bh = root.offsetHeight;
      root.style.left = small ? -OUT + 'px' : clamp(pos.x * W - bw / 2, 4, Math.max(4, W - bw - 4)) + 'px';
      root.style.top = clamp(pos.y * H - bh / 2, 4, Math.max(4, H - bh - 4)) + 'px';
      placeWarp();
    }

    /* Verschieben; ohne nennenswerte Bewegung zählt es als Tipp (aufs Cover: zurück zur Kachel, minimiert: aufklappen).
       Minimiert bleibt er am linken Rand und lässt sich nur auf und ab schieben. */
    function startDrag(ev) {
      if (ev.button) return;
      ev.preventDefault();
      var startX = ev.clientX, startY = ev.clientY, left = root.offsetLeft, top = root.offsetTop, moved = false, onCover = ev.target === img;
      try { root.setPointerCapture(ev.pointerId); } catch (e) { /* egal */ }
      function move(e) {
        var dx = e.clientX - startX, dy = e.clientY - startY;
        // 12 px Spiel: Ein Finger verrutscht beim Tippen leicht, das soll kein Verschieben sein
        if (!moved && dx * dx + dy * dy < 144) return;
        moved = true;
        root.classList.add('smp-drag');
        var W = w.innerWidth, H = w.innerHeight, bw = root.offsetWidth, bh = root.offsetHeight;
        var y = clamp(top + dy, 4, Math.max(4, H - bh - 4));
        root.style.top = y + 'px';
        if (small) { pos = { x: pos.x, y: (y + bh / 2) / H }; placeWarp(); return; }
        var x = clamp(left + dx, 4, Math.max(4, W - bw - 4));
        root.style.left = x + 'px';
        pos = { x: (x + bw / 2) / W, y: (y + bh / 2) / H };
        placeWarp();
      }
      function up() {
        root.removeEventListener('pointermove', move);
        root.removeEventListener('pointerup', up);
        root.removeEventListener('pointercancel', up);
        root.classList.remove('smp-drag');
        if (moved) save();
        else if (onCover && small) setSmall(false);
        else if (onCover) openTile();
      }
      root.addEventListener('pointermove', move);
      root.addEventListener('pointerup', up);
      root.addEventListener('pointercancel', up);
    }

    /* Tipp aufs Cover über die Adresse #/<Visualisierung>/<Kategorie oder Objekt>, die es ab Symcon 9.1 gibt (davor
       liefert das Modul openObject = 0, und das Cover ist nicht klickbar). o.pages nennt je Visualisierung die
       Kategorie der Kachel (0 = Startseite); ohne Eintrag öffnet sich die Kachel maximiert. */
    function openTile() {
      var visu = /^#\/(\d+)(?:[\/?]|$)/.exec(w.location.hash);
      if (!(o.openObject > 0) || !visu) return;
      var page = (o.pages || {})[visu[1]];
      w.location.hash = '#/' + visu[1] + (page === 0 ? '' : '/' + (page || o.openObject));
    }
    function coverTitle() { return o.openObject > 0 ? T('Open player') : ''; }

    function show() {
      var tile = o.tile() || {};
      paintAccent(tile.accent);
      var tileVisible = tile.at && Date.now() - tile.at < HIDE_AFTER;
      var on = !!state.title && !tileVisible;
      if (on && !root) { build(); paint(); }
      if (!root) return;
      var was = root.classList.contains('smp-on');
      root.classList.toggle('smp-on', on);
      if (on && !was) place();
      else if (!on && was) placeWarp();
      if (on) paintTime();
    }

    w.setInterval(show, 300);

    return {
      update: function (s) {
        if (!s || typeof s !== 'object') return;
        var before = state;
        state = {
          playing: s.playing === true,
          title: typeof s.title === 'string' ? s.title : '',
          artist: typeof s.artist === 'string' ? s.artist : '',
          cover: typeof s.cover === 'string' && /^https:\/\//.test(s.cover) ? s.cover : '',
          position: Number(s.position) >= 0 ? Number(s.position) : 0,
          duration: Number(s.duration) > 0 ? Number(s.duration) : 0,
          at: Number(s.at) > 0 ? Number(s.at) : Date.now(),
        };
        // Meldung ohne Zeit (z. B. vom Modul, wenn die Kachel den Zustand gemeldet hat) zum selben Titel:
        // die letzte bekannte Position weiterzählen, statt die Zeitleiste auszublenden
        if (!state.duration && before.duration && before.title === state.title && before.artist === state.artist) {
          var now = Date.now();
          state.position = Math.min(before.duration, before.position + (before.playing ? now - before.at : 0));
          state.duration = before.duration;
          state.at = now;
        }
        // Kein Titel mehr: den letzten pausiert stehen lassen, an der Stelle, an der er war
        if (!state.title && before.title) {
          state = Object.assign({}, before, { playing: false, at: Date.now(),
            position: Math.min(before.duration || Infinity, before.position + (before.playing ? Date.now() - before.at : 0)) });
        }
        remember();
        show();
        if (root) paint();
      },
      // Abgemeldet: nichts mehr anzeigen und den gemerkten Titel vergessen
      clear: function () {
        state = { playing: false, title: '', artist: '', cover: '', position: 0, duration: 0, at: 0 };
        remembered = '';
        try { w.localStorage.removeItem(KEY + '.last'); } catch (e) { /* ohne Speicher */ }
        show();
      },
    };
  };
})();
