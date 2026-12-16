import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import Sidebar from "../../components/Sidebar";
import API from "../../services/api";
import "./dashboard.css";
import Icon from "../../components/Icon";

export default function Classroom() {
  const navigate = useNavigate();
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null); // null | "getstarted" | "join" | "create"
  const [joinCode, setJoinCode] = useState("");
  const [createForm, setCreateForm] = useState({ name: "", subject: "", description: "" });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => { loadClasses(); }, []);

  async function loadClasses() {
    try {
      setLoading(true);
      const { data } = await API.get("/classroom/classes");
      setClasses(data.classes || data || []);
    } catch (err) {
      console.error("Failed to load classes:", err);
    } finally {
      setLoading(false);
    }
  }

  async function handleJoin() {
    if (!joinCode.trim()) return;
    setSubmitting(true); setError("");
    try {
      await API.post("/classroom/classes/join", { code: joinCode.trim() });
      closeModal(); loadClasses();
    } catch (err) {
      setError(err.response?.data?.message || "Class not found. Check the code.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreate() {
    if (!createForm.name.trim()) return;
    setSubmitting(true); setError("");
    try {
      await API.post("/classroom/classes", createForm);
      closeModal(); loadClasses();
    } catch (err) {
      setError(err.response?.data?.message || "Failed to create class.");
    } finally {
      setSubmitting(false);
    }
  }

  function closeModal() {
    setModal(null); setError("");
    setJoinCode("");
    setCreateForm({ name: "", subject: "", description: "" });
  }

  const teaching = classes.filter(c => c.my_role === "teacher");
  const enrolled = classes.filter(c => c.my_role === "student");
  const banners = ["b1", "b2", "b3"];
  const card = (cls, idx) => {
    const isTeacher = cls.my_role === "teacher";
    const count = cls.student_count || 0;
    return (
      <div key={cls.id} role="link" tabIndex={0} className="db-card db-class" onClick={() => navigate(`/classroom/${cls.id}`)}
        onKeyDown={e => { if (e.key === "Enter") navigate(`/classroom/${cls.id}`); }}>
        <div className={`db-banner ${banners[idx % 3]}`}>
          <b>{cls.name}</b>
          <small>{cls.subject || "General"}</small>
          <span className="db-teacher" aria-hidden="true">{(cls.teacher_name || "T")[0].toUpperCase()}</span>
        </div>
        <div className="db-class-body">{cls.teacher_name || "Teacher"}{isTeacher && cls.code ? <> · <span className="cr-code">{cls.code}</span></> : null}</div>
        <div className="db-class-foot">
          <span className={`db-tag ${isTeacher ? "teach" : "learn"}`}>{isTeacher ? "Teacher" : "Student"}</span>
          <span>{count} student{count !== 1 ? "s" : ""}</span>
        </div>
      </div>
    );
  };

  return (
    <div style={{ display: "flex", minHeight: "100vh", background: "var(--bg)" }}>
      <Sidebar />
      <main className="db-page" style={{ marginLeft: "var(--sidebar-w)", flex: 1, minWidth: 0, padding: "34px 40px 64px", boxSizing: "border-box" }}>
        <div className="db-head">
          <div>
            <p className="cr-eyebrow">Classroom</p>
            <h1 className="db-h1">My Classes</h1>
            <p className="db-sub">Manage your classes and course materials</p>
          </div>
          <div className="cr-join">
            <input className="cr-field" value={joinCode} placeholder="Invite code" aria-label="Invite code"
              onChange={e => setJoinCode(e.target.value.toUpperCase())} onKeyDown={e => e.key === "Enter" && handleJoin()} />
            <button type="button" className="db-btn primary" onClick={handleJoin} disabled={submitting || !joinCode.trim()}>{submitting && !modal ? "Joining..." : "Join"}</button>
            <button type="button" className="db-btn line" onClick={() => { setModal("create"); setError(""); }}>+ Create</button>
          </div>
        </div>
        {error && !modal && <p className="cr-error" role="alert">{error}</p>}

        {loading ? (
          <p className="db-empty" style={{ textAlign: "center", padding: "80px 0" }}>Loading classes...</p>
        ) : (
          <>
            {teaching.length > 0 && (
              <section className="cr-sec">
                <h2 className="cr-label">Teaching <span>{teaching.length}</span></h2>
                <div className="db-classes cr-grid">{teaching.map((cls, i) => card(cls, i))}</div>
              </section>
            )}
            {enrolled.length > 0 && (
              <section className="cr-sec">
                <h2 className="cr-label">Enrolled <span>{enrolled.length}</span></h2>
                <div className="db-classes cr-grid">{enrolled.map((cls, i) => card(cls, i + teaching.length))}</div>
              </section>
            )}
            <div className="db-classes cr-grid">
              <button type="button" className="db-card db-class db-join" onClick={() => setModal("getstarted")}>
                <span aria-hidden="true">＋</span>Join or Create Class
              </button>
            </div>
            {classes.length === 0 && <p className="db-empty" style={{ textAlign: "center", marginTop: "12px" }}>No classes yet. Enter an invite code above, or create a class.</p>}
          </>
        )}
      </main>

      {/* Modal overlay */}
      {modal && (
        <div style={overlay} onClick={closeModal}>
          <div onClick={e => e.stopPropagation()} style={modalBox}>

            {/* GET STARTED */}
            {modal === "getstarted" && (
              <div style={{ textAlign: "center" }}>
                <h2 style={{ fontSize: "22px", fontWeight: 700, color: "var(--text)", margin: "0 0 8px" }}>Get Started</h2>
                <p style={{ fontSize: "14px", color: "var(--text-muted)", marginBottom: "32px" }}>
                  Join an existing class or create your own.
                </p>
                <div style={{ display: "flex", flexDirection: "column", gap: "12px", marginBottom: "20px" }}>
                  <button style={btnPrimary} onClick={() => { setModal("join"); setError(""); }}>
                    Join a Class →
                  </button>
                  <button style={btnOutline} onClick={() => { setModal("create"); setError(""); }}>
                    + Create a Class
                  </button>
                </div>
                <button onClick={closeModal} style={{ background: "none", border: "none", color: "var(--text-faint)", fontSize: "14px", cursor: "pointer" }}>
                  Cancel
                </button>
              </div>
            )}

            {/* JOIN A CLASS */}
            {modal === "join" && (
              <div>
                <div style={{ textAlign: "center", marginBottom: "24px" }}>
                  <div style={{ fontSize: "52px", marginBottom: "10px" }}><Icon name="graduation-cap" size="1em" /></div>
                  <h2 style={{ fontSize: "20px", fontWeight: 700, color: "var(--text)", margin: "0 0 6px" }}>
                    Join a Class
                  </h2>
                  <p style={{ fontSize: "13px", color: "var(--text-muted)" }}>
                    Enter the class code provided by your teacher.
                  </p>
                </div>
                <label style={labelStyle}>Class Code</label>
                <input
                  value={joinCode}
                  onChange={e => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="e.g. ABC-123"
                  style={inputStyle}
                  onKeyDown={e => e.key === "Enter" && handleJoin()}
                  autoFocus
                />
                {error && <p style={{ color: "#ef4444", fontSize: "13px", margin: "8px 0 0" }}>{error}</p>}
                <div style={{ display: "flex", gap: "10px", marginTop: "20px" }}>
                  <button onClick={() => { setModal("getstarted"); setError(""); }} style={{ ...btnOutline, flex: 1 }}>
                    ← Back
                  </button>
                  <button
                    onClick={handleJoin}
                    disabled={submitting || !joinCode.trim()}
                    style={{ ...btnPrimary, flex: 1, opacity: (!joinCode.trim() || submitting) ? 0.6 : 1 }}
                  >
                    {submitting ? "Joining..." : "Join Class →"}
                  </button>
                </div>
              </div>
            )}

            {/* CREATE A CLASS */}
            {modal === "create" && (
              <div>
                <div style={{ textAlign: "center", marginBottom: "24px" }}>
                  <div style={{ fontSize: "52px", marginBottom: "10px" }}><Icon name="library" size="1em" /></div>
                  <h2 style={{ fontSize: "20px", fontWeight: 700, color: "var(--text)", margin: "0 0 6px" }}>
                    Create a Class
                  </h2>
                  <p style={{ fontSize: "13px", color: "var(--text-muted)" }}>
                    Set up your classroom in seconds.
                  </p>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: "14px", marginBottom: "4px" }}>
                  <div>
                    <label style={labelStyle}>Class Name *</label>
                    <input
                      value={createForm.name}
                      onChange={e => setCreateForm(f => ({ ...f, name: e.target.value }))}
                      placeholder="e.g. Java Programming 101"
                      style={inputStyle}
                      autoFocus
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Subject</label>
                    <input
                      value={createForm.subject}
                      onChange={e => setCreateForm(f => ({ ...f, subject: e.target.value }))}
                      placeholder="e.g. Computer Science"
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Description</label>
                    <textarea
                      value={createForm.description}
                      onChange={e => setCreateForm(f => ({ ...f, description: e.target.value }))}
                      placeholder="Brief class description..."
                      style={{ ...inputStyle, height: "72px", resize: "none" }}
                    />
                  </div>
                </div>
                {error && <p style={{ color: "#ef4444", fontSize: "13px", margin: "8px 0 0" }}>{error}</p>}
                <div style={{ display: "flex", gap: "10px", marginTop: "20px" }}>
                  <button onClick={() => { setModal("getstarted"); setError(""); }} style={{ ...btnOutline, flex: 1 }}>
                    ← Back
                  </button>
                  <button
                    onClick={handleCreate}
                    disabled={submitting || !createForm.name.trim()}
                    style={{ ...btnPrimary, flex: 1, opacity: (!createForm.name.trim() || submitting) ? 0.6 : 1 }}
                  >
                    {submitting ? "Creating..." : "Create Class →"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// Styles (modals)
const overlay = {
  position: "fixed", inset: 0,
  background: "rgba(0,0,0,0.5)",
  display: "flex", alignItems: "center", justifyContent: "center",
  zIndex: 1000,
};

const modalBox = {
  background: "var(--surface)",
  borderRadius: "16px",
  padding: "32px",
  width: "400px",
  maxWidth: "92vw",
};

const btnPrimary = {
  background: "var(--primary)", color: "var(--primary-ink)",
  padding: "11px 20px", borderRadius: "10px",
  fontSize: "14px", fontWeight: 600, border: "none",
  cursor: "pointer", width: "100%",
};

const btnOutline = {
  background: "var(--surface)", color: "var(--primary)",
  padding: "11px 20px", borderRadius: "10px",
  fontSize: "14px", fontWeight: 600,
  border: "2px solid var(--primary)", cursor: "pointer", width: "100%",
};

const labelStyle = {
  display: "block", fontSize: "13px", fontWeight: 600,
  color: "var(--text-muted)", marginBottom: "6px",
};

const inputStyle = {
  width: "100%", padding: "10px 14px", borderRadius: "8px",
  border: "1px solid var(--border)", fontSize: "14px", outline: "none",
  boxSizing: "border-box", background: "var(--surface)", color: "var(--text)",
};
