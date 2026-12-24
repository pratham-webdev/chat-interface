// Small drawings for empty screens. Static markup only; colours come from the theme.
const BUBBLE = 'M14 0h56a14 14 0 0 1 14 14v14a14 14 0 0 1-14 14H14L0 50V14A14 14 0 0 1 14 0z';
const line = (x, y, w, cls = 'art-l') => `<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="6" rx="3"/>`;
const ART = {
  chats: `<g transform="translate(14 10)"><path class="art-p" d="${BUBBLE}"/>${line(16, 13, 50)}${line(16, 25, 32)}</g>
    <g transform="translate(146 52) scale(-1 1)"><path class="art-a" d="${BUBBLE}"/></g>${line(76, 65, 50, 'art-i')}${line(76, 77, 30, 'art-i')}`,
  search: `<g transform="translate(22 14)"><path class="art-p" d="${BUBBLE}"/>${line(16, 13, 46)}${line(16, 25, 30)}</g>
    <circle class="art-g" cx="102" cy="64" r="21"/><path class="art-s" d="m117 80 16 16"/>`,
  archive: `<path class="art-p" d="M40 44h80v44a10 10 0 0 1-10 10H50a10 10 0 0 1-10-10z"/><rect class="art-a" x="32" y="26" width="96" height="22" rx="8"/>${line(66, 60, 28)}`,
};

export function art(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 160 108');
  svg.setAttribute('class', 'art');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = ART[name];
  return svg;
}
