/* Lume · горячие клавиши по физической клавише, независимо от раскладки. */
'use strict';

// Резерв для событий без code (в том числе старых драйверов и синтетического ввода).
const RU_KEYS = Object.freeze({
  й: 'q', ц: 'w', у: 'e', к: 'r', е: 't', н: 'y', г: 'u', ш: 'i', щ: 'o', з: 'p',
  ф: 'a', ы: 's', в: 'd', а: 'f', п: 'g', р: 'h', о: 'j', л: 'k', д: 'l',
  я: 'z', ч: 'x', с: 'c', м: 'v', и: 'b', т: 'n', ь: 'm', б: ',',
});
const CODE_KEYS = Object.freeze({
  Comma: ',', Equal: '=', Minus: '-', NumpadAdd: 'add', NumpadSubtract: 'subtract',
  Numpad0: 'num0', Tab: 'tab', ArrowLeft: 'arrowleft', ArrowRight: 'arrowright',
  F3: 'f3', F5: 'f5', F12: 'f12',
});

function shortcutKey(input) {
  const code = String(input.code || '');
  if (/^Key[A-Z]$/.test(code)) return code.slice(3).toLowerCase();
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (Object.hasOwn(CODE_KEYS, code)) return CODE_KEYS[code];
  const key = String(input.key || '').toLowerCase();
  return RU_KEYS[key] || key;
}

function comboFromInput(input) {
  if (input.type !== 'keyDown' || input.isAutoRepeat || input.isComposing) return null;
  const key = shortcutKey(input);
  const ctrl = input.control || input.meta;
  const shift = input.shift;
  const alt = input.alt;
  // AltGr (Ctrl+Alt) нужен для ввода символов, не перехватываем его как Ctrl.
  if (ctrl && alt) return null;

  if (!ctrl && !alt) {
    if (key === 'f2') return 'command-palette';
    if (key === 'f5') return shift ? 'hard-reload' : 'reload';
    if (key === 'f12') return 'devtools';
    if (key === 'f3') return shift ? 'find-prev' : 'find-next';
    if (key === 'f9') return 'reader';
  }
  if (alt && !ctrl) {
    if (key === 'arrowleft') return 'back';
    if (key === 'arrowright') return 'forward';
    if (key === 'd') return 'focus-omnibox';
  }
  if (!ctrl) return null;

  if (key === 't') return shift ? 'reopen-tab' : 'new-tab';
  if (key === 'a' && shift) return 'tab-search';
  if (key === 'n' && shift) return 'private-window';
  if (key === 'w') return shift ? 'close-window' : 'close-tab';
  if (key === 'tab') return shift ? 'prev-tab' : 'next-tab';
  if (/^[1-9]$/.test(key) && !shift) return `tab-${key}`;
  if (key === 'l' && shift) return 'fill-login';
  if (key === 'l' || key === 'k' || key === 'e') return shift ? null : 'focus-omnibox';
  if (key === 'r') return shift ? 'hard-reload' : 'reload';
  if (key === 'd') return shift ? null : 'bookmark';
  if (key === 'b' && shift) return 'toggle-bookmarks-bar';
  if (key === ',' && !shift) return 'toggle-studio';
  if (key === '=' || key === '+' || key === 'add') return 'zoom-in';
  if (key === '-' || key === '_' || key === 'subtract') return 'zoom-out';
  if (key === '0' || key === 'num0') return 'zoom-reset';
  if (key === 'f' && !shift) return 'find';
  if (key === 'g') return shift ? 'find-prev' : 'find-next';
  if (key === 'i' && shift) return 'devtools';
  if (key === 'h' && !shift) return 'history';
  if (key === 'o' && !shift) return 'open-file';
  if (key === 's' && shift) return 'toggle-split';
  return null;
}

module.exports = { comboFromInput };
