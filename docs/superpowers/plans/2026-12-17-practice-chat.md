# Practice Chat Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **User preference:** no per-task tests or TDD. Each task ends with a quick smoke check in the browser and a commit. All automated tests and the full manual checklist run in **Task 8** only.

**Goal:** A local-only, dependency-free chat app for practising conversations. You create people and groups and write both sides. Chat data is stored in IndexedDB and settings in localStorage. It has two switchable visual styles and is hosted on GitHub Pages.

**Architecture:** Static `index.html`, plain CSS and native ES modules. `db.js` is a thin IndexedDB wrapper, `repo.js` holds the domain operations, `store.js` is a small subscribe/notify state container, and `ui/*` modules render regions of the DOM with a tiny `h()` helper. Both styles share one DOM; CSS scoped by `html[data-style]` and `html[data-theme]` does the rest.

**Tech Stack:** HTML, CSS (custom properties, `light-dark()`, `color-mix()`), JavaScript ES modules, IndexedDB, localStorage. No libraries, no build.

**Spec:** `docs/superpowers/specs/2026-12-17-practice-chat-design.md`. **Visual reference:** `docs/mockups/practice-chat-styles.html` (copy its CSS tokens and component styles).

## Global Constraints

- No dependencies, no build step, no network requests (no CDNs, no web fonts, no analytics).
- All asset URLs are relative (`./css/…`, `./js/…`), so the app works under `<user>.github.io/<repo>/`.
- Storage names: IndexedDB `practice-chat` (tests use `practice-chat-test`); localStorage key `practice-chat:settings`; BroadcastChannel `practice-chat`.
- User text is only ever inserted with `textContent` or `h()` children. Never use `innerHTML` with data.
- IDs: `crypto.randomUUID()`. The Me person's id is the literal `"me"`.
- Avatar palette keys: `c1`–`c7` = `#ef7a5f #e0a63a #2ba57b #3d8fe0 #8b6cf0 #e0609f #1fb2b5` (avatar fills). Name-text colours per theme come from the mockup's `--c1…--c6` light/dark values; `c7` uses its fill. Me defaults to `c5`; anyone else defaults to `c${(hash(id) % 7) + 1}`.
- Settings defaults: `{ theme: 'system', chatStyle: 'chat', enterToSend: true }`.
- Groups: Me plus at least 2 others at creation and on edit. Only one direct chat per person.
- After each send, the composer's sender resets to Me. Switching conversation also resets it.
- Must work at 360px wide. Below 720px, show one pane at a time, with a bottom tab bar.
- Respect `prefers-reduced-motion`.

## Review Focus

1. **Very long words or URLs in a message or name** should wrap inside the bubble or row, not widen the layout. Use `overflow-wrap: anywhere` on bubbles, rows, names and previews. (Manual check, Task 8.)
2. **A message that is empty or only whitespace** must not be sent. `sendMessage` throws `EMPTY_MESSAGE`, and the send button is disabled. (Task 8 test.)
3. **Markup in names or messages** (`<b>x</b>`, `<img onerror>`) must render as literal text everywhere: sidebar preview, bubble, header and dialogs. (Manual check, Task 8.)
4. **Importing a malformed or unrelated JSON file** must be rejected with a message and leave existing data untouched. (Task 8 test.)
5. **IndexedDB unavailable or blocked** (for example strict private mode) should show a full-page message explaining that storage is unavailable, not a blank page. (Manual check, Task 8.)

---

### Task 1: Scaffold, styles and settings

**Files:**
- Create: `index.html`, `.nojekyll`, `.gitignore`, `README.md`
- Create: `css/theme.css`, `css/base.css`, `css/layout.css`, `css/style-chat.css`, `css/style-workspace.css`
- Create: `js/settings.js`

**Interfaces:**
- Produces: `settings.js` exports `DEFAULTS`, `loadSettings(): Settings`, `saveSettings(patch: Partial<Settings>): Settings`, and `applySettings(s: Settings): void`, which sets `document.documentElement.dataset.theme` (omitted when the theme is `system`) and `dataset.style`.
- Produces: the DOM skeleton in `index.html` that later tasks render into: `#app` > `nav#rail`, `aside#sidebar`, `main#chat`, `nav#tabbar`, plus `div#dialogs`. These are empty containers.

