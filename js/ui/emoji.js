// Emoji picker: browse by category, search by name, or type ":" in the message box.
// No dependencies; the emoji render with the device's own emoji font.
import { pushLayer } from './back.js';
import { h, mount } from './dom.js';

const RECENT_KEY = 'practice-chat:emoji-recent';
const RECENT_MAX = 24;

// "emoji name keywords…" — the first word is the name, used for :name search.
const DATA = [
  ['Smileys', '😀', `😀 grinning smile happy|😃 smiley happy|😄 smile happy joy|😁 grin beaming|😆 laughing satisfied haha|😅 sweat_smile phew|🤣 rofl rolling laughing|😂 joy tears laughing lol|🙂 slight_smile|🙃 upside_down silly|😉 wink|😊 blush smile happy|😇 innocent halo angel|🥰 smiling_hearts love adore|😍 heart_eyes love crush|🤩 star_struck wow|😘 kiss blow|😗 kissing|😋 yum delicious tasty|😛 tongue|😜 wink_tongue crazy|🤪 zany crazy wild|😝 squint_tongue|🤑 money rich|🤗 hug hugs|🤭 giggle oops hand_over_mouth|🤫 shush quiet secret|🤔 thinking hmm think|🤐 zipper_mouth|🤨 raised_eyebrow skeptical|😐 neutral meh|😑 expressionless|😶 no_mouth speechless|😏 smirk|😒 unamused|🙄 eye_roll whatever|😬 grimace awkward yikes|🤥 lying|😌 relieved calm|😔 pensive sad|😪 sleepy|🤤 drool|😴 sleeping zzz tired|😷 mask sick|🤒 thermometer sick ill|🤕 hurt bandage|🤢 nauseated sick|🤮 vomit|🥵 hot sweating|🥶 cold freezing|🥴 woozy tipsy|😵 dizzy|🤯 mind_blown exploding|🤠 cowboy|🥳 party celebrate birthday|😎 cool sunglasses|🤓 nerd geek|🧐 monocle curious|😕 confused|😟 worried|🙁 frown sad|😮 open_mouth wow surprised|😯 hushed|😲 astonished shocked|😳 flushed embarrassed|🥺 pleading puppy_eyes please|😦 frowning|😧 anguished|😨 fearful scared|😰 anxious nervous|😥 disappointed_relieved|😢 cry tear sad|😭 sob crying|😱 scream horror|😖 confounded|😣 persevere|😞 disappointed|😓 downcast_sweat|😩 weary|😫 tired exhausted|🥱 yawn bored|😤 huff triumph|😡 rage angry|😠 angry mad|🤬 cursing swearing|😈 devil imp|💀 skull dead|💩 poop|🤡 clown|👻 ghost boo|👽 alien|🤖 robot`],
  ['People', '👋', `👋 wave hello hi bye|🤚 raised_back_hand|✋ hand stop high_five|🖖 vulcan|👌 ok okay perfect|🤌 pinched_fingers|🤏 pinching small|✌️ peace victory|🤞 crossed_fingers luck hope|🤟 love_you|🤘 rock_on metal|🤙 call_me shaka|👈 point_left|👉 point_right|👆 point_up|👇 point_down|☝️ index_up one|👍 thumbsup yes like +1 agree|👎 thumbsdown no dislike -1|✊ fist|👊 punch fist_bump|🤛 left_fist|🤜 right_fist|👏 clap applause bravo|🙌 raised_hands hooray yay|👐 open_hands|🤲 palms_up|🤝 handshake deal agree|🙏 pray please thanks thank_you|✍️ writing|💪 muscle strong flex|🧠 brain smart|👀 eyes look see|👁️ eye|👄 lips mouth|🫶 heart_hands love|🙋 raising_hand me|🤷 shrug dunno|🤦 facepalm ugh|🙇 bow sorry|💁 tipping_hand|🙅 no_gesture|🙆 ok_gesture|🧑 person|👶 baby|👧 girl|👦 boy|👩 woman|👨 man|🧓 older_person|👪 family`],
  ['Hearts', '❤️', `❤️ heart love red_heart|🧡 orange_heart|💛 yellow_heart|💚 green_heart|💙 blue_heart|💜 purple_heart|🖤 black_heart|🤍 white_heart|🤎 brown_heart|💔 broken_heart heartbreak|❣️ heart_exclamation|💕 two_hearts love|💞 revolving_hearts|💓 heartbeat|💗 growing_heart|💖 sparkling_heart|💘 cupid|💝 heart_gift|💯 100 hundred perfect|💢 anger|💥 boom collision|💫 dizzy_star|💦 sweat_drops|💨 dash fast|💬 speech chat bubble|💭 thought bubble|💤 zzz sleep|✨ sparkles magic|🔥 fire lit hot|⭐ star|🌟 glowing_star|🎉 tada party celebrate congrats|🎊 confetti`],
  ['Nature', '🐶', `🐶 dog puppy|🐱 cat kitty|🐭 mouse|🐹 hamster|🐰 rabbit bunny|🦊 fox|🐻 bear|🐼 panda|🐨 koala|🐯 tiger|🦁 lion|🐮 cow|🐷 pig|🐸 frog|🐵 monkey|🙈 see_no_evil monkey|🙉 hear_no_evil|🙊 speak_no_evil|🐔 chicken|🐧 penguin|🐦 bird|🦄 unicorn|🐝 bee|🦋 butterfly|🐢 turtle slow|🐍 snake|🐙 octopus|🐳 whale|🐬 dolphin|🌸 cherry_blossom flower|🌹 rose flower|🌻 sunflower|🌷 tulip|🌱 seedling plant|🌲 evergreen tree|🌴 palm_tree|🍀 four_leaf_clover luck|🍁 maple_leaf autumn|☀️ sun sunny|🌤️ partly_sunny|☁️ cloud|🌧️ rain|⛈️ storm thunder|❄️ snowflake snow cold|🌈 rainbow|🌙 moon night|⚡ zap lightning|🌊 ocean wave sea`],
  ['Food', '🍕', `🍎 apple|🍌 banana|🍓 strawberry|🍉 watermelon|🍇 grapes|🍑 peach|🥑 avocado|🍕 pizza|🍔 burger hamburger|🍟 fries|🌮 taco|🌯 burrito|🍣 sushi|🍜 ramen noodles|🍝 spaghetti pasta|🥗 salad|🍿 popcorn|🍩 doughnut donut|🍪 cookie|🎂 birthday_cake|🍰 cake|🧁 cupcake|🍫 chocolate|🍦 ice_cream|☕ coffee|🍵 tea|🧋 bubble_tea boba|🍺 beer|🍻 beers cheers|🥂 champagne cheers toast|🍷 wine|🍸 cocktail|🥤 soda drink`],
  ['Activities', '⚽', `⚽ soccer football|🏀 basketball|🏈 american_football|🎾 tennis|🏆 trophy win winner|🥇 gold_medal first|🎮 video_game controller gaming|🎲 dice game|🎯 target bullseye|🎵 music note|🎶 notes music|🎤 microphone sing karaoke|🎧 headphones|🎬 movie film clapper|🎨 art palette|📚 books study read|✈️ airplane travel flight|🚗 car drive|🚀 rocket launch ship|🏠 house home|🏖️ beach vacation holiday|⛰️ mountain|🗺️ map|🎁 gift present|🎈 balloon|💡 idea bulb|📱 phone mobile|💻 laptop computer|⌨️ keyboard|📷 camera photo|📅 calendar date|⏰ alarm clock time|⌛ hourglass wait|💰 money_bag|💸 money_wings spend|📈 chart_up growth|📉 chart_down|📌 pin|📎 paperclip|✏️ pencil|📝 memo note|🔑 key|🔒 lock|🛒 cart shopping|🧹 broom clean`],
  ['Symbols', '✅', `✅ check done yes|✔️ check_mark|❌ x cross no wrong|❗ exclamation|❓ question|⁉️ interrobang|‼️ double_exclamation|⚠️ warning|🚫 prohibited no|⛔ no_entry|🆗 ok_button|🆕 new|🆒 cool_button|🔴 red_circle|🟢 green_circle|🟡 yellow_circle|🔵 blue_circle|⬆️ up arrow|⬇️ down arrow|➡️ right arrow|⬅️ left arrow|🔁 repeat|➕ plus|➖ minus|♻️ recycle`],
];

