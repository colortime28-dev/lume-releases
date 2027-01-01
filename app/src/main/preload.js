/* Lume · мост между интерфейсом и главным процессом */
'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');

// Приватное окно открывается с ?private=1 — сообщаем об этом интерфейсу.
const IS_PRIVATE = (() => {
  try { return new URLSearchParams(window.location.search).get('private') === '1'; } catch { return false; }
})();

function listen(channel) {
  return (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on(channel, handler);
    return () => ipcRenderer.removeListener(channel, handler);
  };
}

contextBridge.exposeInMainWorld('lume', {
  isPrivate: IS_PRIVATE,
  store: {
    load: () => ipcRenderer.invoke('store:load'),
    save: (data) => ipcRenderer.invoke('store:save', data),
    saveSync: (data) => ipcRenderer.sendSync('store:save-sync', data),
  },
  window: {
    minimize: () => ipcRenderer.send('window:minimize'),
    toggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
    close: () => ipcRenderer.send('window:close'),
    isMaximized: () => ipcRenderer.invoke('window:is-maximized'),
    setOpacity: (value) => ipcRenderer.send('window:set-opacity', value),
    setAlwaysOnTop: (value) => ipcRenderer.send('window:set-always-on-top', value),
    openPrivate: () => ipcRenderer.send('window:open-private'),
    onMaximized: listen('window:maximized'),
    onFullscreen: listen('window:fullscreen'),
    onActive: listen('window:active'),
  },
  background: {
    save: (dataUrl, name) => ipcRenderer.invoke('background:save', dataUrl, name),
    read: (fileUrl) => ipcRenderer.invoke('background:read', fileUrl),
  },
  settings: {
    exportFile: (json, name) => ipcRenderer.invoke('settings:export', json, name),
    importFile: () => ipcRenderer.invoke('settings:import'),
  },
  downloads: {
    open: (filePath) => ipcRenderer.invoke('downloads:open', filePath),
    show: (filePath) => ipcRenderer.invoke('downloads:show', filePath),
    cancel: (id) => ipcRenderer.send('downloads:cancel', id),
    pause: (id) => ipcRenderer.send('downloads:pause', id),
    resume: (id) => ipcRenderer.send('downloads:resume', id),
    pickDir: () => ipcRenderer.invoke('downloads:pick-dir'),
    openFolder: () => ipcRenderer.invoke('downloads:open-folder'),
    dirInfo: () => ipcRenderer.invoke('downloads:dir-info'),
    onStarted: listen('download:started'),
    onProgress: listen('download:progress'),
    onDone: listen('download:done'),
  },
  bookmarks: {
    importFile: (existing) => ipcRenderer.invoke('bookmarks:import', existing),
    exportFile: (payload) => ipcRenderer.invoke('bookmarks:export', payload),
  },
  history: {
    importFile: (existing) => ipcRenderer.invoke('history:import', existing),
  },
  passwords: {
    importFile: () => ipcRenderer.invoke('passwords:import'),
  },
  page: {
    screenshot: (payload) => ipcRenderer.invoke('page:screenshot', payload),
    save: (payload) => ipcRenderer.invoke('page:save', payload),
    onViewSource: listen('webview:view-source'),
    onActionResult: listen('page:action-result'),
  },
  app: {
    info: () => ipcRenderer.invoke('app:info'),
    openDataFolder: () => ipcRenderer.send('app:open-data-folder'),
    openExternal: (url) => ipcRenderer.invoke('app:open-external', url),
    // Путь к файлу, перетащенному в окно (Electron 32+ убрал File.path — используем webUtils).
    pathForFile: (file) => {
      try { return webUtils.getPathForFile(file) || ''; } catch { return ''; }
    },
  },
  files: {
    openDialog: () => ipcRenderer.invoke('files:open-dialog'),
  },
  extensions: {
    list: () => ipcRenderer.invoke('extensions:list'),
    pick: () => ipcRenderer.invoke('extensions:pick'),
    add: (dir) => ipcRenderer.invoke('extensions:add', dir),
    setEnabled: (dir, enabled) => ipcRenderer.invoke('extensions:set-enabled', dir, enabled),
    remove: (dir) => ipcRenderer.invoke('extensions:remove', dir),
    reload: (dir) => ipcRenderer.invoke('extensions:reload', dir),
    openPage: (dir, kind) => ipcRenderer.invoke('extensions:open-page', dir, kind),
    showFolder: (dir) => ipcRenderer.invoke('extensions:show-folder', dir),
    installStore: (input) => ipcRenderer.invoke('extensions:install-store', input),
    onChanged: listen('extensions:changed'),
  },
  // Встроенный помощник Яндекс Музыки: настройка живёт в lume-state.json
  // (settings.music.helper), доступна только как тумблер в «Студия → Своё».
  musicHelper: {
    info: () => ipcRenderer.invoke('music-helper:info'),
    configure: (payload) => ipcRenderer.send('music-helper:configure', payload || {}),
  },
  permissions: {
    list: () => ipcRenderer.invoke('permissions:list'),
    forget: (key) => ipcRenderer.invoke('permissions:forget', key),
    reset: () => ipcRenderer.invoke('permissions:reset'),
    onChanged: listen('permissions:changed'),
  },
  adblock: {
    configure: (payload) => ipcRenderer.send('adblock:configure', payload),
    info: () => ipcRenderer.invoke('adblock:info'),
  },
  vault: {
    status: () => ipcRenderer.invoke('vault:status'),
    setup: (password) => ipcRenderer.invoke('vault:setup', password),
    unlock: (password) => ipcRenderer.invoke('vault:unlock', password),
    list: () => ipcRenderer.invoke('vault:list'),
    lock: () => ipcRenderer.invoke('vault:lock'),
    save: (entries) => ipcRenderer.invoke('vault:save', entries),
    changePassword: (currentPassword, newPassword) => ipcRenderer.invoke('vault:change-password', currentPassword, newPassword),
    destroy: (confirm) => ipcRenderer.invoke('vault:destroy', !!confirm),
    copy: (text) => ipcRenderer.invoke('vault:copy', text),
    totp: (secret) => ipcRenderer.invoke('vault:totp', secret),
    touch: () => ipcRenderer.send('vault:touch'),
    onLocked: listen('vault:locked'),
  },
  byedpi: {
    status: () => ipcRenderer.invoke('byedpi:status'),
    start: () => ipcRenderer.invoke('byedpi:start'),
    stop: () => ipcRenderer.invoke('byedpi:stop'),
    onChanged: listen('byedpi:changed'),
  },
  tor: {
    status: () => ipcRenderer.invoke('tor:status'),
    start: () => ipcRenderer.invoke('tor:start'),
    stop: () => ipcRenderer.invoke('tor:stop'),
    onChanged: listen('tor:changed'),
  },
  vpn: {
    status: () => ipcRenderer.invoke('vpn:status'),
    start: (profile) => ipcRenderer.invoke('vpn:start', profile),
    stop: () => ipcRenderer.invoke('vpn:stop'),
    parseLink: (link) => ipcRenderer.invoke('vpn:parse-link', link),
    parseSubscription: (text) => ipcRenderer.invoke('vpn:parse-subscription', text),
    fetchSubscription: (url) => ipcRenderer.invoke('vpn:fetch-subscription', url),
    onChanged: listen('vpn:changed'),
  },
  autostart: {
    status: () => ipcRenderer.invoke('autostart:status'),
    setEnabled: (enabled) => ipcRenderer.invoke('autostart:set', !!enabled),
    onChanged: listen('autostart:changed'),
  },
  defaultBrowser: {
    status: () => ipcRenderer.invoke('default-browser:status'),
    makeDefault: () => ipcRenderer.invoke('default-browser:make-default'),
    onChanged: listen('default-browser:changed'),
  },
  updater: {
    status: () => ipcRenderer.invoke('updater:status'),
    check: () => ipcRenderer.invoke('updater:check'),
    download: () => ipcRenderer.invoke('updater:download'),
    cancel: () => ipcRenderer.invoke('updater:cancel'),
    install: () => ipcRenderer.invoke('updater:install'),
    onChanged: listen('updater:changed'),
  },
  contextMenu: {
    onRequest: listen('ui:context-menu'),
    run: (action) => ipcRenderer.send('ui:context-menu-command', action),
  },
  suggest: {
    query: (engine, query) => ipcRenderer.invoke('suggest:query', { engine, query }),
  },
  translate: {
    text: (payload) => ipcRenderer.invoke('translate:text', payload),
    onTranslatePage: listen('webview:translate-page'),
    onTranslateSelection: listen('webview:translate-selection'),
  },
  onShortcut: listen('shortcut'),
  onNewTab: listen('webview:new-tab'),
  onSearchRequest: listen('webview:search'),
  onCrashed: listen('webview:crashed'),
});