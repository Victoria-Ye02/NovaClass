// Shared inline styles and small formatters for the ClassDetail page (kept out of the component file so fast refresh works).

export function extLabel(ext) {
  const e = (ext || "").toLowerCase();
  if (e === "pdf") return "PDF";
  if (["png", "jpg", "jpeg", "webp", "gif"].includes(e)) return "Image";
  if (e === "docx" || e === "doc") return "Word";
  if (e === "pptx" || e === "ppt") return "PowerPoint";
  return "File";
}

export const btnStyle = { background: "var(--primary)", color: "var(--primary-ink)", border: "none", borderRadius: "10px", padding: "12px 24px", fontSize: "14px", fontWeight: 600, cursor: "pointer", width: "100%" };

export function formatDate(dateStr) {
  if (!dateStr) return "";
  return new Date(dateStr).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

// ── Styles ──
export const layout = { display: "flex", minHeight: "100vh", background: "var(--bg)" };

export const topHeader = {
  background: "var(--surface)", borderBottom: "1px solid var(--border)",
  padding: "14px 28px", display: "flex", alignItems: "center",
  justifyContent: "space-between", position: "sticky", top: 0, zIndex: 50,
};

export const backBtn = {
  background: "none", border: "none", cursor: "pointer",
  fontSize: "18px", color: "var(--text-muted)", padding: "4px 8px",
};

export const tabBtn = (active) => ({
  padding: "8px 18px", borderRadius: "8px", border: "none",
  fontSize: "14px", fontWeight: 600, cursor: "pointer",
  background: active ? "var(--primary)" : "transparent",
  color: active ? "#fff" : "var(--text-muted)",
});

export const avatarSm = {
  width: "36px", height: "36px", borderRadius: "50%",
  background: "var(--border)", display: "flex", alignItems: "center",
  justifyContent: "center", fontSize: "14px", fontWeight: 700, color: "var(--text-muted)",
};

export const announceCard = {
  background: "var(--surface)", border: "1px solid var(--border)",
  borderRadius: "12px", padding: "16px 20px", marginBottom: "20px",
};

export const announceTextarea = {
  flex: 1, border: "none", outline: "none", fontSize: "14px",
  color: "var(--text-muted)", resize: "none", background: "transparent",
  fontFamily: "inherit", lineHeight: 1.6,
};

export const postBtn = {
  background: "var(--primary)", color: "var(--primary-ink)", border: "none",
  borderRadius: "8px", padding: "8px 20px", fontSize: "13px",
  fontWeight: 600, cursor: "pointer",
};

export const postCard = {
  background: "var(--surface)", border: "1px solid var(--border)",
  borderRadius: "12px", padding: "20px", marginBottom: "16px",
};

export const matPostCard = {
  background: "var(--bg)", border: "1px solid var(--border)",
  borderRadius: "10px", padding: "14px 16px", marginBottom: "4px",
};

export const dlBtn = {
  background: "var(--primary)", color: "var(--primary-ink)", textDecoration: "none",
  borderRadius: "8px", padding: "7px 14px", fontSize: "13px",
  fontWeight: 600, flexShrink: 0,
};

export const commentToggle = {
  background: "none", border: "none", cursor: "pointer",
  fontSize: "13px", color: "var(--text-muted)", fontWeight: 500, padding: "4px 0",
};

export const commentRow = {
  display: "flex", gap: "10px", marginBottom: "10px", alignItems: "flex-start",
};

export const commentAvatar = {
  width: "28px", height: "28px", borderRadius: "50%", background: "var(--border)",
  display: "flex", alignItems: "center", justifyContent: "center",
  fontSize: "12px", fontWeight: 700, color: "var(--text-muted)", flexShrink: 0,
};

export const commentBubble = {
  background: "var(--surface-alt)", borderRadius: "12px", padding: "8px 12px",
  fontSize: "13px", color: "var(--text-muted)", flex: 1,
};

export const commentInput = {
  flex: 1, padding: "8px 14px", borderRadius: "20px",
  border: "1px solid var(--border)", fontSize: "13px", outline: "none",
  color: "var(--text)", background: "var(--surface)",
};

export const sendBtn = {
  background: "var(--primary)", color: "var(--primary-ink)", border: "none",
  borderRadius: "50%", width: "32px", height: "32px",
  display: "flex", alignItems: "center", justifyContent: "center",
  cursor: "pointer", fontSize: "16px", flexShrink: 0,
};

export const aiCard = {
  background: "linear-gradient(135deg, var(--primary), var(--primary))",
  borderRadius: "14px", padding: "20px",
};

export const aiBtn = {
  marginTop: "14px", background: "var(--surface)", color: "var(--primary)",
  border: "none", borderRadius: "8px", padding: "8px 16px",
  fontSize: "13px", fontWeight: 600, cursor: "pointer", width: "100%",
};

export const sideCard = {
  background: "var(--surface)", border: "1px solid var(--border)",
  borderRadius: "14px", padding: "16px 20px",
};

// ── Facebook-style stream styles ──
export const fbPostCard = {
  background: "var(--surface)", border: "1px solid var(--border)",
  borderRadius: "16px", overflow: "hidden", marginBottom: "14px",
};

export const fbPinnedCard = {
  borderColor: "rgba(79,70,229,0.3)",
  background: "var(--surface)",
};

export const fbAvatar = {
  width: "40px", height: "40px", borderRadius: "50%",
  background: "linear-gradient(135deg, var(--primary), var(--primary))",
  display: "flex", alignItems: "center", justifyContent: "center",
  color: "#fff", fontSize: "15px", fontWeight: 700,
  boxShadow: "0 0 0 2px var(--surface), 0 0 0 4px rgba(79,70,229,0.2)",
};

export const fbAvatarSm = {
  width: "32px", height: "32px", borderRadius: "50%",
  background: "var(--border)", display: "flex", alignItems: "center",
  justifyContent: "center", fontSize: "12px", fontWeight: 700, color: "var(--text-muted)",
};

export const fbTeacherBadge = {
  fontSize: "9px", fontWeight: 700, padding: "2px 8px", borderRadius: "999px",
  letterSpacing: "0.03em", background: "rgba(79,70,229,0.12)", color: "var(--primary)",
};

export const fbStudentBadge = {
  fontSize: "9px", fontWeight: 700, padding: "2px 8px", borderRadius: "999px",
  letterSpacing: "0.03em", background: "rgba(8,145,178,0.12)", color: "#0891B2",
};

export const fbMaterialBadge = {
  fontSize: "9px", fontWeight: 700, padding: "2px 8px", borderRadius: "999px",
  background: "var(--primary-tint)", color: "var(--primary)",
};

export const fbMenu = {
  position: "absolute", right: 0, top: "38px", zIndex: 100,
  background: "var(--surface)", border: "1px solid var(--border)",
  borderRadius: "14px", boxShadow: "0 8px 32px rgba(0,0,0,0.12)",
  padding: "6px", minWidth: "170px",
};

export const fbMenuItem = {
  display: "flex", alignItems: "center", gap: "8px", width: "100%",
  padding: "9px 12px", borderRadius: "9px", background: "none", border: "none",
  cursor: "pointer", fontSize: "12.5px", fontWeight: 500, color: "var(--text)",
  textAlign: "left",
};

export const fbActionBtn = {
  flex: 1, display: "flex", alignItems: "center", justifyContent: "center",
  gap: "7px", padding: "8px", borderRadius: "10px", background: "none", border: "none",
  cursor: "pointer", fontSize: "12px", fontWeight: 600, color: "var(--text-muted)",
};

export const fbCommentBubble = {
  background: "var(--surface-alt)", borderRadius: "14px", padding: "8px 12px", flex: 1,
};

export const fbCommentInput = {
  flex: 1, background: "var(--surface-alt)", borderRadius: "999px",
  padding: "8px 16px", fontSize: "12px", color: "var(--text)",
  border: "none", outline: "none",
};

// Composer card for stream
export const fbComposerCard = {
  background: "var(--surface)", border: "1px solid var(--border)",
  borderRadius: "16px", padding: "20px 22px", marginBottom: "16px",
  boxShadow: "0 1px 4px rgba(0,0,0,0.06)",
};

export const fbComposerInput = {
  flex: 1, background: "var(--surface-alt)", borderRadius: "12px",
  padding: "14px 20px", fontSize: "14px", color: "var(--text-muted)",
  border: "1.5px solid var(--border)", outline: "none", cursor: "text",
  minHeight: "48px", display: "flex", alignItems: "center",
};

export const banner = {
  background: "linear-gradient(135deg, var(--primary), var(--primary))",
  borderRadius: "14px", padding: "24px 28px",
  display: "flex", justifyContent: "space-between",
  alignItems: "center", marginBottom: "24px",
};

export const newMatBtn = {
  background: "var(--surface)", color: "var(--primary)", border: "none",
  borderRadius: "8px", padding: "10px 20px", fontSize: "13px",
  fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap",
};

export const weekLabel = {
  fontSize: "12px", fontWeight: 700, color: "var(--text-faint)",
  textTransform: "uppercase", letterSpacing: "1px", padding: "14px 0 6px",
};

export const matRow = {
  display: "flex", justifyContent: "space-between", alignItems: "center",
  padding: "14px 18px", background: "var(--surface)", border: "1px solid var(--border)",
  borderRadius: "10px", marginBottom: "3px", cursor: "pointer",
};

export const matIcon = {
  width: "36px", height: "36px", borderRadius: "8px",
  background: "var(--primary-tint)", display: "flex", alignItems: "center",
  justifyContent: "center", fontSize: "16px", flexShrink: 0,
};

export const fileChip = {
  display: "flex", alignItems: "center", gap: "8px",
  background: "var(--surface)", border: "1px solid var(--border)", borderRadius: "8px",
  padding: "8px 14px", fontSize: "13px", color: "var(--text-muted)",
  textDecoration: "none", maxWidth: "100%", boxSizing: "border-box",
};

export const fab = {
  position: "fixed", bottom: "32px", right: "32px",
  width: "56px", height: "56px", borderRadius: "50%",
  background: "var(--primary)", color: "var(--primary-ink)", fontSize: "28px",
  border: "none", cursor: "pointer",
  boxShadow: "0 4px 16px color-mix(in srgb, var(--primary) 35%, transparent)",
  display: "flex", alignItems: "center", justifyContent: "center",
};

export const sectionHead = {
  fontSize: "13px", fontWeight: 700, color: "var(--primary)",
  textTransform: "uppercase", letterSpacing: "1px", margin: "0 0 12px",
};

export const memberRow = {
  display: "flex", alignItems: "center", gap: "12px",
  padding: "12px 16px", background: "var(--surface)", borderRadius: "10px",
  border: "1px solid var(--border)", marginBottom: "4px",
};

export const memberAvatar = {
  width: "40px", height: "40px", borderRadius: "50%",
  background: "var(--border)", color: "var(--text-muted)", display: "flex",
  alignItems: "center", justifyContent: "center",
  fontSize: "16px", fontWeight: 700, flexShrink: 0,
};

export const overlayStyle = {
  position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)",
  display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000,
};

