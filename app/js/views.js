// The header totals and the Stats and About pages.
import { esc, plural, shortDate, longDate, daysUntil, relativeDue, duration } from "./util.js";
import { progress, stageSteps, statusOf, isDone, required } from "./model.js";

const $ = (id) => document.getElementById(id);
const RING = 2 * Math.PI * 27;

function countdown({ name, date }) {
  const days = daysUntil(date);
  if (days > 1) return `${name} in ${days} days`;
  if (days === 1) return `${name} tomorrow`;
  return days === 0 ? `${name} today` : `${name} has passed`;
}

const lateSteps = (model, state) => required(model).filter((n) => !isDone(state, n.id) && daysUntil(n.due) < 0);

export function renderHeader(model, state) {
  const p = progress(model, state);
  $("ringFill").style.strokeDashoffset = RING * (1 - p.done / (p.total || 1));
  $("ringText").textContent = `${p.percent}%`;
  $("ring").setAttribute("aria-label", `Overall progress ${p.percent}%`);
  $("topicsText").textContent = `${p.done} / ${p.total} topics`;
  $("exercisesText").textContent = `${p.exDone} / ${p.exTotal} exercises`;
  $("countTodo").textContent = p.todo;
  $("countDoing").textContent = p.doing;
  $("countDone").textContent = p.done;
  $("nextBtn").disabled = $("nextTab").disabled = p.done === p.total;

  const { target, title } = model.data;
  const chip = $("countdown");
  const late = lateSteps(model, state).length;
  chip.hidden = false;
  chip.textContent = countdown(target) + (late ? ` · ${late} overdue` : "");
  chip.classList.toggle("is-late", late > 0);
  chip.title = `${target.name} on ${longDate(target.date)}`;
  document.title = `${p.done}/${p.total} · ${title} Roadmap`;
}

const stepRow = (node, when, late = false) => `
  <li><button type="button" class="step-link" data-action="open" data-id="${node.id}">
    <span>${esc(node.title)}</span><span class="when ${late ? "is-late" : ""}">${when}</span>
  </button></li>`;

export function statsHTML(model, state, tutorials = {}) {
  const videos = required(model).map((n) => tutorials[n.id]).filter(Boolean);
  const watched = videos.filter((t) => state.videos?.[t.id]?.watched).length;
  const p = progress(model, state);
  const open = model.ordered.filter((n) => !n.optional && !isDone(state, n.id));
  const doing = open.filter((n) => statusOf(state, n.id) === "doing");
  const upcoming = [...open].sort((a, b) => a.due.localeCompare(b.due) || a.order - b.order).slice(0, 8);
  const late = lateSteps(model, state).length;
  const tile = (label, value, note) => `<div class="card tile"><dt>${label}</dt><dd>${value}</dd><small>${note}</small></div>`;

  return `<div class="page">
    <h1>Your progress</h1>
    <button type="button" class="btn phone-only" data-action="export">Download a copy (JSON)</button>
    <dl class="tiles">
      ${tile("Overall", `${p.percent}%`, `${p.done} of ${p.total} topics`)}
      ${tile("Exercises", `${p.exDone}`, `of ${p.exTotal} ticked off`)}
      ${videos.length ? tile("Videos watched", `${watched}`, `of ${videos.length}`) : ""}
      ${tile("In progress", `${p.doing}`, `${plural(p.todo, "topic")} not started`)}
      ${tile("Points", `${p.points}`, "10 per topic, 2 per exercise")}
      ${tile(esc(model.data.target.name), shortDate(model.data.target.date), late ? `${plural(late, "step")} overdue` : esc(countdown(model.data.target)))}
    </dl>
    <div class="panels">
      <section class="card panel"><h2>By section</h2>
        ${model.sections.map((s) => {
          const steps = stageSteps(model, s.stage);
          const done = steps.filter((n) => isDone(state, n.id)).length;
          return `<div class="meter-row"><span>${esc(s.title)}</span><span class="num">${done} / ${steps.length}</span>
            <span class="meter"><i style="width:${(100 * done) / (steps.length || 1)}%"></i></span></div>`;
        }).join("")}
      </section>
      <section class="card panel"><h2>Upcoming deadlines</h2>
        ${upcoming.length ? `<ul>${upcoming.map((n) => stepRow(n, `${shortDate(n.due)} · ${relativeDue(n.due)}`, daysUntil(n.due) < 0)).join("")}</ul>`
          : '<p class="empty">Everything is done.</p>'}
      </section>
      <section class="card panel"><h2>In progress</h2>
        ${doing.length ? `<ul>${doing.map((n) => stepRow(n, `Due ${shortDate(n.due)}`)).join("")}</ul>`
          : '<p class="empty">Nothing is in progress. Press “Next up” to start the next step.</p>'}
      </section>
    </div>
  </div>`;
}