const CATEGORIES = DATA.map(([name, tab, list]) => ({
  name, tab,
  items: list.split('|').map((line) => {
    const [char, ...words] = line.split(' ');
    return { char, name: words[0], words: words.map((w) => w.toLowerCase()) };
  }),
}));
const ALL = CATEGORIES.flatMap((c) => c.items);
const BY_CHAR = new Map(ALL.map((e) => [e.char, e]));
// Shown for a bare ":" before you type a name.
const POPULAR = '👍 ❤️ 😂 🙏 😊 😍 😭 🔥 🎉 😅 🤔 👀 🙌 😎 💯 ✅ 👋 🥳 😢 😉'.split(' ');

function loadRecent() {
  try { const v = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); return Array.isArray(v) ? v.filter((c) => BY_CHAR.has(c)) : []; }
  catch { return []; }
}
/** Note that an emoji was used, for the Recent row and the quick row. */
export function pushRecent(char) {
  const next = [char, ...loadRecent().filter((c) => c !== char)].slice(0, RECENT_MAX);
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* storage full or blocked: recents are optional */ }
}

/** The emoji to offer in one tap: the latest used, topped up with popular ones. */
export const quickEmoji = (n = 5) => [...new Set([...loadRecent(), ...POPULAR])].slice(0, n);

