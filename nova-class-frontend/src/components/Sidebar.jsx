import { useEffect, useLayoutEffect, useRef, useState } from "react";
import "./mobile-nav.css";
import "./sidebar.css";
import { NavLink, useNavigate, useLocation } from "react-router-dom";
import { useLang } from "../LanguageContext";
import { useTheme } from "../ThemeContext";
import MobileQrModal from "./MobileQrModal";
import Icon from "./Icon";

// The app's left bar (design: novaclass-prototype.html). It folds to icons only (the choice is remembered) and
// publishes its width as --sidebar-w, which every page uses as its left margin. Settings is not in the menu:
// it opens from the profile row, next to Logout.
// On K_MATE (`chats` given) the menu turns into the chat list, with the pages as icons at the bottom.
const FOLD_KEY = "nova_side_folded";
const HUB_ITEMS = [
  { path: "/topik-hub/grammar",     key: "hubGrammar" },
  { path: "/topik-hub/booster",     key: "hubBooster" },
  { path: "/topik-hub/smart-drill", key: "hubSmartDrill" },
  { path: "/topik-hub/writing",     key: "hubWriting" },
  { path: "/exam",                  key: "hubOldQuestions" },
];

const ICONS = {
  dashboard: <><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></>,
  classroom: <><path d="M3 9l9-5 9 5-9 5z" /><path d="M7 11v5c3 2 7 2 10 0v-5" /></>,
  kmate: <><path d="M4 5h16v11H9l-5 4z" /><path d="M8 10h8" /></>,
  hub: <><path d="M5 4h11l3 3v13H5z" /><path d="M9 11h6M9 15h4" /></>,
  chev: <path d="M9 6l6 6-6 6" />,
  fold: <><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M9 4v16M15 10l-2 2 2 2" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" /></>,
  logout: <path d="M15 4h3a2 2 0 012 2v12a2 2 0 01-2 2h-3M10 16l-4-4 4-4M6 12h10" />,
  up: <path d="M6 15l6-6 6 6" />,
  moon: <path d="M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z" />,
  sun: <><circle cx="12" cy="12" r="4.5" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  qr: <><rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="3" y="14" width="7" height="7" /><path d="M14 14h3v3h-3zM20 14v7M14 20h3" /></>,
};
const Svg = ({ name, className }) => <svg className={className} viewBox="0 0 24 24" aria-hidden="true">{ICONS[name]}</svg>;

function readFolded() {
  try { return localStorage.getItem(FOLD_KEY) === "1"; } catch { return false; }
}