- [ ] **Step 1:** `git init`, and add a `.gitignore` covering `.DS_Store` and `Thumbs.db`. Add an empty `.nojekyll`.
- [ ] **Step 2:** Write `index.html`. Include the viewport meta, `<title>Practice Chat</title>`, the five stylesheets, and an inline `<script>` in `<head>`. That script reads `practice-chat:settings` with a `try/catch` and sets `data-theme` and `data-style` before first paint. At the end of `<body>`, load the module `./js/main.js`.
- [ ] **Step 3:** In `theme.css`, put the tokens from the mockup (`--ink`, `--panel`, `--panel-2`, `--line`, the palette and so on) using `light-dark()`, plus the `[data-theme=light|dark]` `color-scheme` overrides. `base.css` gets the reset, buttons, inputs, `<dialog>` styling and `.av` avatars. `layout.css` gets the grid shell and the `<720px` single-pane rules (`#app[data-view=list|chat]`). `style-chat.css` holds everything under `html[data-style=chat]`, and `style-workspace.css` everything under `html[data-style=workspace]`, ported from mockup sections A and B.
- [ ] **Step 4:** Write `js/settings.js` as specified above. Write `README.md` with run instructions (`npx serve .` or `python -m http.server`), a GitHub Pages note (Settings → Pages → Deploy from branch `main`, root), and a note that data stays in the browser.
- [ ] **Step 5: Smoke check.** Serve the folder and open it. The page has no console errors and the background follows the theme. Flipping `data-theme` and `data-style` in devtools changes the look.
- [ ] **Step 6:** Commit `chore: scaffold static app, styles and settings`.

### Task 2: Data layer (`db.js`, `repo.js`)

**Files:**
- Create: `js/db.js`, `js/repo.js`, `js/util/avatar.js`

**Interfaces:**
- Produces `db.js`:
  - `openDB(name = 'practice-chat'): Promise<IDBDatabase>`. Uses a `MIGRATIONS` array indexed by version. v1 creates `people` (keyPath `id`), `conversations` (keyPath `id`, index `updatedAt`) and `messages` (keyPath `id`, index `byConv` on `['conversationId','createdAt']`). Sets `db.onversionchange = () => { db.close(); dispatchEvent(new Event('practice-chat:stale')) }`.
  - `tx(db, stores: string[], mode, fn: (t: IDBTransaction) => T): Promise<T>`. Resolves on `complete`.
  - `req(r: IDBRequest): Promise<any>`, and `deleteDB(name): Promise<void>`.
- Produces `util/avatar.js`: `initials(name): string` (up to 2 letters), `defaultColor(id): 'c1'…'c7'`, `PALETTE: string[]`.
- Produces `repo.js` `createRepo(db)` returning (all async):
  - People: `ensureMe(): Person`, `listPeople(): Person[]` (including deleted), `createPerson({name, color?, about?}): Person`, `updatePerson(id, patch): Person`, `softDeletePerson(id): void`.
  - Conversations: `listConversations(): Conversation[]` (newest `updatedAt` first), `openDirect(personId): Conversation` (returns the existing one or creates it), `createGroup({name, color, memberIds}): Conversation`, `updateGroup(id, {name?, color?, memberIds?}): Conversation`, `deleteConversation(id): void` (deletes its messages too), `markOpened(id): void`.
  - Messages: `listMessages(convId): Message[]` (oldest first), `sendMessage(convId, senderId, text): {message, conversation}`, `editMessage(id, text): {message, conversation}`, `changeSender(id, senderId): {message, conversation}`, `deleteMessage(id): {conversation}`.
  - Data: `exportAll(): {app:'practice-chat', version:1, exportedAt, people, conversations, messages}`, `importAll(data): void`, `wipe(): void`.
- Errors are `Error` objects with `.code` set to one of: `EMPTY_MESSAGE`, `GROUP_TOO_SMALL`, `NOT_A_MEMBER`, `PERSON_DELETED`, `INVALID_IMPORT`.

