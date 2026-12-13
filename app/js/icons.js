// Inline SVG icons (no icon font, works offline) and the roadmap step markers.

const PATHS = {
  cap: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11.500V16c3.500 2.700 8.500 2.700 12 0v-4.500"/><path d="M22 9v6"/>',
  map: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
  bars: '<path d="M5 20v-6M12 20V5M19 20v-10"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.500v.1"/>',
  pin: '<path d="M12 21s-7-6.200-7-11a7 7 0 0114 0c0 4.800-7 11-7 11z"/><circle cx="12" cy="10" r="2.500"/>',
  sound: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.500 8.500a5 5 0 010 7M19 6a8.500 8.500 0 010 12"/>',
  mute: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 9.500l5 5M22 9.500l-5 5"/>',
  arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
  chevronLeft: '<path d="M15 6l-6 6 6 6"/>',
  chevronRight: '<path d="M9 6l6 6-6 6"/>',
  book: '<path d="M12 6c-2-1.500-5-2-9-1v13c4-1 7-.5 9 1 2-1.500 5-2 9-1V5c-4-1-7-.5-9 1zM12 6v13"/>',
  code: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 5l-4 14"/>',
  clipboard: '<path d="M9 4h6v3H9zM9 5.500H5V21h14V5.500h-4"/><path d="M9 14l2 2 4-4"/>',
  flag: '<path d="M5 21V4M5 5h12l-2.500 4L17 13H5"/>',
  calendar: '<path d="M4 6h16v15H4zM4 10h16M8 3v5M16 3v5"/>',
  checkSquare: '<path d="M4 4h16v16H4z"/><path d="M8 12l3 3 5-6"/>',
  file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
  link: '<path d="M10 14a4 4 0 005.700 0l3-3a4 4 0 00-5.700-5.700l-1 1M14 10a4 4 0 00-5.700 0l-3 3a4 4 0 005.700 5.700l1-1"/>',
  external: '<path d="M14 5h5v5M19 5l-8 8M17 13v6H5V7h6"/>',
  pencil: '<path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3"/>',
  path: '<circle cx="6" cy="6" r="2.500"/><circle cx="18" cy="18" r="2.500"/><path d="M8.500 6H14a4 4 0 010 8h-4a4 4 0 000 8"/>',
  lock: '<path d="M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 017 0v3"/>',
  check: '<path d="M5 12.500l4.500 4.500L19 7"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  play: '<path d="M8 5.500l11 6.500-11 6.500z"/>',
  star: '<path d="M12 3.500l2.600 5.400 5.900.8-4.300 4.100 1.100 5.800L12 16.800 6.700 19.600l1.100-5.800-4.300-4.100 5.900-.8z"/>',
};

export const icon = (name, className = "") =>
  `<svg class="icon ${className}" viewBox="0 0 24 24" aria-hidden="true">${PATHS[name]}</svg>`;

/** Fill every <span data-icon="name"> in the static page. */
export function hydrateIcons(root = document) {
  root.querySelectorAll("[data-icon]").forEach((el) => { el.innerHTML = icon(el.dataset.icon); });
}

const SHAPES = {
  topic: '<circle class="shape" cx="12" cy="12" r="9"/>',
  build: '<rect class="shape" x="3.500" y="3.500" width="17" height="17" rx="5"/>',
  assignment: '<path class="shape" d="M12 .5L23.500 12 12 23.500 .5 12z"/>',
  checkpoint: '<path class="shape" d="M6.500 2.500h11L23 12l-5.500 9.500h-11L1 12z"/>',
};

/** Step marker; its colours and the tick/dot follow the step's state in CSS. */
export const marker = (kind) =>
  `<span class="marker" data-marker><svg viewBox="0 0 24 24" aria-hidden="true">${SHAPES[kind] || SHAPES.topic}` +
  '<circle class="core" cx="12" cy="12" r="3.500"/><path class="tick" d="M7.500 12.500l3 3 6-6.500"/></svg></span>';
