import { useState, useRef, useEffect } from "react";
import { Conversation } from "@elevenlabs/client";
import Sidebar from "../../components/Sidebar";
import Icon from "../../components/Icon";
import API, { handleExpiredSession } from "../../services/api";
import { useLang } from "../../LanguageContext";
import CodeHomeworkCoach from "./CodeHomeworkCoach";
import { readKey, writeKey } from "./coachShared";
import "./kmateChat.css";
import QuizPassage from "./QuizPassage";
import { toAsciiDigits, clampQuestion, selectAll, keepSelection } from "./questionNumber";

const topikQuickBtns = [
  { icon: "note", label: "Grammar Q1", q: "책을 많이 ( ) 지식을 쌓을 수 있다 — what is the answer?" },
  { icon: "note", label: "Grammar Q2", q: "이 동네로 이사를 ( ) 일 년이 됐다 — explain the answer" },
  { icon: "book", label: "Vocabulary", q: "What does 가성비 mean?" },
  { icon: "info", label: "TOPIK Info", q: "What sections are in TOPIK II?" },
  { icon: "translation", label: "Burmese",    q: "TOPIK II ရဲ့ grammar 만큼 ကို မြန်မာလို ရှင်းပြပေး" },
];

// A row of four different hues read as a toy/kids-app row, not a dev tool —
// one accent (the mode's own cyan) keeps it feeling vibrant without looking
// playful, the way an IDE's own UI chrome stays single-hue even though its
// syntax highlighting inside the editor is colorful.
const codeQuickBtns = [
  { icon: "error",     label: "Explain this error", q: "I got this error, can you explain what it means?\n" },
  { icon: "note",      label: "Review my code",      q: "Can you review this code and point out what to improve, without rewriting it for me?\n" },
  { icon: "book",      label: "Explain a concept",   q: "Can you explain how recursion works with a small example?" },
  { icon: "clipboard", label: "Check my homework",   q: "Here's my attempt at the assignment — am I on the right track?\n" },
];

// Two independent personas sharing this one page (see the mode toggle in the
// header) — switching never mixes a TOPIK conversation with a coding one, or
// sends a coding question to the TOPIK-only RAG backend (its ChromaDB
// collection has no programming content at all).
const MODES = {
  topik: {
    label: "TOPIK Tutor",
    icon: "bot",
    subtitle: "TOPIK II AI Tutor — Ask anything in any language",
    welcome: "K.Mate မှ ကြိုဆိုပါတယ်!\nTOPIK II ပြင်ဆင်ရာတွင် ကူညီပေးပါမည်။\nEnglish / 한국어 / မြန်မာ — any language!",
    quickBtns: topikQuickBtns,
    placeholder: "Ask K.Mate anything about TOPIK...",
    endpoint: "/kmate/ask",
    accent: "var(--primary)",
  },
  // "Devline" reference direction: dark IDE-assistant look (Cursor/VS
  // Code-adjacent) — a single flat accent instead of a gradient wash, and a
  // dark panel background rather than just dark message bubbles on an
  // otherwise light page.
  code: {
    label: "Homework Coach",
    icon: "source-code",
    subtitle: "Professor-guided coding homework — hints, practice, and feedback",
    welcome: "Hey! I'm K.Mate in Code Assistant mode. Paste your code, an error message, or ask me to explain a concept — Java, Python, HTML, whatever you're working on.",
    quickBtns: codeQuickBtns,
    placeholder: "Paste code or ask about programming...",
    endpoint: "/kmate/code-ask",
    accent: "#5CC8B8",
    panelBg: "#131417",
    surfaceBg: "#1B1D21",
    surfaceAltBg: "#22252A",
    borderColor: "#2E3137",
    textColor: "#E6E4DF",
    mutedTextColor: "#9A9DA3",
  },
};

const ATTACH_TYPES = [
  { key: "image", icon: "camera",     label: "Image", accept: "image/*" },
  { key: "audio", icon: "microphone", label: "Audio", accept: "audio/*,.mp3,.wav,.m4a,.webm" },
  { key: "file",  icon: "file",       label: "File",  accept: ".pdf,.docx" },
];

function formatText(text) {
  return text
    .replace(/<[^>]*>/g, "")
    .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(/\n/g, "<br>");
}

// The backend often responds with a clear reason (expired token, bad
// request, etc). Surface that instead of always blaming "the server".
function errorMessage(err) {
  if (err.response) {
    const status = err.response.status;
    const serverMsg = err.response.data?.error || err.response.data?.message;
    if (status === 401) return "Your session has expired. Please log out and log back in.";
    if (serverMsg) return `${serverMsg}`;
    return `Server error (${status}). Please try again.`;
  }
  return "Cannot reach the server. Please check your connection or try again later.";
}


// TOPIK Tutor chats are kept in this browser and listed in the sidebar (newest first).
const CHATS_KEY = "kmate_topik_chats_v1";
const MAX_CHATS = 30;
function loadChats() {
  try {
    const list = JSON.parse(localStorage.getItem(CHATS_KEY));
    return Array.isArray(list) ? list.filter(c => c && c.id && Array.isArray(c.messages)) : [];
  } catch {
    return [];
  }
}
function saveChats(list) {
  try { localStorage.setItem(CHATS_KEY, JSON.stringify(list.slice(0, MAX_CHATS))); } catch { /* history just isn't kept */ }
}
const chatId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const welcomeChat = () => [{ role: "bot", text: MODES.topik.welcome }];
// Kept so that leaving K_MATE and coming back shows the same tab, chat and unsent text.
const MODE_KEY = "kmate_mode_v1";
const ACTIVE_CHAT_KEY = "kmate_topik_active_v1";
const DRAFT_KEY = "kmate_topik_draft_v1";
const TOPIK_PATCHED = "nova:topik-chat-patched";
function lastOpenChat() {
  const id = readKey(ACTIVE_CHAT_KEY);
  const found = id && loadChats().find(c => c.id === id);
  return found ? { id: found.id, messages: found.messages } : { id: chatId(), messages: welcomeChat() };
}

