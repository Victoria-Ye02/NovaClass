// The Classwork tab of a class: homework and lessons as one shelf of cards, with a filter.
// It only shows things. Opening, menus and saving stay in ClassDetail, which passes the handlers in.
import { Fragment, useState } from "react";
import Icon from "../../components/Icon";
import { useLang } from "../../LanguageContext";
import { uploadUrl } from "../../services/api";
import { extLabel } from "./classDetailStyles";
import "./classwork.css";

const CARD = "rounded-xl p-4 flex flex-col justify-between min-h-[130px] cursor-pointer transition border";
const TOOL = "inline-flex items-center rounded-md bg-transparent p-1.5 text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-800 dark:text-(--text-muted) dark:hover:bg-white/10 dark:hover:text-(--text)";
const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500";
const TITLE = "text-slate-900 dark:text-(--text)";
const QUIET = "text-slate-500 dark:text-(--text-muted)";

const GREEN = {
  card: "border-emerald-200 bg-emerald-50/40 hover:border-emerald-400 dark:border-emerald-400/30 dark:bg-emerald-400/5 dark:hover:border-emerald-400/70",
  ink: "text-emerald-700 dark:text-emerald-300",
};
const BLUE = {
  card: "border-blue-200 bg-blue-50/40 hover:border-blue-400 dark:border-blue-400/30 dark:bg-blue-400/5 dark:hover:border-blue-400/70",
  ink: "text-blue-700 dark:text-blue-300",
};
const ASSIGNMENT_LOOK = {
  done: GREEN, // the student turned it in
  closed: GREEN, // teacher: the due date is over
  pending: BLUE, // the student still has time
  open: BLUE, // teacher: the due date is not over
  overdue: { // not turned in and the due date is over
    card: "border-amber-200 bg-amber-50/40 hover:border-amber-400 dark:border-amber-400/30 dark:bg-amber-400/5 dark:hover:border-amber-400/70",
    ink: "text-amber-700 dark:text-amber-300",
  },
  draft: { // only the teacher sees it
    card: "border-dashed border-slate-300 bg-white hover:border-slate-400 dark:border-(--border) dark:bg-(--surface) dark:hover:border-slate-500",
    ink: QUIET,
  },
};
const LESSON_LOOK = {
  new: { card: "border-slate-200 bg-white hover:border-blue-400 dark:border-(--border) dark:bg-(--surface) dark:hover:border-blue-400", title: TITLE },
  read: { card: "border-slate-200 bg-slate-50/70 hover:border-slate-300 dark:border-(--border) dark:bg-transparent dark:hover:border-slate-500", title: "text-slate-700 dark:text-(--text-muted)" },
};
const STATUS_TEXT = { done: "cwDone", closed: "finished", pending: "cwPending", overdue: "cwPending", open: "inProgress", draft: "draft" };

function statusOf(assignment, isTeacher) {
  if (assignment.is_draft) return "draft";
  const over = Boolean(assignment.due_date) && new Date(assignment.due_date) < new Date();
  if (isTeacher) return over ? "closed" : "open";
  if (assignment.my_submission) return "done";
  return over ? "overdue" : "pending";
}

// Burmese pages write dates in English, like the rest of the app.
function dateText(value, lang, withYear = true) {
  if (!value) return "";
  return new Date(value).toLocaleDateString({ ko: "ko-KR", vi: "vi-VN" }[lang] || "en-US", { month: "short", day: "numeric", ...(withYear && { year: "numeric" }) });
}

function fileKind(lesson, t) {
  const name = lesson.file_url || lesson.files?.[0]?.file_name;
  if (!name) return "";
  const kind = extLabel(name.split(".").pop());
  return { Image: t("cwImage"), File: t("cwFile") }[kind] || kind;
}

const TALL_SCRIPT = /[\u1000-\u109f]/; // Burmese signs above and below a letter need higher lines, or the cut after two lines clips them
const joined = parts => parts.filter(Boolean).join(" · ");
const quietly = action => event => { event.stopPropagation(); action(event); };

function NewBadge() {
  const { t } = useLang();
  return <span className="shrink-0 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-blue-600 dark:bg-blue-400/15 dark:text-blue-300">{t("cwNew")}</span>;
}

function CardLabel({ parts, className }) {
  const text = joined(parts);
  return <span title={text} className={`min-w-0 truncate text-[11px] font-semibold uppercase tracking-wide ${className}`}>{text}</span>;
}

function Facts({ items, className }) {
  // Each fact is a box of its own, so that a narrow card breaks the line between two facts and not inside one.
  return (
    <p className={`text-xs leading-5 ${className}`}>
      {items.filter(Boolean).map((fact, i) => <Fragment key={fact}>{i > 0 && " · "}<span className="inline-block">{fact}</span></Fragment>)}
    </p>
  );
}