/** Emoji whose name or keywords match q, best matches first. */
export function searchEmoji(q, limit = 48) {
  q = q.toLowerCase().replace(/^:/, '');
  if (!q) {
    const seen = new Set();
    return [...loadRecent(), ...POPULAR].filter((c) => !seen.has(c) && seen.add(c)).map((c) => BY_CHAR.get(c)).filter(Boolean).slice(0, limit);
  }
  const scored = [];
  for (const e of ALL) {
    let score = 0;
    if (e.name === q) score = 4;
    else if (e.name.startsWith(q)) score = 3;
    else if (e.words.some((w) => w.startsWith(q) || w.split('_').some((p) => p.startsWith(q)))) score = 2;
    else if (q.length > 1 && e.words.some((w) => w.includes(q))) score = 1;
    if (score) scored.push([score, e]);
  }
  return scored.sort((a, b) => b[0] - a[0]).slice(0, limit).map(([, e]) => e);
}

let uid = 0;

/**
 * createEmojiPicker({ onPick(char), onClose(), keepOpen(target)? }) → (keepOpen: presses outside that don't close it)
 * { el, isOpen, mode, openBrowse(), openColon(query), close(), move(dx, dy), pickActive(), hasResults }
 * Browse mode has its own search box and stays open after a pick.
 * Colon mode is driven from the message box: it filters by what follows ":".
 */
