# Practice Chat

A private, local-only chat app for practising conversations. You create pretend people and group chats, then write the conversation yourself. Mostly you type as yourself; switch to "writing as" someone else when you want to type their reply.

- **Two looks:** *Chat style* (a personal messenger) and *Workspace style* (a team tool). Switch in Settings.
- **Light, dark or system theme.**
- **Nothing leaves your browser.** Chats, photos and voice messages are stored in your browser's IndexedDB and settings in localStorage. There's no server, no account, no analytics and no third-party requests.
- **Works offline** after the first visit. With a connection you always get the newest version.
- **Back up with Export / Import** in Settings, because clearing your browser data deletes your chats.

## Run it locally

It's plain HTML, CSS and JavaScript, with no install and no build. Browsers won't load JavaScript modules from `file://`, so serve the folder:

```sh
node serve.mjs          # http://localhost:5173 (zero-dependency server included)
# or: npx serve .
# or: python -m http.server
```

## Host it on GitHub Pages

Push this repo to GitHub, then go to **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**. The included workflow (`.github/workflows/pages.yml`) deploys on every push to `main`.

It publishes **only the app**: `index.html`, `manifest.webmanifest`, `css/`, `icons/` and `js/`. The design docs, mockups, tests and `serve.mjs` stay in the repo but aren't on the site. All paths are relative, so it works under `https://<you>.github.io/<repo>/`.

Every visitor gets their own empty app; nobody can see anyone else's chats.

## Keyboard

