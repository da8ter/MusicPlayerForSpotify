/* Musikplayer für Spotify – untere Reiterleiste und „Mehr“-Menü, übernommen aus der
   SymDo-Web-App (tabLeisteAnpassen, openMenu): schwebende Glas-Kapsel, Symbol über Beschriftung.
   Die Leiste passt sich in drei Stufen dem Platz an, jede erst, wenn die vorige nicht reicht:
   1. Symbol und Beschriftung – so breit wie ihr Inhalt, mindestens die halbe, höchstens die Inhaltsbreite.
   2. Nur Symbole (Klasse nur-symbole).
   3. Von rechts her wandern Knöpfe hinter „Mehr“ (Klasse ueberlauf); der aktive Bereich leuchtet am
      Mehr-Knopf, wenn sein eigener Knopf verborgen ist. */
(function () {
  'use strict';
  const svg = window.AMPIcons.svg;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nav = () => document.getElementById('tabs');

  /** items: [{ key, label }], active: key oder '', onSelect(key), moreLabel */
  function render(items, active, onSelect, moreLabel) {
    const bar = nav();
    bar.innerHTML = '';
    items.forEach(item => {
      const b = document.createElement('button');
      b.id = 'tab-' + item.key;
      b.className = item.key === active ? 'active' : '';
      b.title = item.label;
      b.innerHTML = svg(item.key, 'tab-icon') + '<span>' + esc(item.label) + '</span>';
      b.onclick = () => onSelect(item.key);
      bar.appendChild(b);
    });
    const more = document.createElement('button');
    more.id = 'tab-mehr';
    more.style.display = 'none';
    more.title = moreLabel;
    more.innerHTML = svg('more', 'tab-icon') + '<span>' + esc(moreLabel) + '</span>';
    more.onclick = () => moreMenu(more);
    bar.appendChild(more);
    // Ein einziger Bereich: die Leiste wäre ein Knopf ohne Wahl. Dann fällt sie weg.
    document.documentElement.classList.toggle('no-tabs', items.length <= 1);
    fit();
    markKeep();
  }

  // Bedarf = breitester Knopf mal Anzahl (die Knöpfe sind gleich breit, flex: 1) plus Polster und
  // Rand der Leiste. Die Leiste bekommt ihn als Breite (--nav-w an der Wurzel, layout.css; der Mini-Player
  // richtet sich auch danach), gedeckelt auf
  // mindestens die halbe und höchstens 560 px bzw. den Platz neben der Suche; er passt, wenn er darunter bleibt.
  // Gerechnet statt am Element gemessen, denn während des Aus- und Einklappens gleitet die Breite noch.
  let fitDirty = false;
  // Eine neue Breite (Laden, Größe, Reiter) gilt sofort: Gleiten gehört nur zum Ein- und Ausklappen,
  // sonst wanderten Leiste und Mini-Player nach jedem Laden noch sichtbar auf ihre Breite (html.nav-still).
  function fit() {
    const root = document.documentElement;
    root.classList.add('nav-still');
    try { fitBar(); } finally {
      void document.body.offsetWidth;
      root.classList.remove('nav-still');
    }
  }
  function fitBar() {
    const bar = nav();
    const more = document.getElementById('tab-mehr');
    if (!bar || !more || document.documentElement.classList.contains('no-tabs')) return;
    // Eingeklappt gibt es nichts zu messen; beim Ausklappen misst setMin() nach
    if (document.documentElement.classList.contains('tabs-min')) { fitDirty = true; return; }
    const dock = bar.parentElement;
    const search = document.getElementById('tabSearch');
    const avail = dock.clientWidth - (search ? search.offsetWidth : 0) - (parseFloat(getComputedStyle(dock).columnGap) || 0);
    const minW = Math.min(window.innerWidth / 2, avail);
    const maxW = Math.min(560, avail);
    const buttons = Array.from(bar.querySelectorAll('button')).filter(b => b !== more);
    bar.classList.remove('nur-symbole');
    buttons.forEach(b => b.classList.remove('ueberlauf'));
    more.style.display = 'none';
    const fits = () => {
      const visible = buttons.filter(b => !b.classList.contains('ueberlauf'));
      if (more.style.display !== 'none') visible.push(more);
      let widest = 0;
      for (const b of visible) {
        const text = b.querySelector('span');
        const icon = b.querySelector('svg');
        widest = Math.max(widest, text && text.offsetParent !== null ? text.scrollWidth : 0, icon ? icon.getBoundingClientRect().width : 0);
      }
      const cs = getComputedStyle(bar);
      const frame = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth);
      // Luft je Knopf: 8px zwischen Wörtern; nur Symbole brauchen mehr, sonst stehen sie wie eine Kette.
      const air = bar.classList.contains('nur-symbole') ? 23 : 8;
      const need = Math.ceil(visible.length * (widest + air) + frame);
      const width = Math.max(minW, Math.min(maxW, need));
      document.documentElement.style.setProperty('--nav-w', width + 'px');
      return width >= need - 0.5;
    };
    if (fits()) { markMore(); return; }
    bar.classList.add('nur-symbole');
    if (fits()) { markMore(); return; }
    more.style.display = '';
    const shown = buttons.slice();
    // Von rechts her – aber mindestens ein Knopf bleibt neben „Mehr“ stehen.
    while (shown.length > 1 && !fits()) shown.pop().classList.add('ueberlauf');
    markMore();
  }

  // Eingeklappt bleibt ein Knopf im Kreis: der aktive, sonst „Mehr“ (aktiver Bereich verborgen), sonst der erste
  function markKeep() {
    const bar = nav();
    if (!bar) return;
    const buttons = Array.from(bar.querySelectorAll('button'));
    const shown = b => !b.classList.contains('ueberlauf') && b.style.display !== 'none';
    const keep = buttons.find(b => b.classList.contains('active') && shown(b)) || buttons.find(shown);
    buttons.forEach(b => b.classList.toggle('keep', b === keep));
  }

  function markMore() {
    const more = document.getElementById('tab-mehr');
    if (more) more.classList.toggle('active', !!nav().querySelector('button.active.ueberlauf'));
  }

  // Das Menü hinter „Mehr“: die verborgenen Knöpfe mit Symbol und Namen; der Eintrag klickt den Knopf selbst.
  function moreMenu(anchor) {
    const entries = [];
    nav().querySelectorAll('button.ueberlauf').forEach(b => {
      entries.push({ label: b.title, icon: b.id.replace('tab-', ''), checked: b.classList.contains('active'), onClick: () => b.click() });
    });
    if (entries.length) openMenu(anchor, entries);
  }

  // ── Menü-Popover (wie openMenu der Web-App) ──
  let menuCloser = null;
  let menuAnchor = null;
  function closeMenu() {
    const pop = document.getElementById('menuPop');
    if (pop) pop.remove();
    menuAnchor = null;
    if (menuCloser) {
      document.removeEventListener('mousedown', menuCloser, true);
      document.removeEventListener('touchstart', menuCloser, true);
      menuCloser = null;
    }
  }
  function openMenu(anchor, entries) {
    // Zweiter Klick auf denselben Knopf schließt das Menü wieder.
    if (menuAnchor === anchor && document.getElementById('menuPop')) { closeMenu(); return; }
    closeMenu();
    const pop = document.createElement('div');
    pop.id = 'menuPop';
    pop.className = 'menu-pop open';
    for (const entry of entries) {
      const btn = document.createElement('button');
      btn.innerHTML = (entry.icon ? svg(entry.icon, 'tab-icon') : '') + esc(entry.label) + (entry.checked ? svg('check', 'check') : '');
      btn.addEventListener('click', () => { closeMenu(); entry.onClick(); });
      pop.appendChild(btn);
    }
    document.body.appendChild(pop);
    if (window.AMPScroll) window.AMPScroll.bind(pop);
    const rect = anchor.getBoundingClientRect();
    pop.style.maxWidth = Math.min(280, window.innerWidth - 16) + 'px';
    // An der Leiste (unten) klappt das Menü nach OBEN auf; verankert wird die Unterkante über der Leiste.
    const bar = anchor.closest ? anchor.closest('.tabnav') : null;
    if (bar) {
      pop.style.top = 'auto';
      pop.style.bottom = (window.innerHeight - bar.getBoundingClientRect().top + 6) + 'px';
    } else {
      pop.style.top = Math.min(rect.bottom + 6, window.innerHeight - pop.offsetHeight - 10) + 'px';
    }
    pop.style.left = Math.max(8, Math.min(rect.right - pop.offsetWidth, window.innerWidth - pop.offsetWidth - 8)) + 'px';
    menuAnchor = anchor;
    menuCloser = e => {
      if (pop.contains(e.target)) return;
      if (anchor && anchor.contains(e.target)) return; // Umschalten macht der Klick
      closeMenu();
    };
    setTimeout(() => {
      document.addEventListener('mousedown', menuCloser, true);
      document.addEventListener('touchstart', menuCloser, true);
    }, 0);
  }

  // ── Seitenleiste (breite Kacheln, wie die Musik-App auf dem iPad): Gruppen mit Überschrift ──
  /** groups: [{ title?, items: [{ key, label, icon }] }] */
  function sidebar(container, groups, active, onSelect) {
    container.innerHTML = '';
    groups.forEach(group => {
      if (group.title) {
        const h = document.createElement('div');
        h.className = 'side-head';
        h.textContent = group.title;
        container.appendChild(h);
      }
      group.items.forEach(item => {
        const b = document.createElement('button');
        b.className = 'side-item' + (item.key === active ? ' active' : '');
        b.title = item.label;
        b.innerHTML = svg(item.icon, 'side-icon') + '<span>' + esc(item.label) + '</span>';
        b.onclick = () => onSelect(item.key);
        container.appendChild(b);
      });
    });
  }

  let fitRaf = 0;
  window.addEventListener('resize', () => { cancelAnimationFrame(fitRaf); fitRaf = requestAnimationFrame(fit); });

  // ── Einklappen beim Blättern (wie in iOS 26): Nach unten blättern macht die Leiste zum Kreis mit dem
  // aktiven Bereich, der Mini-Player rückt zwischen Kreis und Suche in dieselbe Zeile (layout.css,
  // html.tabs-min). Nach oben blättern oder ein Tipp auf den Kreis klappt wieder aus. Niedrige Kacheln
  // beginnen eingeklappt, damit vom Inhalt mehr zu sehen ist. Breit (Seitenleiste) ohne Wirkung. ──
  const SHORT = 560;
  // Erst blendet der Inhalt des Mini-Players aus (120 ms), dann wechselt sein Raster und er blendet wieder ein;
  // Leiste, Suche, Kapsel und Cover gleiten derweil über die CSS-Übergänge (layout.css).
  const FADE = 120;
  // Eingeklappt darf der Titel gekürzt werden, aber nur, solange mindestens 8 Zeichen (samt „…“) zu sehen
  // sind; sonst zeigt der Mini-Player nur Cover und Knöpfe (html.mini-bare). Der Platz wird aus dem Dock
  // gerechnet, denn eingeklappt sitzt er genau zwischen Kreis und Suche. Die Klasse wechselt beim Einklappen,
  // bei Größenänderung und bei neuem Titel, nie mitten im Gleiten.
  const BARE_CHARS = 8;
  // Wie layout.css (html.mini-row): Titel 14 px; Rand 2 + Abstand nach dem Cover 8 + Polster rechts 8 + drei Spaltenabstände 6
  const ROW_FONT = 14, ROW_FRAME = 24;
  let measure = null;
  function bare() {
    const dock = document.getElementById('tabdock');
    const title = document.getElementById('miniTitle');
    if (!dock || !title || !dock.clientWidth) return;
    const cs = getComputedStyle(document.documentElement);
    const navH = parseFloat(cs.getPropertyValue('--nav-h')) || 68;
    const mini = dock.clientWidth - 2 * (navH + (parseFloat(cs.getPropertyValue('--tab-gap')) || 10));
    const play = document.getElementById('miniPlay');
    const next = document.getElementById('miniNext');
    const room = mini - navH - ROW_FRAME - (play ? play.offsetWidth : 36) - (next && !matchMedia('(max-width: 440px)').matches ? next.offsetWidth : 0);
    const chars = Array.from((title.textContent || '').trim());
    const shown = chars.length > BARE_CHARS ? chars.slice(0, BARE_CHARS).join('') + '…' : chars.join('');
    measure = measure || document.createElement('canvas').getContext('2d');
    const tcs = getComputedStyle(title);
    measure.font = `${tcs.fontStyle} ${tcs.fontWeight} ${ROW_FONT}px ${tcs.fontFamily}`;
    document.documentElement.classList.toggle('mini-bare', measure.measureText(shown).width > room);
  }
  window.addEventListener('resize', () => requestAnimationFrame(bare));
  const titleEl = document.getElementById('miniTitle');
  if (titleEl) new MutationObserver(bare).observe(titleEl, { childList: true, characterData: true, subtree: true });
  let morphTimer = 0;
  function setMin(on, instant) {
    const root = document.documentElement;
    if (root.classList.contains('tabs-min') === on) return;
    if (on) { markKeep(); bare(); }
    root.classList.toggle('tabs-min', on);
    clearTimeout(morphTimer);
    const still = instant || root.classList.contains('wide') || matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (still) {
      root.classList.remove('mini-fade');
      root.classList.toggle('mini-row', on);
    } else {
      root.classList.add('mini-fade');
      morphTimer = setTimeout(() => {
        root.classList.toggle('mini-row', on);
        root.classList.remove('mini-fade');
      }, FADE);
    }
    // Hat sich die Größe eingeklappt geändert, misst die Leiste nach, wenn sie fertig ausgeklappt ist
    if (!on && fitDirty) { fitDirty = false; setTimeout(() => { if (!root.classList.contains('tabs-min')) fit(); }, still ? 0 : 320); }
  }
  // Richtung zählt erst ab 24 px am Stück; Werte außerhalb des Bereichs (Nachfedern unter iOS) zählen nicht
  function collapseOnScroll(panel) {
    const span = () => Math.max(0, panel.scrollHeight - panel.clientHeight);
    const pos = () => Math.min(Math.max(panel.scrollTop, 0), span());
    let last = pos(), anchor = last, dir = 0;
    let short = window.innerHeight < SHORT;
    setMin(short, true);
    panel.addEventListener('scroll', () => {
      const top = pos();
      const delta = top - last;
      last = top;
      if (!delta) return;
      const d = delta > 0 ? 1 : -1;
      if (d !== dir) { dir = d; anchor = top - delta; }
      if (d > 0 && top - anchor >= 24 && top > 40) setMin(true);
      else if (d < 0 && anchor - top >= 24) setMin(false);
    }, { passive: true });
    window.addEventListener('resize', () => {
      if ((window.innerHeight < SHORT) !== short) { short = !short; setMin(short); }
    });
    // Eingeklappt ist der Kreis nur der Griff zum Ausklappen, kein Seitenwechsel
    nav().addEventListener('click', e => {
      if (!document.documentElement.classList.contains('tabs-min')) return;
      e.stopPropagation();
      e.preventDefault();
      setMin(false);
    }, true);
  }
  const panel = document.getElementById('panel');
  if (panel) collapseOnScroll(panel);

  // ── Breite der Seitenleiste: Griff am rechten Rand ziehen, Doppelklick = Vorgabe; je Browser und Instanz ──
  function sideResizer() {
    const side = document.getElementById('sidebar');
    if (!side) return;
    const cfg = window.SPM_CONFIG || window.AMP_CONFIG || {};
    // Apple kennt keine Instanz in den Startdaten (ein Slot je Fenster), dann gilt die Breite für alle Apple-Kacheln
    const key = (window.SPM_CONFIG ? 'symconSpotifySideW_' : 'symconAppleMusicSideW_') + (cfg.instance || '');
    const root = document.documentElement;
    const clamp = w => Math.round(Math.max(180, Math.min(w, 400, root.clientWidth / 2)));
    let raf = 0;
    const apply = w => {
      if (w) root.style.setProperty('--side-w', clamp(w) + 'px'); else root.style.removeProperty('--side-w');
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    };
    let saved = 0;
    try { saved = parseInt(localStorage.getItem(key) || '0', 10) || 0; } catch (e) { /* ohne Speicher */ }
    if (saved) apply(saved);
    const grip = document.createElement('div');
    grip.className = 'side-grip';
    side.appendChild(grip);
    grip.addEventListener('pointerdown', e => {
      e.preventDefault();
      grip.setPointerCapture(e.pointerId);
      grip.classList.add('drag');
      const x0 = e.clientX, w0 = side.getBoundingClientRect().width;
      const move = ev => apply(Math.max(1, w0 + ev.clientX - x0)); // 0 hiesse „Vorgabe“
      const up = () => {
        grip.classList.remove('drag');
        grip.removeEventListener('pointermove', move);
        grip.removeEventListener('pointerup', up);
        grip.removeEventListener('pointercancel', up);
        try { localStorage.setItem(key, String(Math.round(side.getBoundingClientRect().width))); } catch (e2) { /* ohne Speicher */ }
      };
      grip.addEventListener('pointermove', move);
      grip.addEventListener('pointerup', up);
      grip.addEventListener('pointercancel', up);
    });
    grip.addEventListener('dblclick', () => {
      apply(0);
      try { localStorage.removeItem(key); } catch (e) { /* ohne Speicher */ }
    });
  }
  sideResizer();

  window.AMPNav = { render, fit, sidebar, setMin };
})();