export function practiceHTML(model, state) {
  const steps = model.ordered.filter((n) => n.practice && !n.optional);
  if (!steps.length) return '<div class="page"><p class="empty">No step has a lesson or a quiz yet. Write one below the header of a file in <code>content/steps/</code>.</p></div>';
  const { target, documents, criteria } = model.data;
  const done = steps.filter((n) => isDone(state, n.id)).length;
  const next = steps.find((n) => !isDone(state, n.id));
  const tile = (label, value, note) => `<div class="card tile"><dt>${label}</dt><dd>${value}</dd><small>${note}</small></div>`;
  const link = (id) => {
    const n = model.byId.get(id);
    return n ? `<button type="button" data-action="open" data-id="${n.id}">${esc(n.title)}</button>` : "";
  };
  const sections = model.sections.filter((s) => steps.some((n) => n.stage === s.stage));

  return `<div class="page">
    <h1>Practice</h1>
    <dl class="tiles">
      ${tile("Practice steps", `${done}`, `of ${steps.length} done`)}
      ${tile(esc(target.name), shortDate(target.date), esc(countdown(target)))}
    </dl>
    <div class="practice-actions" style="margin-top:14px">
      ${next ? `<button type="button" class="btn btn--primary" data-action="open" data-id="${next.id}">Continue practising</button>` : ""}
      ${documents.map((d, i) => `<button type="button" class="btn" data-action="document" data-index="${i}">${esc(d.title)}</button>`).join("")}
      ${steps.filter((n) => n.quiz).map((n) => `<button type="button" class="btn" data-action="lesson" data-id="${n.id}">Quiz: ${esc(n.title)}</button>`).join("")}
    </div>
    ${criteria.length ? `<section class="card panel"><h2>Where the points are</h2>
      <table class="points"><tbody>
        ${criteria.map((c) => `<tr><td>${esc(c.name)}</td><td>${c.points}</td><td>${c.steps.map(link).join(" · ")}</td></tr>`).join("")}
      </tbody></table>
    </section>` : ""}
    <div class="panels">
      ${sections.map((s) => `<section class="card panel"><h2>${esc(s.title)}</h2>
        <ul>${steps.filter((n) => n.stage === s.stage).map((n) => `
          <li><button type="button" class="step-link" data-action="open" data-id="${n.id}">
            <i class="dot dot--${statusOf(state, n.id)}" aria-hidden="true"></i><span>${esc(n.title)}</span>
            <span class="when">${shortDate(n.due)}</span></button></li>`).join("")}</ul></section>`).join("")}
    </div>
  </div>`;
}

