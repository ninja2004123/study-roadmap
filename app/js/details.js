// The study panel for the selected step. Returns HTML; main.js handles events
// through data-action attributes.
import { esc, rich, longDate, relativeDue, daysUntil, duration } from "./util.js";
import { icon } from "./icons.js";
import { isSide, statusOf, noteOf, exerciseDone, exerciseCount, missingPrereqs } from "./model.js";
import { kindLabel } from "./roadmap.js";
import { NOTE_LIMIT } from "./store.js";
import { CATEGORY, clock, resumeAt } from "./player.js";

const KIND_ICON = { topic: "book", build: "code", assignment: "clipboard", checkpoint: "flag" };
const LEVEL = { simple: "Simple", medium: "Medium", complex: "Complex" };
const andList = new Intl.ListFormat("en-GB", { type: "conjunction" });

function materialHref(m) {
  if (m.url) return m.url;
  const [path, fragment] = m.path.split("#");             // "book.pdf#page=4"
  return `/materials/${path.split("/").map(encodeURIComponent).join("/")}${fragment ? `#${fragment}` : ""}`;
}

const block = (name, title, body, aside = "", extra = "") => `
  <section class="block ${extra}"><h3>${icon(name)} ${title}${aside}</h3>${body}</section>`;

const stepLink = (state, node) => `
  <li><button type="button" class="step-link" data-action="select" data-id="${node.id}">
    <i class="dot dot--${statusOf(state, node.id)}" aria-hidden="true"></i><span>${esc(node.title)}</span>
  </button></li>`;

function tutorialCard(tutorial, saved) {
  if (!tutorial) return '<p class="video-missing">No video for this step yet.</p>';
  const from = resumeAt(tutorial, saved);
  const note = from ? `Resume at ${clock(from)}` : saved?.watched ? "Watched" : "Not watched yet";
  return `
    <button type="button" class="video-card" data-action="watch" data-key="watch">
      <span class="video-card__thumb"><img src="${esc(tutorial.poster)}" alt=""><span class="video-card__play">${icon("play")}</span></span>
      <span class="video-card__text">
        <b>Watch tutorial</b>
        <span>${CATEGORY[tutorial.category] || "Tutorial"} · ${clock(tutorial.duration)}</span>
        <span class="video-card__note ${saved?.watched ? "is-watched" : ""}">${note}</span>
      </span>
    </button>`;
}

