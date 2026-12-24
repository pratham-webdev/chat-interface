// Records a voice message with the microphone.
export const MAX_MS = 15 * 60 * 1000;
const MIN_MS = 600;
const BARS = 40;
const TYPES = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'];

const fail = (code) => Object.assign(new Error(code), { code });

export const canRecord = () => typeof MediaRecorder === 'function' && !!navigator.mediaDevices?.getUserMedia;

/** Time spent running, without the pauses. now: a clock in ms. */
export function stopwatch(now = () => performance.now()) {
  let total = 0;
  let from = now(); // null while paused or stopped
  return {
    get ms() { return total + (from === null ? 0 : now() - from); },
    get running() { return from !== null; },
    pause() { if (from !== null) { total += now() - from; from = null; } },
    resume() { from ??= now(); },
  };
}

/** Ask for the microphone and start. Throws MIC_BLOCKED, NO_MIC or MIC_FAILED. */
export async function startRecording() {
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (e) {
    throw fail(e.name === 'NotAllowedError' ? 'MIC_BLOCKED' : e.name === 'NotFoundError' ? 'NO_MIC' : 'MIC_FAILED');
  }
  const release = () => stream.getTracks().forEach((t) => t.stop());
  let rec;
  const chunks = [];
  let stopped;
  try {
    rec = new MediaRecorder(stream, { mimeType: TYPES.find((t) => MediaRecorder.isTypeSupported(t)), audioBitsPerSecond: 32000 });
    rec.addEventListener('dataavailable', (e) => { if (e.data.size) chunks.push(e.data); });
    stopped = new Promise((resolve) => { rec.addEventListener('stop', resolve); });
    rec.start(1000);
  } catch {
    release();
    throw fail('MIC_FAILED');
  }
  const watch = stopwatch();
  let live = true;
  const meter = levelMeter(stream);
  const stop = () => {
    live = false;
    watch.pause();
    if (rec.state !== 'inactive') rec.stop();
    release();
    meter.close();
  };
  // It also stops by itself, e.g. when the microphone is unplugged. What was recorded can still be sent.
  rec.addEventListener('stop', stop);

  return {
    get ms() { return watch.ms; },
    /** Not stopped yet; it may be paused. */
    get live() { return live; },
    get paused() { return live && !watch.running; },
    pause() { if (live && rec.state === 'recording') { rec.pause(); watch.pause(); } },
    resume() { if (live && rec.state === 'paused') { rec.resume(); watch.resume(); } },
    level: meter.level,
    stop,
    /** → { kind, duration, peaks, type, data }. Throws TOO_SHORT. */
    async finish() {
      stop();
      await stopped;
      const blob = new Blob(chunks);
      const length = watch.ms;
      if (length < MIN_MS || !blob.size) throw fail('TOO_SHORT');
      const data = await blob.arrayBuffer();
      const { duration, peaks } = await measure(data.slice(0), length);
      return { kind: 'voice', duration, peaks, type: rec.mimeType.split(';')[0], data };
    },
  };
}

/** How loud it is right now, 0 to 1. Only for show, so it's fine if it doesn't work. */
function levelMeter(stream) {
  try {
    const ctx = new AudioContext();
    ctx.resume().catch(() => {});
    const an = ctx.createAnalyser();
    an.fftSize = 4096;
    ctx.createMediaStreamSource(stream).connect(an);
    const buf = new Uint8Array(an.fftSize);
    return {
      level() {
        an.getByteTimeDomainData(buf);
        return Math.min(1, buf.reduce((m, v) => Math.max(m, Math.abs(v - 128)), 0) / 90);
      },
      close() { if (ctx.state !== 'closed') ctx.close(); },
    };
  } catch { return { level: () => 0, close() {} }; }
}

/** The recording's exact length, and its shape for the little graph. */
async function measure(data, fallback) {
  try {
    const audio = await new OfflineAudioContext(1, 1, 8000).decodeAudioData(data);
    return { duration: Math.max(1, Math.round(audio.duration * 1000)), peaks: shape(audio.getChannelData(0)) };
  } catch {
    return { duration: Math.round(fallback), peaks: Array(BARS).fill(30) };
  }
}

/** Loudest point of each stretch, 0 to 100, relative to the loudest of all. */
export function shape(samples, bars = BARS) {
  const size = samples.length / bars;
  const tops = Array.from({ length: bars }, (_, i) => {
    let top = 0;
    for (let j = Math.floor(i * size); j < Math.floor((i + 1) * size); j++) top = Math.max(top, Math.abs(samples[j]));
    return top;
  });
  const max = Math.max(...tops, .02); // near silence stays flat
  return tops.map((t) => Math.round(t / max * 100));
}
