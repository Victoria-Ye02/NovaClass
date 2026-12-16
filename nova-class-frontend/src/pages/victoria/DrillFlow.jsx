// Smart Drill once started: ① AI 변형 (one new question per number) → ② 약점 반복 (the question types answered wrong, "한 번 더"
// while some stay wrong) → 결과. Each answer is graded on the server the moment it is picked; the list never holds the answers.
// The session (questions, what was answered, scores) is kept per setting in sessionStorage, so a reload resumes it.
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import API from "../../services/api";
import QuizPassage from "./QuizPassage";
import Icon from "../../components/Icon";
import { MAX_NEW_PER_SET } from "./drillPlan";
import {
  DRILL_STAGES, STAGE_LABELS,
  afterCheck, canRepeat, clearSession, freshSession, goTo, loadSession, saveSession, sessionKey, stageDone, withList,
} from "./drillSession";

const LETTERS = ["A", "B", "C", "D"];
const MARKS = ["①", "②"];
const optionText = text => String(text || "").replace(/^\s*[A-D][).:]\s*/, "");
const errorText = err => err?.response?.data?.error || "문제를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.";

function StageTrack({ stage, skipped }) {
  const current = stage === "done" ? DRILL_STAGES.length : DRILL_STAGES.indexOf(stage);
  return (
    <ol className="sd-steps" aria-label="Smart Drill 단계">
      {DRILL_STAGES.map((key, i) => {
        const state = key === "review" && skipped ? "건너뜀" : i < current ? "완료" : i === current ? "진행 중" : "대기";
        return (
          <li key={key} data-state={state} aria-current={state === "진행 중" ? "step" : undefined} aria-label={`${i + 1}단계 ${STAGE_LABELS[key]}, ${state}`}>
            <span className="sd-step-n" aria-hidden="true">{state === "완료" ? <Icon name="checkmark" size={13} /> : i + 1}</span>
            {STAGE_LABELS[key]}
          </li>
        );
      })}
    </ol>
  );
}

function QuestionCard({ item, index, result, checking, onPick }) {
  const picked = result?.choice;
  const type = item.typeLabel ? item.typeLabel.replace(/^[\d~]+번 · /, "") : "";
  return (
    <article data-testid="drill-item" className="sd-card">
      <p className="sd-q-meta" data-testid="drill-number">
        {index + 1}. {item.number ? `${item.number}번 유형` : "연습 문제"}{type ? ` · ${type}` : ""} · AI 연습
      </p>
      {/* the exam's instruction line, with one ※ even when the model wrote its own */}
      <p className="sd-q-text" data-testid="drill-instruction">※ {String(item.question).replace(/^[\s※]+/, "")}</p>
      {/* reading text, or for listening a Listen button with the script hidden until the question is answered */}
      <div className="sd-q-body"><QuizPassage question={item} answered={!!result} /></div>
      <div className="sd-choices">
        {item.options.map((text, i) => {
          const letter = LETTERS[i];
          const tone = !result ? "" : letter === result.answer ? " right" : letter === picked ? " wrong" : " dim";
          return (
            <button key={letter} type="button" className={`sd-choice${tone}`} disabled={!!result || checking}
              onClick={() => onPick(item, letter)} aria-pressed={picked === letter}>
              <b>{letter}</b><span>{optionText(text)}</span>
            </button>
          );
        })}
      </div>
      {checking && <p className="sd-status" role="status">채점하고 있어요…</p>}
      {result && (
        <div className={`sd-result ${result.correct ? "ok" : "bad"}`}>
          <strong><Icon name={result.correct ? "check-circle" : "x-circle"} size={16} />{result.correct ? "정답이에요" : `정답은 ${result.answer}예요`}</strong>
          {result.explanation && <p>{result.explanation}</p>}
          {result.tip && <p className="sd-result-tip"><Icon name="idea" size={14} style={{ marginTop: "3px" }} /><span>{result.tip}</span></p>}
        </div>
      )}
    </article>
  );
}

