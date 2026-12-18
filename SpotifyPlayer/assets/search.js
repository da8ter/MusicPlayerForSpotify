/* Musikplayer für Spotify – Suche: schmal ein eigener Reiter mit Feld über dem Inhalt, breit das Feld oben in der
   Seitenleiste. Leeres Feld: zuletzt Gesuchtes und alle Kategorien; Treffer mit bestem Treffer und Titeln daneben,
   darunter Künstler, Alben und Playlists als Regale. */
(function () {
  'use strict';
  const AMP = window.AMP;
  const cfg = AMP.cfg;
  const T = AMP.T;
  const ui = window.AMPUI;
  const { $, esc, renderList, section, toItem, TYPES, imagesOf, subOf, bgAttr, lazy, playOrToggle, notSignedIn, markPlaying, page, load } = ui;
  const svg = window.AMPIcons.svg;
  let viewBeforeSearch = 'home';
  let searchTimer = 0;

  function showSearch() {
    page('');
    search();
  }
  // Zuletzt gesucht: Begriffe, nach denen ein Treffer angetippt wurde (je Instanz im Browser, höchstens acht)
  const RECENT_KEY = 'spm.recentSearches.' + (cfg.instance || 0);
  function recentSearches() {
    try { const list = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); return Array.isArray(list) ? list.filter(s => typeof s === 'string') : []; } catch (e) { return []; }
  }
  function rememberSearch(term) {
    term = String(term || '').trim();
    if (term.length < 2) return;
    const list = [term].concat(recentSearches().filter(s => s.toLowerCase() !== term.toLowerCase())).slice(0, 8);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(list)); } catch (e) { /* privater Modus */ }
  }
  function bindSearch() {
    $('q').onkeydown = e => {
      if (e.key === 'Escape') {
        clearTimeout(searchTimer);
        $('q').value = '';
        $('q').blur();
        if (ui.tab() === 'search') { if (ui.wide()) ui.show(viewBeforeSearch); else search(); }
      }
      if (e.key === 'Enter') rememberSearch($('q').value);
    };
    $('q').oninput = () => {
      clearTimeout(searchTimer);
      if ($('q').value.trim().length >= 2) {
        if (ui.tab() !== 'search') { viewBeforeSearch = ui.tab(); ui.show('search'); }
        searchTimer = setTimeout(search, 400);
      } else if (ui.tab() === 'search') {
        if (ui.wide() && document.activeElement !== $('q')) ui.show(viewBeforeSearch);
        else search();
      }
    };
    // Breit: ein Tipp ins leere Feld zeigt zuletzt Gesuchtes und die Kategorien
    $('q').onfocus = () => { if (ui.wide() && ui.tab() !== 'search') { viewBeforeSearch = ui.tab(); ui.show('search'); } };
  }
  function searchRoot() {
    let root = $('panel').querySelector(':scope > .search-root');
    if (!root) {
      page('');
      root = document.createElement('div');
      root.className = 'search-root';
      // Wer einen Treffer antippt, hat gefunden: Begriff merken
      root.addEventListener('click', e => { if (e.target instanceof Element && e.target.closest('.results')) rememberSearch($('q').value); }, true);
      $('panel').appendChild(root);
    }
    return root;
  }

  // Leeres Feld: zuletzt gesucht und alle Kategorien zum Stöbern
  function searchHome(root) {
    if (notSignedIn()) return;
    const recent = recentSearches();
    if (recent.length) {
      const head = document.createElement('div');
      head.className = 'section-head';
      head.innerHTML = '<h3>' + esc(T('Recent searches')) + '</h3><button class="link">' + esc(T('Clear')) + '</button>';
      head.querySelector('button').onclick = () => { try { localStorage.removeItem(RECENT_KEY); } catch (e) { /* egal */ } search(); };
      root.appendChild(head);
      const chips = document.createElement('div');
      chips.className = 'chips';
      recent.forEach(term => {
        const chip = document.createElement('button');
        chip.className = 'chip';
        chip.innerHTML = svg('recent') + '<span>' + esc(term) + '</span>';
        chip.onclick = () => { $('q').value = term; rememberSearch(term); search(); };
        chips.appendChild(chip);
      });
      root.appendChild(chips);
    }
    if (window.AMPViews && window.AMPViews.browseAll) window.AMPViews.browseAll(root, 'search');
  }

  // Bester Treffer: gleichnamiger Eintrag (Künstler vor Titel, Album, Playlist), sonst ein passender Künstler, sonst der erste Titel
  const norm = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').trim();
  function topHit(data, term) {
    const t = norm(term);
    const firsts = ['artists', 'tracks', 'albums', 'playlists']
      .map(key => ((data[key] && data[key].items) || []).filter(r => r && TYPES[r.type] && r.id)[0]).filter(Boolean);
    return firsts.find(r => norm(r.name) === t) || firsts.find(r => r.type === 'artist' && norm(r.name).indexOf(t) === 0)
      || firsts.find(r => r.type === 'track') || firsts[0] || null;
  }
  const KIND = { artist: 'Artist', track: 'Song', album: 'Album', playlist: 'Playlist' };
  function renderTopHit(hit, tracks, target) {
    const box = document.createElement('div');
    box.className = 'top-hit';
    const type = TYPES[hit.type];
    const best = document.createElement('div');
    best.className = 'best-col';
    const play = { type, id: String(hit.id) };
    const sub = subOf(hit);
    best.innerHTML = '<h3>' + esc(T('Top result')) + '</h3><div class="best" role="button" tabindex="0">'
      + '<span class="thumb best-art' + (type === 'artist' ? ' round' : '') + '"' + bgAttr(AMP.artwork(imagesOf(hit), 300)) + '></span>'
      + '<b>' + esc(hit.name) + '</b><small><span class="kind">' + esc(T(KIND[type])) + '</span>' + (sub ? ' · ' + esc(sub) : '') + '</small>'
      + '<button class="best-play" aria-label="' + esc(T('Play')) + '">' + svg('play') + '</button></div>';
    const card = best.querySelector('.best');
    card.dataset.play = JSON.stringify(play);
    const open = type === 'artist' ? () => window.AMPDetails.showArtist(hit)
      : type === 'track' ? () => playOrToggle(play) : () => window.AMPDetails.showCollection(hit);
    card.onclick = e => { if (e.target instanceof Element && e.target.closest('.best-play')) playOrToggle(play); else open(); };
    card.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } };
    box.appendChild(best);
    const songs = (tracks || []).filter(r => r && r.type === 'track' && r.id).slice(0, 4);
    if (songs.length) {
      const col = document.createElement('div');
      col.className = 'songs-col';
      col.innerHTML = '<h3>' + esc(T('Songs')) + '</h3>';
      const list = document.createElement('div');
      col.appendChild(list);
      renderList(songs.map(toItem).filter(Boolean), '', list);
      box.appendChild(col);
    }
    target.appendChild(box);
    // Das große Cover oben gleich laden
    lazy(box, 1);
  }

  function search() {
    const term = $('q').value.trim();
    const root = searchRoot();
    root.innerHTML = '';
    if (term.length < 2) { searchHome(root); return; }
    const results = document.createElement('div');
    results.className = 'results';
    root.appendChild(results);
    load(async current => {
      const data = await AMP.api('/v1/search', { q: term, type: 'artist,track,album,playlist', limit: 8 });
      if (!current() || $('q').value.trim() !== term || !results.isConnected) return;
      const hit = topHit(data, term);
      if (!hit) { renderList([], T('No results'), results); return; }
      renderTopHit(hit, data.tracks && data.tracks.items, results);
      const tracks = ((data.tracks && data.tracks.items) || []).filter(Boolean).slice(4);
      section(T('Artists'), data.artists && data.artists.items, 'shelf', results);
      section(T('Albums'), data.albums && data.albums.items, 'shelf', results);
      section(T('Playlists'), data.playlists && data.playlists.items, 'shelf', results);
      if (tracks.length) section(T('More songs'), tracks, 'list', results);
      markPlaying();
    }, 'rows');
  }

  bindSearch();
  window.AMPSearch = { show: showSearch };
})();