- [ ] **Step 1:** Write `db.js` as specified above.
- [ ] **Step 2:** Write `util/avatar.js`. `defaultColor` uses a simple string hash (sum of char codes × 31) mod 7.
- [ ] **Step 3:** Write `repo.js` following these rules:
  - Trim text, and throw `EMPTY_MESSAGE` if the result is empty.
  - The sender must be in `memberIds` and not soft-deleted.
  - `createGroup` and `updateGroup` reject fewer than 2 non-Me members with `GROUP_TOO_SMALL`, and always include `"me"`.
  - Send, edit, change-sender and delete update the message and its conversation in one `tx`. `lastMessage` is recomputed from the newest remaining message, and the conversation's `updatedAt` changes only on send.
  - `importAll` validates first (`app === 'practice-chat'`, three arrays, each record has its keys, and colours outside `PALETTE` reset to the default). It throws `INVALID_IMPORT` before touching any store, then clears all three stores and writes everything in one `tx`.
- [ ] **Step 4: Smoke check.** In the devtools console on the served page, run `const r = createRepo(await openDB('scratch'))`. Create two people and a group, send a message, and check that `listConversations()[0].lastMessage` matches. Then run `deleteDB('scratch')`.
- [ ] **Step 5:** Commit `feat: IndexedDB layer and repository`.

### Task 3: Store, boot and the single-tab guard

**Files:**
- Create: `js/store.js`, `js/main.js`, `js/tabguard.js`

**Interfaces:**
- Produces `store.js`: `createStore(initial)` returns `{ getState(), update(fn: (s) => void), subscribe(fn: (s) => void): () => void }`. `update` mutates a draft (shallow copy) and notifies subscribers once per microtask.
- State shape: `{ people: Map<id, Person>, conversations: Conversation[], activeId: string | null, messages: Message[], senderId: 'me', filter: 'all' | 'direct' | 'groups', query: '', view: 'list' | 'chat', settings }`.
- Produces `main.js`: the `app` context object `{ repo, store, actions }`. `actions` wraps the repo calls and refreshes the store. Names: `openConversation(id)`, `send(text)`, `setSender(id)`, `cycleSender(dir: 1 | -1)`, `editMessage`, `changeSender`, `deleteMessage`, `startDirect(personId)`, `createGroup`, `updateGroup`, `deleteConversation`, `savePerson`, `deletePerson`, `setSettings(patch)`, `exportData()`, `importData(file)`, `wipeAll()`.
- Produces `tabguard.js`: `startTabGuard(onLocked: () => void)`.

- [ ] **Step 1:** Write `store.js`.
- [ ] **Step 2:** Write `tabguard.js`. Post `{type: 'hello'}` on the `practice-chat` channel. An existing tab answers `{type: 'here'}`, and the new tab then calls `onLocked`. The overlay's "Use here" button posts `{type: 'take'}`, and a tab that receives `take` calls its own `onLocked`.
- [ ] **Step 3:** Write `main.js` boot:
  - `applySettings(loadSettings())`, then `openDB()`. On failure, render the "Storage unavailable" full-page message and stop.
  - `repo.ensureMe()`, then `navigator.storage?.persist?.()`.
  - Load the people and conversations into the store. Reopen `settings.lastConversationId` if it exists, but only on wide screens.
  - Mount the views (Tasks 4–7). Start the tab guard. Listen for `practice-chat:stale` and show a "Reload" overlay.
- [ ] **Step 4: Smoke check.** Reload twice. There are no errors, and `ensureMe` didn't create a duplicate. Opening a second tab shows the lock overlay.
- [ ] **Step 5:** Commit `feat: app store, boot sequence and single-tab guard`.

### Task 4: Shell, rail and sidebar

**Files:**
- Create: `js/ui/dom.js`, `js/ui/icons.js`, `js/ui/rail.js`, `js/ui/sidebar.js`, `js/util/time.js`