function CardTitle({ children, className }) {
  // A real button, so that the card opens from the keyboard too. Its click is handled by the card around it.
  // The text style is on the button, because browsers give buttons their own size, weight and colour.
  return (
    <h3>
      <button type="button" title={children} className={`w-full rounded-sm bg-transparent text-left text-[15px] leading-snug font-bold ${className} ${FOCUS}`}>
        <span className={`line-clamp-2 break-words ${TALL_SCRIPT.test(children) ? "leading-7" : ""}`}>{children}</span>
      </button>
    </h3>
  );
}

function Tool({ icon, label, onClick }) {
  return <button type="button" title={label} aria-label={label} onClick={quietly(onClick)} className={`${TOOL} ${FOCUS}`}><Icon name={icon} size={14} /></button>;
}

function AssignmentCard({ assignment, isTeacher, isNew, onOpen, onSetTopic, onStats, onPublish }) {
  const { lang, t } = useLang();
  const status = statusOf(assignment, isTeacher);
  const look = ASSIGNMENT_LOOK[status];
  const finished = status === "done" || status === "closed";
  const due = assignment.due_date;
  const facts = [
    assignment.points ? t("cwPoints").replace("{n}", assignment.points) : "",
    due ? t("cwDue").replace("{date}", dateText(due, lang, new Date(due).getFullYear() !== new Date().getFullYear())) : t("noDueDate"),
    isTeacher && status !== "draft" && t("cwTurnedIn").replace("{n}", assignment.turned_in_count || 0),
  ];
  return (
    <div data-card={status} onClick={onOpen} className={`${CARD} ${look.card}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2">
          <CardLabel parts={[t("cwAssignment"), assignment.topic]} className={look.ink} />
          {isNew && !finished && status !== "draft" && <NewBadge />}
        </span>
        <span className={`inline-flex shrink-0 items-center gap-1 text-xs font-semibold ${look.ink}`}>
          {finished && <Icon name="checkmark" size={13} strokeWidth={2.6} />}{t(STATUS_TEXT[status])}
        </span>
      </div>
      <div className="mt-4">
        <CardTitle className={TITLE}>{assignment.title}</CardTitle>
        <div className="mt-1 flex items-end justify-between gap-2">
          <Facts items={facts} className={status === "overdue" ? look.ink : QUIET} />
          {isTeacher && (
            <span className="-my-0.75 -mr-1.5 flex shrink-0 items-center">
              {Boolean(assignment.is_draft) && (
                <button type="button" onClick={quietly(onPublish)} className={`mr-1 rounded-full bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-slate-700 dark:bg-(--primary) dark:text-(--primary-ink) ${FOCUS}`}>{t("publish")}</button>
              )}
              <Tool icon="opened-folder" label={t("cwSetTopic")} onClick={onSetTopic} />
              <Tool icon="bar-chart" label={t("cwStats")} onClick={onStats} />
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function LessonExtras({ lesson, kind }) {
  const { t } = useLang();
  return (
    <div onClick={event => event.stopPropagation()} className="mt-4 cursor-default border-t border-slate-200 pt-3 dark:border-(--border)">
      {lesson.file_path && (
        <a href={uploadUrl(lesson.file_path)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-300">
          <Icon name="attach" size={12} />{t("cwView").replace("{file}", kind)}
        </a>
      )}
      {lesson.ai_resources?.length > 0 && (
        <>
          <p className={`mt-3 mb-2 text-[11px] font-semibold ${QUIET}`}>{t("cwVideos")}</p>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {lesson.ai_resources.map(video => (
              <a key={video.url} href={video.url} target="_blank" rel="noopener noreferrer" className="w-36 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white hover:border-blue-400 dark:border-(--border) dark:bg-(--surface)">
                {video.thumbnail
                  ? <img src={video.thumbnail} alt="" className="h-20 w-full object-cover align-top" />
                  : <span className="flex h-20 items-center justify-center bg-slate-100 text-slate-500 dark:bg-(--surface-alt)"><Icon name="video" size={20} /></span>}
                <span className="m-1.5 line-clamp-2 text-[11px] leading-snug font-semibold text-slate-700 dark:text-(--text)">{video.title}</span>
              </a>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function LessonCard({ lesson, isTeacher, isNew, onOpen, onMenu, onSetTopic }) {
  const { lang, t } = useLang();
  const [unfolded, setUnfolded] = useState(false);
  const look = LESSON_LOOK[isNew ? "new" : "read"];
  const kind = fileKind(lesson, t);
  const hasExtras = Boolean(lesson.file_path) || lesson.ai_resources?.length > 0;
  // The menu is 176px wide and is drawn by ClassDetail at this place: keep it inside the window.
  const menuAt = (x, y) => onMenu(lesson.id, Math.max(8, Math.min(x, window.innerWidth - 184)), y);
  return (
    <div data-card={isNew ? "new" : "read"} onClick={onOpen}
      onContextMenu={isTeacher ? event => { event.preventDefault(); menuAt(event.clientX, event.clientY); } : undefined}
      className={`${CARD} ${look.card} ${unfolded ? "col-span-full" : ""}`}>
      <div className="flex items-center justify-between gap-2">
        <CardLabel parts={[t("cwWeek").replace("{n}", lesson.week || 1), t("cwLesson"), lesson.topic]} className={QUIET} />
        <span className="flex shrink-0 items-center gap-1">
          {isNew ? <NewBadge /> : <span className={`text-xs font-medium ${QUIET}`}>{t("cwRead")}</span>}
          {isTeacher && (
            <button type="button" aria-label={t("cwLessonMenu")} title={t("cwLessonMenu")}
              onClick={quietly(event => { const box = event.currentTarget.getBoundingClientRect(); menuAt(box.right - 180, box.bottom + 4); })}
              className={`${TOOL} -my-1 -mr-1.5 text-sm leading-none ${FOCUS}`}><span className="w-3.5 text-center">⋮</span></button>
          )}
        </span>
      </div>
      <div className="mt-4">
        <CardTitle className={look.title}>{lesson.title}</CardTitle>
        <div className="mt-1 flex items-end justify-between gap-2">
          <Facts items={[kind, dateText(lesson.created_at, lang)]} className={QUIET} />
          <span className="-my-0.75 -mr-1.5 flex shrink-0 items-center">
            {isTeacher && <Tool icon="opened-folder" label={t("cwSetTopic")} onClick={onSetTopic} />}
            {hasExtras && (
              <button type="button" aria-expanded={unfolded} aria-label={t("cwMore")} title={t("cwMore")} onClick={quietly(() => setUnfolded(!unfolded))} className={`${TOOL} ${FOCUS}`}>
                <Icon name="chevron-down" size={14} style={{ transition: "transform .15s", transform: unfolded ? "rotate(180deg)" : "none" }} />
              </button>
            )}
          </span>
        </div>
        {unfolded && <LessonExtras lesson={lesson} kind={kind} />}
      </div>
    </div>
  );
}

export default function ClassworkShelf({
  assignments, lessons, ready, isTeacher, seenAssignIds, seenLessonIds, filter, onFilter,
  onOpenAssignment, onOpenLesson, onLessonMenu, onSetTopic, onStats, onPublish,
}) {
  const { t } = useLang();
  const visible = assignments.filter(a => isTeacher || !a.is_draft);
  const topics = [...new Set(visible.map(a => a.topic || ""))];
  const homework = topics.flatMap(topic => visible.filter(a => (a.topic || "") === topic));
  const byWeek = [...lessons].sort((a, b) => (a.week || 1) - (b.week || 1));

  const kinds = [homework.length > 0 && "assignments", byWeek.length > 0 && "lessons"].filter(Boolean);
  const shown = kinds.includes(filter) ? filter : "all";

  // The teacher's round + button floats over the bottom right corner: leave room, so that it never hides a card's tools.
  return (
    <section className={isTeacher ? "pb-16" : ""}>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h2 className={`text-xl font-bold ${TITLE}`}>{t("classwork")}</h2>
        {kinds.length > 0 && (
          <div role="group" aria-label={t("classwork")} className="flex flex-wrap gap-2">
            {["all", ...kinds].map(kind => (
              <button key={kind} type="button" aria-pressed={shown === kind} onClick={() => onFilter(kind)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${FOCUS} ${shown === kind
                  ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-(--surface-alt) dark:text-(--text-muted) dark:hover:bg-white/10"}`}>
                {t(kind === "all" ? "cwAll" : kind)}
              </button>
            ))}
          </div>
        )}
      </div>

      {kinds.length === 0 && ready && <p data-testid="classwork-empty" className={`py-16 text-center text-sm ${QUIET}`}>{t("cwEmpty")}</p>}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shown !== "lessons" && homework.map(assignment => (
          <AssignmentCard key={`a${assignment.id}`} assignment={assignment} isTeacher={isTeacher} isNew={!seenAssignIds.has(assignment.id)}
            onOpen={() => onOpenAssignment(assignment)} onSetTopic={() => onSetTopic("assignment", assignment)}
            onStats={() => onStats(assignment.id)} onPublish={() => onPublish(assignment.id)} />
        ))}
        {shown !== "assignments" && byWeek.map(lesson => (
          <LessonCard key={`l${lesson.id}`} lesson={lesson} isTeacher={isTeacher} isNew={!seenLessonIds.has(lesson.id)}
            onOpen={() => onOpenLesson(lesson)} onMenu={onLessonMenu} onSetTopic={() => onSetTopic("material", lesson)} />
        ))}
      </div>
    </section>
  );
}
