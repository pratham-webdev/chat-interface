// Archive a chat, or bring it back, with Undo.
import { toast, toastError } from './toast.js';

export async function toggleArchive({ actions }, conv) {
  const archive = !conv.archivedAt;
  const { pinnedAt } = conv;
  try {
    await actions.setArchived(conv.id, archive);
    toast(archive ? 'Chat archived.' : 'Moved back to your chats.', '', {
      ms: 6000,
      action: { label: 'Undo', run: () => actions.setArchived(conv.id, !archive, { pinnedAt }).catch(toastError) },
    });
  } catch (e) { toastError(e); }
}
