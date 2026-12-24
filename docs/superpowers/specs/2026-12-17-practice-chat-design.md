# Practice Chat — Design

Date: 2026-12-17
Status: Draft, awaiting approval

## Intent

A private, WhatsApp/Slack-style chat interface for rehearsing conversations. The
user creates pretend people and group chats, then writes the conversation
themselves. Mostly they type as "Me". Now and then they switch to typing the
other side's reply. Nobody else uses it, and nothing leaves the browser.

Why: practise talking to people over chat in a space that feels like a real
messenger, without real people on the other end.

## Goals

- Create, edit and delete **people** (pretend contacts).
- Create **direct chats** (Me + one person) and **group chats** (Me + 2 or more people, with a name).
- Send messages in a familiar chat layout: my messages on the right, everyone else's on the left.
- **Sender switching:** a "Sending as" control in the message box lets the user send as any member of the current chat.
- Everything persists locally: chat data in **IndexedDB**, interface settings in **localStorage**.
- Light, dark and system themes.
- Runs as static files. Hosted on the user's own GitHub Pages; also runs locally from a simple static server.

## Non-goals

- No networking, accounts, sync or multi-device support.
- No AI or scripted auto-replies. The user writes both sides.
- No attachments, voice, reactions or threads in v1. (All but general file attachments came later; see *Changes since v1*.)
- No notifications or unread badges. With a single author they add nothing.

## Anti-goals (failure even if it "works")

- Any chat data leaving the browser: no analytics, CDNs or third-party requests.
- A build step, `npm install` or runtime dependencies.
- Feeling like a form-filling tool rather than a messenger. Sending a message must be as quick as in a real chat app.

## Constraints

- **No build, no dependencies.** Plain HTML, CSS and JavaScript using native ES modules.
- Modules don't load from `file://`, so local use needs a static server (`npx serve` or `python -m http.server`). The README documents this.
- **GitHub Pages under a subpath** (`<user>.github.io/<repo>/`). All asset URLs must be relative. Add a `.nojekyll` file.
- **Shared origin:** every Pages repo under one user shares the `<user>.github.io` origin, and with it IndexedDB and localStorage. Prefix all storage names with `practice-chat` to avoid collisions.
- Target current evergreen browsers (Chrome, Edge, Firefox, Safari). This allows `crypto.randomUUID()`, `<dialog>`, CSS nesting and `:has()`.
- The repo is public, but the data never is: it lives only in each visitor's own browser.

## Approaches considered

1. **Plain HTML/CSS/JS, no dependencies.** *Chosen.* Zero tooling. Trivial to host on Pages, with nothing to patch or audit. A hand-written IndexedDB helper and a small store with re-render functions are enough at this size. Trade-off: screen updates are written by hand.
2. **Plain files + Preact/htm copied into the repo (~5 KB).** Component-style UI with no build step. Rejected: it adds dependencies to maintain for little gain at this size.
3. **Svelte + Vite.** Nice developer experience and tiny output. Rejected: it reintroduces npm, `node_modules` and a build step, which is exactly what the user wants to avoid.

The user picked approach 1, in part because a static, dependency-free site on a public GitHub Pages repo needs no ongoing security maintenance.

## Design

### File layout

```
index.html
.nojekyll
README.md
css/
  theme.css      CSS variables for light/dark, avatar palette
  base.css       reset, typography, buttons, inputs, dialogs
  layout.css     two-pane shell, sidebar, chat pane, composer, bubbles
js/
  main.js        boot: open DB, ensure "Me" exists, load settings, mount views
  db.js          thin promise wrapper over IndexedDB (open/upgrade, get, put, delete, index queries, transactions)
  repo.js        domain operations: people, conversations, messages (uses db.js)
  store.js       in-memory app state + subscribe/notify
  settings.js    localStorage read/write with defaults
  ui/
    dom.js       tiny h() element helper; always sets user text via textContent
    sidebar.js   conversation list, search filter, new chat/group/people buttons
    chat.js      header, message list, composer, sender switcher
    dialogs.js   new chat, new group, manage people, edit group, settings
  util/
    time.js      timestamp + day-separator formatting
    avatar.js    initials + default palette colour from id
```

