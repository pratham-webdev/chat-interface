# Look and Feel Implementation Plan

**Goal:** Make Practice Chat calmer, more personal and easier to move around in, in both styles.

**Status:** Accepted 2026-12-24, with every choice at the end as picked. Built in the order below; the spec records what shipped. Based on `main` at `6ac8171`.

**Spec:** `docs/superpowers/specs/2026-12-17-practice-chat-design.md`. Each pull request adds its own dated entry under *Changes since v1*, and updates the README and its manual checklist.

## What's included

| # | Feature | Pull request |
| --- | --- | --- |
| 1 | Archived chats | 1 |
| 2 | Swipe a chat in the list to archive or pin it | 1 |
| 3 | Warmer first screen with a sample conversation | 1 |
| 4 | Tidier pop-up notices | 1 |
| 5 | Chat backgrounds, for all chats or just one | 2 |
| 6 | Colours that follow the background | 2 |
| 7 | True black and pure white themes | 2 |
| 8 | Floating date label | 3 |
| 9 | Jump to a date | 3 |
| 10 | Return to where you were | 3 |
| 11 | Search inside one chat | 3 |
| 12 | Profile pages for people and groups | 4 |
| 13 | Calmer Workspace message box | 5 |
| 14 | Livelier recording | 5 |
| 15 | Works offline | 6 |

**Not included** (suggested but not chosen): profile pictures, photo albums, clearer "writing as", screen motion, formatting bar, drag to close, sounds, scheduled dark mode, resizable chat list, link cards.

## Rules for every pull request

- Plain HTML, CSS and JavaScript. No build, dependencies or third-party requests. Relative URLs only.
- User text only as text nodes. Dialogs, menus and pages opened on top register with `pushLayer`, so Back closes them.
- Font sizes in rem; `min-height` rather than fixed heights around text. Everything fits at 320px with the largest text size.
- Both styles, light and dark. Text contrast at least 4.5:1. Motion stops under `prefers-reduced-motion`.
- Every swipe or gesture also has a menu entry and works from the keyboard.
- New saved fields are optional. `validateImport` in `js/repo.js` copies only fields it knows, so **each new field must be added there**, or a backup silently loses it. Old backups keep importing. No database upgrade is needed for anything below.
- Before merging: bring in the latest `main`, run `tests.html`, and check the feature in Chromium at desktop and phone size. Look at the screenshots.

---

## Pull request 1: Chat list

### Archived chats

- **Data:** optional `archivedAt` on a conversation. `setArchived(id, on)` in `js/repo.js`, matching `setPinned`. Archiving also removes the pin.
- **List:** archived chats leave the main list. An "Archived (3)" row sits at the top in Chat style, and as a closed section at the bottom in Workspace style. It is hidden when there are none.
- **Chat style:** the row opens an archived view in the same pane, with its own Back.
- Sending a message in an archived chat brings it back to the main list. Editing, reacting or opening it doesn't.
- Search and Ctrl/⌘+K still find archived chats, labelled "Archived".
- Archiving the open chat closes it. The notice offers Undo, which also restores the pin.

### Swipe

- Extend `js/ui/press.js`, which handles right swipes on messages, to take a left and a right action. Messages keep their current behaviour.
- In the list: **left archives** (or unarchives), **right pins** (or unpins). The colour and icon behind the row show what will happen, and it counts only past a clear threshold.
- Touch only. Keep the 24px edge guard so the system Back gesture still works, and set `touch-action: pan-y` on rows so scrolling is unaffected.
- The same actions are in the chat's menu, which currently has Pin and Chat details.

### First screen

- "Try a sample conversation" next to New chat and New group, in `emptyState()` in `js/ui/chat.js` and `empty()` in `js/ui/sidebar.js`.
- It creates one person and about eight messages showing a reply, a reaction and bold text, in one transaction. Nothing is added unless the button is pressed, and it can be deleted like any chat.
- Small inline SVG illustrations for no chats, no search results and an empty archive, coloured from the theme.

### Notices

