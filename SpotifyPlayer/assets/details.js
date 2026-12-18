/* Musikplayer für Spotify – Detailansichten: Künstler, Album/Playlist mit Trackliste, Album des
   laufenden Titels. Gemeinsame Bausteine kommen aus ui.js (window.AMPUI). */
(function () {
  'use strict';
  const AMP = window.AMP;
  const ui = window.AMPUI;
  const { $, T, esc, fmt, notice, renderList, toItem, moreButton, markPlaying } = ui;
  const svg = window.AMPIcons.svg;
  let stack = []; // Ansichten vor dem Öffnen von Album/Playlist/Künstler (Knoten + Scrollstand), verschachtelt

  // Detailansicht beginnen: die bisherige Ansicht samt Scrollstand auf den Stapel legen,
  // „Zurück“ setzt sie unverändert wieder ein (auch verschachtelt: Künstler → Album → zurück).
  // root: eigene Seite ohne Zurück (Playlist aus der Seitenleiste)
  function beginDetail(root) {
    const panel = $('panel');
    panel.classList.add('detail');
    if (root) {
      stack = [];
      panel.onscroll = null;
      panel.innerHTML = '';
      panel.scrollTop = 0;
      return panel;
    }
    if (stack.length && stack[stack.length - 1].tab !== ui.tab()) stack = [];
    stack.push({ tab: ui.tab(), nodes: Array.from(panel.childNodes), scroll: panel.scrollTop, onscroll: panel.onscroll, backdrop: ui.backdrop() });
    const depth = stack.length;
    panel.onscroll = null;
    panel.innerHTML = '';
    panel.scrollTop = 0;
    const back = document.createElement('button');
    back.className = 'back';
    back.innerHTML = svg('back') + '<span>' + esc(T('Back')) + '</span>';
    back.onclick = () => {
      const view = stack.length === depth ? stack.pop() : null;
      panel.classList.toggle('detail', stack.length > 0);
      if (view && view.tab === ui.tab()) {
        panel.replaceChildren(...view.nodes);
        panel.scrollTop = view.scroll;
        panel.onscroll = view.onscroll;
        ui.setBackdrop(view.backdrop);
      } else {
        stack = [];
        ui.rerender();
      }
    };
    panel.appendChild(back);
    return panel;
  }

  // ── Eckdaten: Anzahl, Dauer, Follower ──
  const lang = () => navigator.language || 'de-DE';
  const songs = n => n + ' ' + T(n === 1 ? 'song' : 'songs');
  function length(ms) {
    const min = Math.round(ms / 60000);
    return min >= 60 ? Math.floor(min / 60) + ' ' + T('hr') + ' ' + (min % 60) + ' ' + T('min') : min + ' ' + T('min');
  }
  function followers(resource) {
    const n = resource.followers && resource.followers.total;
    if (typeof n !== 'number' || n <= 0) return '';
    try { return new Intl.NumberFormat(lang(), { notation: 'compact', maximumFractionDigits: 1 }).format(n) + ' ' + T('followers'); } catch (e) { return n + ' ' + T('followers'); }
  }
  const KINDS = { album: 'Album', single: 'Single', compilation: 'Compilation' };

  // Kopf einer Detailseite wie in den Musik-Apps: großes Bild, Art, Name, Untertitel, Eckdaten und Aktionen
  // (Abspielen bzw. Pause, Zufall, ⋯). Breit nebeneinander, schmal untereinander und mittig (Container-Abfrage
  // in player.css). count(): Zahl der Titel für den zufälligen Einstieg, sobald bekannt.
  function head(resource, round, sub, kind, count) {
    const el = document.createElement('div');
    el.className = 'album-head';
    const art = AMP.artwork(ui.imagesOf(resource), 640);
    const label = kind === 'album' ? T(KINDS[resource.album_type] || 'Album') : T(kind === 'playlist' ? 'Playlist' : 'Artist');
    el.innerHTML = '<div class="hero"><span class="album-art' + (round ? ' round' : '') + '"' + (art ? ' style="background-image:url(&quot;' + esc(art) + '&quot;)"' : '') + '></span>'
      + '<span class="txt"><small class="kind">' + esc(label) + '</small><b class="name">' + esc(resource.name) + '</b>'
      + (sub ? '<small class="by">' + esc(sub) + '</small>' : '') + '<small class="facts"></small><span class="album-actions"></span></span></div>';
    const actions = el.querySelector('.album-actions');
    const playRef = { type: kind, id: String(resource.id) };
    const play = document.createElement('button');
    play.className = 'primary hero-play';
    play.dataset.hero = JSON.stringify(playRef);
    play.setAttribute('aria-label', T('Play'));
    play.innerHTML = svg('play', 'play-icon') + '<span class="label">' + esc(T('Play')) + '</span>';
    // Läuft dieser Inhalt schon: anhalten bzw. weiter; sonst von vorn
    play.onclick = () => ui.playOrToggle(playRef);
    actions.appendChild(play);
    const shuffle = document.createElement('button');
    shuffle.className = 'hero-shuffle';
    shuffle.innerHTML = svg('shuffle', 'play-icon') + '<span class="label">' + esc(T('Shuffle play')) + '</span>';
    shuffle.setAttribute('aria-label', T('Shuffle'));
    // Zufällig: an einer zufälligen Stelle einsteigen (Künstler kennen keinen Einstieg) und Zufall einschalten
    shuffle.onclick = async () => {
      const n = kind === 'artist' ? 0 : (count && count()) || resource.total_tracks || 0;
      const args = Object.assign({}, playRef);
      if (n > 1) args.index = Math.floor(Math.random() * n);
      if (await AMP.run('playItem', args)) AMP.run('shuffle', { value: true });
    };
    actions.appendChild(shuffle);
    const more = document.createElement('button');
    more.className = 'more';
    more.innerHTML = svg('more');
    more.setAttribute('aria-label', T('More'));
    more.onclick = () => window.AMPActions.menu(ui.refOf(resource));
    actions.appendChild(more);
    facts(el, kind === 'artist' ? [followers(resource)] : [yearOf(resource)]);
    return el;
  }
  function facts(el, parts) {
    el.querySelector('.facts').textContent = parts.filter(Boolean).join(' · ');
  }

  // ── Künstler: Top-Titel, Alben, Singles und EPs ──
  function showArtist(resource) {
    const id = String(resource.id);
    const panel = beginDetail();
    ui.setBackdrop(null);
    const top = head(resource, true, '', 'artist');
    panel.appendChild(top);
    markPlaying();
    // Bild oder Follower fehlen (Favorit aus der Instanz, Künstler eines Titels): nachladen
    if (!AMP.artwork(ui.imagesOf(resource), 240) || !resource.followers) {
      AMP.api('/v1/artists/' + encodeURIComponent(id)).then(full => {
        const url = AMP.artwork(full.images, 640);
        if (url) top.querySelector('.album-art').style.backgroundImage = 'url("' + url.replace(/"/g, '%22') + '")';
        top.querySelector('.txt .name').textContent = full.name || resource.name || '';
        facts(top, [followers(full)]);
      }).catch(() => {});
    }
    const list = document.createElement('div');
    list.appendChild(ui.skeleton('rows'));
    panel.appendChild(list);
    (async () => {
      const base = '/v1/artists/' + encodeURIComponent(id);
      // Top-Titel des Künstlers; gibt Spotify sie nicht heraus (Apps im Development Mode: HTTP 403), die Suche nach seinen Titeln
      const topTracks = async () => {
        try { return (await AMP.api(base + '/top-tracks', { market: 'from_token' })).tracks || []; } catch (e) { /* Rückfall */ }
        const name = resource.name || (await AMP.api(base).catch(() => ({}))).name || '';
        if (!name) return [];
        const found = await AMP.api('/v1/search', { q: 'artist:"' + name.replace(/"/g, '') + '"', type: 'track', limit: 10, market: 'from_token' }).catch(() => ({}));
        return ((found.tracks && found.tracks.items) || []).filter(t => t && (t.artists || []).some(a => a.id === id));
      };
      const [top, albums] = await Promise.all([
        topTracks(),
        AMP.apiAll(base + '/albums', { include_groups: 'album,single', limit: 50, market: 'from_token' }, 50).catch(() => []),
      ]);
      list.innerHTML = '';
      const tracks = top.slice(0, 10);
      if (tracks.length) {
        const h = document.createElement('h3');
        h.textContent = T('Top songs');
        list.appendChild(h);
        const holder = document.createElement('div');
        list.appendChild(holder);
        // Unter dem Titel das Album statt des Künstlers, der steht schon im Kopf
        renderList(tracks.map(t => { const item = toItem(t); if (item && t.album && t.album.name) item.sub = t.album.name; return item; }).filter(Boolean), '', holder);
      }
      // Alben und Singles getrennt als Kachelraster mit Erscheinungsjahr, jüngste zuerst, ohne Dubletten
      // (gleicher Name in mehreren Märkten)
      const seen = {};
      const unique = albums.filter(a => a && a.name && !seen[a.name] && (seen[a.name] = true))
        .sort((a, b) => String(b.release_date || '').localeCompare(String(a.release_date || '')));
      [[T('Albums'), unique.filter(a => a.album_type !== 'single')], [T('Singles and EPs'), unique.filter(a => a.album_type === 'single')]].forEach(([title, group]) => {
        if (!group.length) return;
        const h = document.createElement('h3');
        h.textContent = title;
        list.appendChild(h);
        ui.renderCards(group, list, 'grid', yearOf);
      });
      if (!list.children.length) list.innerHTML = '<p class="empty">' + esc(T('No results')) + '</p>';
    })().catch(e => { AMP.debug('artist: ' + (e && (e.stack || e.message) || e)); list.innerHTML = '<p class="empty">' + esc(T('No results')) + '</p>'; });
  }

  const yearOf = resource => {
    const date = resource.release_date || '';
    return /^\d{4}/.test(date) ? date.slice(0, 4) : '';
  };

  // Album aus einer Playlist-Zeile öffnen (die Zeile kennt nur Kennung und Name)
  function openAlbum(id) {
    AMP.api('/v1/albums/' + encodeURIComponent(id), { market: 'from_token' }).then(showCollection).catch(() => notice(T('No results')));
  }

  // ── Album oder Playlist mit Trackliste ──
  // Playlists zeigen je Titel das Cover und breit eine Spalte mit dem Album (Tipp öffnet es)
  function showCollection(resource, options) {
    const id = String(resource.id);
    const kind = ui.TYPES[resource.type];
    const ref = ui.refOf(resource);
    const panel = beginDetail(!!(options && options.root));
    // Das Cover des geöffneten Albums bzw. der Playlist wird zum Hintergrund
    ui.setBackdrop(ui.imagesOf(resource));
    let count = 0;
    const top = head(resource, false, ui.subOf(resource), kind, () => count);
    panel.appendChild(top);
    markPlaying();

    const list = document.createElement('div');
    list.className = 'tracks' + (kind === 'playlist' ? ' with-art' : '');
    list.appendChild(ui.skeleton('rows'));
    panel.appendChild(list);
    (async () => {
      // Playlist-Inhalte über /items (seit Februar 2026, Einträge unter item)
      const path = kind === 'album' ? '/v1/albums/' + encodeURIComponent(id) + '/tracks' : '/v1/playlists/' + encodeURIComponent(id) + '/items';
      const params = kind === 'album' ? { limit: 50, market: 'from_token' } : { limit: 50, market: 'from_token', additional_types: 'track', fields: 'next,items(item(id,uri,name,type,duration_ms,track_number,explicit,artists(name),album(id,name,images)))' };
      const items = await AMP.apiAll(path, params, 1000);
      list.innerHTML = '';
      let total = 0;
      items.forEach((entry, index) => {
        const t = kind === 'album' ? entry : entry && entry.item;
        if (!t || !t.id || t.type === 'episode') return;
        count++;
        total += t.duration_ms || 0;
        const row = document.createElement('button');
        row.className = 'row track';
        const artists = (t.artists || []).map(a => a.name).join(', ');
        const album = kind === 'playlist' && t.album && t.album.id ? t.album : null;
        const art = album ? AMP.artwork(album.images, 96) : '';
        row.innerHTML = '<span class="num">' + esc(kind === 'album' && t.track_number ? t.track_number : index + 1) + ui.EQ + '</span>'
          + (kind === 'playlist' ? '<span class="thumb noplay"' + ui.bgAttr(art) + '></span>' : '')
          + '<span class="txt"><b>' + esc(t.name) + '</b>' + (artists && artists !== ui.subOf(resource) || t.explicit ? '<small>' + (t.explicit ? '<span class="explicit" title="' + esc(T('Explicit')) + '">E</span>' : '') + esc(artists !== ui.subOf(resource) ? artists : '') + '</small>' : '') + '</span>'
          + (album ? '<span class="alb">' + esc(album.name) + '</span>' : '')
          + '<span class="dur">' + esc(fmt((t.duration_ms || 0) / 1000)) + '</span>' + moreButton();
        const trackRef = { type: 'track', id: String(t.id), uri: t.uri, name: t.name || '', inPlaylist: kind === 'playlist' ? { id, own: ref.own } : null };
        row.dataset.track = String(t.id);
        row.dataset.index = index;
        row.onclick = e => {
          const target = e.target instanceof Element ? e.target : null;
          if (target && target.closest('.more')) window.AMPActions.menu(trackRef);
          else if (album && target && target.closest('.alb')) openAlbum(album.id);
          else AMP.run('playItem', { type: kind, id, index: Number(row.dataset.index), track: String(t.id) });
        };
        list.appendChild(row);
        ui.lazy(row);
      });
      if (!list.children.length) list.innerHTML = '<p class="empty">' + esc(T('No results')) + '</p>';
      else facts(top, [kind === 'album' ? yearOf(resource) : '', songs(count) + (total ? ', ' + length(total) : '')]);
      markPlaying();
    })().catch(e => {
      AMP.debug('collection: ' + (e && (e.stack || e.message) || e));
      // Manche Playlists gibt Spotify nicht heraus (HTTP 403)
      list.innerHTML = '<p class="empty">' + esc(T(e && e.status === 403 ? 'Spotify does not share this content with this app' : 'No results')) + '</p>';
    });
  }

  // Album des laufenden Titels öffnen (Klick auf Titel in „Läuft gerade“)
  async function openNowPlayingAlbum() {
    const item = AMP.state().item;
    if (!item || !item.albumId) return;
    try {
      showCollection(await AMP.api('/v1/albums/' + encodeURIComponent(item.albumId), { market: 'from_token' }));
    } catch (e) { notice(T('No results')); }
  }

  window.AMPDetails = { showArtist, showCollection, openNowPlayingAlbum, reset: () => { stack = []; } };
})();