### Data model (IndexedDB database `practice-chat`, version 1)

- **people** (keyPath `id`)
  `{ id, name, color, about?, isMe: boolean, deletedAt?: number, createdAt }`
  - `color` is one of a fixed palette of about 10 avatar colours (defined in `theme.css`, each tuned to read well in both themes). A new person gets one chosen from their id; the user can change it in the people dialog with a row of swatches, not a free colour picker. Import rejects colours outside the palette and falls back to the default.
  - A single `isMe` person with id `"me"` is created on first run. Its name can be edited (default "Me").
  - Deleting a person is a *soft* delete (`deletedAt`). Their past messages stay readable and show their name dimmed with "(deleted)". They disappear from pickers. Any direct chat with them becomes read-only.
- **conversations** (keyPath `id`, index `updatedAt`)
  `{ id, type: 'direct' | 'group', name?: string, color?: string, memberIds: string[], createdAt, updatedAt, lastOpenedAt?: number, lastMessage?: { text, senderId, createdAt } }`
  - `color` (groups only) comes from the same palette as people's colours and is picked in the New group dialog.
  - `memberIds` always includes `"me"`.
  - A direct chat's display name and avatar come from the other member.
  - Only one direct chat may exist per person. "New chat" with an existing contact opens the existing chat.
  - `lastMessage` is denormalized so the sidebar never has to scan the messages store. Editing, deleting or re-attributing the latest message recomputes it.
  - **Group size:** a group needs Me plus at least 2 other members when it's created. The edit dialog blocks removing a member if that would leave fewer than 2. Soft-deleting a person doesn't break a group; it carries on with whoever is left. A removed member's earlier messages still show normally under their name. (Designer's call.)
- **messages** (keyPath `id`, index `[conversationId, createdAt]`)
  `{ id, conversationId, senderId, text, createdAt, editedAt?: number }`

IDs come from `crypto.randomUUID()`. Sending a message writes the message and updates its conversation's `updatedAt`/`lastMessage` in a single transaction.

Upgrades: `db.js` runs migrations by version number, so later schema changes don't wipe data.

### Settings (localStorage key `practice-chat:settings`, JSON)

`{ theme: 'system' | 'light' | 'dark', chatStyle: 'chat' | 'workspace', enterToSend: true, lastConversationId?: string }`

`chatStyle` defaults to `'chat'` and applies through `data-style` on `<html>`, set by the same inline script as the theme.

Settings are read once at boot and written on change. The theme applies through a `data-theme` attribute on `<html>`. An inline script in `<head>` sets it before first paint, so the page doesn't flash.

### Screen: two styles, switched in Settings

**The visual reference is the approved mockup, [docs/mockups/practice-chat-styles.html](../../mockups/practice-chat-styles.html).** Match it closely in both light and dark. Its colours, spacing, radii and icons are the spec. (The earlier `practice-chat-mockup.html` is superseded.)

Both styles share one DOM and one set of features; only CSS, scoped by `html[data-style=…]`, and a few style-specific elements differ. Switching style in Settings applies instantly, with no reload.

- **A · Chat style** (`chat`, default): a personal-messenger feel.
  - Sidebar: a light panel with a "Chats" title, new-chat and menu buttons, search, **All / Direct / Groups** filter chips, and dense 72px rows (round avatar, name, time, preview, divider line).
  - Chat: a header bar, then a patterned wallpaper behind tailed bubbles. Mine are tinted, on the right; others are white or dark, on the left. In groups the sender's name sits inside the bubble in their colour. The time (and "edited") sits inside the bubble, bottom-right.
  - Message actions: a ⌄ button on hover opens a menu.
  - "Writing as": a strip in the sender's colour above the composer, and their avatar is ringed.
