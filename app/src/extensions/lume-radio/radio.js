/* Lume Радио · лёгкий плеер бесплатных интернет-станций и открытой музыки.
   Работает только по запросу пользователя: без фоновых таймеров и автозапуска. */
'use strict';

(() => {
  const MIRRORS = [
    'https://de1.api.radio-browser.info',
    'https://de2.api.radio-browser.info',
    'https://at1.api.radio-browser.info',
  ];
  const STORAGE_KEY = 'lume-radio:v1';
  const MAX_STATIONS = 48;
  const SUPPORTED_CODEC = /^(mp3|aac\+?|ogg|opus|vorbis|flac)\b/i;

  const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ESC_MAP[ch]);
  }

  function hueOf(text) {
    let h = 7;
    const value = String(text || '');
    for (let i = 0; i < value.length; i += 1) h = (h * 31 + value.charCodeAt(i)) % 360;
    return h;
  }

  function initialOf(name) {
    const match = String(name || '').replace(/^[^\p{L}\p{N}]+/u, '').match(/[\p{L}\p{N}]/u);
    return match ? match[0].toUpperCase() : '♪';
  }

  function normalizeTags(value) {
    const list = Array.isArray(value) ? value : String(value || '').split(',');
    const out = [];
    for (const item of list) {
      const tag = String(item || '').replace(/\s+/g, ' ').trim();
      if (!tag || tag.length > 28) continue;
      if (out.some((t) => t.toLowerCase() === tag.toLowerCase())) continue;
      out.push(tag);
      if (out.length >= 5) break;
    }
    return out;
  }

  function cleanStation(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (raw.hls === 1 || raw.hls === true) return null;
    let url = String(raw.url_resolved || '').trim();
    if (!/^https:\/\//i.test(url)) url = String(raw.url || '').trim();
    if (!/^https:\/\//i.test(url) || /\.m3u8(?:[?#]|$)/i.test(url)) return null;
    const codec = String(raw.codec || '').trim();
    if (codec && !SUPPORTED_CODEC.test(codec)) return null;
    const name = String(raw.name || '').replace(/\s+/g, ' ').trim().slice(0, 100);
    if (!name) return null;
    const bitrate = Math.round(Number(raw.bitrate) || 0);
    return {
      uuid: String(raw.uuid || raw.stationuuid || url).slice(0, 128),
      name,
      url,
      tags: normalizeTags(raw.tags),
      country: String(raw.country || '').replace(/\s+/g, ' ').trim().slice(0, 48),
      codec: codec ? codec.toUpperCase() : '',
      bitrate: bitrate > 0 && bitrate < 1024 ? bitrate : 0,
    };
  }

  function cleanStationList(list) {
    const out = [];
    const seen = new Set();
    for (const raw of Array.isArray(list) ? list : []) {
      const station = cleanStation(raw);
      if (!station) continue;
      const key = station.url.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(station);
      if (out.length >= MAX_STATIONS) break;
    }
    return out;
  }

  function stationMeta(station) {
    if (!station) return '';
    const parts = [];
    if (station.tags && station.tags.length) parts.push(station.tags.slice(0, 2).join(' · '));
    if (station.country) parts.push(station.country);
    const quality = [station.codec, station.bitrate ? `${station.bitrate} кбит/с` : ''].filter(Boolean).join(' ');
    if (quality) parts.push(quality);
    return parts.join(' · ');
  }

  function isSameStation(a, b) {
    if (!a || !b) return false;
    return a.uuid === b.uuid || a.url === b.url;
  }

  const CURATED_RAW = [
    { uuid: 'curated-groovesalad', name: 'SomaFM Groove Salad', url: 'https://ice1.somafm.com/groovesalad-128-mp3', tags: ['chillout', 'downtempo'], country: 'США', codec: 'MP3', bitrate: 128 },
    { uuid: 'curated-dronezone', name: 'SomaFM Drone Zone', url: 'https://ice1.somafm.com/dronezone-128-mp3', tags: ['ambient', 'space'], country: 'США', codec: 'MP3', bitrate: 128 },
    { uuid: 'curated-defcon', name: 'SomaFM DEF CON Radio', url: 'https://ice1.somafm.com/defcon-128-mp3', tags: ['electronic', 'synth'], country: 'США', codec: 'MP3', bitrate: 128 },
    { uuid: 'curated-rp-main', name: 'Radio Paradise Main Mix', url: 'https://stream.radioparadise.com/mp3-128', tags: ['eclectic', 'rock'], country: 'США', codec: 'MP3', bitrate: 128 },
    { uuid: 'curated-rp-mellow', name: 'Radio Paradise Mellow Mix', url: 'https://stream.radioparadise.com/mellow-128', tags: ['mellow', 'chill'], country: 'США', codec: 'AAC', bitrate: 128 },
    { uuid: 'curated-nightwave', name: 'Nightwave Plaza', url: 'https://radio.plaza.one/ogg', tags: ['chillwave', 'citypop'], country: 'Онлайн', codec: 'OGG', bitrate: 96 },
    { uuid: 'curated-classic-vinyl', name: 'Classic Vinyl HD', url: 'https://icecast.walmradio.com:8443/classic', tags: ['oldies', 'jazz'], country: 'США', codec: 'MP3', bitrate: 320 },
    { uuid: 'curated-jazz', name: 'Instrumental Jazz', url: 'https://jfm1.hostingradio.ru:14536/ijstream.mp3', tags: ['jazz', 'instrumental'], country: 'Россия', codec: 'MP3', bitrate: 128 },
    { uuid: 'curated-anonfm', name: 'Anon.FM', url: 'https://icecast.anon.fm/radio', tags: ['anime', 'dnb', 'rock'], country: 'Россия', codec: 'MP3', bitrate: 192 },
    { uuid: 'curated-russian-hits', name: 'Radio Record Russian Hits', url: 'https://radiorecord.hostingradio.ru/russianhits96.aacp', tags: ['russian', 'pop'], country: 'Россия', codec: 'AAC', bitrate: 0 },
    { uuid: 'curated-dfm-90', name: 'DFM Дискач 90-х', url: 'https://dfm-disc90.hostingradio.ru/disc9096.aacp', tags: ['retro', 'dance'], country: 'Россия', codec: 'AAC', bitrate: 96 },
    { uuid: 'curated-relax-chillout', name: 'Relax FM Chillout', url: 'https://pub0201.101.ru/stream/trust/mp3/128/24', tags: ['chillout', 'relax'], country: 'Россия', codec: 'MP3', bitrate: 128 },
    { uuid: 'curated-trancehouse', name: 'Radio Record Trancehouse', url: 'https://radiorecord.hostingradio.ru/trancehouse96.aacp', tags: ['trance', 'electronic'], country: 'Россия', codec: 'AAC', bitrate: 0 },
    { uuid: 'curated-russkoe', name: 'Русское Радио', url: 'https://rusradio.hostingradio.ru/rusradio96.aacp', tags: ['pop', 'russian'], country: 'Россия', codec: 'AAC', bitrate: 0 },
  ];
  const CURATED = CURATED_RAW.map(cleanStation).filter(Boolean);

  const CHIPS = [
    { id: 'curated', label: 'Подборка' },
    { id: 'popular', label: 'Популярное', params: { tag: 'music' } },
    { id: 'jazz', label: 'Джаз', params: { tag: 'jazz' } },
    { id: 'classical', label: 'Классика', params: { tag: 'classical' } },
    { id: 'oldies', label: 'Ретро', params: { tag: 'oldies' } },
    { id: 'rock', label: 'Рок', params: { tag: 'rock' } },
    { id: 'electronic', label: 'Электроника', params: { tag: 'electronic' } },
    { id: 'favorites', label: 'Избранное' },
  ];

  const ICONS = {
    play: '<svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor" aria-hidden="true"><path d="M8 5.2v13.6L19 12z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor" aria-hidden="true"><path d="M7 5h3.6v14H7zm6.4 0H17v14h-3.6z"/></svg>',
    spinner: '<svg class="spin" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 9 9"/></svg>',
    volume: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5v5h3.2l4.3 3.6V5.9L7.2 9.5z"/><path d="M15.2 9.2a4 4 0 0 1 0 5.6M17.8 6.8a7.4 7.4 0 0 1 0 10.4"/></svg>',
    mute: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5v5h3.2l4.3 3.6V5.9L7.2 9.5z"/><path d="m16 9.5 5 5m0-5-5 5"/></svg>',
    star: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" aria-hidden="true"><path d="m12 3.2 2.7 5.5 6 .9-4.35 4.25 1.03 6-5.38-2.83-5.38 2.83 1.03-6L3.3 9.6l6-.9z"/></svg>',
  };

  const el = {
    miniBtn: document.getElementById('mini-btn'),
    playerArt: document.getElementById('player-art'),
    playerTitle: document.getElementById('player-title'),
    playerMeta: document.getElementById('player-meta'),
    playerStatus: document.getElementById('player-status'),
    prevBtn: document.getElementById('prev-btn'),
    playBtn: document.getElementById('play-btn'),
    nextBtn: document.getElementById('next-btn'),
    favBtn: document.getElementById('fav-btn'),
    muteBtn: document.getElementById('mute-btn'),
    volume: document.getElementById('volume'),
    retryBtn: document.getElementById('retry-btn'),
    search: document.getElementById('search'),
    searchClear: document.getElementById('search-clear'),
    chips: document.getElementById('chips'),
    listTitle: document.getElementById('list-title'),
    list: document.getElementById('station-list'),
    empty: document.getElementById('list-empty'),
  };

  const state = {
    chip: 'curated',
    mode: 'chip', // chip | search
    query: '',
    stations: [],
    listLoading: false,
    listError: '',
    current: null,
    status: 'paused', // paused | loading | playing | error
    message: '',
    volume: 0.8,
    muted: false,
    favorites: [],
    listToken: 0,
    abort: null,
    mini: false,
  };

  let audio = null;
  let playToken = 0;
  let connectTimer = null;
  let searchTimer = null;
  let saveTimer = null;

  function clampVolume(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return 0.8;
    return Math.min(1, Math.max(0, n));
  }

  function loadSaved() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (raw && typeof raw === 'object') {
        state.volume = clampVolume(raw.volume);
        state.muted = !!raw.muted;
        if (Array.isArray(raw.favorites)) {
          const seen = new Set();
          for (const item of raw.favorites) {
            const station = cleanStation(item);
            if (!station || seen.has(station.uuid)) continue;
            seen.add(station.uuid);
            state.favorites.push(station);
            if (state.favorites.length >= 100) break;
          }
        }
        state.current = cleanStation(raw.lastStation);
      }
    } catch { /* localStorage может быть недоступно — работаем без сохранения */ }
    if (!state.current) state.current = CURATED[0] || null;
  }

  function persist() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        volume: state.volume,
        muted: state.muted,
        favorites: state.favorites,
        lastStation: state.current,
      }));
    } catch { /* ignore */ }
  }

  function scheduleSave() {
    if (saveTimer) return;
    saveTimer = setTimeout(() => { saveTimer = null; persist(); }, 180);
  }

  function isFavorite(station) {
    return !!station && state.favorites.some((item) => isSameStation(item, station));
  }

  function navigationList() {
    if (!state.listLoading && !state.listError && state.stations.length) return state.stations;
    return state.favorites.length && state.mode === 'chip' && state.chip === 'favorites' ? state.favorites : CURATED;
  }

  function listTitle() {
    if (state.mode === 'search') return `Поиск: «${state.query}»`;
    if (state.chip === 'curated') return 'Подборка Lume';
    if (state.chip === 'favorites') return state.favorites.length ? `Избранное · ${state.favorites.length}` : 'Избранное';
    const chip = CHIPS.find((item) => item.id === state.chip);
    return chip ? `Станции · ${chip.label}` : 'Станции';
  }

  function statusText() {
    if (state.status === 'loading') return state.message || 'Подключение…';
    if (state.status === 'playing') return 'Играет';
    if (state.status === 'error') return state.message || 'Не удалось подключиться';
    return state.message || (state.current ? 'Пауза' : 'Выберите станцию');
  }

  function renderChips() {
    const active = state.mode === 'chip' ? state.chip : '';
    el.chips.innerHTML = CHIPS.map((chip) => {
      const selected = chip.id === active;
      const count = chip.id === 'favorites' && state.favorites.length ? `<span class="chip-count">${state.favorites.length}</span>` : '';
      return `<button type="button" class="chip${selected ? ' active' : ''}" role="tab" aria-selected="${selected}" data-chip="${chip.id}">${esc(chip.label)}${count}</button>`;
    }).join('');
  }

  function renderVolume() {
    const percent = Math.round(state.volume * 100);
    el.volume.value = String(percent);
    el.volume.style.setProperty('--fill', `${percent}%`);
    el.muteBtn.innerHTML = state.muted || state.volume === 0 ? ICONS.mute : ICONS.volume;
    el.muteBtn.title = state.muted ? 'Включить звук' : 'Выключить звук';
    el.muteBtn.setAttribute('aria-label', el.muteBtn.title);
    el.muteBtn.setAttribute('aria-pressed', String(state.muted));
  }

  function renderPlayer() {
    const station = state.current;
    if (station) {
      const hue = hueOf(station.name);
      el.playerTitle.textContent = station.name;
      el.playerMeta.textContent = stationMeta(station) || 'Интернет-радио';
      el.playerArt.textContent = initialOf(station.name);
      el.playerArt.style.setProperty('--h', String(hue));
      el.playerArt.style.setProperty('--h2', String((hue + 42) % 360));
    } else {
      el.playerTitle.textContent = 'Выберите станцию';
      el.playerMeta.textContent = 'Бесплатные интернет-станции';
      el.playerArt.textContent = '♪';
      el.playerArt.style.removeProperty('--h');
      el.playerArt.style.removeProperty('--h2');
    }
    const busy = state.status === 'loading';
    const playing = state.status === 'playing';
    el.playBtn.innerHTML = busy ? ICONS.spinner : (playing ? ICONS.pause : ICONS.play);
    const playLabel = busy ? 'Остановить подключение' : (playing ? 'Пауза' : 'Слушать');
    el.playBtn.title = playLabel;
    el.playBtn.setAttribute('aria-label', playLabel);
    el.playBtn.disabled = !station;
    el.playerStatus.textContent = statusText();
    el.playerStatus.dataset.state = state.status;
    el.retryBtn.hidden = state.status !== 'error';
    const favorite = isFavorite(station);
    el.favBtn.classList.toggle('active', favorite);
    el.favBtn.setAttribute('aria-pressed', String(favorite));
    el.favBtn.title = favorite ? 'Убрать из избранного' : 'В избранное';
    el.favBtn.setAttribute('aria-label', el.favBtn.title);
    el.favBtn.disabled = !station;
    const canStep = navigationList().length > 1;
    el.prevBtn.disabled = !canStep;
    el.nextBtn.disabled = !canStep;
    renderVolume();
  }

  function updateActiveRow() {
    for (const row of el.list.querySelectorAll('.station-row')) {
      const station = state.stations[Number(row.dataset.index)];
      const active = isSameStation(station, state.current);
      row.classList.toggle('is-active', active);
      row.classList.toggle('is-playing', active && state.status === 'playing');
      const main = row.querySelector('.station-main');
      if (main) main.setAttribute('aria-current', active ? 'true' : 'false');
    }
  }

  function renderList() {
    renderChips();
    el.listTitle.textContent = listTitle();
    if (state.listLoading) {
      el.empty.hidden = true;
      el.list.innerHTML = Array.from({ length: 6 }, () => '<div class="station-skeleton" aria-hidden="true"></div>').join('');
      return;
    }
    if (state.listError) {
      el.list.innerHTML = '';
      el.empty.hidden = false;
      el.empty.innerHTML = `<b>Каталог недоступен</b><span>${esc(state.listError)}</span><button type="button" data-action="retry-list">Повторить</button>`;
      return;
    }
    if (!state.stations.length) {
      el.list.innerHTML = '';
      el.empty.hidden = false;
      if (state.mode === 'chip' && state.chip === 'favorites') {
        el.empty.innerHTML = '<b>Избранное пока пусто</b><span>Нажмите на звёздочку рядом со станцией — она появится здесь и сохранится.</span>';
      } else if (state.mode === 'search') {
        el.empty.innerHTML = '<b>Ничего не найдено</b><span>Попробуйте другое название или выберите подборку по жанру.</span>';
      } else {
        el.empty.innerHTML = '<b>Станций нет</b><span>Попробуйте выбрать другую подборку.</span>';
      }
      return;
    }
    el.empty.hidden = true;
    el.list.innerHTML = state.stations.map((station, index) => {
      const active = isSameStation(station, state.current);
      const favorite = isFavorite(station);
      const hue = hueOf(station.name);
      return `<div class="station-row${active ? ' is-active' : ''}${active && state.status === 'playing' ? ' is-playing' : ''}" role="listitem" data-index="${index}">
        <button class="station-main" type="button" data-station="${index}" aria-current="${active}" aria-label="Слушать ${esc(station.name)}">
          <span class="station-art" style="--h:${hue};--h2:${(hue + 42) % 360}" aria-hidden="true">${esc(initialOf(station.name))}</span>
          <span class="station-text">
            <span class="station-name">${esc(station.name)}</span>
            <span class="station-meta">${esc(stationMeta(station) || 'Интернет-радио')}</span>
          </span>
        </button>
        <button class="station-fav${favorite ? ' active' : ''}" type="button" data-fav="${index}" aria-pressed="${favorite}" title="${favorite ? 'Убрать из избранного' : 'В избранное'}" aria-label="${favorite ? 'Убрать из избранного' : 'В избранное'}">${ICONS.star}</button>
      </div>`;
    }).join('');
  }

  function updateMediaMetadata() {
    if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined' || !state.current) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: state.current.name,
        artist: stationMeta(state.current).slice(0, 140) || 'Lume Радио',
        album: 'Lume Радио',
      });
    } catch { /* ignore */ }
  }

  function updateMediaPlayback() {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.playbackState = state.status === 'playing' ? 'playing' : (state.status === 'paused' ? 'paused' : 'none');
    } catch { /* ignore */ }
  }

  function setStatus(status, message = '') {
    state.status = status;
    state.message = message;
    renderPlayer();
    updateActiveRow();
    updateMediaPlayback();
  }

  function disposeAudio() {
    const old = audio;
    audio = null;
    if (!old) return;
    try { old.pause(); } catch { /* ignore */ }
    try { old.removeAttribute('src'); old.load(); } catch { /* ignore */ }
  }

  function clearConnectTimer() {
    if (connectTimer) { clearTimeout(connectTimer); connectTimer = null; }
  }

  function mediaErrorMessage(error) {
    const name = error && error.name;
    if (name === 'NotAllowedError') return 'Нажмите «Слушать» ещё раз, чтобы разрешить воспроизведение.';
    if (name === 'NotSupportedError') return 'Формат потока не поддерживается. Выберите другую станцию.';
    return 'Не удалось подключиться к станции. Попробуйте ещё раз или выберите другую.';
  }

  function handlePlaybackError(token, message) {
    if (token !== playToken) return;
    playToken += 1;
    clearConnectTimer();
    disposeAudio();
    setStatus('error', message);
  }

  function startPlayback() {
    const station = state.current;
    if (!station) return;
    playToken += 1;
    const token = playToken;
    clearConnectTimer();
    disposeAudio();
    setStatus('loading');
    updateMediaMetadata();

    let next;
    try { next = new Audio(); } catch (error) { handlePlaybackError(token, mediaErrorMessage(error)); return; }
    audio = next;
    next.preload = 'none';
    next.volume = clampVolume(state.volume);
    next.muted = state.muted;
    const isCurrent = () => token === playToken && audio === next;

    next.addEventListener('playing', () => {
      if (!isCurrent()) return;
      clearConnectTimer();
      if (state.status !== 'playing') setStatus('playing');
    });
    next.addEventListener('waiting', () => {
      if (!isCurrent() || state.status !== 'playing') return;
      setStatus('loading', 'Буферизация…');
    });
    next.addEventListener('stalled', () => {
      if (!isCurrent() || state.status !== 'playing') return;
      setStatus('loading', 'Буферизация…');
    });
    next.addEventListener('error', () => {
      if (!isCurrent()) return;
      handlePlaybackError(token, 'Не удалось подключиться к станции. Поток временно недоступен — попробуйте ещё раз или выберите другую.');
    });

    connectTimer = setTimeout(() => {
      if (token !== playToken || state.status !== 'loading') return;
      handlePlaybackError(token, 'Станция не отвечает. Попробуйте ещё раз или выберите другую.');
    }, 14000);

    try { next.src = station.url; } catch (error) { handlePlaybackError(token, mediaErrorMessage(error)); return; }
    let promise;
    try { promise = next.play(); } catch (error) { handlePlaybackError(token, mediaErrorMessage(error)); return; }
    if (promise && typeof promise.catch === 'function') {
      promise.catch((error) => {
        if (token !== playToken) return;
        handlePlaybackError(token, mediaErrorMessage(error));
      });
    }
  }

  function pausePlayback() {
    playToken += 1;
    clearConnectTimer();
    disposeAudio();
    setStatus('paused');
  }

  function togglePlayback() {
    if (!state.current) return;
    if (state.status === 'playing' || state.status === 'loading') pausePlayback();
    else startPlayback();
  }

  function playStation(station) {
    if (!station) return;
    state.current = station;
    persist();
    updateMediaMetadata();
    startPlayback();
    renderList();
  }

  function stepStation(delta) {
    const list = navigationList();
    if (!list.length) return;
    const index = list.findIndex((item) => isSameStation(item, state.current));
    const nextIndex = index < 0 ? (delta > 0 ? 0 : list.length - 1) : (index + delta + list.length) % list.length;
    playStation(list[nextIndex]);
  }

  function toggleFavorite(station) {
    if (!station) return;
    const index = state.favorites.findIndex((item) => isSameStation(item, station));
    if (index >= 0) state.favorites.splice(index, 1);
    else {
      state.favorites.unshift(station);
      if (state.favorites.length > 100) state.favorites.length = 100;
    }
    persist();
    if (state.mode === 'chip' && state.chip === 'favorites') state.stations = state.favorites.slice();
    renderList();
    renderPlayer();
  }

  function toggleMute() {
    state.muted = !state.muted;
    if (!state.muted && state.volume === 0) state.volume = 0.6;
    if (audio) { audio.muted = state.muted; audio.volume = clampVolume(state.volume); }
    persist();
    renderPlayer();
  }

  function onVolumeInput() {
    state.volume = clampVolume(Number(el.volume.value) / 100);
    if (state.volume > 0) state.muted = false;
    if (audio) { audio.volume = state.volume; audio.muted = state.muted; }
    renderVolume();
    scheduleSave();
  }

  async function fetchCatalog(params, outerSignal) {
    const query = new URLSearchParams({
      hidebroken: 'true', is_https: 'true', limit: String(MAX_STATIONS),
      order: 'clickcount', reverse: 'true', ...params,
    });
    let lastError = null;
    for (const base of MIRRORS) {
      if (outerSignal && outerSignal.aborted) throw new DOMException('Aborted', 'AbortError');
      const ctrl = new AbortController();
      const onAbort = () => ctrl.abort();
      if (outerSignal) outerSignal.addEventListener('abort', onAbort, { once: true });
      const timer = setTimeout(() => ctrl.abort(), 8000);
      try {
        const response = await fetch(`${base}/json/stations/search?${query.toString()}`, { signal: ctrl.signal, cache: 'no-store' });
        if (!response || !response.ok) throw new Error(`HTTP ${response ? response.status : 'error'}`);
        const data = await response.json();
        if (!Array.isArray(data)) throw new Error('Некорректный ответ каталога');
        return cleanStationList(data);
      } catch (error) {
        if (outerSignal && outerSignal.aborted) throw error;
        lastError = error;
      } finally {
        clearTimeout(timer);
        if (outerSignal) outerSignal.removeEventListener('abort', onAbort);
      }
    }
    throw lastError || new Error('Каталог недоступен');
  }

  function cancelListRequest() {
    if (state.abort) { state.abort.abort(); state.abort = null; }
    state.listToken += 1;
  }

  async function loadCatalog(params) {
    cancelListRequest();
    const ctrl = new AbortController();
    state.abort = ctrl;
    const token = state.listToken;
    state.listLoading = true;
    state.listError = '';
    state.stations = [];
    renderList();
    try {
      const stations = await fetchCatalog(params, ctrl.signal);
      if (token !== state.listToken) return;
      state.stations = stations;
      state.listLoading = false;
      renderList();
    } catch (error) {
      if (token !== state.listToken || (error && error.name === 'AbortError')) return;
      state.listLoading = false;
      state.listError = 'Проверьте подключение к интернету и попробуйте снова.';
      state.stations = [];
      renderList();
    } finally {
      if (state.abort === ctrl) state.abort = null;
    }
  }

  function selectChip(id) {
    const chip = CHIPS.find((item) => item.id === id);
    if (!chip) return;
    if (searchTimer) { clearTimeout(searchTimer); searchTimer = null; }
    state.chip = id;
    state.mode = 'chip';
    state.query = '';
    el.search.value = '';
    el.searchClear.hidden = true;
    cancelListRequest();
    state.listLoading = false;
    state.listError = '';
    if (id === 'curated') {
      state.stations = CURATED.slice();
      renderList();
      return;
    }
    if (id === 'favorites') {
      state.stations = state.favorites.slice();
      renderList();
      return;
    }
    loadCatalog(chip.params);
  }

  function runSearch(rawQuery) {
    const query = String(rawQuery || '').trim();
    if (!query) { selectChip(state.chip || 'curated'); return; }
    state.mode = 'search';
    state.query = query;
    loadCatalog({ name: query });
  }

  function onSearchInput() {
    const value = el.search.value;
    el.searchClear.hidden = !value;
    if (searchTimer) { clearTimeout(searchTimer); searchTimer = null; }
    const query = value.trim();
    if (!query) {
      if (state.mode === 'search') selectChip(state.chip || 'curated');
      return;
    }
    if (query.length < 2) return;
    searchTimer = setTimeout(() => {
      searchTimer = null;
      if (el.search.value.trim() === query) runSearch(query);
    }, 450);
  }

  function clearSearch() {
    el.search.value = '';
    el.searchClear.hidden = true;
    if (searchTimer) { clearTimeout(searchTimer); searchTimer = null; }
    selectChip(state.chip || 'curated');
    el.search.focus();
  }

  function retryList() {
    if (state.mode === 'search') runSearch(state.query);
    else if (state.chip === 'curated' || state.chip === 'favorites') selectChip(state.chip);
    else {
      const chip = CHIPS.find((item) => item.id === state.chip);
      if (chip && chip.params) loadCatalog(chip.params);
    }
  }

  function applyMini(on) {
    state.mini = !!on;
    document.body.classList.toggle('mini', state.mini);
    if (!el.miniBtn) return;
    const label = state.mini ? 'Развернуть плеер' : 'Мини-плеер';
    el.miniBtn.title = label;
    el.miniBtn.setAttribute('aria-label', label);
    el.miniBtn.setAttribute('aria-pressed', String(state.mini));
    el.miniBtn.classList.toggle('active', state.mini);
  }

  function bindEvents() {
    if (el.miniBtn && window.lumeRadio) {
      el.miniBtn.hidden = false;
      el.miniBtn.addEventListener('click', () => window.lumeRadio.setMini(!state.mini));
    }
    el.playBtn.addEventListener('click', togglePlayback);
    el.prevBtn.addEventListener('click', () => stepStation(-1));
    el.nextBtn.addEventListener('click', () => stepStation(1));
    el.favBtn.addEventListener('click', () => toggleFavorite(state.current));
    el.retryBtn.addEventListener('click', startPlayback);
    el.muteBtn.addEventListener('click', toggleMute);
    el.volume.addEventListener('input', onVolumeInput);
    el.volume.addEventListener('change', persist);
    el.chips.addEventListener('click', (event) => {
      const chip = event.target.closest('[data-chip]');
      if (chip) selectChip(chip.dataset.chip);
    });
    el.list.addEventListener('click', (event) => {
      const favButton = event.target.closest('[data-fav]');
      if (favButton) {
        const station = state.stations[Number(favButton.dataset.fav)];
        if (station) toggleFavorite(station);
        return;
      }
      const mainButton = event.target.closest('[data-station]');
      if (mainButton) {
        const station = state.stations[Number(mainButton.dataset.station)];
        if (station) playStation(station);
      }
    });
    el.empty.addEventListener('click', (event) => {
      if (event.target.closest('[data-action="retry-list"]')) retryList();
    });
    el.search.addEventListener('input', onSearchInput);
    el.search.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        if (searchTimer) { clearTimeout(searchTimer); searchTimer = null; }
        const query = el.search.value.trim();
        if (query.length >= 2) runSearch(query);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        clearSearch();
      }
    });
    el.searchClear.addEventListener('click', clearSearch);
    document.addEventListener('keydown', (event) => {
      if (event.code !== 'Space' || event.repeat || event.defaultPrevented) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target && target.closest('input, textarea, button, select, a, [role="button"]')) return;
      event.preventDefault();
      togglePlayback();
    });
    window.addEventListener('beforeunload', persist);
  }

  function initMediaSession() {
    if (!('mediaSession' in navigator)) return;
    const set = (action, handler) => { try { navigator.mediaSession.setActionHandler(action, handler); } catch { /* действие не поддерживается */ } };
    set('play', () => { if (state.status !== 'playing' && state.status !== 'loading') startPlayback(); });
    set('pause', pausePlayback);
    set('stop', pausePlayback);
    set('previoustrack', () => stepStation(-1));
    set('nexttrack', () => stepStation(1));
  }

  function init() {
    loadSaved();
    state.chip = 'curated';
    state.mode = 'chip';
    state.stations = CURATED.slice();
    bindEvents();
    initMediaSession();
    renderPlayer();
    renderList();
    updateMediaMetadata();
    if (window.lumeRadio) {
      window.lumeRadio.onMini(applyMini);
      window.lumeRadio.getMini().then(applyMini).catch(() => {});
    }
  }

  init();
})();