export function detailsHTML({ model, state, node, readOnly, tutorial, hasVideos }) {
  if (!node) return '<div class="details__body"><p class="empty">Choose a step on the roadmap to study it.</p></div>';

  const status = statusOf(state, node.id);
  const off = readOnly ? "disabled" : "";
  const missing = missingPrereqs(state, node).map((id) => model.byId.get(id)).filter(Boolean);
  const needs = node.requires.map((id) => model.byId.get(id)).filter(Boolean);
  const unlocks = (model.children.get(node.id) || []).map((id) => model.byId.get(id));
  const late = !node.optional && status !== "done" && daysUntil(node.due) < 0;
  const section = model.sections.find((s) => s.stage === node.stage);
  const done = exerciseCount(state, node);

  const materials = node.materials.length
    ? `<ul class="links-list">${node.materials.map((m) => `
        <li><a href="${esc(materialHref(m))}" target="_blank" rel="noopener">
          ${icon(m.url ? "link" : "file")}<span>${esc(m.label)}</span>${icon("external", "out")}
        </a></li>`).join("")}</ul>`
    : '<p class="empty">No files or links for this step.</p>';

  const exercises = node.exercises.length
    ? `<ul>${node.exercises.map((e) => `
        <li><label class="exercise ${exerciseDone(state, e.id) ? "is-done" : ""}">
          <input type="checkbox" data-action="exercise" data-key="${esc(e.id)}" data-id="${esc(e.id)}" ${exerciseDone(state, e.id) ? "checked" : ""} ${off}>
          <span>${rich(e.text)}</span></label></li>`).join("")}</ul>`
    : '<p class="empty">No exercises for this step.</p>';

  const connected = needs.length || unlocks.length
    ? block("path", "Connected steps",
        `${needs.length ? `<p class="subhead">Builds on</p><ul>${needs.map((n) => stepLink(state, n)).join("")}</ul>` : ""}
         ${unlocks.length ? `<p class="subhead">Leads to</p><ul>${unlocks.map((n) => stepLink(state, n)).join("")}</ul>` : ""}`)
    : "";

  const lessonName = node.quiz ? (node.lesson ? "Lesson and quiz" : "Quiz") : node.solution ? "Lesson and solution" : "Lesson";
  const lessonHint = node.quiz ? "Answer, then see why" : node.solution ? "Try the exercises first, then compare" : "Read it before the exercises";
  const lessonCard = node.practice ? `
    <button type="button" class="lesson-card" data-action="lesson" data-key="lesson">
      ${icon("book")}<span><b>${lessonName}</b><span>${lessonHint}</span></span>
    </button>` : "";
  const video = hasVideos ? tutorialCard(tutorial, state.videos?.[tutorial?.id]) : "";

  const statusButton = (value, label) => `
    <button type="button" data-action="status" data-status="${value}" data-key="status-${value}" aria-pressed="${status === value}" ${off}>${label}</button>`;

  return `
    <div class="details__grab" aria-hidden="true"></div>
    <button type="button" class="details__close" data-action="close" aria-label="Close details">${icon("close")}</button>
    <div class="details__body" tabindex="-1">
      <div class="d-head">
        <span class="d-icon">${icon(KIND_ICON[node.kind] || "book")}</span>
        <div>
          <h2>${esc(node.title)}</h2>
          <div class="tags">
            ${node.practice ? '<span class="tag tag--practice">Practice</span>' : ""}
            <span class="tag ${isSide(node) ? "tag--side" : "tag--kind"}">${node.kind === "topic" ? "Theory" : kindLabel(node)}</span>
            <span class="tag">${esc(section?.title || node.stage)}</span>
            ${node.effort ? `<span class="tag"><i class="dot dot--${node.effort}" aria-hidden="true"></i>${LEVEL[node.effort] || esc(node.effort)}</span>` : ""}
            ${node.optional ? '<span class="tag">Optional</span>' : ""}
            ${node.minutes ? `<span class="tag">About ${duration(node.minutes)}</span>` : ""}
          </div>
        </div>
      </div>

      <p class="summary">${rich(node.summary)}</p>
      ${node.optional ? `<p class="notice">${icon("info")}<span><b>Skip this unless you have time.</b> ${rich(node.whyOptional)}</span></p>` : ""}
      ${status !== "done" && missing.length ? `<p class="notice">${icon("lock")}<span>Finish ${andList.format(missing.map((n) => `“${esc(n.title)}”`))} first. You can still read ahead.</span></p>` : ""}
      ${node.counts ? `<p class="practice-note"><b>Counts on ${esc(model.data.target.name)}:</b> ${esc(node.counts.join(", "))}</p>` : ""}
      ${lessonCard}
      ${video}

      <div class="facts">
        <div class="fact ${late ? "is-late" : ""}">${icon("calendar")}<div>
          <p class="fact__label">Due date</p><p class="fact__value">${node.optional ? "None" : longDate(node.due)}</p>
          <p class="fact__note">${status === "done" ? "Done" : node.optional ? "Optional step" : relativeDue(node.due)}</p></div></div>
        <div class="fact">${icon("checkSquare")}<div>
          <p class="fact__label">Exercises</p><p class="fact__value">${done} / ${node.exercises.length}</p>
          <p class="fact__note">${node.exercises.length && done === node.exercises.length ? "All ticked" : "ticked off"}</p></div></div>
      </div>

      ${node.keypoints ? block("star", "Must know", `<ul>${node.keypoints.map((k) => `<li>${rich(k)}</li>`).join("")}</ul>`, "", "keypoints") : ""}
      ${block("file", "Materials", materials)}
      ${block("checkSquare", "Exercises", exercises, "", "exercises")}
      ${block("pencil", "Notes",
        `<textarea id="notes" data-key="notes" data-id="${node.id}" maxlength="${NOTE_LIMIT}" aria-label="Notes for ${esc(node.title)}" placeholder="Add your notes here…" ${readOnly ? "readonly" : ""}>${esc(noteOf(state, node.id))}</textarea>`,
        '<span class="aside notes__status" id="noteStatus" role="status"></span>', "notes")}
      ${connected}
    </div>
    <div class="details__foot" role="group" aria-label="Status">
      <div class="segmented">${statusButton("todo", "To do")}${statusButton("doing", "In progress")}</div>
      <button type="button" class="btn btn--primary btn--mark" data-action="status" data-status="done" data-key="status-done" aria-pressed="${status === "done"}" ${off}>
        ${icon("check")} ${status === "done" ? "Done" : "Mark as done"}
      </button>
    </div>`;
}