// levelLabel: the target level the drill runs at; set / nextSet: where a long range is in its sets (see drillPlan.js)
export default function DrillFlow({ params, onExit, levelLabel, set = null, nextSet = null, onNextSet }) {
  const key = sessionKey(params);
  const navigate = useNavigate();
  const [session, setSession] = useState(() => loadSession(key) || freshSession());
  const [error, setError] = useState(null);
  const [checking, setChecking] = useState(null);       // id of the question being graded
  const requested = useRef(null);
  const headingRef = useRef(null);

  const update = change => setSession(prev => {
    const next = change(prev);
    if (next !== prev) saveSession(key, next);
    return next;
  });

  // Loads the questions of the current stage once per stage (and per review round).
  useEffect(() => {
    if (session.stage === "done" || session.list || error) return;
    const stage = session.stage;
    const token = `${stage}-${session.reviewRound}`;
    if (requested.current === token) return;
    requested.current = token;
    const request = stage === "variants"
      ? API.post("/kmate/drill/variants", {
        domain: params.domain, start: params.start, end: params.end, difficulty: params.difficulty, language: params.language,
        ...(params.perNumber > 1 ? { perNumber: params.perNumber } : {}),
        ...(() => { const seen = [...(params.exclude || []), ...session.seenIds].slice(-400); return seen.length ? { excludeIds: seen } : {}; })(),
      })
      : API.post("/kmate/drill/review", { wrongIds: session.reviewTargets, difficulty: params.difficulty, language: params.language, excludeIds: session.seenIds.slice(-400) });
    request
      .then(res => update(prev => (prev.stage !== stage || prev.list ? prev : withList(prev, res.data))))
      .catch(err => { requested.current = null; setError(errorText(err)); });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the stage, its round or its list changes
  }, [session.stage, session.reviewRound, session.list, error]);

  // A new stage moves the keyboard focus to its heading.
  useEffect(() => { headingRef.current?.focus(); }, [session.stage, session.reviewRound]);

  async function pick(item, letter) {
    if (checking || item.id in session.answered) return;
    setChecking(item.id);
    try {
      const { data } = await API.post("/kmate/drill/check", { id: item.id, answer: letter });
      update(prev => afterCheck(prev, item.id, { choice: letter, correct: data.correct, answer: data.answer, explanation: data.explanation, tip: data.tip }));
    } catch (err) {
      setError(err?.response?.data?.error || "채점하지 못했어요. 다시 골라 주세요.");
    } finally {
      setChecking(null);
    }
  }

  function restart() {
    clearSession(key);
    requested.current = null;
    setError(null);
    setSession(freshSession());
  }

  const move = next => { requested.current = null; setError(null); update(prev => goTo(prev, next)); };

  const { stage, list } = session;
  const skippedReview = stage === "done" && session.reviewRound === 0;

  const header = (
    <div className="sd-flow-top">
      <StageTrack stage={stage} skipped={skippedReview} />
      <p className="sd-flow-meta" data-testid="drill-meta">
        {levelLabel && <span className="sd-chip">{levelLabel}</span>}
        <span>{params.start === params.end ? `Q${params.start}` : `Q${params.start}~${params.end}`}</span>
        {set && <span>Set {set.index + 1} of {set.total}</span>}
      </p>
      <button type="button" className="sd-btn line small" onClick={restart}><Icon name="refresh" size={14} /> 처음부터</button>
    </div>
  );

  if (stage === "done") {
    const rows = DRILL_STAGES.map(s => {
      const score = session.scores[s];
      if (s === "review" && skippedReview) return { s, text: "틀린 문제가 없어 건너뛰었어요" };
      return { s, text: score.total ? `${score.total}문제 중 ${score.correct}개 정답` : "풀 문제가 없었어요" };
    });
    return (
      <section data-testid="drill-done">
        {header}
        <div className="sd-card">
          <h2 ref={headingRef} tabIndex={-1} className="sd-flow-h2">연습을 마쳤어요</h2>
          <dl className="sd-dl">
            {rows.map((row, i) => (
              <div key={row.s}>
                <dt>{i + 1}단계 · {STAGE_LABELS[row.s]}</dt>
                <dd>{row.text}</dd>
              </div>
            ))}
          </dl>
          {nextSet && (
            <p className="sd-next-set">다음 세트가 남았어요: Q{nextSet.start}~{nextSet.end}. 이어서 풀면 고른 범위를 끝까지 연습해요.</p>
          )}
          <div className="sd-actions">
            {nextSet && (
              <button type="button" className="sd-btn primary" data-testid="next-set" onClick={() => { clearSession(key); onNextSet?.(); }}>
                다음 세트 Q{nextSet.start}~{nextSet.end} 시작
              </button>
            )}
            <button type="button" className={`sd-btn ${nextSet ? "line" : "primary"}`} onClick={() => { clearSession(key); onExit(); }}>다른 번호 연습하기</button>
            <button type="button" className="sd-btn line" onClick={() => navigate("/exam")}>기출 전체 풀기</button>
          </div>
        </div>
      </section>
    );
  }

  const graded = list ? list.items.filter(i => i.id in session.answered) : [];
  const correct = graded.filter(i => session.answered[i.id].correct).length;
  const done = stageDone(session);
  const repeat = canRepeat(session);

  return (
    <section data-testid="drill-flow">
      {header}
      <h2 ref={headingRef} tabIndex={-1} className="sd-flow-h2">
        {MARKS[DRILL_STAGES.indexOf(stage)]} {STAGE_LABELS[stage]}{stage === "review" && session.reviewRound > 1 ? " (한 번 더)" : ""}
      </h2>
      {stage === "review" && list?.focus?.length > 0 && (
        <p className="sd-focus">
          다시 연습하는 유형:
          {list.focus.map(f => <span key={f.typeKey} className="sd-chip">{f.label}</span>)}
        </p>
      )}

      {error && (
        <div role="alert" className="sd-alert">
          <span>{error}</span>
          <button type="button" className="sd-btn line small" onClick={() => setError(null)}>다시 시도</button>
        </div>
      )}
      {!list && !error && <p className="sd-status" role="status">새 문제를 준비하고 있어요…</p>}
      {list?.overLimit?.length > 0 && (
        <p className="sd-small" data-testid="over-limit">
          한 번에 새 문제는 최대 {MAX_NEW_PER_SET}개까지 만들어요. {list.overLimit.join(", ")}번은 이번에 빠졌어요{stage === "variants" ? " (해당 번호로 다시 시작하면 풀 수 있어요)" : ""}.
        </p>
      )}
      {(() => {
        const failed = (list?.shortage || []).filter(n => !(list.overLimit || []).includes(n));
        return failed.length > 0 && <p className="sd-small">일부 번호({failed.join(", ")}번)는 새 문제를 만들지 못했어요.</p>;
      })()}

      {list && (
        <div className="sd-questions">
          {list.items.map((item, i) => (
            <QuestionCard key={item.id} item={item} index={i} result={session.answered[item.id]} checking={checking === item.id} onPick={pick} />
          ))}
        </div>
      )}

      {list && done && (
        <div data-testid="drill-summary" className="sd-card sd-summary-card">
          <p className="sd-big">
            {list.items.length ? `${STAGE_LABELS[stage]} ${list.items.length}문제 중 ${correct}개 정답`
              : stage === "review" ? "다시 연습할 새 문제를 찾지 못했어요" : "이번에는 풀 수 있는 새 문제가 없어요"}
          </p>
          {done && list.items.length > 0 && <p className="sd-small" data-testid="drill-wrong-count">틀린 문제 {list.items.length - correct}개</p>}
          {stage === "variants" && !session.wrongIds.length && <p>틀린 문제가 없어 약점 반복은 건너뛰어요.</p>}
          {repeat && <p>이번에도 틀린 문제가 있어요. 모두 맞힐 때까지 같은 유형을 한 번 더 풀 수 있어요.</p>}
          <div className="sd-actions">
            {stage === "variants" && session.wrongIds.length > 0 && (
              <button type="button" className="sd-btn primary" onClick={() => move("review")}>② 틀린 유형 다시 풀기</button>
            )}
            {repeat && (
              <button type="button" className="sd-btn primary" onClick={() => move("review")}>한 번 더</button>
            )}
            {(stage === "review" || !session.wrongIds.length) && (
              <button type="button" className={`sd-btn ${repeat ? "line" : "primary"}`} onClick={() => move("done")}>결과 보기</button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