**Interfaces:**
- Produces `dom.js`: `h(tag, props?, ...children)`. String children become text nodes, `on*` props become listeners, `class` and `dataset` are supported, and `null`/`false` are skipped. Also `mount(el, ...nodes)`, which replaces the children.
- Produces `icons.js`: `icon(name, size = 18): SVGElement` for `search pen dots hdots down send swap trash home ppl gear hash caret back x moon`. Copy the paths from the mockup.
- Produces `time.js`: `shortTime(ts)` (`10:42`, `Yesterday`, `Tue`, `Dec 9`; locale-aware via `Intl`), `clock(ts)` (`10:42`), and `dayLabel(ts)` (`Today`, `Yesterday` or a full date).
- Produces `avatarEl(person | conv, size: 'xs' | 's' | 'm')` in `dom.js`. It uses `initials` and `data-c` for the colour, and is round, or square in workspace style via CSS.

- [ ] **Step 1:** Write `dom.js`, `icons.js` and `time.js`.
- [ ] **Step 2:** Write `rail.js`: Chats, People, Settings and the Me avatar. It renders into `#rail` and also into `#tabbar` (the narrow-screen version). People opens the people dialog and Settings opens the settings dialog (Task 7; until then, stub these with `console.log`).
- [ ] **Step 3:** Write `sidebar.js`. It subscribes to `conversations`, `people`, `activeId`, `filter`, `query` and `settings.chatStyle`.
  - **Chat style:** a "Chats" title, a new-chat button (opens the "New chat or group" chooser), search, All/Direct/Groups chips, and rows showing avatar, name, `shortTime` and a preview (`Name: text` in groups, `You: text` when Me sent it).
  - **Workspace style:** a "Practice" title with a new button, a Search item, a **Groups** section (`#` glyph) and a **Direct messages** section, each with a "+ New group" / "+ Add person" item. A row is bold when `updatedAt > (lastOpenedAt ?? 0)` and it's not the active chat.
  - Search filters (case-insensitive) on the conversation display name and its members' names. A direct chat's display name and colour come from the other member.
- [ ] **Step 4: Smoke check.** Using console-created data from Task 2, both styles render the list, filters and search work, and clicking a row sets `activeId`.
- [ ] **Step 5:** Commit `feat: rail and sidebar for both styles`.

### Task 5: Chat pane, composer and sender switching

**Files:**
- Create: `js/ui/chat.js`, `js/ui/messages.js`, `js/ui/composer.js`

**Interfaces:**
- Consumes: `actions.send`, `actions.setSender`, `actions.cycleSender`, `h`, `icon`, `avatarEl`, `clock` and `dayLabel`.
- Produces `messages.js`: `renderMessages(container, messages, people, style)` for a full render, and `appendMessage(container, msg, prevMsg, people, style)` for a send. It sets `data-id` on each message node, for Task 6.

- [ ] **Step 1:** Write `chat.js`.
  - Empty state when there's no `activeId`: a "Create a person or a group to start" panel with two buttons.
  - Header: in chat style, an avatar (or the group colour tile) with the name and members. In workspace style, `#` with the name and a member-avatar stack showing the count. A back button appears on narrow screens. Clicking the header or the dots button opens the edit dialog (Task 7).
  - When a direct chat's other person has been deleted, it's read-only: the composer is replaced by a "This person was deleted" note.
- [ ] **Step 2:** Write `messages.js`.
  - Day separators come from `dayLabel`. A "run" is the same sender on the same day within 5 minutes, and the first message of a run gets the `first` class.
  - **Chat style:** bubbles, `me` on the right, the sender's name inside the first bubble of a run in groups, the time and an `edited` marker inside the bubble, and tails on `first`.
  - **Workspace style:** rows. The first row of a run shows a square avatar, bold name, a `you` tag for Me and the `clock`. Follow-on rows show a hover time in the gutter. `(edited)` goes after the text.
  - A deleted person's name shows dimmed with "(deleted)".
  - Auto-scroll to the bottom on open and on send, unless the user is scrolled more than 120px up.