- `js/ui/toast.js`: show one at a time. A new one shows at once. An error or Undo offer it covers comes back afterwards with its full time; a plain notice doesn't. (Queueing was tried on paper and dropped: an error could then appear seconds late.)
- The Undo offer must keep its full 6 seconds and its "2 messages deleted" merging (`js/ui/undo.js`).

**Tests:** archive and unarchive; pin removed and restored by Undo; sending unarchives; backup keeps `archivedAt`; bad values dropped; the sample is created completely or not at all.

---

## Pull request 2: Backgrounds, colours and themes

### Backgrounds

- **Presets:** a list in a new `js/util/backgrounds.js`: *Default*, *Plain* and six soft colours (sage, sky, sand, rose, lilac, slate). Each has light and dark values for the wall, the pattern, my bubble and the accent. A separate switch turns the line pattern on or off.
- **Everywhere:** the setting `wallpaper` changes from true/false to `{ preset, pattern }`. `sanitize()` in `js/settings.js` converts old values: `true` becomes Default with the pattern, `false` becomes Default without it.
- **One chat:** optional `background: { preset, pattern }` on a conversation, chosen from its details (its profile page after pull request 4). "Same as other chats" removes it.
- The inline script in `index.html` reads `wallpaper` before first paint, so it must accept both the old and new form.
- Picker: a grid of small live previews with two bubbles each. Choosing one applies at once.

### Colours that follow

- Applied as `data-bg="sage"` on `#chat` and `#thread`, which override `--wall`, `--mine`, `--doodle` and `--accent`. The chat list, menus and dialogs keep the app's own colours.
- **Chat style:** background, my bubbles, Send button and ticks change.
- **Workspace style:** the page stays plain, as a work tool should. Only the accent changes (Send, my reactions, links to threads).
- People's name colours must stay readable on every preset, so check all seven against each.

### True black and pure white

- New setting `pure`, a switch under Theme named "True black and white". It works with System, Light and Dark.
- Dark becomes `#000` behind chats and lists, with thin lines instead of grey panels separating areas. Light becomes `#fff` with no grey tint.
- Add `data-pure` before first paint and update the status bar colours in `applySettings`.
- With a coloured background chosen, the background wins inside that chat; the rest of the app stays pure.

**Tests:** old and new `wallpaper` settings; backup keeps a chat's background; unknown presets fall back to Default; an automated contrast check over every preset in light, dark and pure.

---

## Pull request 3: Moving around a chat

### Floating date

- A single label over the top of the message list, showing the day of the topmost visible message. It appears while scrolling and fades about a second after.
- It is an overlay, not `position: sticky` on the existing day dividers: those are all siblings in one list and would pile up on each other.
- Hidden when it would cover the matching day divider. Update at most once per frame.

### Jump to a date

- Tap the floating date, or any day divider, to open a month calendar. Also under the chat's menu, so it's easy to find.
- Days with messages can be chosen; others are greyed out. Arrow keys move by day, Page Up and Down by month. The week starts where the user's language expects, where the browser can say (Monday otherwise).
- Choosing a day scrolls to its first message and flashes it.

### Return to where you were

- On leaving a chat that is scrolled up, remember the topmost message's id and its offset, not a pixel position, so it survives new text sizes and window widths.
- Kept per chat in localStorage as `practice-chat:places`, like drafts, and removed when a chat or everything is deleted, or a backup is imported.
- Left at the bottom, or the message has gone: open at the newest, as now. Opening from a search result always wins. The existing round arrow gets you to the newest.

### Search inside a chat

- A search button in the chat header, and Ctrl/⌘+Shift+F. Ctrl/⌘+F stays the browser's own.
- A bar under the header: text box, "3 of 12", up and down arrows, close. It starts at the newest match and moves back through older ones. Enter and Shift+Enter also step.
- Reuse `matcher` from `js/util/find.js`, and extend `highlightText` in `js/ui/messages.js` to mark every match, with the current one stronger.
- In Workspace style a match inside a thread opens that thread. Esc or Back closes the bar and clears the marks.