export function createEmojiPicker({ onPick, onClose, keepOpen = (t) => !!t.closest('.emo-btn') }) {
  const id = `ep${++uid}`;
  let mode = null; // null | 'browse' | 'colon'
  let results = [];
  let active = 0;

  const q = h('input', { class: 'ip ep-q', type: 'search', placeholder: 'Search emoji', 'aria-label': 'Search emoji', autocomplete: 'off', enterkeyhint: 'done' });
  const hint = h('div', { class: 'ep-hint', 'aria-live': 'polite' });
  const tabs = h('div', { class: 'ep-tabs', role: 'tablist', 'aria-label': 'Emoji categories' });
  const body = h('div', { class: 'ep-body' });
  const el = h('div', { class: 'emoji-panel', hidden: true, role: 'dialog', 'aria-label': 'Emoji' },
    h('div', { class: 'ep-top' }, q), hint, tabs, body);

  // Keep focus where it is (the message box) when tapping inside the panel, except in the search box.
  el.addEventListener('pointerdown', (e) => { if (e.target !== q) e.preventDefault(); });
  el.addEventListener('mousedown', (e) => { if (e.target !== q) e.preventDefault(); });

  const emojiBtn = (e, i) => h('button', {
    class: 'ep-e', type: 'button', title: `:${e.name}:`, 'aria-label': e.name.replace(/_/g, ' '),
    ...(i == null ? {} : { id: `${id}-${i}`, role: 'option', 'aria-selected': String(i === active) }),
    onclick: () => pick(e.char),
  }, e.char);

  function pick(char) {
    pushRecent(char);
    onPick(char);
    if (mode === 'browse' && !q.value) renderBrowse(); // refresh the Recent row
  }

  function renderResults(query) {
    results = searchEmoji(query);
    active = Math.min(active, Math.max(0, results.length - 1));
    tabs.hidden = true;
    mount(body, results.length
      ? h('div', { class: 'ep-grid', role: 'listbox', 'aria-label': 'Matching emoji' }, results.map((e, i) => {
        const b = emojiBtn(e, i);
        if (i === active) b.classList.add('on');
        return b;
      }))
      : h('p', { class: 'ep-empty' }, 'No emoji found'));
    body.querySelector('.ep-e.on')?.scrollIntoView({ block: 'nearest' });
  }

  function renderBrowse() {
    results = [];
    tabs.hidden = false;
    const recent = loadRecent().map((c) => BY_CHAR.get(c)).filter(Boolean);
    const sections = [
      recent.length ? { name: 'Recent', tab: '🕘', items: recent } : null,
      ...CATEGORIES,
    ].filter(Boolean);
    mount(tabs, sections.map((s) => h('button', {
      class: 'ep-tab', type: 'button', role: 'tab', title: s.name, 'aria-label': s.name, dataset: { sec: s.name },
      onclick: () => { body.querySelector(`[data-sec="${s.name}"]`)?.scrollIntoView({ block: 'start' }); },
    }, s.tab)));
    mount(body, sections.map((s) => h('section', { class: 'ep-sec', dataset: { sec: s.name } },
      h('h4', { class: 'ep-sec-h' }, s.name),
      h('div', { class: 'ep-grid' }, s.items.map((e) => emojiBtn(e))))));
    markTab();
  }

  function markTab() {
    const top = body.getBoundingClientRect().top;
    let current = null;
    for (const s of body.querySelectorAll('.ep-sec')) if (s.getBoundingClientRect().top - top <= 8) current = s.dataset.sec;
    current ??= body.querySelector('.ep-sec')?.dataset.sec;
    for (const t of tabs.children) t.setAttribute('aria-selected', String(t.dataset.sec === current));
  }
  body.addEventListener('scroll', () => { if (!tabs.hidden) markTab(); }, { passive: true });

  q.addEventListener('input', () => { active = 0; q.value.trim() ? renderResults(q.value.trim()) : renderBrowse(); });
  q.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); api.close(); return; }
    if (!results.length) return;
    const handled = keyNav(e);
    if (handled) e.preventDefault();
  });

  function cols() {
    const grid = body.querySelector('.ep-grid');
    const first = grid?.firstElementChild;
    return first ? Math.max(1, Math.round(grid.clientWidth / first.getBoundingClientRect().width)) : 1;
  }
  function keyNav(e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return false;
    if (e.key === 'ArrowRight') api.move(1);
    else if (e.key === 'ArrowLeft') api.move(-1);
    else if (e.key === 'ArrowDown') api.move(cols());
    else if (e.key === 'ArrowUp') api.move(-cols());
    else if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') api.pickActive();
    else return false;
    return true;
  }

  let releaseBack = () => {};
  let outside = null;
  function listenOutside(on) {
    if (on && !outside) {
      outside = (e) => { if (!el.contains(e.target) && !(e.target instanceof Element && keepOpen(e.target))) api.close(); };
      document.addEventListener('pointerdown', outside, true);
    } else if (!on && outside) {
      document.removeEventListener('pointerdown', outside, true);
      outside = null;
    }
  }

  const api = {
    el,
    get isOpen() { return mode !== null; },
    get mode() { return mode; },
    get hasResults() { return results.length > 0; },
    get activeId() { return results.length ? `${id}-${active}` : ''; },
    keyNav,
    openBrowse({ focusSearch = true } = {}) {
      releaseBack();
      releaseBack = pushLayer(() => api.close());
      mode = 'browse';
      el.hidden = false;
      el.classList.remove('colon');
      q.value = '';
      active = 0;
      hint.hidden = true;
      el.querySelector('.ep-top').hidden = false;
      renderBrowse();
      body.scrollTop = 0;
      listenOutside(true);
      if (focusSearch) q.focus({ preventScroll: true });
    },
    openColon(query) {
      if (mode !== 'colon') active = 0;
      mode = 'colon';
      el.hidden = false;
      el.classList.add('colon');
      el.querySelector('.ep-top').hidden = true;
      hint.hidden = false;
      mount(hint, query ? ['Emoji matching ', h('b', null, `:${query}`)] : 'Type a name to search emoji', h('span', { class: 'ep-keys' }, ' · ↑↓ choose · Enter insert · Esc close'));
      renderResults(query);
      listenOutside(true);
    },
    move(delta) {
      if (!results.length) return;
      active = Math.min(results.length - 1, Math.max(0, active + delta));
      for (const b of body.querySelectorAll('.ep-e')) {
        const on = b.id === `${id}-${active}`;
        b.classList.toggle('on', on);
        b.setAttribute('aria-selected', String(on));
        if (on) b.scrollIntoView({ block: 'nearest' });
      }
    },
    pickActive() { if (results[active]) pick(results[active].char); },
    close() {
      if (!mode) return;
      mode = null;
      releaseBack();
      results = [];
      el.hidden = true;
      listenOutside(false);
      onClose?.();
    },
  };
  return api;
}
