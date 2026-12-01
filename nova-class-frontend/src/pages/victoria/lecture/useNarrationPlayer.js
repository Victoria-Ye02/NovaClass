import { useCallback, useEffect, useRef, useState } from "react";
import API from "../../../services/api";
import { splitSentences } from "./lectureText";

export const BAR_COUNT = 36;
const IDLE_VIZ = { bars: Array(BAR_COUNT).fill(0.08), level: 0 };
const FRAME_MS = 45;
// Speech starts as soon as the first sentence is synthesized. The next sentences
// are requested while the current one plays; short sentences are merged so the
// voice does not stop and start on every full stop.
const MIN_CHUNK_CHARS = 90;
const PREFETCH_AHEAD = 1;

// Groups the narration into speakable pieces: the first sentence on its own (so
// speech starts at once), then short sentences merged up to MIN_CHUNK_CHARS.
export function chunkForSpeech(text) {
  const out = [];
  for (const sentence of splitSentences(text)) {
    const piece = sentence.trim();
    if (!piece) continue;
    const last = out.length ? out[out.length - 1] : null;
    if (last !== null && out.length > 1 && last.length < MIN_CHUNK_CHARS) out[out.length - 1] = `${last} ${piece}`;
    else out.push(piece);
  }
  return out;
}

// Estimated length of the whole narration, from the speed of what has been heard so far.
function estimateTotal(job, audio) {
  const seenChars = job.doneChars + (job.current ? job.weights[job.current.index] : 0);
  const seconds = job.doneSeconds + (job.current && Number.isFinite(audio?.duration) ? audio.duration : 0);
  if (!seenChars || !seconds) return 0;
  return (seconds / seenChars) * job.totalChars;
}

