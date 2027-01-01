/* Lume · интерфейс хранилища паролей (шифрование выполняет main-процесс) */
(function () {
  'use strict';

  function create(ctx) {
    const { api, icon, esc, toast, modalShell, showModal, closeModal, openConfirmModal, onBeforeOpen, onOpenChange } = ctx;
    const panel = document.getElementById('vault-panel');
    if (!panel) return { toggle() {}, close() {}, isOpen() { return false; }, init() {} };

    const state = {
      open: false,
      view: 'loading', // loading | setup | locked | unlocked
      exists: false,
      unlocked: false,
      entries: [],
      query: '',
      error: '',
      idleMinutes: 5,
      lastError: '',
      busy: false,
    };
    let modalKind = '';
    let lastTouch = 0;
    let unlockedToastVisible = false;
    let pendingCredential = null;

    const $in = (sel, root = panel) => root.querySelector(sel);

    function hueOf(text) {
      let h = 7;
      for (let i = 0; i < String(text || '').length; i += 1) h = (h * 31 + String(text || '').charCodeAt(i)) % 360;
      return h;
    }

    function hostOf(url) {
      const raw = String(url || '').trim();
      if (!raw) return '';
      try {
        const parsed = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
        return parsed.hostname.replace(/^www\./i, '');
      } catch { return ''; }
    }

    // Канонический base32-секрет 2FA (понимает и вставку otpauth://-ссылки).
    function normalizeTotpInput(raw) {
      let value = String(raw || '').trim();
      if (!value) return '';
      if (/^otpauth:\/\//i.test(value)) {
        try { value = new URL(value).searchParams.get('secret') || ''; } catch { return ''; }
      }
      value = value.toUpperCase().replace(/[\s-]+/g, '').replace(/=+$/g, '');
      return /^[A-Z2-7]{8,256}$/.test(value) ? value : '';
    }

    function scorePassword(password) {
      const pw = String(password || '');
      if (!pw) return { score: 0, label: 'Надёжность' };
      const length = [...pw].length;
      let score = 0;
      if (length >= 8) score += 1;
      if (length >= 12) score += 1;
      if (/\p{Ll}/u.test(pw) && /\p{Lu}/u.test(pw)) score += 1;
      if (/\d/.test(pw) && /[^\p{L}\p{N}]/u.test(pw)) score += 1;
      if (length < 8) score = Math.min(score, 1);
      const labels = ['Слабый', 'Слабый', 'Средний', 'Хороший', 'Сильный'];
      return { score: Math.max(0, Math.min(4, score)), label: labels[Math.max(0, Math.min(4, score))] };
    }

    function randomInt(max) {
      const limit = Math.floor(0x100000000 / max) * max;
      const buf = new Uint32Array(1);
      let value;
      do { crypto.getRandomValues(buf); value = buf[0]; } while (value >= limit);
      return value % max;
    }

    function generatePassword(length = 20) {
      const sets = ['abcdefghijkmnopqrstuvwxyz', 'ABCDEFGHJKLMNPQRSTUVWXYZ', '23456789', '!@#$%^&*()-_=+[]{};:,.?'];
      const all = sets.join('');
      const chars = sets.map((set) => set[randomInt(set.length)]);
      while (chars.length < length) chars.push(all[randomInt(all.length)]);
      for (let i = chars.length - 1; i > 0; i -= 1) {
        const j = randomInt(i + 1);
        [chars[i], chars[j]] = [chars[j], chars[i]];
      }
      return chars.join('');
    }

    function filteredEntries() {
      const q = state.query.trim().toLowerCase();
      const list = state.entries.slice().sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'ru'));
      if (!q) return list;
      return list.filter((entry) => (
        String(entry.title || '').toLowerCase().includes(q)
        || String(entry.url || '').toLowerCase().includes(q)
        || String(entry.username || '').toLowerCase().includes(q)
      ));
    }

    function emptyHtml(title, text) {
      return `<div class="vault-empty"><div class="vault-empty-art">${icon('key', 24)}</div><b>${esc(title)}</b><span>${esc(text)}</span></div>`;
    }

    function entriesHtml() {
      const items = filteredEntries();
      if (!state.entries.length) return emptyHtml('Хранилище пока пусто', 'Нажмите «Добавить», чтобы сохранить первый логин и пароль.');
      if (!items.length) return emptyHtml('Ничего не найдено', 'Попробуйте изменить запрос или очистите поиск.');
      return items.map((entry) => {
        const title = entry.title || 'Без названия';
        const sub = [entry.username, hostOf(entry.url) || entry.url].filter(Boolean).join(' · ') || 'Без логина';
        const initial = (title.trim()[0] || '•').toUpperCase();
        const hue = hueOf(title);
        const canFill = typeof ctx.fillEntry === 'function';
        return `<div class="vault-item" data-id="${esc(entry.id)}">
          <button type="button" class="vault-item-main" data-vault-action="edit" data-id="${esc(entry.id)}" title="Открыть запись">
            <span class="vault-item-avatar" style="--vh:${hue};--vh2:${(hue + 42) % 360}" aria-hidden="true">${esc(initial)}</span>
            <span class="vault-item-text"><span class="vault-item-title">${esc(title)}</span><span class="vault-item-sub">${esc(sub)}${entry.totp ? ' · <span class="vault-2fa">2FA</span>' : ''}</span></span>
          </button>
          <span class="vault-item-actions">
            ${canFill ? `<button type="button" class="vault-icon-btn vault-fill-btn" data-vault-action="fill" data-id="${esc(entry.id)}" title="Заполнить логин и пароль на текущей странице (Ctrl+Shift+L)" aria-label="Заполнить на странице">${icon('log-in', 14)}</button>` : ''}
            ${entry.totp ? `<button type="button" class="vault-icon-btn" data-vault-action="copy-totp" data-id="${esc(entry.id)}" title="Копировать код 2FA" aria-label="Копировать код 2FA">${icon('clock', 14)}</button>` : ''}
            <button type="button" class="vault-icon-btn" data-vault-action="copy-login" data-id="${esc(entry.id)}" title="${entry.username ? 'Копировать логин' : 'Логин не указан'}" aria-label="Копировать логин"${entry.username ? '' : ' disabled'}>${icon('copy', 14)}</button>
            <button type="button" class="vault-icon-btn" data-vault-action="copy-pass" data-id="${esc(entry.id)}" title="${entry.password ? 'Копировать пароль' : 'Пароль не указан'}" aria-label="Копировать пароль"${entry.password ? '' : ' disabled'}>${icon('key', 14)}</button>
            <button type="button" class="vault-icon-btn danger" data-vault-action="delete" data-id="${esc(entry.id)}" title="Удалить запись" aria-label="Удалить запись">${icon('trash', 14)}</button>
          </span>
        </div>`;
      }).join('');
    }

    function renderEntriesList() {
      const list = $in('#vault-list');
      if (!list) return;
      list.innerHTML = entriesHtml();
      const clear = $in('[data-vault-action="clear-search"]');
      if (clear) clear.hidden = !state.query;
    }

    function headHtml(unlocked) {
      const count = unlocked ? ` <span class="count-pill">${state.entries.length}</span>` : '';
      const actions = unlocked
        ? `<button type="button" class="panel-icon-btn" data-vault-action="change-pass" title="Сменить мастер-пароль" aria-label="Сменить мастер-пароль">${icon('sliders', 15)}</button>
           <button type="button" class="panel-icon-btn" data-vault-action="lock" title="Заблокировать хранилище" aria-label="Заблокировать хранилище">${icon('lock', 15)}</button>`
        : '';
      return `<div class="panel-head">
        <div class="panel-title">${icon('key', 16)}<span>Пароли</span>${count}</div>
        <div class="panel-head-actions">${actions}<button type="button" class="panel-close" data-vault-action="close" title="Закрыть" aria-label="Закрыть">${icon('x', 15)}</button></div>
      </div>`;
    }

    function setupHtml() {
      return `${headHtml(false)}
      <div class="vault-body">
        <div class="vault-hero">
          <div class="vault-hero-art">${icon('lock', 24)}</div>
          <b>Создайте хранилище паролей</b>
          <span>Мастер-пароль не сохраняется в Lume. Он нужен только для расшифровки хранилища на этом компьютере.</span>
        </div>
        <form id="vault-setup-form" class="vault-form" novalidate autocomplete="off">
          <div class="field">
            <label class="field-label" for="vault-setup-pass">Мастер-пароль</label>
            <div class="vault-pass-wrap">
              <input class="field-input vault-input" id="vault-setup-pass" type="password" maxlength="256" autocomplete="new-password" placeholder="Минимум 8 символов" autofocus>
              <button type="button" class="vault-eye" data-vault-toggle="vault-setup-pass" title="Показать пароль" aria-label="Показать пароль">${icon('eye', 15)}</button>
            </div>
            <div class="vault-strength" id="vault-strength" data-score="0">
              <div class="vault-strength-bars" aria-hidden="true"><span></span><span></span><span></span><span></span></div>
              <span class="vault-strength-label" id="vault-strength-label">Надёжность</span>
            </div>
          </div>
          <div class="field">
            <label class="field-label" for="vault-setup-pass2">Повторите мастер-пароль</label>
            <div class="vault-pass-wrap">
              <input class="field-input vault-input" id="vault-setup-pass2" type="password" maxlength="256" autocomplete="new-password" placeholder="Ещё раз">
              <button type="button" class="vault-eye" data-vault-toggle="vault-setup-pass2" title="Показать пароль" aria-label="Показать пароль">${icon('eye', 15)}</button>
            </div>
          </div>
          <div class="vault-error" id="vault-setup-error" role="alert">${esc(state.error || '')}</div>
          <button type="submit" class="btn primary vault-submit">${icon('lock', 15)}<span>Создать хранилище</span></button>
        </form>
        <div class="vault-note">${icon('shield', 14)}<span>Файл <code>vault.lmv</code> шифруется scrypt + AES-256-GCM ×2. Без мастер-пароля восстановить записи невозможно.</span></div>
      </div>`;
    }

    function lockedHtml() {
      return `${headHtml(false)}
      <div class="vault-body">
        <div class="vault-hero">
          <div class="vault-hero-art">${icon('lock', 24)}</div>
          <b>Хранилище заблокировано</b>
          <span>Введите мастер-пароль, чтобы открыть сохранённые логины и пароли.</span>
        </div>
        <form id="vault-unlock-form" class="vault-form" novalidate autocomplete="off">
          <div class="field">
            <label class="field-label" for="vault-unlock-pass">Мастер-пароль</label>
            <div class="vault-pass-wrap">
              <input class="field-input vault-input" id="vault-unlock-pass" type="password" maxlength="256" autocomplete="current-password" placeholder="Ваш мастер-пароль" autofocus>
              <button type="button" class="vault-eye" data-vault-toggle="vault-unlock-pass" title="Показать пароль" aria-label="Показать пароль">${icon('eye', 15)}</button>
            </div>
          </div>
          <div class="vault-error" id="vault-unlock-error" role="alert">${esc(state.error || '')}</div>
          <button type="submit" class="btn primary vault-submit">${icon('key', 15)}<span>Открыть хранилище</span></button>
        </form>
        <div class="vault-note">${icon('shield', 14)}<span>Файл <code>vault.lmv</code> зашифрован. Автоблокировка — через ${state.idleMinutes} мин бездействия.</span></div>
        <button type="button" class="vault-link danger" data-vault-action="destroy">Забыли мастер-пароль? Удалить хранилище</button>
      </div>`;
    }

    function unlockedHtml() {
      return `${headHtml(true)}
      <div class="vault-body vault-body-list">
        <div class="vault-toolbar">
          <div class="vault-search-wrap">
            <span class="vault-search-icon">${icon('search', 15)}</span>
            <input id="vault-search" class="vault-search" type="text" placeholder="Поиск по названию, сайту или логину" spellcheck="false" autocomplete="off" value="${esc(state.query)}" aria-label="Поиск по паролям">
            <button type="button" class="vault-search-clear" data-vault-action="clear-search" title="Очистить поиск" aria-label="Очистить поиск"${state.query ? '' : ' hidden'}>${icon('x', 13)}</button>
          </div>
          <button type="button" class="btn small vault-import-btn" data-vault-action="import" title="Импортировать пароли из CSV Chrome, Edge, Firefox или Яндекс Браузера">${icon('upload', 14)}<span>Импорт</span></button>
          <button type="button" class="btn small primary vault-add-btn" data-vault-action="add" title="Добавить запись">${icon('plus', 14)}<span>Добавить</span></button>
        </div>
        <div class="vault-list" id="vault-list">${entriesHtml()}</div>
        <div class="vault-note vault-note-foot">${icon('shield', 14)}<span>scrypt + AES-256-GCM ×2 · автоблокировка через ${state.idleMinutes} мин · копия из буфера очищается через 30 с</span></div>
      </div>`;
    }

    function render() {
      if (!state.open) { panel.hidden = true; return; }
      panel.hidden = false;
      if (state.view === 'loading') {
        panel.innerHTML = `${headHtml(false)}<div class="vault-body"><div class="vault-loading">${icon('lock', 20)}<span>Открываем хранилище…</span></div></div>`;
        return;
      }
      if (state.view === 'setup') panel.innerHTML = setupHtml();
      else if (state.view === 'locked') panel.innerHTML = lockedHtml();
      else panel.innerHTML = unlockedHtml();
      if (state.view === 'setup' || state.view === 'locked') {
        requestAnimationFrame(() => {
          const input = panel.querySelector('[autofocus]');
          if (input) { try { input.focus({ preventScroll: true }); } catch { input.focus(); } }
        });
      }
    }

    function close() {
      if (!state.open) return;
      if (modalKind) { modalKind = ''; closeModal(); }
      state.open = false;
      state.unlocked = false;
      state.entries = [];
      state.query = '';
      state.error = '';
      pendingCredential = null;
      panel.hidden = true;
      panel.innerHTML = '';
      if (onOpenChange) onOpenChange(false);
    }

    function open(force) {
      const shouldOpen = typeof force === 'boolean' ? force : !state.open;
      if (!shouldOpen) { close(); return; }
      if (state.open) return;
      if (onBeforeOpen) onBeforeOpen();
      state.open = true;
      state.query = '';
      state.error = '';
      state.lastError = '';
      panel.hidden = false;
      if (onOpenChange) onOpenChange(true);
      loadStatus();
    }

    function toggle() { open(!state.open); }
    function isOpen() { return state.open; }

    async function loadStatus() {
      state.view = 'loading';
      state.error = '';
      render();
      let res;
      try { res = await api.vault.status(); } catch (error) { res = { ok: false, error: error.message }; }
      if (!state.open) return;
      if (!res || !res.ok) {
        state.exists = false;
        state.unlocked = false;
        state.view = 'locked';
        state.error = (res && res.error) || 'Не удалось открыть хранилище паролей.';
        render();
        return;
      }
      state.exists = !!res.exists;
      state.unlocked = !!res.unlocked;
      state.idleMinutes = Math.max(1, Number(res.idleMinutes) || 5);
      if (state.unlocked) {
        let list;
        try { list = await api.vault.list(); } catch (error) { list = null; }
        if (!state.open) return;
        if (list && list.ok) {
          state.entries = Array.isArray(list.entries) ? list.entries : [];
          state.view = 'unlocked';
        } else {
          state.unlocked = false;
          state.entries = [];
          state.view = state.exists ? 'locked' : 'setup';
        }
      } else {
        state.entries = [];
        state.view = state.exists ? 'locked' : 'setup';
      }
      render();
      if (state.view === 'unlocked') {
        if (pendingCredential) await commitPendingCredential();
        const search = $in('#vault-search');
        if (search) { try { search.focus({ preventScroll: true }); } catch { /* ignore */ } }
      }
    }

    function handleLocked() {
      const wasUnlocked = state.unlocked;
      if (modalKind) { modalKind = ''; closeModal(); }
      state.unlocked = false;
      state.entries = [];
      state.query = '';
      state.error = '';
      if (state.exists) state.view = 'locked';
      else if (state.view === 'locked') state.view = 'locked';
      if (state.open) {
        render();
        if (wasUnlocked) {
          if (unlockedToastVisible) toast('Хранилище заблокировано', 'info', 'lock');
          unlockedToastVisible = false;
        }
      }
    }

    async function persistEntries(next) {
      const previous = state.entries;
      state.entries = next;
      let res;
      try { res = await api.vault.save(next); } catch (error) { res = { ok: false, error: error.message }; }
      if (!res || !res.ok) {
        state.entries = previous;
        state.lastError = (res && res.error) || 'Не удалось сохранить хранилище.';
        if (res && res.locked) { handleLocked(); return false; }
        render();
        toast(state.lastError, 'error', 'alert');
        return false;
      }
      state.lastError = '';
      state.unlocked = true;
      render();
      return true;
    }

    function cleanCredentialHost(value) {
      return String(value || '').trim().toLowerCase().replace(/^www\./, '');
    }

    // Сохраняет перехваченный при входе пароль: обновляет существующую запись
    // для того же сайта и логина или добавляет новую.
    async function commitPendingCredential() {
      if (!pendingCredential || !state.unlocked) return false;
      const credential = pendingCredential;
      pendingCredential = null;
      const host = cleanCredentialHost(credential.host) || cleanCredentialHost(hostOf(credential.url)) || 'Сайт';
      const username = String(credential.username || '').slice(0, 512);
      const current = state.entries.find((entry) => (
        cleanCredentialHost(hostOf(entry.url)) === cleanCredentialHost(credential.host)
        && String(entry.username || '') === username
      ));
      if (current && current.password === credential.password) {
        toast(`Пароль для ${host} уже сохранён`, 'info', 'key');
        return true;
      }
      const now = Date.now();
      const record = current
        ? { ...current, password: credential.password, url: current.url || credential.url, updatedAt: now }
        : {
          id: crypto.randomUUID(),
          title: host,
          url: String(credential.url || '').slice(0, 2048),
          username,
          password: credential.password,
          totp: '',
          notes: '',
          createdAt: now,
          updatedAt: now,
        };
      const next = current
        ? state.entries.map((entry) => (entry.id === current.id ? record : entry))
        : [...state.entries, record];
      const ok = await persistEntries(next);
      if (ok) toast(current ? `Пароль для ${host} обновлён` : `Пароль для ${host} сохранён`, 'success', 'key');
      return ok;
    }

    async function saveCredential(credential) {
      if (!credential || typeof credential !== 'object' || typeof credential.password !== 'string' || !credential.password) return { ok: false };
      pendingCredential = {
        origin: String(credential.origin || '').slice(0, 256),
        host: String(credential.host || '').slice(0, 255),
        url: String(credential.url || '').slice(0, 2048),
        username: String(credential.username || '').slice(0, 512),
        password: credential.password.slice(0, 2048),
        title: String(credential.title || '').slice(0, 200),
      };
      let res;
      try { res = await api.vault.status(); } catch (error) { res = { ok: false, error: error.message }; }
      if (!res || !res.ok) {
        pendingCredential = null;
        toast((res && res.error) || 'Не удалось открыть хранилище паролей', 'error', 'alert');
        return { ok: false };
      }
      state.exists = !!res.exists;
      state.idleMinutes = Math.max(1, Number(res.idleMinutes) || 5);
      if (res.unlocked) {
        let list;
        try { list = await api.vault.list(); } catch (error) { list = null; }
        if (list && list.ok) {
          state.unlocked = true;
          state.entries = Array.isArray(list.entries) ? list.entries : [];
          const ok = await commitPendingCredential();
          return { ok };
        }
      }
      state.unlocked = false;
      state.entries = [];
      const host = cleanCredentialHost(pendingCredential.host) || cleanCredentialHost(hostOf(pendingCredential.url)) || 'сайт';
      toast(res.exists ? `Введите мастер-пароль — пароль для ${host} сохранится автоматически` : `Создайте мастер-пароль — пароль для ${host} сохранится автоматически`, 'info', 'lock');
      open(true);
      return { ok: true, pending: true };
    }

    function wireEye(button, input) {
      if (!button || !input) return;
      button.addEventListener('click', () => {
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        button.setAttribute('aria-pressed', String(show));
        button.title = show ? 'Скрыть пароль' : 'Показать пароль';
        button.setAttribute('aria-label', button.title);
        input.focus();
      });
    }

    async function importPasswordsFromFile() {
      if (!api.passwords || !api.passwords.importFile) { toast('Импорт паролей недоступен', 'info', 'lock'); return; }
      let res;
      try { res = await api.passwords.importFile(); } catch (error) { res = { ok: false, error: (error && error.message) || 'Не удалось импортировать пароли' }; }
      if (!res || res.canceled) return;
      if (!res.ok) { toast(res.error || 'Не удалось импортировать пароли', 'error', 'alert'); return; }
      const list = Array.isArray(res.entries) ? res.entries : [];
      if (!list.length) { toast('В файле не найдено паролей', 'info', 'upload'); return; }
      const keyOf = (e) => `${String(e.url || '').toLowerCase()}\u0000${e.username || ''}\u0000${e.password || ''}`;
      const seen = new Set(state.entries.map(keyOf));
      const now = Date.now();
      const added = [];
      let skipped = 0;
      for (const item of list) {
        if (!item || typeof item.url !== 'string' || typeof item.password !== 'string' || !item.password) { skipped += 1; continue; }
        const key = keyOf(item);
        if (seen.has(key)) { skipped += 1; continue; }
        seen.add(key);
        added.push({
          id: crypto.randomUUID(),
          title: String(item.title || hostOf(item.url) || 'Без названия').slice(0, 200),
          url: String(item.url).slice(0, 2048),
          username: String(item.username || '').slice(0, 512),
          password: String(item.password).slice(0, 2048),
          totp: '',
          notes: String(item.notes || '').slice(0, 5000),
          createdAt: now,
          updatedAt: now,
        });
      }
      if (!added.length) { toast(`Новых паролей нет · пропущено: ${skipped}`, 'info', 'upload'); return; }
      const ok = await persistEntries([...state.entries, ...added]);
      if (!ok) return;
      toast(`Пароли импортированы · добавлено: ${added.length}${skipped ? ` · пропущено: ${skipped}` : ''}`, 'success', 'upload');
    }

    function openEntryModal(entryId) {
      const existing = entryId ? state.entries.find((entry) => entry.id === entryId) : null;
      if (entryId && !existing) return;
      const body = `<form id="vault-entry-form" class="vault-form" novalidate autocomplete="off">
        <div class="field">
          <label class="field-label" for="ve-title">Название</label>
          <input class="field-input" id="ve-title" maxlength="200" placeholder="Например, Почта" value="${esc(existing ? existing.title : '')}" autocomplete="off" spellcheck="false" autofocus>
        </div>
        <div class="field">
          <label class="field-label" for="ve-url">Сайт</label>
          <input class="field-input" id="ve-url" maxlength="2048" placeholder="https://example.com" value="${esc(existing ? existing.url : '')}" autocomplete="off" spellcheck="false">
        </div>
        <div class="field">
          <label class="field-label" for="ve-login">Логин или e-mail</label>
          <input class="field-input" id="ve-login" maxlength="512" placeholder="name@example.com" value="${esc(existing ? existing.username : '')}" autocomplete="off" spellcheck="false">
        </div>
        <div class="field">
          <label class="field-label" for="ve-password">Пароль</label>
          <div class="vault-pass-row">
            <div class="vault-pass-wrap vault-pass-grow">
              <input class="field-input" id="ve-password" type="password" maxlength="2048" autocomplete="new-password" value="${esc(existing ? existing.password : '')}">
              <button type="button" class="vault-eye" data-ve="toggle-pass" title="Показать пароль" aria-label="Показать пароль">${icon('eye', 15)}</button>
            </div>
            <button type="button" class="btn small vault-gen-btn" data-ve="generate" title="Сгенерировать надёжный пароль из 20 символов">${icon('zap', 14)}<span>Сгенерировать</span></button>
          </div>
        </div>
        <div class="field">
          <label class="field-label" for="ve-totp">Секрет 2FA (TOTP)</label>
          <input class="field-input" id="ve-totp" maxlength="512" placeholder="JBSWY3DPEHPK3PXP или otpauth://…" value="${esc(existing ? existing.totp : '')}" autocomplete="off" spellcheck="false">
          <div class="field-hint">Необязательно: base32-секрет из настроек двухфакторной защиты. Lume сможет подставлять и копировать коды.</div>
        </div>
        <div class="field">
          <label class="field-label" for="ve-notes">Заметки</label>
          <textarea class="field-input vault-textarea" id="ve-notes" maxlength="5000" rows="2" placeholder="Необязательно">${esc(existing ? existing.notes : '')}</textarea>
        </div>
      </form>`;
      const actions = `${existing ? `<button type="button" class="btn danger small" data-ve="delete">${icon('trash', 15)}<span>Удалить</span></button><span class="spacer"></span>` : ''}
        <button type="button" class="btn" data-modal-close>Отмена</button>
        <button type="submit" form="vault-entry-form" class="btn primary">${icon('check', 16)}<span>${existing ? 'Сохранить' : 'Добавить'}</span></button>`;
      modalKind = 'entry';
      showModal(modalShell({
        iconName: existing ? 'edit' : 'key',
        title: existing ? 'Изменить запись' : 'Новая запись',
        sub: 'Логин и пароль хранятся только в зашифрованном виде.',
        body,
        actions,
      }), (modal) => {
        const form = modal.querySelector('#vault-entry-form');
        const titleInput = modal.querySelector('#ve-title');
        const urlInput = modal.querySelector('#ve-url');
        const loginInput = modal.querySelector('#ve-login');
        const passwordInput = modal.querySelector('#ve-password');
        const totpInput = modal.querySelector('#ve-totp');
        const notesInput = modal.querySelector('#ve-notes');
        const errorEl = modal.querySelector('#modal-error');
        const toggleBtn = modal.querySelector('[data-ve="toggle-pass"]');
        wireEye(toggleBtn, passwordInput);
        modal.querySelector('[data-ve="generate"]').addEventListener('click', () => {
          passwordInput.value = generatePassword(20);
          passwordInput.type = 'text';
          if (toggleBtn) { toggleBtn.setAttribute('aria-pressed', 'true'); toggleBtn.title = 'Скрыть пароль'; toggleBtn.setAttribute('aria-label', 'Скрыть пароль'); }
          errorEl.textContent = '';
          passwordInput.focus();
          passwordInput.select();
        });
        const delBtn = modal.querySelector('[data-ve="delete"]');
        if (delBtn && existing) delBtn.addEventListener('click', () => { closeModal(); confirmDeleteEntry(existing.id); });
        form.addEventListener('submit', async (event) => {
          event.preventDefault();
          errorEl.textContent = '';
          const title = titleInput.value.trim();
          const url = urlInput.value.trim();
          if (!title && !url) {
            errorEl.textContent = 'Укажите название или адрес сайта.';
            titleInput.focus();
            return;
          }
          const now = Date.now();
          const totp = normalizeTotpInput(totpInput.value);
          const record = existing
            ? { ...existing, title: title || hostOf(url) || 'Без названия', url, username: loginInput.value, password: passwordInput.value, totp, notes: notesInput.value, updatedAt: now }
            : { id: crypto.randomUUID(), title: title || hostOf(url) || 'Без названия', url, username: loginInput.value, password: passwordInput.value, totp, notes: notesInput.value, createdAt: now, updatedAt: now };
          const next = existing ? state.entries.map((entry) => (entry.id === existing.id ? record : entry)) : [...state.entries, record];
          const saveBtn = modal.querySelector('button[type="submit"]');
          if (saveBtn) saveBtn.disabled = true;
          const ok = await persistEntries(next);
          if (!ok) {
            errorEl.textContent = state.lastError || 'Не удалось сохранить запись.';
            if (saveBtn && saveBtn.isConnected) saveBtn.disabled = false;
            return;
          }
          closeModal();
          toast(existing ? 'Запись обновлена' : 'Запись добавлена', 'success', existing ? 'edit' : 'plus');
        });
      }, () => { if (modalKind === 'entry') modalKind = ''; });
    }

    function openChangePasswordModal() {
      const body = `<form id="vault-change-form" class="vault-form" novalidate autocomplete="off">
        <div class="field">
          <label class="field-label" for="vc-current">Текущий мастер-пароль</label>
          <div class="vault-pass-wrap">
            <input class="field-input" id="vc-current" type="password" maxlength="256" autocomplete="current-password" autofocus>
            <button type="button" class="vault-eye" data-vc="toggle" data-vc-target="vc-current" title="Показать пароль" aria-label="Показать пароль">${icon('eye', 15)}</button>
          </div>
        </div>
        <div class="field">
          <label class="field-label" for="vc-new">Новый мастер-пароль</label>
          <div class="vault-pass-wrap">
            <input class="field-input" id="vc-new" type="password" maxlength="256" autocomplete="new-password" placeholder="Минимум 8 символов">
            <button type="button" class="vault-eye" data-vc="toggle" data-vc-target="vc-new" title="Показать пароль" aria-label="Показать пароль">${icon('eye', 15)}</button>
          </div>
        </div>
        <div class="field">
          <label class="field-label" for="vc-new2">Повторите новый пароль</label>
          <div class="vault-pass-wrap">
            <input class="field-input" id="vc-new2" type="password" maxlength="256" autocomplete="new-password">
            <button type="button" class="vault-eye" data-vc="toggle" data-vc-target="vc-new2" title="Показать пароль" aria-label="Показать пароль">${icon('eye', 15)}</button>
          </div>
        </div>
      </form>`;
      const actions = `<span class="spacer"></span>
        <button type="button" class="btn" data-modal-close>Отмена</button>
        <button type="submit" form="vault-change-form" class="btn primary">${icon('check', 16)}<span>Сменить пароль</span></button>`;
      modalKind = 'change';
      showModal(modalShell({
        iconName: 'shield',
        title: 'Сменить мастер-пароль',
        sub: 'Хранилище будет перешифровано с новой солью и новыми ключами.',
        body,
        actions,
      }), (modal) => {
        const form = modal.querySelector('#vault-change-form');
        const currentInput = modal.querySelector('#vc-current');
        const newInput = modal.querySelector('#vc-new');
        const new2Input = modal.querySelector('#vc-new2');
        const errorEl = modal.querySelector('#modal-error');
        modal.querySelectorAll('[data-vc="toggle"]').forEach((button) => {
          const input = modal.querySelector(`#${button.dataset.vcTarget}`);
          wireEye(button, input);
        });
        form.addEventListener('submit', async (event) => {
          event.preventDefault();
          errorEl.textContent = '';
          const current = currentInput.value;
          const next = newInput.value;
          const next2 = new2Input.value;
          if (!current) { errorEl.textContent = 'Введите текущий мастер-пароль.'; currentInput.focus(); return; }
          if ([...next].length < 8) { errorEl.textContent = 'Новый мастер-пароль должен быть не короче 8 символов.'; newInput.focus(); return; }
          if (next !== next2) { errorEl.textContent = 'Новые пароли не совпадают.'; new2Input.focus(); return; }
          const saveBtn = modal.querySelector('button[type="submit"]');
          if (saveBtn) saveBtn.disabled = true;
          let res;
          try { res = await api.vault.changePassword(current, next); } catch (error) { res = { ok: false, error: error.message }; }
          if (!res || !res.ok) {
            errorEl.textContent = (res && res.error) || 'Не удалось сменить мастер-пароль.';
            if (saveBtn && saveBtn.isConnected) saveBtn.disabled = false;
            return;
          }
          closeModal();
          toast('Мастер-пароль изменён', 'success', 'shield');
        });
      }, () => { if (modalKind === 'change') modalKind = ''; });
    }

    async function confirmDeleteEntry(entryId) {
      const entry = state.entries.find((item) => item.id === entryId);
      if (!entry) return;
      openConfirmModal({
        iconName: 'trash',
        title: 'Удалить запись?',
        sub: entry.title || 'Без названия',
        text: 'Логин, пароль, секрет 2FA и заметки будут удалены из зашифрованного хранилища.',
        confirmLabel: 'Удалить',
        danger: true,
        onConfirm: async () => {
          const ok = await persistEntries(state.entries.filter((item) => item.id !== entryId));
          if (ok) toast('Запись удалена', 'info', 'trash');
        },
      });
    }

    async function copyValue(entryId, field) {
      const entry = state.entries.find((item) => item.id === entryId);
      if (!entry) return;
      if (field === 'totp') {
        if (!entry.totp) { toast('Секрет 2FA не указан', 'info', 'info'); return; }
        let codeRes;
        try { codeRes = await api.vault.totp(entry.totp); } catch (error) { codeRes = { ok: false, error: error.message }; }
        if (!codeRes || !codeRes.ok) { toast((codeRes && codeRes.error) || 'Не удалось получить код 2FA', 'error', 'alert'); return; }
        let res;
        try { res = await api.vault.copy(codeRes.code); } catch (error) { res = { ok: false, error: error.message }; }
        if (!res || !res.ok) { toast((res && res.error) || 'Не удалось скопировать', 'error', 'alert'); return; }
        api.vault.touch();
        toast(`Код 2FA скопирован · действует ещё ${codeRes.remaining} с`, 'success', 'clock');
        return;
      }
      const value = field === 'username' ? entry.username : entry.password;
      if (!value) { toast(field === 'username' ? 'Логин не указан' : 'Пароль не указан', 'info', 'info'); return; }
      let res;
      try { res = await api.vault.copy(value); } catch (error) { res = { ok: false, error: error.message }; }
      if (!res || !res.ok) { toast((res && res.error) || 'Не удалось скопировать', 'error', 'alert'); return; }
      api.vault.touch();
      const sec = (res && res.autoClearSec) || 30;
      toast(`${field === 'username' ? 'Логин' : 'Пароль'} скопирован · буфер очистится через ${sec} с`, 'success', 'copy');
    }

    function updateStrength() {
      const input = $in('#vault-setup-pass');
      const box = $in('#vault-strength');
      const label = $in('#vault-strength-label');
      if (!input || !box || !label) return;
      const info = scorePassword(input.value);
      box.dataset.score = String(info.score);
      label.textContent = input.value ? info.label : 'Надёжность';
    }

    async function submitSetup() {
      const pass = $in('#vault-setup-pass').value;
      const pass2 = $in('#vault-setup-pass2').value;
      const errorEl = $in('#vault-setup-error');
      const button = $in('#vault-setup-form button[type="submit"]');
      const fail = (message) => { if (errorEl) errorEl.textContent = message; if (button) button.disabled = false; };
      if (errorEl) errorEl.textContent = '';
      if ([...pass].length < 8) return fail('Мастер-пароль должен быть не короче 8 символов.');
      if (pass !== pass2) return fail('Пароли не совпадают. Проверьте раскладку и повторите ввод.');
      if (button) button.disabled = true;
      let res;
      try { res = await api.vault.setup(pass); } catch (error) { res = { ok: false, error: error.message }; }
      if (!state.open) return;
      if (!res || !res.ok) return fail((res && res.error) || 'Не удалось создать хранилище.');
      state.exists = true;
      state.unlocked = true;
      state.entries = Array.isArray(res.entries) ? res.entries : [];
      state.error = '';
      state.view = 'unlocked';
      unlockedToastVisible = true;
      render();
      toast('Хранилище паролей создано', 'success', 'lock');
      if (pendingCredential) await commitPendingCredential();
      const search = $in('#vault-search');
      if (search) { try { search.focus({ preventScroll: true }); } catch { /* ignore */ } }
    }

    async function submitUnlock() {
      const input = $in('#vault-unlock-pass');
      const errorEl = $in('#vault-unlock-error');
      const button = $in('#vault-unlock-form button[type="submit"]');
      const pass = input ? input.value : '';
      const fail = (message) => { if (errorEl) errorEl.textContent = message; if (button) button.disabled = false; if (input) { try { input.focus(); input.select(); } catch { /* ignore */ } } };
      if (errorEl) errorEl.textContent = '';
      if (!pass) return fail('Введите мастер-пароль.');
      if (button) { button.disabled = true; const span = button.querySelector('span'); if (span) span.textContent = 'Расшифровываем…'; }
      let res;
      try { res = await api.vault.unlock(pass); } catch (error) { res = { ok: false, error: error.message }; }
      if (!state.open) return;
      if (!res || !res.ok) {
        if (button) { button.disabled = false; const span = button.querySelector('span'); if (span) span.textContent = 'Открыть хранилище'; }
        return fail((res && res.error) || 'Не удалось открыть хранилище.');
      }
      state.unlocked = true;
      state.entries = Array.isArray(res.entries) ? res.entries : [];
      state.error = '';
      state.view = 'unlocked';
      unlockedToastVisible = true;
      render();
      if (pendingCredential) await commitPendingCredential();
      const search = $in('#vault-search');
      if (search) { try { search.focus({ preventScroll: true }); } catch { /* ignore */ } }
    }

    function bindPanel() {
      panel.addEventListener('submit', (event) => {
        if (event.target.id === 'vault-setup-form') { event.preventDefault(); submitSetup(); }
        else if (event.target.id === 'vault-unlock-form') { event.preventDefault(); submitUnlock(); }
      });
      panel.addEventListener('input', (event) => {
        if (event.target.id === 'vault-setup-pass') updateStrength();
        else if (event.target.id === 'vault-search') {
          state.query = event.target.value;
          renderEntriesList();
        }
      });
      panel.addEventListener('click', async (event) => {
        const toggle = event.target.closest('[data-vault-toggle]');
        if (toggle) {
          const input = $in(`#${toggle.dataset.vaultToggle}`);
          if (input) wireToggle(input, toggle);
          return;
        }
        const target = event.target.closest('[data-vault-action]');
        if (!target) return;
        event.preventDefault();
        const action = target.dataset.vaultAction;
        if (action === 'close') { close(); return; }
        if (action === 'lock') {
          let res = null;
          try { res = await api.vault.lock(); } catch (error) { res = { ok: false, error: error.message }; }
          if (res && res.ok) handleLocked();
          return;
        }
        if (action === 'destroy') {
          openConfirmModal({
            iconName: 'trash',
            title: 'Удалить хранилище паролей?',
            text: 'Все сохранённые записи будут безвозвратно удалены. Восстановить их после этого нельзя.',
            confirmLabel: 'Удалить навсегда',
            danger: true,
            onConfirm: async () => {
              let res;
              try { res = await api.vault.destroy(true); } catch (error) { res = { ok: false, error: error.message }; }
              if (!res || !res.ok) { toast((res && res.error) || 'Не удалось удалить хранилище', 'error', 'alert'); return; }
              state.exists = false;
              state.unlocked = false;
              state.entries = [];
              state.query = '';
              state.error = '';
              state.view = 'setup';
              render();
              toast('Хранилище паролей удалено', 'info', 'trash');
            },
          });
          return;
        }
        if (action === 'add') { if (state.unlocked) openEntryModal(null); return; }
        if (action === 'import') { if (state.unlocked) await importPasswordsFromFile(); return; }
        if (action === 'edit') { if (state.unlocked) openEntryModal(target.dataset.id); return; }
        if (action === 'fill') {
          const entry = state.entries.find((item) => item.id === target.dataset.id);
          if (entry && typeof ctx.fillEntry === 'function') { close(); ctx.fillEntry(entry); }
          return;
        }
        if (action === 'copy-totp') { await copyValue(target.dataset.id, 'totp'); return; }
        if (action === 'change-pass') { if (state.unlocked) openChangePasswordModal(); return; }
        if (action === 'clear-search') {
          state.query = '';
          const input = $in('#vault-search');
          if (input) { input.value = ''; input.focus(); }
          renderEntriesList();
          return;
        }
        if (action === 'copy-login') { await copyValue(target.dataset.id, 'username'); return; }
        if (action === 'copy-pass') { await copyValue(target.dataset.id, 'password'); return; }
        if (action === 'delete') { await confirmDeleteEntry(target.dataset.id); return; }
      });
      document.addEventListener('pointerdown', onActivity, true);
      document.addEventListener('keydown', onActivity, true);
    }

    function wireToggle(input, button) {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      button.setAttribute('aria-pressed', String(show));
      button.title = show ? 'Скрыть пароль' : 'Показать пароль';
      button.setAttribute('aria-label', button.title);
      input.focus();
    }

    function onActivity() {
      if (!state.unlocked) return;
      if (!state.open && !modalKind) return;
      const now = Date.now();
      if (now - lastTouch < 15000) return;
      lastTouch = now;
      try { api.vault.touch(); } catch { /* ignore */ }
    }

    function init() {
      if (!panel || !api.vault) return;
      bindPanel();
      if (typeof api.vault.onLocked === 'function') api.vault.onLocked(handleLocked);
      if (onOpenChange) onOpenChange(false);
    }

    return { init, open, close, toggle, isOpen, saveCredential };
  }

  window.LumeVaultUI = { create };
})();
