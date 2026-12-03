// 쓰기 클리닉 calls to the NovaClass API (/api/topik/writing). The login token is attached by services/api.js.
import API, { API_ORIGIN } from "../../../services/api";

/** The 51–54 questions (no model answers), with each chart figure as a full URL. */
export async function loadWritingQuestions() {
  const { data } = await API.get("/topik/writing/questions");
  return (data.items || []).map(q => (q.imageUrl ? { ...q, imageUrl: `${API_ORIGIN}/api${q.imageUrl}` } : q));
}

/**
 * One coaching step. Errors come back as { error } so the panel can show them.
 * Questions 51–52 send `answers` (㉠/㉡); question 53 sends `essay`; question 54 sends `essay` and `notes` (memos).
 */
export async function requestCoach(id, stage, input, language) {
  try {
    const { data } = await API.post(`/topik/writing/${encodeURIComponent(id)}/coach`, { stage, language, ...input });
    return data;
  } catch (err) {
    if (!err.response) return { error: "AI 코치 서버에 연결하지 못했습니다." };
    return { error: err.response.data?.error || "AI 코치가 응답하지 못했습니다. 다시 시도해 주세요." };
  }
}