export default function KMate() {
  const { lang: uiLang } = useLang();
  const [mode, setMode] = useState(() => (readKey(MODE_KEY) === "code" ? "code" : "topik")); // "topik" | "code"
  const [opened] = useState(lastOpenChat);
  const [debugMode] = useState(false);
  // Each mode keeps its own conversation — switching tabs must never mix a
  // TOPIK chat with a coding one, or make one mode's history disappear when
  // you tab back to it.
  const [messagesByMode, setMessagesByMode] = useState({
    topik: opened.messages,
    code: [{ role: "bot", text: MODES.code.welcome }],
  });
  const messages = messagesByMode[mode];
  const [chats, setChats] = useState(loadChats);
  const [activeChat, setActiveChat] = useState(opened.id);
  const mountedRef = useRef(true);
  const activeChatRef = useRef(activeChat);
  activeChatRef.current = activeChat;
  useEffect(() => { writeKey(MODE_KEY, mode); }, [mode]);
  useEffect(() => { writeKey(ACTIVE_CHAT_KEY, activeChat); }, [activeChat]);
  useEffect(() => {
    mountedRef.current = true;
    // an answer that landed in a saved chat (while this page was closed, or in another chat) shows up here
    const onPatched = event => {
      const list = loadChats();
      setChats(list);
      const found = list.find(x => x.id === event.detail);
      if (found && event.detail === activeChatRef.current) setMessagesByMode(prev => ({ ...prev, topik: found.messages }));
    };
    window.addEventListener(TOPIK_PATCHED, onPatched);
    return () => { mountedRef.current = false; window.removeEventListener(TOPIK_PATCHED, onPatched); };
  }, []);

  // Puts an answer into the conversation it was asked in. If that TOPIK chat is no longer on
  // screen (the page was left, or another chat opened), it goes into the chat's saved copy.
  function deliver(sentMode, sentChat, updater) {
    if (sentMode !== "topik") {
      if (mountedRef.current) setMessagesByMode(prev => ({ ...prev, [sentMode]: updater(prev[sentMode]) }));
      return;
    }
    if (mountedRef.current && activeChatRef.current === sentChat) {
      setMessagesByMode(prev => ({ ...prev, topik: updater(prev.topik) }));
      return;
    }
    const list = loadChats();
    const at = list.findIndex(x => x.id === sentChat);
    if (at < 0) return;
    list[at] = { ...list[at], messages: updater(list[at].messages), updated: Date.now() };
    saveChats(list);
    window.dispatchEvent(new CustomEvent(TOPIK_PATCHED, { detail: sentChat }));
  }

  // A TOPIK chat is saved once the student has asked something; its first question is its title.
  useEffect(() => {
    const list = messagesByMode.topik;
    const firstAsk = list.find(m => m.role === "user");
    if (!firstAsk) return;
    setChats(prev => {
      const entry = { id: activeChat, title: firstAsk.text.trim().slice(0, 60) || "…", messages: list, updated: Date.now() };
      const next = [entry, ...prev.filter(c => c.id !== activeChat)];
      saveChats(next);
      return next;
    });
  }, [messagesByMode.topik, activeChat]);

  function newChat() {
    setActiveChat(chatId());
    setMessagesByMode(prev => ({ ...prev, topik: welcomeChat() }));
    setMode("topik");
  }
  function openChat(id) {
    const found = chats.find(c => c.id === id);
    if (!found) return;
    setActiveChat(id);
    setMessagesByMode(prev => ({ ...prev, topik: found.messages }));
  }
  function setMessages(updater) {
    setMessagesByMode(prev => ({
      ...prev,
      [mode]: typeof updater === "function" ? updater(prev[mode]) : updater,
    }));
  }
  const [input, setInput]   = useState(() => readKey(DRAFT_KEY, ""));
  useEffect(() => { writeKey(DRAFT_KEY, input); }, [input]);
  const [loading, setLoading] = useState(false);
  // True once the first piece of a streamed answer is on screen: the typing
  // dots give way to the growing answer, while send stays disabled until it ends.
  const [streaming, setStreaming] = useState(false);
  // Own client integration (@elevenlabs/client) instead of the drop-in
  // <elevenlabs-convai> widget — the widget doesn't reliably stop its
  // already-buffered audio the instant its own "End call" is pressed, and
  // there's no way to fix that from outside a black-box embed. Owning the
  // Conversation object means endSession() is code this app controls.
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState("disconnected"); // disconnected | connecting | connected | disconnecting
  const [voiceMode, setVoiceMode] = useState(null); // null | "listening" | "speaking"
  const [voiceError, setVoiceError] = useState(null);
  const conversationRef = useRef(null);
  // startVoiceCall's mic-permission + signed-url + SDK-negotiation chain can
  // easily take a couple of seconds — long enough that a student who taps
  // "End call" while it's still connecting hits this before
  // conversationRef.current is ever set. Without this flag that click is a
  // silent no-op: the session finishes connecting moments later with no UI
  // left on screen to stop it, and it just talks with nobody able to end it.
  const endRequestedRef = useRef(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [attachFile, setAttachFile] = useState(null); // { file, type }
  const bottomRef = useRef();
  const fileRef = useRef();
  const pendingTypeRef = useRef("image");

  // The conversation must never survive the component that owns it — leaving
  // a page with the call still open would otherwise keep the mic and audio
  // running with no UI left to end it from.
  useEffect(() => {
    return () => {
      document.querySelectorAll("audio").forEach(el => { try { el.pause(); el.muted = true; } catch { /* best-effort */ } });
      conversationRef.current?.endSession();
    };
  }, []);

  // A reply that was already in flight server-side when "End call" was
  // pressed can still land and call .play() on the SDK's <audio> element a
  // moment later — after our one-shot pause/mute above already ran and found
  // nothing playing yet. This global backstop catches that: for as long as
  // end-call intent is set, silence any media element the instant it tries
  // to start, no matter when that happens.
  useEffect(() => {
    const blockPlaybackWhileEnding = (event) => {
      if (endRequestedRef.current && event.target instanceof HTMLMediaElement) {
        event.target.pause();
        event.target.muted = true;
      }
    };
    document.addEventListener("play", blockPlaybackWhileEnding, true);
    return () => document.removeEventListener("play", blockPlaybackWhileEnding, true);
  }, []);

  async function startVoiceCall() {
    setVoiceOpen(true);
    setVoiceError(null);
    setVoiceStatus("connecting");
    endRequestedRef.current = false;

    try {
      await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setVoiceError("Couldn't access your microphone — check the browser's mic permission and try again.");
      setVoiceStatus("disconnected");
      return;
    }

    let signedUrl;
    try {
      const { data } = await API.get("/ai/voice-signed-url");
      signedUrl = data.signedUrl;
    } catch (err) {
      setVoiceError(err.response?.data?.error || "Voice agent is temporarily unavailable — try again in a moment.");
      setVoiceStatus("disconnected");
      return;
    }

    try {
      const conversation = await Conversation.startSession({
        signedUrl,
        onStatusChange: ({ status }) => setVoiceStatus(status),
        onModeChange: ({ mode }) => { console.log(`[K.Mate mode] ${mode} @ ${performance.now().toFixed(0)}ms`); setVoiceMode(mode); },
        onDisconnect: () => { conversationRef.current = null; setVoiceMode(null); },
        onError: (message) => setVoiceError(typeof message === "string" ? message : "Something went wrong."),
        // TEMP DIAGNOSTIC — remove once background-noise behavior is
        // confirmed. onVadScore reports ElevenLabs' own server-side voice-
        // activity confidence (0-1) in real time; onMessage fires whenever
        // the agent thinks a full user utterance came through. Play
        // background noise (fan, music, another person talking) into the
        // mic WITHOUT speaking yourself: if vadScore stays low and no
        // "user_transcript" message ever appears, the agent is not treating
        // that noise as speech. If a user_transcript shows up with
        // noise-derived text, it is.
        //
        // TEMP DIAGNOSTIC — also timing reply latency. performance.now() on
        // each event lets us measure the gap between the user_transcript
        // message (end of recognized speech) and the next agent_response
        // message, to see whether the delay is in turn-detection, the LLM,
        // or TTS/playback.
        onVadScore: ({ vadScore }) => console.log("[K.Mate VAD]", vadScore.toFixed(3)),
        onMessage: (props) => console.log(`[K.Mate message] @ ${performance.now().toFixed(0)}ms`, props),
      });
      if (endRequestedRef.current) {
        // "End call" was already pressed while this was still connecting —
        // don't hand the caller a session with no UI left to stop it.
        document.querySelectorAll("audio").forEach(el => { try { el.pause(); el.muted = true; } catch { /* best-effort */ } });
        await conversation.endSession();
        return;
      }
      conversationRef.current = conversation;
    } catch {
      setVoiceError("Couldn't connect to Nova — try again.");
      setVoiceStatus("disconnected");
    }
  }

  // The SDK plays its TTS audio through an <audio> element it injects
  // directly onto document.body (see @elevenlabs/client's MediaDeviceOutput),
  // outside of React and outside our control. Its own endSession() teardown
  // closes that element's AudioContext asynchronously and can throw partway
  // through (mic-context close, then audio-context close, unguarded) —
  // leaving the element playing even after our UI has already reset. Pausing
  // the element directly is synchronous and doesn't depend on that teardown
  // chain succeeding, so it's the one thing that reliably guarantees silence
  // the instant "End call" is pressed.
  function silenceInjectedVoiceAudio() {
    document.querySelectorAll("audio").forEach(el => {
      try {
        el.pause();
        el.muted = true;
        el.srcObject = null;
      } catch { /* best-effort */ }
    });
  }

  async function endVoiceCall() {
    endRequestedRef.current = true;
    silenceInjectedVoiceAudio();
    // Also ask the SDK itself to go quiet, before the (async) session
    // teardown below finishes — belt and braces alongside the DOM-level cut
    // above.
    try { conversationRef.current?.setVolume({ volume: 0 }); } catch { /* not connected yet */ }
    setVoiceOpen(false);
    setVoiceStatus("disconnected");
    setVoiceMode(null);
    const conversation = conversationRef.current;
    conversationRef.current = null;
    try {
      await conversation?.endSession();
    } catch (err) {
      // The SDK's own teardown (mic context close -> audio context close)
      // can throw partway through and leave the audio context/output open
      // and playing even though our UI has already reset above — surface it
      // instead of losing it as a silent unhandled rejection.
      console.error("[voice] endSession threw — audio may still be playing:", err);
    }
  }

  // While an answer streams in, every new piece re-scrolls; restarting a smooth
  // scroll on each one makes the view stutter, so jump instead.
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: streaming ? "auto" : "smooth" }); }, [messages, streaming]);

  function pickAttachType(key) {
    setAttachOpen(false);
    pendingTypeRef.current = key;
    // Set accept + click synchronously (in the same user-gesture tick) so the
    // native file picker actually opens — a deferred click loses activation.
    if (fileRef.current) {
      fileRef.current.accept = ATTACH_TYPES.find(t => t.key === key)?.accept || "";
      fileRef.current.click();
    }
  }

  function handleFileChange(e) {
    const file = e.target.files[0];
    if (file) setAttachFile({ file, type: pendingTypeRef.current });
    e.target.value = "";
  }

  async function send(q) {
    const text = (q || input).trim();
    if ((!text && !attachFile) || loading) return;

    const sentMode = mode;
    const sentChat = activeChat;
    const answer = updater => deliver(sentMode, sentChat, updater);
    if (attachFile) {
      const { file } = attachFile;
      setMessages(m => [...m, { role: "user", text: `${file.name}${text ? `\n${text}` : ""}` }]);
      setInput("");
      setAttachFile(null);
      setLoading(true);
      try {
        const fd = new FormData();
        fd.append("file", file);
        if (text) fd.append("question", text);
        const res = await API.post("/multimodal/analyze", fd, {
          headers: { "Content-Type": "multipart/form-data" },
        });
        const { answer, transcription } = res.data;
        const reply = transcription && transcription !== answer
          ? `**Transcription:** ${transcription}\n\n**Answer:** ${answer}`
          : (answer || "No answer");
        answer(m => [...m, { role: "bot", text: reply }]);
      } catch (err) {
        answer(m => [...m, { role: "bot", text: errorMessage(err) }]);
      }
      setLoading(false);
      return;
    }

    setInput("");
    setMessages(m => [...m, { role: "user", text }]);
    setLoading(true);
    try {
      // Debug mode asks the coding mentor to slow down and ask what the
      // student already tried before hinting, instead of jumping straight
      // to a hint — a small system-prompt-side variant, not a new endpoint.
      const question = mode === "code" && debugMode
        ? `[Debug mode: ask me what I've already tried and what the exact error/behavior is before giving a hint]\n${text}`
        : text;
      if (mode === "topik") {
        await streamAnswer(question, answer);
      } else {
        const res = await API.post(MODES[mode].endpoint, { question, language: uiLang });
        answer(m => [...m, { role: "bot", text: res.data.answer || "No answer" }]);
      }
    } catch (err) {
      answer(m => [...m, { role: "bot", text: errorMessage(err) }]);
    }
    setStreaming(false);
    setLoading(false);
  }

  // Shows the TOPIK answer as the model writes it. axios can't read a response
  // body while it is still arriving in the browser, so this one uses fetch.
  // Errors are shaped like axios errors so errorMessage() and the expired-
  // session redirect treat them the same way.
  async function streamAnswer(question, answer) {
    const token = localStorage.getItem("nova_token");
    const res = await fetch(`${API.defaults.baseURL}${MODES.topik.endpoint}/stream`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ question, language: uiLang }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      const err = { response: { status: res.status, data }, config: { url: `${MODES.topik.endpoint}/stream` } };
      await handleExpiredSession(err).catch(() => {});
      throw err;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let text = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const piece = decoder.decode(value, { stream: true });
      if (!piece) continue;
      const first = !text;
      text += piece;
      const current = text;
      answer(m => first
        ? [...m, { role: "bot", text: current }]
        : [...m.slice(0, -1), { ...m[m.length - 1], text: current }]);
      if (first) setStreaming(true);
    }
    if (!text) answer(m => [...m, { role: "bot", text: "No answer" }]);
  }

  const isCode = mode === "code";

  // Header shared by both modes (the Homework Coach shows it above its notebook): title on the left,
  // the TOPIK Tutor / Homework Coach switch on the right.
  const headerEl = (
    <div className="km-head">
      <div>
        <p className="km-eyebrow">AI Tutor</p>
        <h1 className="km-title">K_MATE</h1>
        <p className="km-sub">{MODES[mode].subtitle}{isCode && <span className="km-badge">&lt;/&gt; Code homework only</span>}</p>
      </div>
      <div className="km-mode" role="tablist" aria-label="K_MATE mode">
        {Object.keys(MODES).map(key => (
          <button key={key} type="button" role="tab" aria-selected={mode === key} className={mode === key ? "on" : ""} onClick={() => setMode(key)}>
            {MODES[key].label}
          </button>
        ))}
      </div>
    </div>
  );

  if (isCode) return <CodeHomeworkCoach header={headerEl} />;

  return (
    <div style={s.layout}>
      <Sidebar chats={{ items: chats.map(c => ({ id: c.id, title: c.title })), activeId: activeChat, onNew: newChat, onPick: openChat }} />
      <main style={s.main}>
        {headerEl}

        {voiceOpen && (
          <div style={s.voicePanel}>
            <div style={{ position: "relative", width: "72px", height: "72px" }}>
              <div
                style={{
                  ...s.voiceOrb,
                  ...(voiceStatus === "connecting" ? s.voiceOrbConnecting : {}),
                  ...(voiceMode === "listening" ? s.voiceOrbListening : {}),
                  ...(voiceMode === "speaking" ? s.voiceOrbSpeaking : {}),
                }}
              >
                <Icon name="microphone" size={26} alt="" style={{ filter: "brightness(0) invert(1)" }} />
              </div>
            </div>
            <div style={{ fontSize: "13px", fontWeight: 600, color: "var(--text-muted)" }}>
              {voiceStatus === "connecting" ? "Connecting…"
                : voiceError ? voiceError
                : voiceMode === "speaking" ? "Nova is speaking…"
                : voiceMode === "listening" ? "Listening…"
                : "Connected"}
            </div>
            <button
              type="button"
              onClick={endVoiceCall}
              style={{ display: "flex", alignItems: "center", gap: "6px", background: "var(--danger, #ef4444)", color: "#fff", border: "none", borderRadius: "20px", padding: "8px 18px", fontSize: "12px", fontWeight: 700, cursor: "pointer" }}
            >
              <Icon name="multiply" size={12} alt="" style={{ filter: "brightness(0) invert(1)" }} /> End call
            </button>
          </div>
        )}

        {(
          <>
            {/* Chat */}
            <div className="km-msgs">
              {messages.map((m, i) => (
                <div key={i} className={`km-msg ${m.role === "user" ? "me" : "bot"}`}
                  dangerouslySetInnerHTML={{ __html: formatText(m.text) }} />
              ))}
              {loading && !streaming && (
                <div role="status" className="km-msg bot">
                  <span className="kmate-typing" aria-hidden="true"><i /><i /><i /></span>
                  <span style={s.srOnly}>K.Mate is thinking…</span>
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            <div className="km-dock">
            {/* Quick Buttons */}
            <div className="km-suggest">
              {MODES[mode].quickBtns.map((b, i) => (
                <button key={i} type="button" className="kmate-chip" onClick={() => send(b.q)}>{b.label}</button>
              ))}
            </div>

            {/* Input */}
            <div className="kmate-composer km-composer">
              {attachFile && (
                <div style={s.attachChip}>
                  <span>
                    <Icon name={ATTACH_TYPES.find(t => t.key === attachFile.type)?.icon} size={14} />
                    {" " + attachFile.file.name}
                  </span>
                  <button style={s.chipRemove} aria-label="Remove attachment" onClick={() => setAttachFile(null)}><Icon name="x" size="1em" /></button>
                </div>
              )}
              <div style={s.inputRow}>
                <div style={{ position: "relative" }}>
                  {attachOpen && (
                    <>
                      <div onClick={() => setAttachOpen(false)} style={s.menuOverlay} />
                      <div style={s.attachMenu}>
                        {ATTACH_TYPES.map(t => (
                          <button key={t.key} style={s.attachMenuItem} onClick={() => pickAttachType(t.key)}
                            onMouseEnter={e => e.currentTarget.style.background = "var(--surface-alt)"}
                            onMouseLeave={e => e.currentTarget.style.background = "transparent"}
                          >
                            <Icon name={t.icon} size={16} /> {t.label}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                  <button
                    type="button"
                    className="km-ic"
                    style={{ transform: attachOpen ? "rotate(45deg)" : "none" }}
                    onClick={() => setAttachOpen(o => !o)}
                    title="Attach image, audio, or file"
                    aria-label="Attach image, audio, or file"
                    aria-expanded={attachOpen}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
                  </button>
                  <input
                    ref={fileRef}
                    type="file"
                    style={{ display: "none" }}
                    onChange={handleFileChange}
                  />
                </div>
                <button type="button" className="km-ic" onClick={startVoiceCall} disabled={voiceOpen} aria-label="Talk to Nova" title="Talk to Nova">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="12" rx="3" /><path d="M5 11a7 7 0 0014 0M12 18v3" /></svg>
                </button>
                <textarea
                  style={s.textarea}
                  placeholder={MODES[mode].placeholder}
                  aria-label={MODES[mode].placeholder}
                  value={input}
                  rows={1}
                  onChange={e => setInput(e.target.value)}
                  onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
                />
                <button type="button" className="km-send" onClick={() => send()} disabled={loading} aria-label="Send">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
                </button>
              </div>
            </div>
            <p className="km-note">Answers in English · မြန်မာ · 한국어 · Tiếng Việt</p>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

// ── Quiz Mode ──────────────────────────────────────────────
// What the student is told when a request fails: the reason the server gave, or that the server could not be reached.
const quizError = (err, what) => (err?.response ? `${what}: ${err.response.data?.error || `server error ${err.response.status}`}` : `${what}. Is the server running?`);

// `practice` is the shared TOPIK practice state (question type, difficulty, language) that the sidebar edits;
// `followup` ({ weaknesses }) makes the quiz open straight on practice questions for those points.
// `onError(message)`: a host page that shows errors itself (Smart Drill) gets them here instead of a browser alert.
export function QuizMode({ practice, followup, simple = false, renderSettings, onError }) {
  const fail = message => (onError ? onError(message) : alert(message));
  const { typeKey, level, domain, setDomain, range, setRange, startQuestion, setQuestionStart, endQuestion, setQuestionEnd, domains, domainInfo, langCode, refreshWeak } = practice;
  const examBody = { domain: domain || undefined, range: range || undefined, startQuestion: startQuestion ? Number(startQuestion) : undefined, endQuestion: endQuestion ? Number(endQuestion) : undefined };
  const [step, setStep]       = useState(followup ? "loading" : "settings"); // settings | loading | questions | results
  const [topic, setTopic]     = useState("grammar");
  const [count, setCount]     = useState(null);
  const [kind, setKind]       = useState("practice");  // practice | followup (questions aimed at weak points)
  const [questions, setQs]    = useState([]);
  const [answers, setAnswers] = useState([]);
  const [current, setCurrent] = useState(0);
  const [result, setResult]   = useState(null);

  function begin(newQuestions, newKind) {
    setQs(newQuestions);
    setAnswers(new Array(newQuestions.length).fill(0));
    setCurrent(0);
    setKind(newKind);
    setResult(null);
    setStep("questions");
  }

  async function startQuiz() {
    setStep("loading");
    try {
      const spanSize = Number(endQuestion) - Number(startQuestion) + 1;
      const selectedCount = simple ? (spanSize >= 1 ? spanSize : 5) : count;      // an unfinished box never turns into NaN
      const res = await API.post("/kmate/quiz/generate", { topic: domainInfo ? `TOPIK II ${domainInfo.label}` : topic, count: selectedCount, language: langCode, type: typeKey || undefined, difficulty: level || undefined, ...examBody });
      begin(res.data.questions, "practice");
    } catch (err) { setStep("settings"); fail(quizError(err, "Quiz generation failed")); }
  }

  // new questions about the points the student got wrong (or the ones in their weakness list)
  function requestFollowup(weaknesses, howMany) {
    return API.post("/kmate/quiz/followup", { weaknesses, count: howMany || Math.min(Math.max(weaknesses.length + 2, 3), 6), language: langCode, type: typeKey || undefined, difficulty: level || undefined, ...examBody })
      .then(res => begin(res.data.questions, "followup"))
      .catch(err => { setStep(result ? "results" : "settings"); fail(quizError(err, "Could not make the practice questions")); });
  }
  function startFollowup(weaknesses) {
    setStep("loading");
    requestFollowup(weaknesses);
  }

  // more questions of ONE exam number the student missed (same pattern as that number), shown as that number
  function requestNumberPractice({ domain: section, number, count: howMany }) {
    return API.post("/kmate/quiz/generate", { topic: "TOPIK II practice", count: howMany || 5, language: langCode, difficulty: level || undefined, domain: section, startQuestion: number, endQuestion: number })
      .then(res => begin(res.data.questions.map(item => ({ ...item, number, domain: section })), "practice"))
      .catch(err => { setStep("settings"); fail(quizError(err, "Could not make the practice questions")); });
  }

  // opened from the sidebar's "Practice" button: the first thing the quiz does is make those questions
  useEffect(() => {
    if (followup?.number) requestNumberPractice({ ...followup.number, count: followup.count });
    else if (followup) requestFollowup(followup.weaknesses, followup.count);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function submitQuiz() {
    setStep("loading");
    try {
      // the server grades by option letter ("A".."D"); the UI stores 1-based picks
      const letters = answers.map(n => "ABCD"[n - 1] || "");
      const res = await API.post("/kmate/quiz/check", { questions, answers: letters, language: langCode, topic, kind, type: typeKey || undefined, difficulty: level || undefined });
      setResult(res.data);
      setStep("results");
      refreshWeak();
    } catch { setStep("questions"); fail("Check failed."); }
  }

  const symbols = ["①","②","③","④"];
  const q = questions[current];
  const picked = answers[current];                       // 1-based, 0 = not answered yet
  const correctIndex = q ? "ABCD".indexOf(String(q.answer || "").trim().toUpperCase()[0]) + 1 : 0;

  const TOPIC_ICON = { grammar: "note", vocabulary: "book", mixed: "target" };
  const TOPIC_LABEL = { grammar: "Grammar", vocabulary: "Vocabulary", mixed: "Mixed" };

  if (step === "loading") return (
    <div style={s.quizCenter}><Icon name="hourglass" size={40} style={s.spinner} /><p>Processing...</p></div>
  );

  // the Smart Drill page draws its own settings card and only needs the quiz to start
  if (step === "settings" && renderSettings) return renderSettings({ startQuiz });

  if (step === "settings") return (
    <div style={s.quizCard}>
      <h3 style={s.quizTitle}><Icon name="clipboard" size={20} style={{ marginRight: "6px" }} />{simple ? "Choose your TOPIK practice" : "TOPIK II Practice Quiz"}</h3>
      <label style={s.qLabel}>{simple ? "1. Choose skill" : "Exam section"}</label>
      <div style={s.optRow} data-testid="domain-picker">
        {domains.map(d => (
          <button key={d.key} style={{ ...s.optBtn, ...(domain === d.key ? s.optActive : {}) }} onClick={() => setDomain(domain === d.key ? "" : d.key)}>
            {d.label}<span style={s.typeKo}>{d.ko}</span>
          </button>
        ))}
      </div>
      {domainInfo && (() => {
        const first = domainInfo.minQuestion ?? (domain === "writing" ? 51 : 1);
        const last = domainInfo.maxQuestion ?? (domain === "writing" ? 54 : 50);
        return (
          <div style={s.numberRange} data-testid="question-span-picker">
            <label style={s.qLabel}>{simple ? "2. Choose question numbers" : "Choose question numbers"}</label>
            <div style={s.numberRangeRow}>
              <input style={s.numberSelect} type="text" inputMode="numeric" autoComplete="off" aria-label="Start question" data-testid="range-start" value={startQuestion} onFocus={selectAll} onMouseUp={keepSelection} onChange={e => setQuestionStart(toAsciiDigits(e.target.value))} onBlur={() => setQuestionStart(clampQuestion(startQuestion, first, last, first))} />
              <span style={s.rangeTo}>to</span>
              <input style={s.numberSelect} type="text" inputMode="numeric" autoComplete="off" aria-label="End question" data-testid="range-end" value={endQuestion} onFocus={selectAll} onMouseUp={keepSelection} onChange={e => setQuestionEnd(toAsciiDigits(e.target.value))} onBlur={() => setQuestionEnd(clampQuestion(endQuestion, first, last, last))} />
            </div>
            <span style={s.rangeHint}>Nova will mix the TOPIK patterns found in this part.</span>
          </div>
        );
      })()}
      {!simple && domainInfo && (domainInfo.ranges.length > 0 || domainInfo.bands?.length > 0) && (
        <select style={s.rangeSelect} value={range} onChange={e => setRange(e.target.value)} aria-label="Question range" data-testid="range-select">
          <option value="">Any question range</option>
          {domainInfo.bands?.length > 0 && (
            <optgroup label="By level">
              {domainInfo.bands.map(b => <option key={b.key} value={b.key}>Q{b.range} · {b.ko}</option>)}
            </optgroup>
          )}
          {domainInfo.ranges.length > 0 && (
            <optgroup label="By question type">
              {domainInfo.ranges.map(r => <option key={r.key} value={r.key}>Q{r.range} · {r.ko}</option>)}
            </optgroup>
          )}
        </select>
      )}
      {!simple && !domainInfo && (
        <>
          <label style={s.qLabel}>or choose a topic</label>
          <div style={s.optRow}>
            {["grammar","vocabulary","mixed"].map(t => (
              <button key={t} style={{ ...s.optBtn, ...(topic===t ? s.optActive : {}) }} onClick={() => setTopic(t)}>
                <Icon name={TOPIC_ICON[t]} size={14} style={{ marginRight: "4px" }} />{TOPIC_LABEL[t]}
              </button>
            ))}
          </div>
        </>
      )}
      {!simple && <>
        <p style={s.settingsNote} data-testid="practice-summary">
          {domainInfo ? `${domainInfo.ko} (${domainInfo.label})${startQuestion && endQuestion ? ` Q${startQuestion}–${endQuestion}` : range ? ` ${domainInfo.ranges.find(r => r.key === range)?.range || ""}` : ""}` : typeKey || level ? "Practising" : "Any question type and difficulty"} — change the question type, difficulty and language in the panel on the left.
        </p>
        <label style={s.qLabel}>Number of Questions</label>
        <div style={s.optRow}>
          {[3,5,10].map(n => (
            <button key={n} style={{ ...s.optBtn, ...(count===n ? s.optActive : {}) }} onClick={() => setCount(n)}>
              {n} Questions
            </button>
          ))}
        </div>
      </>}
      <button style={s.startBtn} disabled={simple ? !domain : !count} onClick={startQuiz}><Icon name="rocket" size={16} style={{ marginRight: "6px" }} />{simple ? "Start practice" : "Start Quiz"}</button>
    </div>
  );

  if (step === "questions" && q && simple) return (
    <div style={s.quizCard}>
      <div style={s.bulkHeader}>
        <strong>{questions.length} questions</strong>
        <span>{answers.filter(Boolean).length} / {questions.length} answered</span>
      </div>
      <div style={s.qProgressBar}><div style={{ ...s.qProgressFill, width: `${(answers.filter(Boolean).length / questions.length) * 100}%` }} /></div>
      <div style={s.bulkQuestions}>
        {questions.map((question, index) => (
          <section key={index} style={s.bulkQuestion} data-testid="drill-question">
            <div style={s.bulkQuestionNumber} data-testid="drill-number">Question {question.number || index + 1}</div>
            <div style={s.instruction} data-testid="drill-instruction">※ {String(question.question).replace(/^[\s※]+/, "")}</div>
            <QuizPassage key={index} question={question} answered={false} />
            <div style={s.optionsCol}>
              {(question.options || []).map((option, optionIndex) => (
                <button
                  key={optionIndex}
                  style={{ ...s.choiceBtn, ...(answers[index] === optionIndex + 1 ? s.choiceActive : {}) }}
                  onClick={() => setAnswers(currentAnswers => currentAnswers.map((answer, answerIndex) => answerIndex === index ? optionIndex + 1 : answer))}
                >{symbols[optionIndex]} {option.replace(/^[A-D]\)\s*/, "")}</button>
              ))}
            </div>
          </section>
        ))}
      </div>
      <button style={{ ...s.startBtn, marginTop: "18px" }} disabled={answers.some(answer => !answer)} onClick={submitQuiz}>Check my answers</button>
    </div>
  );

  if (step === "questions" && q) return (
    <div style={s.quizCard}>
      <div style={s.qProgress}>{kind === "followup" ? "Weak-point practice · " : ""}Question {current+1} / {questions.length}</div>
      <div style={s.qProgressBar}><div style={{ ...s.qProgressFill, width: `${((current+1)/questions.length)*100}%` }} /></div>
      <QuizPassage key={current} question={q} answered={Boolean(picked)} />
      <div style={s.qText}>{q.question}</div>
      <div style={s.optionsCol}>
        {(q.options || []).map((opt, i) => {
          const mark = picked ? (i + 1 === correctIndex ? s.choiceRight : i + 1 === picked ? s.choiceWrong : {}) : {};
          return (
            <button key={i}
              style={{ ...s.choiceBtn, ...(picked === i+1 ? s.choiceActive : {}), ...mark }}
              disabled={Boolean(picked)}
              onClick={() => { const a = [...answers]; a[current] = i+1; setAnswers(a); }}
            >{symbols[i]} {opt.replace(/^[A-D]\)\s*/, "")}</button>
          );
        })}
      </div>
      {picked > 0 && (
        // the answer is locked and explained right away, so a mistake is understood while it is fresh
        <div style={picked === correctIndex ? s.feedbackOk : s.feedbackBad} role="status" data-testid="instant-feedback">
          <strong>{picked === correctIndex ? "Correct" : `Not quite — the answer is ${symbols[correctIndex - 1] || q.answer}`}</strong>
          {q.weakness && <span style={s.weakChip}>{q.weakness}</span>}
          {q.explanation && <div style={{ marginTop: "6px" }}>{q.explanation}</div>}
          {q.tip && <div style={{ marginTop: "6px" }} data-testid="quiz-tip"><Icon name="idea" size="1em" /> {q.tip}</div>}
        </div>
      )}
      <div style={s.qNav}>
        {current > 0 && <button style={s.navBtn} onClick={() => setCurrent(c => c-1)}>← Back</button>}
        {current < questions.length-1
          ? <button style={{ ...s.navBtn, ...s.navBtnPrimary }} disabled={!picked} onClick={() => setCurrent(c => c+1)}>Next →</button>
          : <button style={{ ...s.navBtn, ...s.navBtnGreen }} disabled={!picked} onClick={submitQuiz}>
              <Icon name="checkmark" size={14} style={{ marginRight: "4px" }} />Submit Quiz
            </button>
        }
      </div>
    </div>
  );

  if (step === "results" && result) {
    const pct = result.score;
    const scoreIcon = pct >= 80 ? "party-popper" : pct >= 60 ? "thumbs-up" : "flexed-biceps";
    const missed = [...new Set(result.results.filter(r => !r.isCorrect && r.weakness).map(r => r.weakness))];
    return (
      <div style={s.quizCard}>
        <div style={s.scoreCard}>
          <div style={s.scoreNum}>{result.correct} / {result.total}</div>
          <div style={s.scoreLabel}>{pct}% <Icon name={scoreIcon} size={18} /></div>
        </div>
        <div style={s.explanation}>
          {result.results.map((r, i) => (
            <div key={i} style={{ marginBottom: "14px" }}>
              <strong><Icon name={r.isCorrect ? "checkmark" : "x"} size="1em" /> {i + 1}. {r.question}</strong>
              {r.weakness && !r.isCorrect && <span style={s.weakChip}>{r.weakness}</span>}
              {!r.isCorrect && <div>Your answer: {r.yourAnswer || "—"} · Correct answer: {r.correctAnswer}</div>}
              <div>{r.explanation}</div>
            </div>
          ))}
        </div>
        <div style={s.qNav}>
          {missed.length > 0 && (
            <button style={{ ...s.navBtn, ...s.navBtnGreen }} onClick={() => startFollowup(missed)}>
              <Icon name="target" size={14} style={{ marginRight: "4px" }} />Practice what I missed
            </button>
          )}
          <button style={{ ...s.navBtn, ...s.navBtnPrimary }} onClick={() => { setStep("settings"); setResult(null); }}>
            <Icon name="refresh" size={14} style={{ marginRight: "4px" }} />Try Again
          </button>
        </div>
      </div>
    );
  }
  return null;
}

const s = {
  layout: { display: "flex", minHeight: "100vh", background: "var(--bg)" },
  main: { marginLeft: "var(--sidebar-w)", flex: 1, minWidth: 0, display: "flex", flexDirection: "column", height: "100vh", padding: "34px 40px 14px", boxSizing: "border-box" },
  // flexWrap here means a narrow window drops the whole button group onto
  // its own row below the title instead of squeezing every button — the bug
  // this fixes was individual button *labels* line-wrapping mid-word
  // ("Code" / "Assistant" split across two lines) because nothing stopped
  // text from wrapping once its button ran out of horizontal room.
  header: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px", flexWrap: "wrap", rowGap: "10px" },
  title: { display: "flex", alignItems: "center", fontSize: "18px", fontWeight: 700, letterSpacing: "-0.01em", color: "var(--text)" },
  sub: { fontSize: "12.5px", color: "var(--text-faint)", marginTop: "2px" },
  ghostBtn: {
    display: "flex", alignItems: "center", background: "transparent", color: "var(--text)",
    border: "1px solid var(--border)", padding: "8px 16px", borderRadius: "999px",
    fontSize: "13px", fontWeight: 600, whiteSpace: "nowrap", flexShrink: 0, cursor: "pointer",
  },
  quizToggleBtn: {
    background: "var(--primary)", color: "var(--primary-ink)", padding: "10px 20px",
    borderRadius: "10px", fontSize: "14px", fontWeight: 600, border: "none",
    whiteSpace: "nowrap", flexShrink: 0,
  },
  modeToggle: {
    display: "flex", gap: "2px", background: "var(--surface-alt)",
    border: "1px solid var(--border)", borderRadius: "10px", padding: "3px",
    flexShrink: 0,
  },
  modeToggleBtn: {
    padding: "8px 16px", borderRadius: "8px", fontSize: "13px", fontWeight: 600,
    border: "none", background: "transparent", color: "var(--text-muted)",
    whiteSpace: "nowrap",
  },
  modeToggleBtnActive: { color: "#fff" },
  modeToggleBtnQuiet: { background: "var(--surface)", color: "var(--text)", boxShadow: "0 1px 2px rgba(0,0,0,0.08)" },
  voicePanel: {
    display: "flex", flexDirection: "column", alignItems: "center", gap: "10px",
    background: "var(--surface)", border: "1px solid var(--border)", borderRadius: "16px",
    padding: "20px", marginBottom: "16px",
  },
  // Reuses the wobbling-blob keyframes already defined in index.css for the
  // lesson viewer's own voice orb, so the two voice surfaces in the app move
  // the same way even though they're built on different SDKs underneath.
  voiceOrb: {
    width: "72px", height: "72px",
    borderRadius: "42% 58% 65% 35% / 45% 45% 55% 55%",
    background: "linear-gradient(135deg, var(--primary-light), var(--primary), var(--primary-dark), var(--primary))",
    backgroundSize: "300% 300%",
    boxShadow: "0 8px 22px color-mix(in srgb, var(--primary) 35%, transparent)",
    display: "flex", alignItems: "center", justifyContent: "center",
    animation: "voiceOrbWobble 7s ease-in-out infinite, voiceGradientShift 6s ease infinite",
  },
  voiceOrbConnecting: {
    animation: "voiceOrbWobble 2s ease-in-out infinite, voiceGradientShift 2.6s ease infinite",
    opacity: 0.85,
  },
  voiceOrbListening: {
    animation: "voiceOrbWobble 3.2s ease-in-out infinite, voiceGradientShift 4s ease infinite, voiceListenPulse 1.6s ease-in-out infinite",
  },
  voiceOrbSpeaking: {
    animation: "voiceOrbWobble 1.1s ease-in-out infinite, voiceGradientShift 1.4s ease infinite",
  },
  // No card around the conversation: messages sit straight on the page so the
  // composer below is the only framed surface — one focal point, not two boxes.
  // The scroll area spans the full width (scrollbar at the page edge) while
  // its padding centres a single reading column — same width as the composer.
  chatBox: {
    flex: 1, overflowY: "auto",
    padding: "24px max(4px, calc((100% - 760px) / 2)) 24px",
    display: "flex", flexDirection: "column", gap: "22px",
  },
  msgRow: { display: "flex", gap: "12px", alignItems: "flex-start" },
  botAvatar: {
    width: "28px", height: "28px", borderRadius: "50%", flexShrink: 0,
    display: "flex", alignItems: "center", justifyContent: "center",
    background: "var(--surface)",
  },
  bubble: { maxWidth: "min(80%, 640px)", padding: "10px 16px", borderRadius: "18px", fontSize: "15px", lineHeight: 1.75, overflowWrap: "anywhere" },
  // Bot replies are plain text beside the avatar — no bubble — so long
  // multilingual answers read like a page, not a stack of boxes.
  userBubble: { background: "var(--primary-tint)", color: "var(--text)", borderTopRightRadius: "6px" },
  botBubble: { background: "transparent", color: "var(--text)", padding: "2px 0" },
  column: { width: "100%", maxWidth: "760px", margin: "0 auto" },
  srOnly: { position: "absolute", width: "1px", height: "1px", overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap" },
  // Code Assistant's own replies get a distinct dark bubble (matches the
  // mode's dark accent) so a glance at the chat log alone tells you which
  // persona is talking, not just the header above it.
  botBubbleCode: { background: "#161b2e", color: "#fff", border: "1px solid rgba(99,102,241,0.35)" },
  quickRow: { display: "flex", gap: "6px", flexWrap: "wrap", marginBottom: "10px", width: "100%", maxWidth: "760px", margin: "0 auto 10px" },
  quickBtn: {
    display: "inline-flex", alignItems: "center",
    background: "var(--surface)", border: "1px solid transparent", color: "var(--text-muted)",
    padding: "6px 12px", borderRadius: "999px", fontSize: "12.5px", fontWeight: 500,
    whiteSpace: "nowrap", cursor: "pointer",
  },
  inputBox: {
    width: "100%", maxWidth: "760px", margin: "0 auto",
    background: "var(--surface)", borderRadius: "22px", border: "1px solid var(--border)",
    padding: "8px 8px 8px 10px", boxShadow: "0 2px 12px rgba(0,0,0,0.04)",
  },
  inputRow: { display: "flex", gap: "10px", alignItems: "center" },
  textarea: {
    flex: 1, border: "none", resize: "none", fontSize: "14.5px", lineHeight: 1.5,
    color: "var(--text)", background: "transparent", outline: "none", padding: "8px 0",
    fontFamily: "inherit",
  },
  attachBtn: {
    width: "36px", height: "36px", borderRadius: "50%", border: "none",
    background: "var(--surface-alt)", color: "var(--text-muted)", fontSize: "20px", lineHeight: 1,
    display: "flex", alignItems: "center", justifyContent: "center",
    transition: "transform 0.15s", flexShrink: 0,
  },
  menuOverlay: { position: "fixed", inset: 0, zIndex: 10 },
  attachMenu: {
    position: "absolute", bottom: "46px", left: 0, width: "170px",
    background: "var(--surface)", border: "1px solid var(--border)", borderRadius: "12px",
    boxShadow: "0 8px 24px rgba(0,0,0,0.15)", overflow: "hidden", zIndex: 11,
  },
  attachMenuItem: {
    width: "100%", display: "flex", alignItems: "center", gap: "8px",
    padding: "10px 14px", border: "none", borderBottom: "1px solid var(--surface-alt)",
    background: "transparent", cursor: "pointer", fontSize: "13px",
    fontWeight: 600, color: "var(--text)", textAlign: "left",
  },
  attachChip: {
    display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px",
    background: "var(--primary-tint)", color: "var(--primary)", fontSize: "12px", fontWeight: 600,
    padding: "6px 10px", borderRadius: "8px", marginBottom: "10px",
  },
  chipRemove: {
    border: "none", background: "transparent", color: "var(--primary)",
    cursor: "pointer", fontSize: "12px", fontWeight: 700,
  },
  sendBtn: {
    background: "var(--primary)", color: "var(--primary-ink)", border: "none", flexShrink: 0,
    width: "36px", height: "36px", borderRadius: "50%",
    display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer",
  },
  // Quiz styles
  typeKo: { marginLeft: "6px", fontSize: "11px", opacity: 0.7 },
  rangeSelect: { width: "100%", marginTop: "10px", padding: "10px 12px", borderRadius: "10px", border: "1px solid var(--border)", background: "var(--surface)", color: "var(--text)", fontSize: "14px" },
  numberRange: { marginTop: "14px", padding: "12px", border: "1px solid var(--border)", borderRadius: "10px", background: "var(--surface-alt, transparent)" },
  numberRangeRow: { display: "flex", alignItems: "center", gap: "8px" },
  numberSelect: { flex: 1, minWidth: 0, padding: "9px 10px", borderRadius: "8px", border: "1px solid var(--border)", background: "var(--surface)", color: "var(--text)", fontWeight: 700, fontSize: "14px" },
  rangeTo: { color: "var(--text-muted, #8A8F98)", fontSize: "12px", fontWeight: 700 },
  rangeHint: { display: "block", marginTop: "8px", color: "var(--text-muted, #8A8F98)", fontSize: "11px", lineHeight: 1.45 },
  bulkHeader: { display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "10px", color: "var(--text-muted, #8A8F98)", fontSize: "13px" },
  bulkQuestions: { display: "flex", flexDirection: "column", gap: "22px", marginTop: "22px" },
  bulkQuestion: { paddingBottom: "22px", borderBottom: "1px solid var(--border)" },
  bulkQuestionNumber: { marginBottom: "10px", color: "var(--primary)", fontSize: "13px", fontWeight: 800 },
  instruction: { margin: "0 0 10px", color: "var(--text)", fontSize: "14.5px", fontWeight: 600, lineHeight: 1.7, whiteSpace: "pre-line" },
  settingsNote: { margin: "14px 0 0", color: "var(--text-muted, #8A8F98)", fontSize: "13px" },
  choiceRight: { borderColor: "#22C55E", background: "rgba(34,197,94,.12)" },
  choiceWrong: { borderColor: "#EF4444", background: "rgba(239,68,68,.10)" },
  feedbackOk: { margin: "14px 0 0", padding: "12px 14px", borderRadius: "10px", background: "rgba(34,197,94,.10)", border: "1px solid rgba(34,197,94,.45)", color: "var(--text)", lineHeight: 1.6 },
  feedbackBad: { margin: "14px 0 0", padding: "12px 14px", borderRadius: "10px", background: "rgba(239,68,68,.08)", border: "1px solid rgba(239,68,68,.40)", color: "var(--text)", lineHeight: 1.6 },
  quizCenter: { flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "12px" },
  spinner: { fontSize: "40px" },
  quizCard: { background: "var(--surface)", borderRadius: "16px", padding: "28px", border: "1px solid var(--border)", flex: 1, overflowY: "auto" },
  quizTitle: { fontSize: "20px", fontWeight: 700, marginBottom: "20px", color: "var(--text)" },
  qLabel: { display: "block", fontSize: "13px", fontWeight: 600, color: "var(--text-muted)", marginBottom: "8px" },
  optRow: { display: "flex", gap: "10px", marginBottom: "20px", flexWrap: "wrap" },
  optBtn: {
    flex: 1, padding: "10px 16px", border: "2px solid var(--border)",
    borderRadius: "10px", fontSize: "14px", fontWeight: 500,
    background: "transparent", color: "var(--text-muted)", minWidth: "100px",
  },
  optActive: { borderColor: "var(--primary)", background: "var(--primary-tint)", color: "var(--primary)", fontWeight: 700 },
  startBtn: {
    width: "100%", padding: "14px", background: "var(--primary)", color: "var(--primary-ink)",
    borderRadius: "12px", fontSize: "16px", fontWeight: 700, border: "none", marginTop: "8px",
  },
  qProgress: { fontSize: "13px", color: "var(--text-muted)", marginBottom: "8px" },
  qProgressBar: { height: "4px", background: "var(--border)", borderRadius: "4px", marginBottom: "20px" },
  qProgressFill: { height: "100%", background: "var(--primary)", borderRadius: "4px", transition: "width 0.3s" },
  qText: { fontSize: "17px", fontWeight: 600, color: "var(--text)", padding: "16px", background: "var(--surface-alt)", borderRadius: "10px", marginBottom: "20px", lineHeight: 1.7, borderLeft: "4px solid var(--primary)" },
  optionsCol: { display: "flex", flexDirection: "column", gap: "10px", marginBottom: "20px" },
  choiceBtn: {
    padding: "13px 16px", border: "2px solid var(--border)", borderRadius: "10px",
    fontSize: "15px", background: "var(--surface)", color: "var(--text)", textAlign: "left",
  },
  choiceActive: { borderColor: "var(--primary)", background: "var(--primary-tint)", color: "var(--primary)", fontWeight: 600 },
  qNav: { display: "flex", gap: "10px", justifyContent: "flex-end" },
  navBtn: { padding: "10px 24px", border: "1.5px solid var(--border)", borderRadius: "10px", fontSize: "14px", fontWeight: 600, background: "var(--surface)", color: "var(--text-muted)" },
  navBtnPrimary: { background: "var(--primary)", color: "var(--primary-ink)", border: "none" },
  navBtnGreen: { background: "#10b981", color: "#fff", border: "none" },
  scoreCard: { textAlign: "center", padding: "24px", background: "var(--surface-alt)", borderRadius: "12px", marginBottom: "20px" },
  scoreNum: { fontSize: "48px", fontWeight: 800, color: "var(--primary)" },
  scoreLabel: { fontSize: "18px", color: "var(--text-muted)", marginTop: "4px" },
  explanation: { fontSize: "14px", lineHeight: 1.9, color: "var(--text-muted)", marginBottom: "20px" },
};