- [ ] **Step 3:** Write `composer.js`.
  - An auto-growing `<textarea>` (max about 8 lines). Enter sends and Shift+Enter adds a newline; when `enterToSend` is false, this is inverted to Ctrl/Cmd+Enter. The send button is disabled while the trimmed text is empty.
  - Sender chip: a popover lists the active members, Me first. Alt+↑/↓ in the textarea calls `cycleSender`.
  - When `senderId !== 'me'`, the "Writing as **Name** · switches back to you after sending" strip and a **Back to me** button appear, styled per the style (with `data-c` set for colour). The placeholder becomes `Message <chat name>`.
  - After a successful `send`, clear the text and set `senderId` to `'me'`. `openConversation` also resets `senderId` and calls `markOpened`.
- [ ] **Step 4: Smoke check.** Create a group in the console. Send as Me, then as another person via the chip, and check it reverts to Me. Alt+↑/↓ cycles the sender. Both styles render runs and days correctly, and reloading shows the same chat.
- [ ] **Step 5:** Commit `feat: chat pane, message rendering and composer with sender switching`.

### Task 6: Message actions

**Files:**
- Create: `js/ui/message-actions.js`
- Modify: `js/ui/messages.js` (hover and focus hooks only)

**Interfaces:**
- Consumes: `actions.editMessage(id, text)`, `actions.changeSender(id, senderId)`, `actions.deleteMessage(id)`.

- [ ] **Step 1:** Write `message-actions.js`. It uses one delegated `pointerover`/`focusin` listener on the message container to attach the trigger to the hovered message: a ⌄ button and menu in chat style, a three-button toolbar in workspace style. The trigger is also reachable by keyboard (each message node has `tabindex="0"`, and Enter opens the actions).
  - **Edit:** swaps the text for an inline textarea. Enter saves and Esc cancels. An empty result asks whether to delete instead.
  - **Change sender:** a popover of active members, with the current sender ticked.
  - **Delete:** a confirm `<dialog>` that says it can't be undone.
- [ ] **Step 2:** After each action, re-render the affected message run (simplest: a full `renderMessages` that keeps the scroll position) and refresh the sidebar row.
- [ ] **Step 3: Smoke check.** Edit, change sender and delete the latest message. The sidebar preview updates each time, and the "edited" marker shows only for text edits.
- [ ] **Step 4:** Commit `feat: edit, change sender and delete messages`.

### Task 7: Dialogs and settings

**Files:**
- Create: `js/ui/dialogs.js` (a shared `openDialog({title, body, actions}) → Promise<result>` built on `<dialog>`), `js/ui/dlg-new.js`, `js/ui/dlg-people.js`, `js/ui/dlg-group.js`, `js/ui/dlg-settings.js`
- Modify: `js/ui/rail.js`, `js/ui/sidebar.js` and `js/ui/chat.js` (replace the stubs)

**Interfaces:**
- Consumes: the Task 3 `actions`, `PALETTE`, `exportAll`/`importAll` through `actions.exportData`/`importData`, and `actions.setSettings`.

- [ ] **Step 1:** Write `dialogs.js`, styled like the mockup's New group dialog: 22px radius, large inputs, full-width Cancel and primary buttons, Esc to close and focus trapped by `<dialog>`.
- [ ] **Step 2:** Write `dlg-new.js`. A "New chat" picker lists the active people (search, plus "+ New person" inline) and calls `startDirect`. A "New group" form has a name, colour swatches, and member checkboxes with chips. Create is disabled until there's a name and 2 or more members.
- [ ] **Step 3:** Write `dlg-people.js`: a list of people with add, edit (name, colour swatches, an optional "about" note) and delete (confirm that explains the soft delete). Me can be edited but not deleted.
- [ ] **Step 4:** Write `dlg-group.js`: an edit dialog opened from the chat header. For groups: rename, colour and members (removal is blocked below 2, with an inline message). For both chat types: "Delete chat" with a confirm.
- [ ] **Step 5:** Write `dlg-settings.js`:
  - Theme: System, Light or Dark.
  - Chat style: Chat or Workspace, each with a small static preview (two or three mini bubbles or rows in CSS). It applies instantly.
  - The Enter-to-send toggle, and your name and colour (edits the Me person).
  - Export: downloads `practice-chat-YYYY-MM-DD.json`, using a local date, not `toISOString`.
  - Import: a file input, then a confirm, then `importAll`. An `INVALID_IMPORT` error shows "That file isn't a Practice Chat backup", and nothing changes.
  - Delete all data: the user types `DELETE` to confirm. Then `wipe()`, the settings key is removed, and the page reloads.