- **B · Workspace style** (`workspace`): a team-tool feel.
  - A slim rail (Chats, People, Settings, me) next to a dark teal sidebar with sections: **Groups** (shown with `#`) and **Direct messages**. A chat whose `updatedAt` is newer than the last time it was opened shows in bold. (This needs a `lastOpenedAt` on each conversation, set when it's opened.)
  - Messages: full-width rows with a square avatar, a **bold name** and the time, then the text. Everyone is left-aligned and mine carry a small "you" tag. Follow-on rows from the same sender hide the name and show the time on hover.
  - Message actions: a hover toolbar with Edit, Change sender and Delete.
  - "Writing as": the composer's border and a top strip take the sender's colour.

Shared behaviour:

- **Sidebar order:** conversations sorted by `updatedAt`, newest first. Previews include the sender's name in groups. Search filters chats by name and member names, and lists matching **messages** below them, newest first (up to 50 shown). Choosing one opens its chat at that message, flashes it and highlights the match. Clearing the search clears the highlight.
- **Chat header:** the name and the members. Clicking it opens edit: rename the group, add or remove members, or delete the chat.
- **Grouping:** consecutive messages from one sender are grouped. Day separators appear between days.
- **Message actions:** a menu or toolbar (depending on the style) offers **Edit** (edits in place; shows "edited"), **Change sender** (pick another current member; the message keeps its place and time; no "edited" marker, because it fixes a slip rather than changing the content), and **Delete** (at once, with **Undo** offered for 6 seconds instead of a confirmation; deletes made while it shows join the same offer. Undo restores the message with its original id, time and place. Deleting a chat, a person or all data still asks first).
- **Formatting:** message text is stored exactly as typed and formatted when shown: `*bold*` (or `**bold**`), `_italic_`, `~strikethrough~`, `` `code` ``, lines starting `- ` or `1. ` as lists, and `http(s)://`, `www.` and email links. Marks count only at word edges, so `2 * 3 * 4` and `snake_case` stay as typed. Links open in a new tab with no referrer and only when tapped; there are no previews, because fetching one would leave the browser. Sidebar previews and search use the text without its marks.
- **Composer:** an auto-growing textarea. Enter sends and Shift+Enter adds a newline; a setting can flip this.
- **Empty states:** when there are no chats, a first-run prompt offers to create a person or a group.
- **Narrow screens (< 720px):** one pane at a time. The list shows first; opening a chat shows a back button. In both styles, the rail becomes a bottom tab bar (Chats, People, Settings).
- **Settings dialog:** theme (System / Light / Dark), chat style (Chat / Workspace, each with a small preview), Enter-to-send, your name and colour, Export / Import, and Delete all data.

### Sender switching

- The "Sending as" chip defaults to Me. Clicking it lists the conversation's members who haven't been deleted.
- Keyboard: **Alt+↑ / Alt+↓** cycles the sender while the composer has focus.
- **After each send, the sender resets to Me.** This is the designer's call: switching is rare, so a sticky choice risks sending a run of messages as the wrong person by accident. Opening a different conversation also resets it.
- When the sender isn't Me, the chip is visibly highlighted (the sender's colour), so the user always knows who they're typing as.
- A message sent as someone else renders exactly like that person's message (left side, their name and avatar).

### Data safety

- Settings has **Export** (downloads every store as one JSON file) and **Import** (replaces all data after a confirmation; validates the shape first). Browser storage can be cleared, so this is the user's backup.
- **Delete all data:** clears the database and settings after a typed confirmation.
- **One tab at a time.** Cross-tab sync is out of scope. On boot, a `BroadcastChannel('practice-chat')` ping checks for another open tab. If there is one, the newer tab shows "Practice Chat is open in another tab", with a "Use here" button that tells the other tab to lock itself. The database's `onversionchange` handler closes the connection and asks the user to reload, so upgrades, imports and deletes are never blocked by a stale tab. (Designer's call.)
- On boot, call `navigator.storage.persist()` (best effort) so the browser is less likely to evict the data.

### Rendering approach

- `store.js` holds `{ people, conversations, activeConversationId, messagesByConversation, composerSenderId }` and exposes `getState()`, `update(fn)` and `subscribe(fn)`.
- Each view re-renders its own region when the slices it cares about change. The sidebar re-renders fully; it's small.
- The message list loads a conversation's messages when it opens. Sending a message appends one node rather than re-rendering the whole list, then scrolls to the bottom (unless the user has scrolled up).
- User-entered text is only ever inserted as text nodes (formatting builds elements around them; link addresses must parse as `http(s)` or be `mailto:`). `innerHTML` is never used with data.
- Icons are inline SVG in the JavaScript and CSS. Nothing is fetched from outside the site.