| Keys | Action |
| --- | --- |
| Enter | Send (Shift+Enter for a new line; you can flip this in Settings) |
| Ctrl/⌘+K | Jump to a chat, or start one |
| ↑ in an empty message box | Edit your last message |
| Alt+↑ / Alt+↓ | Switch who you're writing as |
| Right-click a message | Open its menu (Shift+right-click for the browser's own) |
| `:` then a name (e.g. `:smile`) | Search emoji; ↑/↓ to choose, Enter or Tab to insert, Esc to close |
| Esc | Close a menu or dialog, cancel an edit |
| Tab into the messages, then ↑ / ↓ / Home / End | Move between messages |
| Enter on a focused message | Open its actions (R replies, T opens a thread in Workspace style, E edits, Delete deletes, Ctrl/⌘+Z undoes a delete while Undo is showing) |

## Search

The search box finds chats by name or member, and messages by what they say. Pick a message to jump to it in its chat.

## Formatting

| Type | To get |
| --- | --- |
| `*bold*` | **bold** |
| `_italic_` | *italic* |
| `~strikethrough~` | ~~strikethrough~~ |
| `` `code` `` | `code` |
| Lines starting `- ` or `1. ` | A list |
| `https://…`, `www.…` or an email address | A link |

## Handy to know

- **Writing as someone else:** in a direct chat, tap the picture in the message box to swap. In a group, tap a face above the box. You go back to yourself after each message; press **Stay** to keep writing as that person.
- **Drafts:** half-written messages are saved for each chat, on this device, and marked in the chat list.
- **Replies:** choose Reply in a message's menu, or swipe the message right on a phone. Tap a quote to go to the original.
- **Threads (Workspace style):** choose Reply in thread, or press T on a message. Replies stay out of the main chat, under a "3 replies" link. In Chat style they show in the chat as replies that quote the first message.
- **Reactions:** the row of emoji at the top of a message's menu. You react as whoever you're writing as; tap a reaction to add or take back yours. Chat style keeps one reaction per person, Workspace style allows several.
- **Emoji and photos (Chat style on a phone):** a quick row above the keyboard has your five latest emoji, all emoji, photos and the camera. Prefer less on screen? Choose *Shortcuts* in Settings: photos and camera sit in the empty box until you type, then everything is behind a plus. On a computer both buttons are in the box.
- **Photos:** use the photo button, paste, or drop them on the chat. Tap a photo to see it full screen or save it. They're made smaller to save space, and details such as where they were taken are removed. They stay on your device and are part of your backups, which makes those files bigger.
- **Voice messages:** press the microphone, talk, then Send. You can pause and continue. Discard with the bin or Esc. Leaving the chat discards the recording. Switch who you're writing as first (or while recording) to speak as someone else. Recordings stay on your device and are part of your backups.
- **Pins and archive:** press and hold (or right-click) a chat to pin it to the top or archive it. On a phone, swipe it right to pin or left to archive. Writing in an archived chat brings it back.
- **On a phone:** press and hold a message for its menu. Back closes whatever is open, then the chat.

- **Whose turn:** a dot in the chat list marks chats where the other person wrote last. The ticks on your messages are only for looks; they turn coloured once someone has written back.
- **Delete a chat:** press and hold (or right-click) it in the list, or use the menu at the top of the chat. It asks first, because it can't be undone.
- **Search in a chat:** the search button on top, or Ctrl/⌘+Shift+F. Enter steps to older matches, Shift+Enter to newer.
- **Jump to a date:** tap any date in a chat, or use the chat's menu.
- **Your place is kept:** a chat you left scrolled up opens there again. The round arrow goes to the newest message.
- **Profile pages:** tap the name at the top of a chat, or someone in People, for their details, shared photos, links and voice messages, and everything you can do with the chat.
- **Backgrounds:** choose a colour and pattern for every chat in Settings, or for one chat in its details. Bubbles and buttons follow it; in Workspace style only the buttons do.
- **True black and white:** a switch under Theme in Settings, for light and dark mode.
- **Text size:** in Settings. Text also follows the font size set in your browser.
- **Install it:** in Chrome or Edge, use Install app in Settings, or "Add to Home screen" in the browser menu.

## Tests and manual checklist

Automated: run the local server and open `http://localhost:5173/tests.html` (uses a separate `practice-chat-test` database).

Manual, before a release:

- [ ] Theme persists across reloads with no flash of the wrong theme.
- [ ] Style switch (Chat / Workspace) is instant and persists.
- [ ] Writing as someone else: one tap (picture in direct chats, faces in groups) and Alt+↑/↓; resets to you after sending and when switching chat; Stay keeps it after sending.
- [ ] A half-written message survives switching chats and reloading, and shows as a draft in the list.
- [ ] On Android: Back closes a menu, dialog, emoji picker or edit first, then the chat, and only then leaves the app.
- [ ] Enter vs Shift+Enter, and the inverted setting (also in the inline editor).
- [ ] Text size: all four sizes at 320px wide, in both styles. Nothing is cut off, and the size survives a reload.
- [ ] The browser's own font size setting changes the app's text too.
- [ ] At 375px: list and chat panes, Back button, tab bar; round New button; pressing and holding a message opens its menu.
- [ ] On a phone: the keyboard stays up after tapping Send, and the newest message stays visible when the keyboard opens.
- [ ] Chat style on a phone, both choices under Emoji and photo buttons in Settings: one tap adds a recent emoji and the keyboard stays up; the emoji picker takes the keyboard's place and gives it back; Back closes the picker.
- [ ] A long message grows the box to about nine lines, less when the keyboard is up, then scrolls.
- [ ] Emoji: the button opens the picker (search, categories, recents); `:name` in the message box suggests emoji.
- [ ] Installed on Android: own icon and window, and your chats are there.
- [ ] Scrolled up in a long chat, the round arrow button returns to the newest message.
- [ ] One to three emoji on their own show large.
- [ ] Ctrl/⌘+K opens the chat switcher; ↑ in an empty box edits your last message.
- [ ] Search: a word from an old message lists it under Messages; choosing it scrolls to it and highlights the word. On a phone, Back returns to the results.
- [ ] A link opens in a new tab, and pressing and holding it opens the message menu instead of the link.
- [ ] Deleting a message happens at once; Undo puts it back in the same place. Deleting several in a row offers one Undo for all of them.
- [ ] Reply from the menu and by swiping right; the quote shows above, jumps to the original, and says so if the original was deleted. Scrolling up and down never triggers a swipe.
- [ ] Threads: beside the chat on a wide window, on top of it when narrow; Esc, × and Back close it. Deleting the first message keeps the thread. Switching to Chat style shows every reply.
- [ ] React from the menu and with More emoji, as yourself and as someone else, in both styles.
- [ ] Pin a chat with a long press and a right-click; it stays on top when another chat gets a message.
- [ ] Photos: choose several, take one with a phone's camera, paste one and drop one. The text becomes the first one's caption. Full screen: arrows, swipe, Save, Esc and Back.
- [ ] Voice messages: allow and block the microphone; send, discard, leave the chat while recording; play, drag, change speed. On a phone, the microphone light goes off afterwards.
- [ ] A backup made in Chrome imports in Safari, and its voice messages play (or say they can't).
- [ ] Export with photos and voice messages, delete all data, import: they are back. A backup made before photos existed still imports.
- [ ] Archive the open chat from its menu and by swiping; Undo puts it back, pin included. Open it from Archived and send something: it returns to the list. Back goes from the chat to Archived, then to the list.
- [ ] On a real phone: scrolling the list never swipes a chat, and the system Back gesture still works.
- [ ] First screen: the sample conversation opens, and can be deleted.
- [ ] Backgrounds: change the one for every chat, then give one chat its own, in both styles. Reload: no flash of another colour.
- [ ] True black and white, in light and dark mode and both styles.
- [ ] Scroll up a long chat: the date floats on top and fades. Leave and come back, also after a reload: same place.
- [ ] Jump to a date with the mouse, by touch and with only the keyboard.
- [ ] Search in a chat, in both styles, with a match inside a thread at phone size.
- [ ] Profile pages: a person, a group, a member and back, a deleted person, someone without a chat. At desktop and phone size, closing with Back and Esc.
- [ ] Voice message: pause, wait, continue, send. The length leaves out the pause, and it plays without a gap.
- [ ] Offline, on the live site: open it twice, turn on airplane mode, reload: it opens with your chats. After a change is published, the next online visit shows it.
- [ ] Delete a chat from the list, from its own menu and from its profile page; Cancel keeps it. People stay.
- [ ] A 300-character unbroken word wraps.
- [ ] A person named `<img src=x onerror=alert(1)>` and a message `<b>hi</b>` show as literal text.
- [ ] A second tab shows "Open in another tab", and "Use here" moves the app to it.
- [ ] With IndexedDB unavailable (e.g. Firefox with `dom.indexedDB.enabled=false`), the "Storage unavailable" page shows.
- [ ] Data survives a browser restart.

## Project layout

```
index.html            app shell
manifest.webmanifest  name and icons for installing it as an app
icons/                the app icon
css/                  theme tokens, base components, layout, and one file per chat style
js/main.js            boot + actions
js/db.js, js/repo.js  IndexedDB wrapper and domain operations
js/store.js           tiny state container
js/drafts.js          unsent text per chat (localStorage)
js/ui/                views and dialogs
tests.html            in-browser tests for the data layer
docs/                 design spec, plan and mockups
```