- [ ] **Step 6: Smoke check.** Go through the first-run flow from an empty database: create 3 people, a direct chat and a group, then switch style and theme. Export, wipe and import, and everything is back.
- [ ] **Step 7:** Commit `feat: dialogs for chats, people, groups and settings`.

### Task 8: Tests, manual checklist and publish prep

**Files:**
- Create: `tests.html`, `tests/run.js`
- Modify: `README.md` (add the manual checklist)

**Interfaces:**
- Consumes: `openDB`, `deleteDB`, `createRepo`, `createStore`.

- [ ] **Step 1:** Write `tests/run.js`, using a minimal `test(name, fn)` / `assert(cond, msg)` / `assertRejects(promise, code)` helper that prints pass/fail to the page. Each test starts with `await deleteDB('practice-chat-test')` and a fresh `openDB('practice-chat-test')`. Tests:
  - `ensureMe is idempotent`: two calls give exactly one person with `id === 'me'`.
  - `openDirect returns existing chat`: calling it twice for the same person gives the same id and `listConversations().length === 1`.
  - `createGroup requires 2 others`: `assertRejects(createGroup({name:'x', memberIds:[a.id]}), 'GROUP_TOO_SMALL')`.
  - `updateGroup blocks shrinking below 2`.
  - `send updates lastMessage and order`: after sending to chat B then chat A, `listConversations()[0].id === A.id` and `lastMessage.text` matches.
  - `empty or whitespace message rejected`: `assertRejects(sendMessage(c.id, 'me', '   '), 'EMPTY_MESSAGE')` (Review Focus 2).
  - `sender must be a member`: rejects with `NOT_A_MEMBER`.
  - `edit sets editedAt; changeSender does not`.
  - `deleting latest message recomputes lastMessage`, and deleting the only message clears it.
  - `soft-deleted person can't send`: rejects with `PERSON_DELETED`, and their old messages are still listed.
  - `export → wipe → import round-trip`: deep-equals the counts and ids.
  - `invalid import leaves data untouched`: `importAll({foo:1})` rejects with `INVALID_IMPORT`, and the counts are unchanged (Review Focus 4).
  - `store notifies once per batch`: two `update` calls in one tick give one subscriber call.
- [ ] **Step 2:** Serve the folder and open `/tests.html`. All tests pass. Fix anything that fails.
- [ ] **Step 3:** Add a manual checklist to `README.md` and run it in Chrome and Firefox (plus Safari if available):
  - The theme persists across reloads, and there's no flash.
  - The style switch is instant and persists.
  - Sender switching works: by chip and Alt+↑/↓, and it resets after send and when changing chat.
  - Enter vs Shift+Enter, and the inverted setting.
  - At 360px, the list/chat panes, back button and tab bar all work.
  - A 300-character unbroken word wraps (Review Focus 1).
  - A person named `<img src=x onerror=alert(1)>` and a message `<b>hi</b>` show as literal text everywhere (Review Focus 3).
  - A second tab shows the lock, and "Use here" works.
  - With IndexedDB disabled (Firefox private window with `dom.indexedDB.enabled=false`, or by stubbing `indexedDB.open` to throw), the "Storage unavailable" page shows (Review Focus 5).
  - Data survives a browser restart.
- [ ] **Step 4:** Commit `test: repository tests and manual checklist`.
- [ ] **Step 5:** Publishing, which needs the user's go-ahead: create the GitHub repo, push, and set Pages → Source to **GitHub Actions** (the workflow publishes only `index.html`, `css/`, `js/`). Open the Pages URL and check that the app loads with no 404s for CSS/JS (relative paths).