export default function Sidebar({ chats }) {
  const navigate = useNavigate();
  const name = localStorage.getItem("nova_name") || "Student";
  const role = localStorage.getItem("nova_role") || "student";
  const { t } = useLang();
  const { theme, toggleTheme } = useTheme();
  const { pathname } = useLocation();
  const inHub = HUB_ITEMS.some(h => pathname === h.path || pathname.startsWith(`${h.path}/`));
  const [hubOpen, setHubOpen] = useState(inHub);
  const [qrOpen, setQrOpen] = useState(false);
  const [meOpen, setMeOpen] = useState(false);
  const [folded, setFolded] = useState(readFolded);
  const footRef = useRef(null);
  // On phones the sidebar is a drawer; close it whenever the page changes.
  const [navOpen, setNavOpen] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setNavOpen(false); setMeOpen(false); }, [pathname]);

  useLayoutEffect(() => {
    document.documentElement.style.setProperty("--sidebar-w", folded ? "76px" : "260px");
  }, [folded]);

  // The profile menu closes on a click elsewhere or Escape.
  useEffect(() => {
    if (!meOpen) return undefined;
    const onDown = e => { if (footRef.current && !footRef.current.contains(e.target)) setMeOpen(false); };
    const onKey = e => { if (e.key === "Escape") setMeOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [meOpen]);

  function toggleFold() {
    setFolded(f => {
      try { localStorage.setItem(FOLD_KEY, f ? "0" : "1"); } catch { /* the choice just is not remembered */ }
      return !f;
    });
  }

  function logout() {
    ["nova_token", "nova_name", "nova_role", "nova_email"].forEach(key => localStorage.removeItem(key));
    navigate("/login");
  }

  const tip = text => (folded ? text : undefined);
  const roleLabel = role.charAt(0).toUpperCase() + role.slice(1);
  const pageLinks = [
    { path: "/", icon: "dashboard", key: "dashboard" },
    { path: "/classroom", icon: "classroom", key: "classroom" },
    { path: "/kmate", icon: "kmate", key: "kmate" },
  ];

  return (
    <>
    <button type="button" className="nova-menu-btn" aria-label="메뉴 열기" aria-expanded={navOpen} onClick={() => setNavOpen(o => !o)}><Icon name="menu" size="1em" /></button>
    {navOpen && <div className="nova-nav-backdrop" onClick={() => setNavOpen(false)} />}
    <aside className={`nova-sidebar nsb${folded ? " folded" : ""}${chats ? " chats" : ""}${navOpen ? " open" : ""}`}>
      <div className="nsb-brand">
        <span className="nsb-mark" aria-hidden="true">N</span>
        <div className="nsb-brand-text"><b>Nova Class</b><small>Educational Portal</small></div>
        <button type="button" className="nsb-fold" onClick={toggleFold} aria-expanded={!folded}
          aria-label={folded ? t("coachExpand") : t("coachCollapse")} title={folded ? t("coachExpand") : t("coachCollapse")}>
          <Svg name="fold" />
        </button>
      </div>

      {chats ? (
        <div className="nsb-chats" aria-label="K_MATE chats">
          <button type="button" className="nsb-new" onClick={chats.onNew} data-tip={tip(t("sideNewChat"))} aria-label={t("sideNewChat")}>
            <Icon name="plus" size={18} /><span className="nsb-new-t">{t("sideNewChat")}</span>
          </button>
          <p className="nsb-label">{t("sideHistory")}</p>
          <div className="nsb-hist">
            {chats.items.length === 0 && <p className="nsb-empty">—</p>}
            {chats.items.map(c => (
              <div key={c.id} className={`nsb-row${c.id === chats.activeId ? " on" : ""}`}>
                <button type="button" className="nsb-pick" aria-current={c.id === chats.activeId || undefined}
                  onClick={() => chats.onPick(c.id)} title={c.title} disabled={chats.busy}>{c.title}</button>
                {chats.onDelete && (
                  <button type="button" className="nsb-del" onClick={() => chats.onDelete(c.id)} disabled={chats.busy}
                    aria-label={`${t("coachDeleteChat")}: ${c.title}`} title={t("coachDeleteChat")}>
                    <Icon name="trash" size={15} />
                  </button>
                )}
              </div>
            ))}
          </div>
          <nav className="nsb-icons" aria-label="Pages">
            {[pageLinks[0], pageLinks[1], { path: HUB_ITEMS[0].path, icon: "hub", key: "topikHub" }].map(p => (
              <NavLink key={p.path} to={p.path} end={p.path === "/"} aria-label={t(p.key)} title={folded ? undefined : t(p.key)} data-tip={tip(t(p.key))}>
                <Svg name={p.icon} />
              </NavLink>
            ))}
          </nav>
        </div>
      ) : (
        <nav className="nsb-menu" aria-label="Menu">
          {pageLinks.map(p => (
            <NavLink key={p.path} to={p.path} end={p.path === "/"} className={({ isActive }) => `nsb-item${isActive ? " active" : ""}`}
              aria-label={folded ? t(p.key) : undefined} data-tip={tip(t(p.key))}>
              <Svg name={p.icon} /><span className="nsb-text">{t(p.key)}</span>
            </NavLink>
          ))}
          <div className="nsb-hub">
            <button type="button" className={`nsb-item${inHub ? " hub-on" : ""}`} aria-expanded={hubOpen || inHub}
              aria-label={folded ? t("topikHub") : undefined} onClick={() => setHubOpen(o => !o)} data-tip={tip(t("topikHub"))}>
              <Svg name="hub" /><span className="nsb-text">{t("topikHub")}</span><Svg name="chev" className="nsb-chev" />
            </button>
            {(hubOpen || inHub || folded) && (
              <div className="nsb-sub">
                <span className="nsb-sub-title">{t("topikHub")}</span>
                {HUB_ITEMS.map(sub => (
                  <NavLink key={sub.path} to={sub.path} className={({ isActive }) => `nsb-item${isActive ? " active" : ""}`}>{t(sub.key)}</NavLink>
                ))}
              </div>
            )}
          </div>
        </nav>
      )}

      <div className="nsb-foot" ref={footRef}>
        {meOpen && (
          <div className="nsb-pop" role="menu">
            <button type="button" role="menuitem" onClick={() => navigate("/settings")}><Svg name="settings" />{t("sideAccount")}</button>
            <button type="button" role="menuitem" className="nsb-logout" onClick={logout}><Svg name="logout" />{t("logout")}</button>
          </div>
        )}
        <button type="button" className="nsb-me" aria-haspopup="menu" aria-expanded={meOpen} onClick={() => setMeOpen(o => !o)}
          aria-label={folded ? name : undefined} data-tip={tip(name)}>
          <span className="nsb-avatar" aria-hidden="true">{name[0]?.toUpperCase()}</span>
          <span className="nsb-me-t"><b>{name}</b><small>{roleLabel} · TOPIK II</small></span>
          <Svg name="up" className="nsb-me-chev" />
        </button>
        <div className="nsb-btns">
          <button type="button" onClick={toggleTheme} aria-label="Dark Mode" data-tip={tip(t("sideTheme"))}>
            <Svg name={theme === "dark" ? "sun" : "moon"} /><span>{t("sideTheme")}</span>
          </button>
          <button type="button" onClick={() => setQrOpen(true)} aria-label="모바일 QR" aria-haspopup="dialog" data-tip={tip("QR")}>
            <Svg name="qr" /><span>QR</span>
          </button>
        </div>
      </div>
      <MobileQrModal open={qrOpen} onClose={() => setQrOpen(false)} />
    </aside>
    </>
  );
}
