// Delete now, offer Undo for a few seconds. Deletes made while the offer is showing join it, so there's one toast.
import { toast } from './toast.js';

const OFFER_MS = 6000;
let offer = null; // { items: [restore], bar }

/** restore() puts the deleted message back. */
export function offerUndo(message, restore, onError) {
  if (!offer) {
    const mine = { items: [] };
    mine.bar = toast('', '', {
      ms: OFFER_MS,
      action: { label: 'Undo', run: () => undo(mine, onError) },
      onClose: () => { if (offer === mine) offer = null; },
    });
    offer = mine;
  }
  offer.items.push(restore);
  const n = offer.items.length;
  offer.bar.update(n === 1 ? message : `${n} messages deleted`);
}

async function undo(mine, onError) {
  let failed = null;
  for (const restore of mine.items.reverse()) {
    try { await restore(); } catch (e) { failed = e; } // e.g. its chat was deleted meanwhile; still restore the rest
  }
  if (failed) onError(failed);
}

/** Undo from the keyboard. Returns false when there's nothing to undo. */
export function undoNow() {
  if (!offer) return false;
  offer.bar.run();
  return true;
}

/** Withdraw the offer, e.g. after an import replaced everything. */
export function dropUndo() { offer?.bar.close(); }