**Tests:** grouping messages by day across time zones and clock changes; matches in order including formatted text and captions; a remembered place whose message was deleted.

---

## Pull request 4: Profile pages

- Replaces `openChatDetails` in `js/ui/dlg-group.js`. On computers it is a panel on the right, sharing the space the thread pane uses (one or the other). Below 1100px it covers the chat, and Back closes it.
- **Person:** large initials picture in their colour, name, notes about them, when the chat started and how many messages.
- **Group:** the same, with members. Tapping a member shows their page, with a Message button.
- **Shared:** photos in a grid (opening the existing full-screen viewer), voice messages and links. Built from the chat's messages, showing the newest first and loading pictures only when near the screen.
- **Actions:** search in this chat, pin, archive, background, edit, delete.
- Editing stays in the existing forms (`openPersonForm` and the group editor), so their rules for minimum members stay in one place.
- People opens the same page, instead of only the edit form.
- Pictures for people weren't chosen, so the large header uses initials. Leave room for a picture there.

**Tests:** collecting links, photos and voice messages, including from threads; deleted people and read-only chats.

---

## Pull request 5: Message box

- **Workspace:** the row of keyboard hints shows only while the box is focused and has text. Its space stays reserved so nothing jumps. The same hints appear in the tooltip of the Send button.
- **Recording:** a taller wave in the accent colour that scrolls smoothly, a clearer timer and a gentle pulse on the red dot. Add pause and resume, where the browser supports it.
- Pause needs the length measured without the paused time (`js/util/record.js`), and the 15 minute limit counts only what was recorded.
- With reduced motion, the wave steps instead of sliding.

**Tests:** recorded length with pauses. The rest is checked by eye and with a simulated microphone.

---

## Pull request 6: Works offline

Last, because it changes how updates reach people. A mistake here could leave someone on an old version.

- `sw.js` at the top of the repo, registered from `js/main.js` except on localhost.
- **Opening the app:** ask the network first, for up to 3 seconds. If it answers, use the newest version and save a copy. If not, use the saved copy for the whole visit.
- Network first means no version number to maintain, no build step and no "update available" message. The cost is a wait of up to 3 seconds on a very poor connection.
- Save every file the app has loaded on the first visit, so offline works from the second.
- **Shared address:** other projects on `pratham-webdev.github.io` share its storage, so cache names start with `practice-chat` and only our own are ever deleted. The worker covers only this app's folder.
- Chats never go in this cache. They stay in IndexedDB, as now.
- Add `sw.js` to the list in `.github/workflows/pages.yml`. That workflow is currently turned off and the site publishes straight from `main`, so the file is live either way.
- **Way out:** document a replacement `sw.js` that removes itself, in case it ever has to be withdrawn.

**Tests:** load, go offline, reload; publish a change and check that the next online visit shows it; a visit that loses its connection halfway; another project's cache is left alone.

---

## Order and dependencies

1. **Chat list** stands alone.
2. **Backgrounds** stands alone. Its per-chat picker moves to the profile page in 4.
3. **Moving around a chat** stands alone.
4. **Profile pages** links to archive (1), backgrounds (2) and search (3), so it follows them.
5. **Message box** stands alone and can move earlier.
6. **Offline** last.

## Choices made here, easy to change now

| Choice | Picked | Other option |
| --- | --- | --- |
| Swipe directions | Left archives, right pins | The reverse |
| Writing in an archived chat | Brings it back | Stays archived |
| Backgrounds in Workspace style | Accent colour only | Tint the page too |
| True black and white | One switch beside the theme | Two extra themes |
| Remembered place | Kept after closing the app | Only until you close it |

## Main risks

- **Unreadable colours:** six presets, two styles and four light and dark looks are many combinations. The automated contrast check covers text; screenshots cover the rest.
- **Gestures clashing:** swiping rows, scrolling and the system Back gesture compete. This needs a real phone, which hasn't been used in testing so far.
- **A stuck offline version:** see the way out above.
