// Inline SVG icons (static markup only; never built from data).
const S = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
const PATHS = {
  chat: `<path ${S} d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12z"/>`,
  smile: `<g ${S}><circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0"/><path d="M9 9.5h.01M15 9.5h.01" stroke-width="2.6"/></g>`,
  search: `<g ${S}><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></g>`,
  pen: `<path ${S} d="M12 20h8M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>`,
  dots: `<g fill="currentColor"><circle cx="12" cy="5" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="12" cy="19" r="1.9"/></g>`,
  hdots: `<g fill="currentColor"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></g>`,
  down: `<path ${S} stroke-width="2.4" d="m7 10 5 5 5-5"/>`,
  send: `<path fill="currentColor" d="M3.4 20.4 21 12 3.4 3.6l.1 6.5L15 12 3.5 13.9z"/>`,
  swap: `<path ${S} d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/>`,
  trash: `<path ${S} d="M4 7h16M9 7V4.5h6V7M6 7l1 13h10l1-13"/>`,
  home: `<path ${S} d="M4 10.5 12 4l8 6.5V20h-5v-6H9v6H4z"/>`,
  ppl: `<g ${S}><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c1.8.7 3 2.4 3.5 5.2"/></g>`,
  person: `<g ${S}><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4.2 4.2-6.5 8-6.5s7 2.3 8 6.5"/></g>`,
  group: `<g ${S}><circle cx="8" cy="9" r="3"/><circle cx="16" cy="9" r="3"/><path d="M2 20c.6-3 3-4.8 6-4.8 1.6 0 3 .5 4 1.4 1-.9 2.4-1.4 4-1.4 3 0 5.4 1.8 6 4.8"/></g>`,
  gear: `<g ${S}><circle cx="12" cy="12" r="3"/><path d="M12 2.5v2.2M12 19.3v2.2M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6"/></g>`,
  hash: `<path ${S} d="M5 9h15M4 15h15M10 3 8 21M16 3l-2 18"/>`,
  caret: `<path fill="currentColor" d="m7 9 5 6 5-6z"/>`,
  back: `<path ${S} stroke-width="2.4" d="m15 18-6-6 6-6"/>`,
  x: `<path ${S} d="M6 6l12 12M18 6 6 18"/>`,
  plus: `<path ${S} d="M12 5v14M5 12h14"/>`,
  check: `<path ${S} stroke-width="2.6" d="m5 12.5 4.5 4.5L19 7.5"/>`,
  download: `<path ${S} d="M12 4v11m-5-5 5 5 5-5M5 20h14"/>`,
  upload: `<path ${S} d="M12 20V9m-5 5 5-5 5 5M5 4h14"/>`,
  next: `<path ${S} stroke-width="2.4" d="m9 6 6 6-6 6"/>`,
  mic: `<g ${S}><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/></g>`,
  play: `<path fill="currentColor" d="M7.5 4.8v14.4a.8.8 0 0 0 1.2.7l11.4-7.2a.8.8 0 0 0 0-1.4L8.7 4.1a.8.8 0 0 0-1.2.7z"/>`,
  pause: `<path fill="currentColor" d="M7 5h3.6v14H7zM13.4 5H17v14h-3.6z"/>`,
  photo: `<g ${S}><rect x="3" y="4.5" width="18" height="15" rx="2.5"/><circle cx="8.7" cy="9.8" r="1.6"/><path d="m4 17 5-4.6 3.4 3L16 12l4.6 4.2"/></g>`,
  camera: `<g ${S}><path d="M4.5 7.5H8L9.5 5h5L16 7.5h3.5A1.5 1.5 0 0 1 21 9v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18V9a1.5 1.5 0 0 1 1.5-1.5z"/><circle cx="12" cy="13" r="3.6"/></g>`,
  reply: `<path ${S} d="M9 7 4 12l5 5M4 12h10a6 6 0 0 1 6 6v1"/>`,
  thread: `<g ${S}><path d="M20.5 11.5a7.5 7.5 0 0 1-10.9 6.7L4 19.5l1.4-4.6A7.5 7.5 0 1 1 20.5 11.5z"/><path d="M9.5 10h7M9.5 13.2h4.5"/></g>`,
  pin: `<path ${S} d="M9 3h6l-1 7 4 3v2H6v-2l4-3zM12 15v6"/>`,
  archive: `<path ${S} d="M4 8.5h16V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM3 4h18v4.5H3zM10 12.5h4"/>`,
  unarchive: `<path ${S} d="M4 8.5h16V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM3 4h18v4.5H3zM12 17v-5m-2.5 2.2L12 11.700l2.5 2.5"/>`,
  palette: `<g ${S}><path d="M12 3a9 9 0 1 0 0 18c1.3 0 2-.8 2-1.8 0-1.4-1-1.7-1-2.9 0-.9.7-1.5 1.7-1.5H17a4 4 0 0 0 4-4C21 6.3 17 3 12 3z"/><path d="M7.5 11.5h.01M10 7.5h.01M15 7.5h.01" stroke-width="2.8"/></g>`,
  calendar: `<path ${S} d="M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM4 10h16M8 3v4M16 3v4"/>`,
  info: `<g ${S}><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.6v.01"/></g>`,
  unpin: `<path ${S} d="M9 3h6l-1 7 4 3v2H6v-2l4-3zM12 15v6M4 4l16 16"/>`,
  smileplus: `<g ${S}><path d="M20.5 11a9 9 0 1 1-7.5-7.9"/><path d="M8 14.5a4.5 4.5 0 0 0 7 0M8.7 9.5h.01M14.3 9.5h.01M19 2v6M16 5h6"/></g>`,
  ticks: `<path fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" d="m2 13 4 4 8.5-9.5M11.5 16l1 1L21 7.5"/>`,
  copy: `<g ${S}><rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5.5 15H5a1.5 1.5 0 0 1-1.5-1.5V5A1.5 1.5 0 0 1 5 3.5h8.5A1.5 1.5 0 0 1 15 5v.5"/></g>`,
  lock: `<g ${S}><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></g>`,
};

export function icon(name, size = 18) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.innerHTML = PATHS[name] || '';
  return svg;
}