// Plays a lecture narration (text -> /classroom/tts -> audio) for the lesson
// panel, one speakable piece at a time. Deliberately separate from the
// voice-chat plumbing: narration never needs the microphone, and the student can
// pause, resume and replay it. Seeking works inside the piece being read.
//
// status: idle | loading | playing | paused | ended | blocked | error
//   blocked = the browser refused autoplay (no user gesture yet) — the UI shows
//   a Play button instead of staying silent.
export default function useNarrationPlayer(materialId) {
  const [status, setStatus] = useState("idle");
  const [clock, setClock] = useState({ current: 0, duration: 0 });
  const [viz, setViz] = useState(IDLE_VIZ);

  const audioRef = useRef(null);      // the element that is playing now
  const jobRef = useRef(null);        // the narration being read (see play)
  const ctxRef = useRef(null);
  const analyserRef = useRef(null);
  const rafRef = useRef(0);
  const lastFrameRef = useRef(0);
  const seqRef = useRef(0);
  const textRef = useRef("");
  const materialRef = useRef(materialId);
  // keep the latest material id for callbacks that outlive this render
  // eslint-disable-next-line react-hooks/refs
  materialRef.current = materialId;

  const stopLoop = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
  }, []);

  const startLoop = useCallback(() => {
    stopLoop();
    const tick = (now) => {
      rafRef.current = requestAnimationFrame(tick);
      if (now - lastFrameRef.current < FRAME_MS) return;
      lastFrameRef.current = now;
      const job = jobRef.current;
      const audio = audioRef.current;
      if (job && audio) {
        const playing = job.current ? (audio.currentTime || 0) : 0;
        setClock({ current: job.doneSeconds + playing, duration: estimateTotal(job, audio) });
      }
      const analyser = analyserRef.current;
      let bars;
      if (analyser) {
        const data = new Uint8Array(analyser.frequencyBinCount);
        analyser.getByteFrequencyData(data);
        // Speech energy sits well below 6 kHz, so only the low bins are drawn.
        bars = Array.from({ length: BAR_COUNT }, (_, i) => Math.min(1, (data[i + 1] || 0) / 190));
      } else {
        // No Web Audio (old browser): a gentle synthetic wave keeps the player alive.
        bars = Array.from({ length: BAR_COUNT }, (_, i) => 0.22 + 0.2 * Math.sin(now / 130 + i * 0.55));
      }
      setViz({ bars, level: bars.reduce((sum, b) => sum + b, 0) / BAR_COUNT });
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [stopLoop]);

  const teardown = useCallback(() => {
    stopLoop();
    const audio = audioRef.current;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
    }
    audioRef.current = null;
    analyserRef.current = null;
    const job = jobRef.current;
    if (job) {
      job.dead = true;
      job.urls.forEach(url => URL.revokeObjectURL(url));
      job.urls = [];
    }
    jobRef.current = null;
    setViz(IDLE_VIZ);
  }, [stopLoop]);

  const connectAnalyser = useCallback((audio) => {
    const AudioContextClass = typeof window !== "undefined" && (window.AudioContext || window.webkitAudioContext);
    if (!AudioContextClass) return;
    try {
      if (!ctxRef.current) ctxRef.current = new AudioContextClass();
      const ctx = ctxRef.current;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      ctx.createMediaElementSource(audio).connect(analyser);
      analyser.connect(ctx.destination);
      analyserRef.current = analyser;
    } catch {
      analyserRef.current = null; // audio still plays; only the live bars fall back
    }
  }, []);

  // Requests one piece of speech; the request is kept so it is never made twice.
  const fetchChunk = useCallback((job, i) => {
    if (!job.promises[i]) {
      const body = { text: job.chunks[i], style: "lecture", ...(job.materialId ? { materialId: job.materialId } : {}) };
      const p = API.post("/classroom/tts", body, { responseType: "blob" }).then(({ data }) => {
        const url = URL.createObjectURL(data);
        job.urls.push(url);
        return url;
      });
      p.catch(() => {}); // errors are reported where the piece is played
      job.promises[i] = p;
    }
    return job.promises[i];
  }, []);

  // Keeps the next piece(s) on their way while the current one plays.
  const prefetch = useCallback((job, from) => {
    for (let k = from; k <= from + PREFETCH_AHEAD && k < job.chunks.length; k += 1) fetchChunk(job, k);
  }, [fetchChunk]);

  const isStale = useCallback(job => job.dead || job.seq !== seqRef.current, []);

  const finish = useCallback((job) => {
    job.ended = true;
    stopLoop();
    audioRef.current = null;
    setViz(IDLE_VIZ);
    setStatus("ended");
    setClock({ current: job.doneSeconds, duration: job.doneSeconds });
  }, [stopLoop]);

  // Starts the audio of job.current (a piece that has been fetched and is ready).
  const startCurrent = useCallback((job) => {
    const current = job.current;
    current.started = true;
    audioRef.current = current.audio;
    current.audio.play().then(() => {
      if (isStale(job) || job.paused) return;
      setStatus("playing");
      startLoop();
    }).catch(err => {
      if (isStale(job) || err?.name === "AbortError") return; // AbortError: paused again right away
      setStatus(err?.name === "NotAllowedError" ? "blocked" : "error");
    });
  }, [isStale, startLoop]);

  // Plays piece i (fetching it first if needed), then moves on by itself.
  const playChunk = useCallback(async (job, i) => {
    if (isStale(job)) return;
    if (i >= job.chunks.length) { finish(job); return; }
    prefetch(job, i + 1);
    let url;
    try {
      url = await fetchChunk(job, i);
    } catch {
      if (!isStale(job)) setStatus("error");
      return;
    }
    if (isStale(job)) return;

    const audio = new Audio(url);
    job.current = { audio, index: i, started: false };
    audio.onended = () => {
      if (isStale(job) || job.current?.audio !== audio) return;
      job.doneSeconds += audio.duration || 0;
      job.doneChars += job.weights[i];
      job.current = null;
      // the chunk player calls itself for the next chunk once this one ends
      // eslint-disable-next-line react-hooks/immutability
      playChunk(job, i + 1);
    };
    audio.onerror = () => {
      if (isStale(job) || job.current?.audio !== audio) return;
      stopLoop();
      setStatus("error");
    };
    connectAnalyser(audio);
    if (!job.paused) startCurrent(job); // when paused, resume() starts it
  }, [isStale, prefetch, fetchChunk, finish, connectAnalyser, startCurrent, stopLoop]);

  const play = useCallback(async (text) => {
    const clean = String(text || "").trim();
    if (!clean) return;
    teardown();
    const seq = ++seqRef.current;
    textRef.current = clean;
    const chunks = chunkForSpeech(clean);
    const job = {
      seq,
      chunks,
      weights: chunks.map(c => c.length),
      totalChars: chunks.reduce((sum, c) => sum + c.length, 0),
      materialId: materialRef.current,
      promises: [],
      urls: [],
      doneSeconds: 0,
      doneChars: 0,
      paused: false,
      current: null,
      dead: false,
      ended: false,
    };
    jobRef.current = job;
    setStatus("loading");
    setClock({ current: 0, duration: 0 });
    await ctxRef.current?.resume?.();
    await playChunk(job, 0);
  }, [teardown, playChunk]);

  const pause = useCallback(() => {
    const job = jobRef.current;
    if (!job || job.ended) return;
    job.paused = true;
    audioRef.current?.pause();
    stopLoop();
    setStatus("paused");
  }, [stopLoop]);

  const resume = useCallback(async () => {
    const job = jobRef.current;
    if (!job || job.ended) return;
    job.paused = false;
    const current = job.current;
    if (!current) { setStatus("loading"); return; } // the next piece is still being made; it starts itself
    if (!current.started) { startCurrent(job); return; }
    try {
      await ctxRef.current?.resume?.();
      await current.audio.play();
      setStatus("playing");
      startLoop();
    } catch (err) {
      if (err?.name !== "AbortError") setStatus("blocked");
    }
  }, [startCurrent, startLoop]);

  const stop = useCallback(() => {
    seqRef.current += 1;
    teardown();
    setStatus("idle");
    setClock({ current: 0, duration: 0 });
  }, [teardown]);

  // One button for the whole player: pause while playing, resume while paused,
  // otherwise (re)start narrating `currentText`.
  const toggle = useCallback((currentText) => {
    if (status === "playing") return pause();
    if (status === "paused") return resume();
    if (status === "loading") return undefined;
    return play(currentText || textRef.current);
  }, [status, pause, resume, play]);

  // Seeks inside the piece being read: earlier or later than that piece clamps to its edge.
  const seek = useCallback((fraction) => {
    const job = jobRef.current;
    const audio = audioRef.current;
    if (!job || !job.current || !audio || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
    const total = estimateTotal(job, audio);
    if (!total) return;
    const target = Math.min(Math.max(fraction, 0), 1) * total;
    const local = Math.min(Math.max(target - job.doneSeconds, 0), audio.duration);
    audio.currentTime = local;
    setClock({ current: job.doneSeconds + local, duration: total });
  }, []);

  useEffect(() => () => {
    seqRef.current += 1;
    teardown();
    ctxRef.current?.close?.().catch?.(() => {});
  }, [teardown]);

  const progress = clock.duration > 0 ? Math.min(clock.current / clock.duration, 1) : (status === "ended" ? 1 : 0);
  return { status, clock, progress, viz, play, pause, resume, stop, toggle, seek };
}