export const modalStyle = {
  background: "var(--surface)", borderRadius: "16px", padding: "28px",
  width: "420px", maxWidth: "92vw",
};

export const btnPrimary = {
  background: "var(--primary)", color: "var(--primary-ink)", padding: "11px 20px",
  borderRadius: "10px", fontSize: "14px", fontWeight: 600,
  border: "none", cursor: "pointer", width: "100%",
};

export const btnOutline = {
  background: "var(--surface)", color: "var(--text-muted)", padding: "11px 20px",
  borderRadius: "10px", fontSize: "14px", fontWeight: 600,
  border: "1px solid var(--border)", cursor: "pointer", width: "100%",
};

export const lbl = { display: "block", fontSize: "13px", fontWeight: 600, color: "var(--text-muted)", marginBottom: "6px" };
export const inp = { width: "100%", padding: "10px 14px", borderRadius: "8px", border: "1px solid var(--border)", fontSize: "14px", outline: "none", boxSizing: "border-box", color: "var(--text)", background: "var(--surface)" };

export const aiMentorPanel = {
  background: "var(--surface)", border: "1px solid var(--border)",
  borderRadius: "16px", padding: "20px",
  position: "sticky", top: "80px",
};

export const aiAvatarStyle = {
  width: "44px", height: "44px", borderRadius: "12px",
  background: "linear-gradient(135deg, var(--primary), var(--primary))",
  display: "flex", alignItems: "center", justifyContent: "center", fontSize: "20px",
};

export const aiFeatureCard = {
  borderRadius: "12px", padding: "14px 16px",
  marginBottom: "10px", cursor: "pointer",
  transition: "all 0.15s",
};