export function planHTML(model, state) {
  const left = required(model).filter((n) => !isDone(state, n.id)).reduce((sum, n) => sum + n.minutes, 0);
  const studyDays = model.data.plan.filter((d) => daysUntil(d.date) >= 0).length;
  const tile = (label, value, note) => `<div class="card tile"><dt>${label}</dt><dd>${value}</dd><small>${note}</small></div>`;

  const day = ({ date, title, steps }) => {
    const nodes = steps.map((id) => model.byId.get(id));
    const open = nodes.filter((n) => !isDone(state, n.id));
    const late = daysUntil(date) < 0 && open.length;
    const when = daysUntil(date) === 0 ? "Today" : new Date(`${date}T00:00:00`).toLocaleDateString("en-GB", { weekday: "long" });
    const total = nodes.reduce((sum, n) => sum + n.minutes, 0);
    return `<section class="card panel day ${daysUntil(date) === 0 ? "is-today" : ""}">
      <h2><span>${when}, ${shortDate(date)}</span><span class="day__time ${late ? "is-late" : ""}">${late ? `${plural(open.length, "step")} overdue` : open.length ? duration(total) : "Done"}</span></h2>
      <p class="day__title">${esc(title)}</p>
      <ul>${nodes.map((n) => `
        <li><button type="button" class="step-link" data-action="open" data-id="${n.id}">
          <i class="dot dot--${statusOf(state, n.id)}" aria-hidden="true"></i>
          <span>${n.priority ? '<b class="day__star" title="Do this first if time is short">★</b> ' : ""}${esc(n.title)}</span>
          <span class="when">${duration(n.minutes)}</span></button></li>`).join("")}</ul>
    </section>`;
  };

  // tiles are narrow on a phone: "23.5 h", not "23 h 30 min"
  const hours = (minutes) => minutes < 60 ? `${minutes} min` : `${Math.round(minutes / 6) / 10} h`;

  return `<div class="page">
    <h1>Study plan</h1>
    <dl class="tiles">
      ${tile("Left to do", left ? hours(left) : "Nothing", `of ${hours(required(model).reduce((sum, n) => sum + n.minutes, 0))} in total`)}
      ${tile("Study days left", `${studyDays}`, esc(countdown(model.data.target)))}
      ${tile("Needed per day", left && studyDays ? hours(Math.ceil(left / studyDays / 6) * 6) : "-", "to finish in time")}
    </dl>
    <p class="plan__hint">Times cover the video, the reading and the exercises. If you fall behind, do the steps marked <b class="day__star">★</b> first.</p>
    <div class="panels">${model.data.plan.map(day).join("")}</div>
  </div>`;
}

export function aboutHTML(model) {
  const { target } = model.data;
  return `<div class="page">
    <h1>About this roadmap</h1>
    <div class="card panel prose">
      <h2>Studying with it</h2>
      <p>Pick a step, watch its video, open its materials, tick off the exercises, write notes, then mark it done. “Next up” takes you to whatever is in progress, or else the next step in the plan.</p>
      <h2>Practice</h2>
      <p>Steps marked <b>Practice</b> have a lesson or a True/False quiz. A lesson can end with a solution that stays hidden until you ask. The <b>Practice</b> page lists them all.</p>
      <h2>Videos</h2>
      <p>Videos are made on this computer from the scripts in <code>content/videos/</code>. A step with a video shows ▶ and its length on the roadmap; the “Watch tutorial” card is in its panel. The player remembers where you stopped, and counts a video as watched near its end.</p>
      <h2>Reading the lines</h2>
      <ul>
        <li>Solid line down the middle: the step needs the one above it.</li>
        <li>Dotted line: it is only next in the study plan.</li>
        <li>Branch to the side: an assignment or checkpoint built on that step.</li>
        <li>Select a step to also see its other prerequisites (solid blue) and what it leads to (dashed blue).</li>
      </ul>
      <h2>On a phone</h2>
      <p>Tap a step to study it. Swipe the handle down, or go back, to close it. Add the page to your home screen to open it like an app.</p>
      <h2>Keyboard</h2>
      <p><kbd>↑</kbd> <kbd>↓</kbd> <kbd>Home</kbd> <kbd>End</kbd> move along the roadmap, <kbd>Enter</kbd> opens a step, <kbd>N</kbd> goes to the next step, <kbd>Esc</kbd> closes the details sheet on small screens.</p>
      <h2>Dates</h2>
      <p>The <b>Plan</b> page shows each study day up to ${esc(target.name)} (${longDate(target.date)}). Each step picks its day in its file in <code>content/steps/</code>; <code>content/course.toml</code> names the days.</p>
      <h2>Optional steps</h2>
      <p>Optional steps have no due date and count towards nothing. They appear when you press “Show optional” above the roadmap.</p>
      <h2>Your data</h2>
      <p>Progress and notes are saved on the computer running the roadmap, in <code>app/progress.db</code>. Everyone who can open this page sees and edits the same progress. “Export” downloads a copy as JSON.</p>
    </div>
  </div>`;
}