### Testing

- `tests.html` loads `js/db.js`, `js/repo.js` and `js/store.js` in the browser with a tiny assert helper. It runs against a separate database name (`practice-chat-test`), deleted before each run. It covers: creating people and chats, the single-direct-chat-per-person rule, send updating `lastMessage`, edit, change sender, delete (including the latest message), the group-size rule, soft-deleting a person, and an export→import round trip.
- A manual UI checklist in the README covers: theme persistence, sender switching and its reset, Enter vs Shift+Enter, the mobile layout, and reloading and finding the data intact.

### Deployment

Pages publishes through a GitHub Actions workflow that uploads only `index.html`, `css/` and `js/` (an allowlist). `docs/`, the tests and `serve.mjs` stay out of the published site. (User decision, 2026-12-17.)

## Changes since v1

**2026-12-24, everyday actions.** These replace the matching lines above.

- **Drafts:** unsent text is kept per chat in localStorage (`practice-chat:drafts`) and marked in the chat list. Drafts aren't part of a backup.
- **Sender switching:** in a direct chat one tap on the chip swaps between Me and the other person. In a group, a row of faces above the box replaces the chip. Returning to Me after each send stays the default; an optional **Stay** lock keeps the sender until you switch back or open another chat.
- **Message actions:** a menu with Copy, Edit, Change sender and Delete. It opens on a long press (touch), a right-click (mouse), the ⌄ button or the keyboard. A plain tap does nothing. Actions are listed once, in `ACTIONS` in `js/ui/message-actions.js`.
- **Back on phones:** menus, dialogs, the emoji picker, an inline edit and the open chat each take one history entry (`js/ui/back.js`), so Back closes the topmost one.
- **Phone chat list:** People and Settings are only in the bottom bar, New is a round button at the bottom right, and the last chat isn't highlighted.

**2026-12-24, smaller improvements.**

- **Your turn:** the chat list marks chats whose last message is from someone else. It isn't an unread count, and it replaces Workspace's bold for newer activity, which never showed because sending also marks a chat as opened.
- **Install:** a web app manifest and icons. No service worker, so the app still needs a connection to load.
- **Reading:** a jump button when scrolled up, large text for messages of one to three emoji, ticks on my messages in Chat style (decoration only), an original line pattern as wallpaper, and a short animation for new messages.
- **Keyboard:** Ctrl/⌘+K jumps to a chat; ↑ in an empty message box edits the current sender's last message. The phone's Enter key is labelled to match the Enter-to-send setting.
- **Workspace on phones:** list rows are 48px tall.

**2026-12-24, fitting all phones.**

- **Text size:** Small, Default, Large or Largest (90, 100, 115 and 130%), saved as `textSize`. Font sizes are in rem, so the setting adds to the browser's own font size. New CSS should use rem for text and minimum heights, not fixed ones, for anything holding text. Fields on phones never go below 16px.
- **Background pattern:** can be turned off (`wallpaper`).
- **Screens:** the layout keeps clear of notches and gesture bars, has tighter spacing below 380px wide, and the emoji picker shrinks on short screens.
- **Left out on purpose:** list density, font choice, accent colours and a motion switch. Motion already follows the phone's reduced-motion setting.

**2026-12-24, replies, reactions and pins.**

