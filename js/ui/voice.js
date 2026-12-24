// Voice messages: the recording bar in the message box, and the player in messages.
import { h } from './dom.js';
import { icon } from './icons.js';
import { pushLayer } from './back.js';
import { loadMedia } from './media.js';
import { toast, toastError } from './toast.js';
import { canRecord, startRecording, MAX_MS } from '../util/record.js';
import { duration } from '../util/time.js';

/* ---------------- Recording ---------------- */

const LIVE_BARS = 160; // enough for the widest box; the rest is cut off on the left
const BAR_STEP = 5; // px from one bar to the next
const still = matchMedia('(prefers-reduced-motion: reduce)');
let active = null; // only one recording at a time

/**
 * box: the message box; it gets the class "recording" meanwhile. onSend(voice) sends it. done() runs afterwards, e.g. to focus.
 * Returns { button, el }: the microphone button (null where recording isn't possible) and the bar.
 */
export function createRecorder(getBox, { onSend, done }) {
  if (!canRecord()) return { button: null, el: null };
  const time = h('span', { class: 'rec-t', role: 'timer' });
  const bars = h('span', { class: 'rec-w' });
  const trash = h('button', { class: 'emo-btn', type: 'button', 'aria-label': 'Discard recording', title: 'Discard (Esc)', onclick: () => cancel() }, icon('trash', 20));
  const hold = h('button', { class: 'emo-btn', type: 'button', onclick: () => { const { rec } = mine; if (rec.paused) rec.resume(); else rec.pause(); tick(); } });
  const send = h('button', { class: 'send', type: 'button', 'aria-label': 'Send voice message', title: 'Send voice message', onclick: () => finish() }, icon('send', 18));
  const el = h('div', { class: 'rec', role: 'group', 'aria-label': 'Recording', hidden: true, onkeydown: (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel(); }
  } }, trash, h('span', { class: 'rec-dot', 'aria-hidden': 'true' }), time, h('span', { class: 'rec-b', 'aria-hidden': 'true' }, bars), hold, send);
  const button = h('button', { class: 'mic', type: 'button', 'aria-label': 'Record a voice message', title: 'Record a voice message', onclick: start }, icon('mic', 21));
  let mine = null; // { rec, tick, release }

  const inView = () => getBox().getClientRects().length > 0 && getComputedStyle(getBox()).visibility !== 'hidden';

  async function start() {
    if (button.disabled) return;
    button.disabled = true;
    pauseVoice();
    let rec;
    try { rec = await startRecording(); } catch (e) { toastError(e); return; } finally { button.disabled = false; }
    if (!inView()) { rec.stop(); return; } // left the chat while the browser was asking
    active?.();
    active = cancel;
    mine = { rec, tick: setInterval(tick, 100), release: pushLayer(() => cancel()) };
    bars.replaceChildren(...Array.from({ length: LIVE_BARS }, () => h('i')));
    el.hidden = false;
    getBox().classList.add('recording');
    el.classList.add('live');
    send.disabled = false;
    tick();
    send.focus({ preventScroll: true });
  }

  const left = () => { mine.rec.stop(); close(); toast('Recording stopped because you left the chat.'); };
  function tick() {
    if (!inView()) { left(); return; }
    const { rec } = mine;
    if (rec.live && rec.ms >= MAX_MS) { rec.stop(); toast('That’s the longest a voice message can be. Send it or discard it.'); }
    time.textContent = duration(rec.ms);
    const running = rec.live && !rec.paused;
    el.classList.toggle('live', running);
    paintHold(rec);
    if (!running) return;
    bars.firstChild.remove();
    bars.append(h('i', { style: { height: `${Math.round(12 + 88 * rec.level())}%` } }));
    // The new bar slides in rather than jumping.
    if (!still.matches) bars.animate({ transform: [`translateX(${BAR_STEP}px)`, 'none'] }, 100);
  }

  function paintHold(rec) {
    const state = !rec.live ? 'stopped' : rec.paused ? 'paused' : 'on';
    if (hold.dataset.state === state) return;
    hold.dataset.state = state;
    hold.hidden = state === 'stopped';
    const label = state === 'paused' ? 'Continue recording' : 'Pause recording';
    hold.setAttribute('aria-label', label);
    hold.title = label;
    hold.replaceChildren(icon(state === 'paused' ? 'mic' : 'pause', 20));
  }

  function close() {
    clearInterval(mine.tick);
    mine.release();
    mine = null;
    if (active === cancel) active = null;
    el.hidden = true;
    getBox().classList.remove('recording');
  }
  function cancel() {
    if (!mine || send.disabled) return; // nothing to discard, or already being sent
    mine.rec.stop();
    const focused = el.contains(document.activeElement);
    close();
    if (focused) done();
  }
  async function finish() {
    if (!mine || send.disabled) return;
    send.disabled = true;
    const job = mine;
    try {
      job.voice ??= await job.rec.finish();
      if (mine !== job) return; // left the chat meanwhile
      clearInterval(job.tick);
      await onSend(job.voice);
      if (mine === job) { close(); done(); }
    } catch (e) {
      toastError(e);
      if (mine !== job) return;
      if (e.code === 'TOO_SHORT') { close(); done(); return; }
      clearInterval(job.tick);
      send.disabled = false; // e.g. storage is full: keep the recording so you can try again
      job.tick = setInterval(tick, 100);
    }
  }
  return { button, el };
}

