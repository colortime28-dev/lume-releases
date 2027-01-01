/* Lume · набор векторных иконок и фирменный знак */
(function () {
  const P = {
    'minimize': '<path d="M5 12h14"/>',
    'maximize': '<rect x="4.5" y="4.5" width="15" height="15" rx="2.5"/>',
    'restore': '<rect x="8" y="4.5" width="11.5" height="11.5" rx="2"/><path d="M16 16v2.5a1.5 1.5 0 0 1-1.5 1.5h-8A1.5 1.5 0 0 1 5 18.5v-8A1.5 1.5 0 0 1 6.5 9H9"/>',
    'x': '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    'plus': '<path d="M12 5v14"/><path d="M5 12h14"/>',
    'arrow-left': '<path d="M19 12H5"/><path d="m12 19-7-7 7-7"/>',
    'arrow-right': '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    'arrow-up-right': '<path d="M7 17 17 7"/><path d="M8 7h9v9"/>',
    'rotate-cw': '<path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/>',
    'refresh': '<path d="M3 12a9 9 0 0 1 15.5-6.2L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 21v-5h5"/>',
    'home': '<path d="m3 10 9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><path d="M9 22V12h6v10"/>',
    'lock': '<rect x="4" y="10.5" width="16" height="10.5" rx="2.5"/><path d="M7.5 10.5V7.5a4.5 4.5 0 0 1 9 0v3"/>',
    'globe': '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18Z"/>',
    'search': '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/>',
    'languages': '<path d="M4 5h8"/><path d="M8 3v2"/><path d="M5 5c.4 3 2 5.6 4.8 7.6"/><path d="M10.6 5c-.5 3.4-2.4 6-5.6 8"/><path d="m12 20 4-9 4 9"/><path d="M13.6 17h4.8"/>',
    'star': '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3Z"/>',
    'sliders': '<path d="M4 6h9"/><path d="M18 6h2"/><circle cx="15.5" cy="6" r="2.5"/><path d="M4 12h2"/><path d="M11 12h9"/><circle cx="8.5" cy="12" r="2.5"/><path d="M4 18h7"/><path d="M16 18h4"/><circle cx="13.5" cy="18" r="2.5"/>',
    'palette': '<circle cx="13.5" cy="6.5" r=".9" fill="currentColor" stroke="none"/><circle cx="17.5" cy="10.5" r=".9" fill="currentColor" stroke="none"/><circle cx="8.5" cy="7.5" r=".9" fill="currentColor" stroke="none"/><circle cx="6.5" cy="12.5" r=".9" fill="currentColor" stroke="none"/><path d="M12 2a10 10 0 0 0 0 20 2.4 2.4 0 0 0 2-3.8 2.4 2.4 0 0 1 2-3.9h2.5A3.5 3.5 0 0 0 22 10.8 10 10 0 0 0 12 2Z"/>',
    'type': '<path d="M4 7V4h16v3"/><path d="M9 20h6"/><path d="M12 4v16"/>',
    'layout': '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 9h18"/><path d="M9 9v11"/>',
    'split': '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M12 4v16"/>',
    'sparkles': '<path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z"/><path d="m19 15 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z"/>',
    'code': '<path d="m8 8-4 4 4 4"/><path d="m16 8 4 4-4 4"/><path d="m14 5-4 14"/>',
    'image': '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 15-4.5-4.5L6 21"/>',
    'upload': '<path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M5 20h14"/>',
    'download': '<path d="M12 3v13"/><path d="m7 11 5 5 5-5"/><path d="M5 21h14"/>',
    'folder': '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
    'trash': '<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="m6 7 1 14h10l1-14"/><path d="M10 11v6"/><path d="M14 11v6"/>',
    'edit': '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/>',
    'check': '<path d="m5 12.5 4.5 4.5L19 7"/>',
    'chevron-down': '<path d="m6 9 6 6 6-6"/>',
    'chevron-up': '<path d="m6 15 6-6 6 6"/>',
    'chevron-left': '<path d="m15 6-6 6 6 6"/>',
    'chevron-right': '<path d="m9 6 6 6-6 6"/>',
    'shuffle': '<path d="M16 3h5v5"/><path d="M4 20 21 3"/><path d="M21 16v5h-5"/><path d="m15 15 6 6"/><path d="m4 4 5 5"/>',
    'clock': '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    'info': '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><circle cx="12" cy="7.6" r=".9" fill="currentColor" stroke="none"/>',
    'external': '<path d="M14 4h6v6"/><path d="M20 4 10 14"/><path d="M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5"/>',
    'copy': '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
    'cut': '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.12 15.88"/><path d="m14.47 14.48 5.53 5.52"/><path d="M8.12 8.12 12 12"/>',
    'paste': '<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M8 12h8"/><path d="M8 16h5"/>',
    'select-all': '<path d="M4 7V4h3"/><path d="M17 4h3v3"/><path d="M20 17v3h-3"/><path d="M7 20H4v-3"/><rect x="9" y="9" width="6" height="6" rx="1"/>',
    'alert': '<path d="M12 3 2.8 19a1.4 1.4 0 0 0 1.2 2h16a1.4 1.4 0 0 0 1.2-2Z"/><path d="M12 9v5"/><circle cx="12" cy="17.2" r=".9" fill="currentColor" stroke="none"/>',
    'wifi-off': '<path d="M2 8.8a16 16 0 0 1 4.2-2.6"/><path d="M8.5 4.6A16 16 0 0 1 22 8.8"/><path d="M5 12.5a11 11 0 0 1 2.9-2"/><path d="M10.7 9.1a11 11 0 0 1 8.3 3.4"/><path d="M8.5 16a6 6 0 0 1 7 0"/><circle cx="12" cy="20" r=".9" fill="currentColor" stroke="none"/><path d="m3 3 18 18"/>',
    'eye': '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    'keyboard': '<rect x="2.5" y="6" width="19" height="12" rx="3"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8"/>',
    'bookmark': '<path d="M19 21l-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2Z"/>',
    'book': '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z"/>',
    'bookmark-plus': '<path d="M19 21l-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2Z"/><path d="M12 7v6"/><path d="M9 10h6"/>',
    'history': '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/>',
    'key': '<circle cx="8" cy="15.5" r="3.5"/><path d="m10.6 13 8.4-8.4"/><path d="m15.4 8.2 2.2 2.2"/><path d="m18.4 5.2 2.2 2.2"/>',
    'pin': '<path d="M9 4h6l-1 5.5 2.5 2.5H7.5L10 9.5 9 4Z"/><path d="M12 12v7"/>',
    'volume': '<path d="M4 9.5v5h3.2l4.3 3.6V5.9L7.2 9.5z"/><path d="M15.2 9.2a4 4 0 0 1 0 5.6"/><path d="M17.8 6.8a7.4 7.4 0 0 1 0 10.4"/>',
    'volume-x': '<path d="M4 9.5v5h3.2l4.3 3.6V5.9L7.2 9.5z"/><path d="m15.5 9.5 5 5m0-5-5 5"/>',
    'layers': '<path d="m12 3 9 5-9 5-9-5Z"/><path d="m3 12 9 5 9-5"/><path d="m3 16 9 5 9-5"/>',
    'sun': '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.9 4.9 1.4 1.4"/><path d="m17.7 17.7 1.4 1.4"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m4.9 19.1 1.4-1.4"/><path d="m17.7 6.3 1.4-1.4"/>',
    'grid': '<rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2"/>',
    'file': '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z"/><path d="M14 3v5h5"/>',
    'undo': '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
    'redo': '<path d="m15 14 5-5-5-5"/><path d="M20 9H9a6 6 0 0 0 0 12h3"/>',
    'zap': '<path d="M13 2 4.5 13.2A.8.8 0 0 0 5.1 14.5H11l-1 7.5 8.5-11.2a.8.8 0 0 0-.6-1.3H12Z"/>',
    'music': '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
    'incognito': '<path d="M4 10.5 5.8 5.2A2 2 0 0 1 7.7 3.8h8.6a2 2 0 0 1 1.9 1.4L20 10.5"/><path d="M3 10.5h18"/><circle cx="7.5" cy="16" r="3"/><circle cx="16.5" cy="16" r="3"/><path d="M10.5 16h3"/>',
    'shield': '<path d="M12 3 5 6v5c0 4.2 2.8 7.6 7 9 4.2-1.4 7-4.8 7-9V6l-7-3Z"/><path d="m9 12 2.1 2.1L15.2 10"/>',
    'puzzle': '<path d="M9.5 6V4.5a2.5 2.5 0 0 1 5 0V6H17a2 2 0 0 1 2 2v2.5h-1.5a2.5 2.5 0 0 0 0 5H19V18a2 2 0 0 1-2 2h-3v-1.5a2.5 2.5 0 0 0-5 0V20H7a2 2 0 0 1-2-2v-2.5h1.5a2.5 2.5 0 0 0 0-5H5V8a2 2 0 0 1 2-2h2.5Z"/>',
    'square': '<rect x="5" y="5" width="14" height="14" rx="3"/>',
    'circle-check': '<circle cx="12" cy="12" r="9"/><path d="m8.5 12.2 2.4 2.4 4.6-5"/>',
    'mouse-pointer': '<path d="m5 3 6.5 17 2.3-6.7L20.5 11Z"/>',
    'log-in': '<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/><path d="m10 8 4 4-4 4"/><path d="M14 12H3"/>',
    'pip': '<rect x="3" y="5" width="18" height="14" rx="3"/><rect x="12" y="11" width="7" height="5.5" rx="1.5" fill="currentColor" stroke="none"/>',
    'moon': '<path d="M20 14.5A8.2 8.2 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z"/>',
    'pause': '<rect x="6.5" y="5" width="4" height="14" rx="1.2"/><rect x="13.5" y="5" width="4" height="14" rx="1.2"/>',
    'play': '<path d="M8 5.2v13.6a.8.8 0 0 0 1.2.7l11-6.8a.8.8 0 0 0 0-1.4l-11-6.8A.8.8 0 0 0 8 5.2Z"/>',
    'camera': '<path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.2l1-1.8h6.6l1 1.8h1.2A2.5 2.5 0 0 1 20 8.5v9A2.5 2.5 0 0 1 17.5 20h-11A2.5 2.5 0 0 1 4 17.5Z"/><circle cx="12" cy="12.8" r="3.4"/>'
  };

  function icon(name, size, extraClass) {
    const body = P[name] || P['info'];
    const s = size || 18;
    return `<svg class="icon ${extraClass || ''}" width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
  }

  let logoSeq = 0;
  function logo(size, rounded) {
    const s = size || 24;
    logoSeq += 1;
    const id = 'lg' + logoSeq;
    return `<svg class="logo-svg" width="${s}" height="${s}" viewBox="0 0 512 512" aria-hidden="true">
      <defs>
        <linearGradient id="${id}" x1="64" y1="40" x2="448" y2="472" gradientUnits="userSpaceOnUse">
          <stop offset="0" stop-color="#a07bff"/><stop offset=".48" stop-color="#6d6bff"/><stop offset="1" stop-color="#1fd4ee"/>
        </linearGradient>
      </defs>
      <rect x="20" y="20" width="472" height="472" rx="136" fill="url(#${id})"/>
      <rect x="22" y="22" width="468" height="468" rx="134" fill="none" stroke="#ffffff" stroke-opacity=".22" stroke-width="4"/>
      <path d="M232 158 C242 230 284 274 352 286 C284 298 242 342 232 414 C222 342 180 298 112 286 C180 274 222 230 232 158 Z" fill="#ffffff"/>
      <path d="M372 108 C376 139 391 154 422 158 C391 162 376 177 372 208 C368 177 353 162 322 158 C353 154 368 139 372 108 Z" fill="#ffffff" opacity=".96"/>
      <circle cx="409" cy="238" r="11" fill="#ffffff" opacity=".9"/>
    </svg>`;
  }

  function mark(size) {
    // Белая искра без подложки — для тёмных и акцентных поверхностей.
    const s = size || 20;
    return `<svg width="${s}" height="${s}" viewBox="112 100 320 320" aria-hidden="true" style="display:block">
      <path d="M232 158 C242 230 284 274 352 286 C284 298 242 342 232 414 C222 342 180 298 112 286 C180 274 222 230 232 158 Z" fill="currentColor"/>
      <path d="M372 108 C376 139 391 154 422 158 C391 162 376 177 372 208 C368 177 353 162 322 158 C353 154 368 139 372 108 Z" fill="currentColor" opacity=".92"/>
    </svg>`;
  }

  window.LumeIcons = { icon, logo, mark };
})();