// 쓰기 클리닉 (TOPIK II writing 51–54) inside TOPIK Hub: pick a round and question, write in the 원고지, and work through
// the AI coach steps. Ported from the K-Mate project; the coach runs on this backend (/api/topik/writing).
import { useEffect, useState } from "react";
import Sidebar from "../../../components/Sidebar";
import { WritingClinic } from "./WritingClinic";
import { loadWritingQuestions } from "./writingApi";
import "./writingClinic.css";

export default function WritingClinicPage() {
  const [state, setState] = useState({ status: "loading", items: [] });

  useEffect(() => {
    let active = true;
    loadWritingQuestions()
      .then(items => { if (active) setState({ status: "ready", items }); })
      .catch(() => { if (active) setState({ status: "error", items: [] }); });
    return () => { active = false; };
  }, []);

  return (
    <div style={{ display: "flex", minHeight: "100vh", background: "var(--bg)" }}>
      <Sidebar />
      <main style={{ marginLeft: "var(--sidebar-w)", flex: 1, minWidth: 0, padding: "34px 40px 48px" }}>
        <div className="wc-page">
          <header className="wc-head">
            <h1 className="wc-h1">Writing Clinic</h1>
            <p className="wc-sub">
              TOPIK II 쓰기 51~54번. 빈칸 채우기, 도표 분석, 논술을 원고지에 직접 쓰고 AI 코치와 단계별로 고쳐 보세요.
            </p>
          </header>

          {state.status === "loading" && <p className="wc-status" role="status">문제를 불러오는 중…</p>}
          {state.status === "error" && (
            <p className="wc-alert" role="alert">쓰기 문제를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p>
          )}
          {state.status === "ready" && (state.items.length
            ? <WritingClinic questions={state.items} />
            : <p className="wc-status">아직 등록된 쓰기 문제가 없습니다.</p>)}
        </div>
      </main>
    </div>
  );
}
