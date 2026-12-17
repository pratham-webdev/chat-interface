# Practice Chat

A private, local-only chat app for practising conversations. You create pretend people and group chats, then write the conversation yourself. Mostly you type as yourself; switch to "writing as" someone else when you want to type their reply.

- **Two looks:** *Chat style* (a personal messenger) and *Workspace style* (a team tool). Switch in Settings.
- **Light, dark or system theme.**
- **Nothing leaves your browser.** Chats are stored in your browser's IndexedDB and settings in localStorage. There's no server, no account, no analytics and no third-party requests.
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

It publishes **only the app**: `index.html`, `css/` and `js/`. The design docs, mockups, tests and `serve.mjs` stay in the repo but aren't on the site. All paths are relative, so it works under `https://<you>.github.io/<repo>/`.

Every visitor gets their own empty app; nobody can see anyone else's chats.

## Keyboard

| Keys | Action |
| --- | --- |
| Enter | Send (Shift+Enter for a new line; you can flip this in Settings) |
| Alt+↑ / Alt+↓ | Switch who you're writing as |
| Esc | Close a menu or dialog, cancel an edit |
| Enter on a focused message | Open its actions |

## Project layout

```
index.html            app shell
css/                  theme tokens, base components, layout, and one file per chat style
js/main.js            boot + actions
js/db.js, js/repo.js  IndexedDB wrapper and domain operations
js/store.js           tiny state container
js/ui/                views and dialogs
tests.html            in-browser tests for the data layer
docs/                 design spec, plan and mockups
```