- **Replies:** a message may have `replyTo`, the id of a message in the same chat. The quote is drawn from the original as it is now, so edits show, and it reads "Original message deleted" when that has gone. Started from the menu, with R, or by swiping right on touch (from 24px in, so the system's back gesture still works).
- **Reactions:** a message may have `reactions: [{ emoji, by: [personId] }]`. You react as whoever you're writing as, and that doesn't use up a "one message" switch. Chat style keeps one reaction per person; Workspace style allows several. A reaction isn't an edit and doesn't move the chat up the list.
- **Pins:** a conversation may have `pinnedAt`. Pinned chats come first, latest pin on top; Workspace style lists them in a **Pinned** section. Pinning is in the chat's menu (long press or right-click).
- **Backups:** the new fields are optional and the backup version stays 1. Older backups import unchanged. Malformed new fields are dropped rather than failing the import.
- `js/ui/press.js` holds the long press, right-click and swipe handling for both messages and the chat list.

**2026-12-24, threads.**

- A message may have `threadId`, the id of the message whose thread it belongs to. Threads don't nest: replying inside one adds to the same thread.
- **Workspace style** leaves thread replies out of the chat and shows "3 replies" under the first message. The thread opens in a pane beside the chat from 1100px, and on top of it below that. It has its own message box and draft; who you're writing as is shared with the chat.
- **Chat style** has no thread pane. The same messages show in the chat, quoting the first one, so switching style never hides anything.
- If the first message is deleted, its thread stays, under "Original message deleted".
- Thread replies count as the chat's latest activity (preview, order, your turn). A search result inside a thread opens the thread.
- Backups: optional field, version still 1. A `threadId` pointing into another chat or another thread is dropped on import, which leaves an ordinary message.

**2026-12-24, photos.**

- **Sending:** the photo button, pasting, or dropping on the chat. On touch the button offers the library or the camera. Up to 10 wait above the message box; each becomes its own message, sent together in one transaction. The text goes with the first as its caption, and so does the reply quote.
- **Preparing** (`js/util/photo.js`): photos are redrawn at up to 1600px on the long side, which also removes hidden details such as location. JPEG, or PNG while that stays under 700 KB. GIFs are kept as they are, up to 8 MB. Nothing is uploaded.
- **Data:** database version 2 adds a `media` store, `{ id, type, data: ArrayBuffer }`, keyed by the message's id. The message holds only `media: { kind: 'photo', width, height }`, and its `text` may then be empty. The conversation's `lastMessage` gets `media: 'photo'`. Deleting a message, chat or everything deletes the files too, and Undo restores them.
- **Showing:** bytes are read only when a photo nears the screen, and its size is known beforehand, so the list doesn't move. Tapping opens it full screen, with the chat's other photos on either side and a Save button.
- **Safety:** only JPEG, PNG, WebP and GIF are stored or imported. SVG is refused because it can carry scripts.
- **Backups:** version 2 adds `media: [{ id, type, data: base64 }]`. A backup without media is still written as version 1, and version 1 still imports. If a photo's file is damaged, its message stays and says "Photo missing". A file can be up to 400 MB.

**2026-12-24, voice messages.**

- **Recording** (`js/util/record.js`, `js/ui/voice.js`): the microphone button asks for permission the first time. While recording, the message box shows the time, a level display, Discard (or Esc, or Back on phones) and Send. Whatever was typed stays. The sender and any reply quote are those chosen when you press Send. The longest is 15 minutes. Leaving the chat stops and discards the recording, so the microphone is never on out of sight.
- **Chat style** shows the microphone in Send's place while there's nothing to send. **Workspace style** keeps both.
- **Data:** the same `media` store as photos (no database change), with `media: { kind: 'voice', duration, peaks }` on the message. `peaks` is 40 loudness values for the graph. Recorded as WebM, MP4 or Ogg, whichever the browser offers first, at about 32 kbit/s.
- **Playing:** play and pause, drag to a position, and 1×, 1.5× or 2×. One plays at a time, and it stops when you leave its chat. A voice message has no text, so it can't be edited; it can be saved as a file.
- **Backups:** included, as version 2. A browser that can't play a recording's format says so when you press play.

**2026-12-24, chat list.** Plan: `docs/superpowers/plans/2026-12-24-look-and-feel.md`.

- **Archive:** a conversation may have `archivedAt`. Archived chats leave the main list for an **Archived** row on top (Chat style) or a closed section at the bottom (Workspace style). Archiving drops the pin and closes the chat if it's open; Undo restores both the place and the pin. Sending a message brings the chat back; opening, editing and reacting don't. Search and Ctrl/⌘+K find archived chats and label them. A chat is never both pinned and archived.
- **Swiping the list** (touch): left archives, right pins. The same actions are in the chat's menu.
- **First screen:** offers a sample conversation (`js/util/sample.js`), created only when asked for and deletable like any chat. Empty screens have small drawings (`js/ui/art.js`).
- **Notices:** one at a time. An error or Undo offer that gets covered returns with its full time.

**2026-12-24, backgrounds and themes.**

- **Backgrounds:** Default, Plain and six soft colours, each with the line pattern on or off (`js/util/backgrounds.js`, colours in `css/backgrounds.css`). The setting `wallpaper` is now `{ preset, pattern }`; the old true/false still loads. A conversation may have its own `background`, chosen in its details; without one it follows the setting.
- **Colours follow:** in Chat style a background also sets my bubbles, the accent and, in dark mode, the other bubbles. In Workspace style it sets only the accent. The chat list, menus and dialogs keep the app's own colours.
- **True black and white:** the setting `pure`, on top of System, Light or Dark. A coloured background still shows inside its chat. In light mode Workspace keeps its teal sidebar.
- **Contrast:** a test checks text on every combination of style, theme and background for at least 4.5:1. It led to stronger times and links on my own bubbles and a slightly darker green.

**2026-12-24, finding your place in a chat.**

- **Floating date:** while you scroll up, the day of the topmost message shows over the list and fades shortly after. It gives way to a day divider in the same spot.
- **Jump to a date:** from the floating date, any day divider or the chat menu. A month calendar offers the days that have messages; arrow keys move by day, Page Up and Page Down by month. Weeks start as the reader's language expects.
- **Returning:** a chat left scrolled up reopens there. The top message's id and offset are kept per chat in localStorage (`practice-chat:places`), so new text sizes don't matter. Left at the bottom, or the message has gone: it opens at the newest. A search result always wins.
- **Search in a chat:** the header's search button, the chat menu or Ctrl/⌘+Shift+F. It starts at the newest match; Enter goes to older ones, Shift+Enter to newer. In Workspace style a match in a thread opens it.
- **Chat menu:** the header's three dots now open a menu (search, date, background, details) instead of going straight to details.

**2026-12-24, profile pages.** `js/ui/info.js`, replacing the chat details dialog.

- A page about a person or a group: picture, name, notes, when the chat started, number of messages. Then the members or the groups in common, and what was shared: photos, links and voice messages, newest first, threads included.
- Actions: message, search, pin, archive, background, edit, delete the chat. Editing still happens in the person form and the group editor, so their rules stay in one place.
- From 1100px it sits to the right of the chat, in the space a thread uses, so only one of the two is open. Narrower, it covers the chat, and Back or Esc closes it. Going from a group to a member keeps a way back.
- Opened from a chat's name, its menus, and a name in People. Someone you haven't written to yet has a page too.

**2026-12-24, message box.** In Workspace style the row of keyboard hints shows only while the box is focused and has text; its space is kept, and the Send button's tooltip has the same hints. Recording has a taller wave in the accent colour that slides (it steps with reduced motion), a larger timer, and pause and continue. The length and the 15 minute limit count only what was recorded.

**2026-12-24, works offline.** `sw.js` and `js/offline.js`. Not used on localhost.

- **Online:** the newest version is always asked for, so there is no version number to keep and no "update available" message. If the page has no good answer in 3 seconds, the whole visit uses the saved copy.
- **Whole copies only:** files are collected per visit, and the copy becomes the one to use only after the app has started and every file is in. If the connection drops while the app loads, the page reloads once into the saved copy instead of mixing versions.
- **From the second visit:** the first visit saves the files.
- **Shared address:** cache names start with `practice-chat-files`; no other caches are touched. Chats are never put there.
- **Way out:** `docs/remove-offline.js`, tested along with the rest.

**2026-12-24, deleting a chat.** Also in the chat list's menu and the menu at the top of a chat, not only on the profile page. It always asks first, because it can't be undone.

## Left to the builder

- Fine visual details the mockup doesn't pin down, such as the hover and focus states of controls and dialogs other than New group. Follow the mockup's language.
- Animation and transitions (keep them subtle; turn them off under `prefers-reduced-motion`).
- Internal function names and module boundaries within the layout above.
