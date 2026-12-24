// The backgrounds you can choose from. Their colours are in css/backgrounds.css under the same ids.
export const BACKGROUNDS = [
  { id: 'default', name: 'Default' },
  { id: 'plain', name: 'Plain' },
  { id: 'sage', name: 'Sage' },
  { id: 'sky', name: 'Sky' },
  { id: 'sand', name: 'Sand' },
  { id: 'rose', name: 'Rose' },
  { id: 'lilac', name: 'Lilac' },
  { id: 'slate', name: 'Slate' },
];

/** { preset, pattern }, or null if it isn't one. */
export function cleanBackground(b) {
  if (!b || typeof b !== 'object' || !BACKGROUNDS.some((x) => x.id === b.preset)) return null;
  return { preset: b.preset, pattern: b.pattern !== false };
}