/* ---------------- Playing ---------------- */

const RATES = [1, 1.5, 2];
let rate = 1;
let now = null; // { id, ms (length), url, audio }

const shown = (id) => document.querySelectorAll(`.vo[data-id="${CSS.escape(id)}"]`);

/** The player in a message. */
export function voiceEl(m, who) {
  const { duration: ms, peaks } = m.media;
  const el = h('div', { class: 'vo', role: 'group', 'aria-label': `Voice message from ${who}, ${duration(ms)}`, dataset: { id: m.id, ms, media: `vo-${m.id}` } },
    h('button', { class: 'vo-p', type: 'button', tabindex: '-1', dataset: { act: 'play' } }),
    h('span', { class: 'vo-w' },
      peaks.map((p) => h('i', { style: { height: `${Math.max(8, p)}%` } })),
      h('input', { type: 'range', min: '0', max: String(ms), step: '100', value: '0', tabindex: '-1', 'aria-label': 'Position', oninput: (e) => seek(m, Number(e.target.value)) })),
    h('span', { class: 'vo-t' }),
    h('button', { class: 'vo-r', type: 'button', tabindex: '-1', dataset: { act: 'rate' } }));
  paint(el);
  return el;
}

function paint(el) {
  const mine = now?.id === el.dataset.id;
  const ms = Number(el.dataset.ms);
  const at = mine ? Math.min(ms, now.at) : 0;
  const playing = mine && !now.audio.paused;
  const button = el.querySelector('.vo-p');
  if (button.dataset.on !== String(playing)) {
    button.dataset.on = String(playing);
    button.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    button.replaceChildren(icon(playing ? 'pause' : 'play', 22));
  }
  const bars = el.querySelectorAll('.vo-w i');
  bars.forEach((b, i) => b.classList.toggle('on', at > 0 && (i + .5) / bars.length <= at / ms));
  const range = el.querySelector('input');
  range.value = String(at);
  range.setAttribute('aria-valuetext', `${duration(at)} of ${duration(ms)}`);
  el.querySelector('.vo-t').textContent = duration(at || ms);
  const speed = el.querySelector('.vo-r');
  speed.hidden = !mine;
  speed.textContent = `${rate}×`;
  speed.setAttribute('aria-label', `Speed ${rate}×. Change`);
}
const repaint = (id) => { for (const el of shown(id)) paint(el); };

function unload() {
  if (!now) return;
  const { id, url, audio } = now;
  now = null;
  audio.pause();
  audio.removeAttribute('src');
  URL.revokeObjectURL(url);
  repaint(id);
}
export function pauseVoice() { now?.audio.pause(); }

let loading = 0;
/** Make m the one that plays, ready at `at` ms. Null if something else was chosen meanwhile. */
async function load(m, at) {
  if (now?.id === m.id) return now;
  const turn = ++loading;
  const file = await loadMedia(m.id);
  if (turn !== loading) return null;
  if (!file) throw Object.assign(new Error('Missing'), { code: 'NO_MEDIA' });
  unload();
  const url = URL.createObjectURL(new Blob([file.data], { type: file.type }));
  const audio = new Audio(url);
  const mine = { id: m.id, url, audio, at, start: at };
  now = mine;
  audio.preservesPitch = true;
  audio.defaultPlaybackRate = rate;
  audio.playbackRate = rate;
  const on = (type, fn) => audio.addEventListener(type, () => { if (now === mine) fn(); });
  on('loadedmetadata', () => { if (mine.start) audio.currentTime = mine.start / 1000; });
  on('timeupdate', () => {
    if (!shown(m.id).length) { unload(); return; } // deleted, or its chat was closed
    mine.at = audio.currentTime * 1000;
    repaint(m.id);
  });
  for (const type of ['play', 'pause']) on(type, () => repaint(m.id));
  on('ended', () => { mine.at = 0; mine.start = 0; audio.currentTime = 0; repaint(m.id); });
  return mine;
}

export async function toggleVoice(m) {
  try {
    const v = await load(m, 0);
    if (!v) return;
    if (!v.audio.paused) { v.audio.pause(); return; }
    try { await v.audio.play(); } catch (e) {
      if (e.name === 'AbortError') return; // paused or replaced before it began
      unload();
      throw Object.assign(e, { code: 'CANT_PLAY' });
    }
  } catch (e) { toastError(e); }
}

async function seek(m, ms) {
  try {
    const v = await load(m, ms);
    if (!v) return;
    v.at = ms;
    v.start = ms;
    if (v.audio.readyState) v.audio.currentTime = ms / 1000;
    repaint(m.id);
  } catch (e) { toastError(e); }
}

export function nextRate() {
  rate = RATES[(RATES.indexOf(rate) + 1) % RATES.length];
  if (now) { now.audio.playbackRate = rate; repaint(now.id); }
}

/** After an import, or before everything is deleted. */
export const stopVoice = unload;
