import { useState } from "react";
import { useNavigate } from "react-router-dom";
import Sidebar from "../../components/Sidebar";
import { useLang } from "../../LanguageContext";
import { useTheme } from "../../ThemeContext";
import API from "../../services/api";
import TeacherVoiceCard from "./TeacherVoiceCard";
import "./settings.css";
import Icon from "../../components/Icon";

// The API reports failures as { error: "..." }; anything without a response
// never reached the server (a plain "failed" message would blame the wrong thing).
function apiErrorText(err, fallback) {
  if (!err.response) return "Cannot reach the server. Is the backend running?";
  return err.response.data?.error || fallback;
}

const TARGET_KEY = "nova_topik_target";
const LANGS = [
  { code: "en", label: "English" },
  { code: "my", label: "မြန်မာ" },
  { code: "ko", label: "한국어" },
  { code: "vi", label: "Tiếng Việt" },
];
const SECTIONS = [
  { id: "st-profile", key: "profile", icon: <><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></> },
  { id: "st-prefs", key: "appLanguage", icon: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z" /></> },
  { id: "st-look", key: "appearance", icon: <><circle cx="12" cy="12" r="9" /><path d="M12 3v18M12 3a9 9 0 010 18" /></> },
  { id: "st-voice", key: "voiceTitle", icon: <><rect x="9" y="3" width="6" height="12" rx="3" /><path d="M5 11a7 7 0 0014 0M12 18v3" /></> },
  { id: "st-goal", label: "TOPIK Target", icon: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.5" /></> },
  { id: "st-account", key: "account", icon: <><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 018 0v3" /></> },
];

function readTarget() {
  try { return Number(localStorage.getItem(TARGET_KEY)) || 4; } catch { return 4; }
}

export default function Settings() {
  const [name, setName] = useState(localStorage.getItem("nova_name") || "Student");
  const [notif, setNotif]   = useState(true);
  const [saved, setSaved]   = useState(false);
  const [error, setError]   = useState("");
  const [deleting, setDeleting] = useState(false);
  const [section, setSection] = useState(SECTIONS[0].id);
  const [target, setTarget] = useState(readTarget);
  const { lang, changeLang, t } = useLang();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  async function save() {
    setError(""); setSaved(false);
    try {
      const res = await API.put("/auth/me", { name: name.trim() });
      localStorage.setItem("nova_name", res.data.name);
      setName(res.data.name);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (err) {
      setError(apiErrorText(err, t("couldntSave")));
    }
  }

  async function deleteAccount() {
    const confirmed = window.confirm(t("confirmDeleteAccount"));
    if (!confirmed) return;

    setError(""); setDeleting(true);
    try {
      await API.delete("/auth/me");
      localStorage.removeItem("nova_token");
      localStorage.removeItem("nova_name");
      localStorage.removeItem("nova_role");
      localStorage.removeItem("nova_email");
      navigate("/login");
    } catch (err) {
      setError(apiErrorText(err, t("couldntDeleteAccount")));
      setDeleting(false);
    }
  }

  function jump(e, id) {
    e.preventDefault();
    setSection(id);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function pickTarget(level) {
    setTarget(level);
    try { localStorage.setItem(TARGET_KEY, String(level)); } catch { /* not remembered */ }
  }

  return (
    <div style={{ display: "flex", minHeight: "100vh", background: "var(--bg)" }}>
      <Sidebar />
      <main className="st-page" style={{ marginLeft: "var(--sidebar-w)", flex: 1, minWidth: 0 }}>
        <p className="st-eyebrow">{t("account")}</p>
        <h1 className="st-h1">{t("settingsTitle")}</h1>
        <p className="st-lead">{t("manageAccountPrefs")}</p>

        <div className="st-layout">
          <nav className="st-nav" aria-label="Settings sections">
            {SECTIONS.map(sec => (
              <a key={sec.id} href={`#${sec.id}`} className={section === sec.id ? "on" : ""} aria-current={section === sec.id || undefined} onClick={e => jump(e, sec.id)}>
                <svg viewBox="0 0 24 24" aria-hidden="true">{sec.icon}</svg>{sec.label || t(sec.key)}
              </a>
            ))}
          </nav>

          <div className="st-main">
            <div className="st-card st-hero" id="st-profile">
              <span className="st-av" aria-hidden="true">{name[0]?.toUpperCase()}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <b className="st-name">{name}</b>
                <div className="st-muted">{t("student")} · TOPIK II · Goal Level {target}</div>
              </div>
            </div>
            <div className="st-card st-group">
              <div className="st-row">
                <div><b>{t("displayName")}</b><p>Shown to classmates and teachers</p></div>
                <input className="st-field" value={name} onChange={e => setName(e.target.value)} aria-label={t("displayName")} />
              </div>
              <div className="st-row">
                <div><b>Email</b><p>Used to sign in and for exam alerts</p></div>
                <input className="st-field" placeholder="your@email.com" type="email" aria-label="Email" />
              </div>
            </div>

            <h2 className="st-sec" id="st-prefs">{t("appLanguage")}</h2>
            <div className="st-card st-group">
              <div className="st-row">
                <div><b>{t("appLanguage")}</b><p>{t("languageDesc")}</p></div>
                <div className="st-seg" role="radiogroup" aria-label={t("appLanguage")}>
                  {LANGS.map(l => (
                    <button key={l.code} type="button" role="radio" aria-checked={lang === l.code} className={lang === l.code ? "on" : ""} onClick={() => changeLang(l.code)}>{l.label}</button>
                  ))}
                </div>
              </div>
              <div className="st-row">
                <div><b>{t("notifications")}</b><p>{t("notificationsDesc")}</p></div>
                <button type="button" role="switch" aria-checked={notif} aria-label={t("notifications")} className={`st-switch${notif ? " on" : ""}`} onClick={() => setNotif(!notif)}><i /></button>
              </div>
            </div>

            <h2 className="st-sec" id="st-look">{t("appearance")}</h2>
            <div className="st-card st-group">
              <div className="st-row st-col">
                <div><b>{t("appearance")}</b><p>{t("appearanceDesc")}</p></div>
                <div className="st-themes" role="radiogroup" aria-label={t("appearance")}>
                  {[{ code: "light", label: t("light") }, { code: "dark", label: t("dark") }].map(o => (
                    <button key={o.code} type="button" role="radio" aria-checked={theme === o.code} className={`st-theme${theme === o.code ? " on" : ""}`} onClick={() => { if (theme !== o.code) toggleTheme(); }}>
                      <span className={`st-mini ${o.code}`} aria-hidden="true"><i><u /><u /><u /></i><em><u /><u /><u /></em></span>
                      <span className="st-tl"><span className="st-radio" />{o.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <h2 className="st-sec" id="st-voice">{t("voiceTitle")}</h2>
            <TeacherVoiceCard cardStyle={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: "16px", padding: "20px 24px", boxShadow: "var(--shadow)" }}
              titleStyle={{ fontSize: "15.5px", fontWeight: 700, marginBottom: "12px", color: "var(--text)" }} />

            <h2 className="st-sec" id="st-goal">TOPIK Target</h2>
            <div className="st-card st-group">
              <div className="st-row">
                <div><b>Target level</b><p>Smart Drill and mock exams adjust to this level</p></div>
                <div className="st-seg" role="radiogroup" aria-label="Target level">
                  {[3, 4, 5, 6].map(level => (
                    <button key={level} type="button" role="radio" aria-checked={target === level} className={target === level ? "on" : ""} onClick={() => pickTarget(level)}>Level {level}</button>
                  ))}
                </div>
              </div>
            </div>

            <h2 className="st-sec" id="st-account">{t("account")}</h2>
            <div className="st-card st-group">
              <div className="st-row">
                <div><b>{t("currentPassword")}</b></div>
                <input className="st-field" type="password" placeholder="••••••••" aria-label={t("currentPassword")} />
              </div>
              <div className="st-row">
                <div><b>{t("newPassword")}</b><p>At least 8 characters</p></div>
                <input className="st-field" type="password" placeholder="••••••••" aria-label={t("newPassword")} />
              </div>
              <div className="st-row st-end">
                {error && <span className="st-err" role="alert"><Icon name="alert" size="1em" /> {error}</span>}
                {saved && <span className="st-ok" role="status"><Icon name="check-circle" size="1em" /> {t("settingsSaved")}</span>}
                <button type="button" className="st-btn primary" onClick={save}>{t("saveChanges")}</button>
              </div>
            </div>
            <div className="st-card st-group st-danger">
              <div className="st-row">
                <div><b>{t("dangerZone")}</b><p>Removes your classes, drills and history. This can't be undone.</p></div>
                <button type="button" className="st-btn danger" onClick={deleteAccount} disabled={deleting}>
                  {deleting ? t("deletingAccount") : t("deleteAccountBtn")}
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
