// Workspace-style side rail (desktop) and the bottom tab bar (narrow screens, both styles).
import { h, mount, avatarEl } from './dom.js';
import { icon } from './icons.js';
import { ME } from '../repo.js';
import { openPeople, openPersonForm } from './dlg-people.js';
import { openSettings } from './dlg-settings.js';

export function initRail(app) {
  const { store, actions } = app;
  const rail = document.getElementById('rail');
  const tabbar = document.getElementById('tabbar');

  const nav = [
    { id: 'chats', label: 'Chats', icon: 'chat', run: () => actions.back() },
    { id: 'people', label: 'People', icon: 'ppl', run: () => openPeople(app) },
    { id: 'settings', label: 'Settings', icon: 'gear', run: () => openSettings(app) },
  ];
  const button = (n) => h('button', {
    class: 'rail-btn', type: 'button', 'aria-current': n.id === 'chats' ? 'page' : null, onclick: n.run,
  }, h('span', { class: 'rail-ic' }, icon(n.icon, 21)), h('span', { class: 'rail-lbl' }, n.label));

  mount(tabbar, nav.map(button));

  let prevMe;
  const render = (s) => {
    const me = s.people.get(ME);
    if (me === prevMe) return;
    prevMe = me;
    mount(rail,
      h('div', { class: 'rail-logo', 'aria-hidden': 'true' }, icon('chat', 20)),
      nav.slice(0, 2).map(button),
      h('div', { class: 'rail-grow' }),
      button(nav[2]),
      me ? h('button', { class: 'rail-me', type: 'button', title: `You (${me.name})`, 'aria-label': 'Edit your profile', onclick: () => openPersonForm(app, me) }, avatarEl(me, 's')) : null,
    );
  };
  render(store.getState());
  store.subscribe(render);
}
