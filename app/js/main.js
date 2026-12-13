// Start-up, user actions and events.
import { hydrateIcons, icon } from "./icons.js";
import { sfx, isSoundOn, setSound } from "./sfx.js";
import { loadRoadmap, loadState, loadTutorials, saveStatus, saveExercise, saveVideo, saveVideoOnExit, createNoteSaver, writeCount } from "./store.js";
import { createPlayer } from "./player.js";
import { buildModel, statusOf, exerciseDone, nextUp, stageSteps, allRequiredDone } from "./model.js";
import { renderRoadmap, updateRoadmap, drawConnectors } from "./roadmap.js";
import { detailsHTML } from "./details.js";
import { renderHeader, statsHTML, aboutHTML, practiceHTML, planHTML } from "./views.js";
import { createReader } from "./reader.js";
import { esc } from "./util.js";

const $ = (id) => document.getElementById(id);
const app = $("app"), canvas = $("canvas"), scroller = $("scroller"), details = $("details");
// must match the media query in the stylesheets (phones held sideways count too)
const narrow = matchMedia("(max-width: 900px), (max-height: 500px) and (pointer: coarse)");
const laptop = matchMedia("(max-width: 1180px)");
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const VIEWS = ["roadmap", "plan", "practice", "stats", "about"];

let roadmap = null;               // roadmap.json as loaded
let model = null;                 // what is on screen: with or without the optional steps
let state = { nodes: {}, exercises: {}, videos: {} };
let tutorials = {};               // rendered videos, by step id
let readOnly = true;              // until saved progress has actually been loaded
let selectedId = null;
let view = "roadmap";

const remember = {
  get: (key) => { try { return localStorage.getItem(key); } catch { return null; } },
  set: (key, value) => { try { localStorage.setItem(key, value); } catch { /* blocked */ } },
};

const notes = createNoteSaver((id, ok) => {
  setOnline(ok);
  const el = $("noteStatus");
  if (el && id === selectedId) {
    el.textContent = ok ? "Saved" : "Not saved yet. Kept in this browser.";
    el.classList.toggle("is-failed", !ok);
  }
});

/* ---------- feedback ----------------------------------------------------- */

let toastTimer = 0;
function toast(message) {
  const el = $("toast");
  el.textContent = message;
  el.classList.add("is-shown");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("is-shown"), 3200);
}

function setBanner(message) {
  $("banner").hidden = !message;
  $("bannerText").textContent = message;
}

function setOnline(ok) {
  if (readOnly) return;
  setBanner(ok ? "" : "The server isn't answering, so changes can't be saved. Run python3 app/server.py, then retry.");
}

/* ---------- rendering ---------------------------------------------------- */

function renderDetails() {
  // Keep focus, cursor and scroll position when the same step is redrawn.
  const same = details.dataset.id === selectedId;
  const active = same && details.contains(document.activeElement) ? document.activeElement : null;
  const key = active?.dataset.key;
  const caret = active?.tagName === "TEXTAREA" ? [active.selectionStart, active.selectionEnd] : null;
  const scrolled = details.querySelector(".details__body")?.scrollTop || 0;
  details.innerHTML = detailsHTML({
    model, state, readOnly,
    node: model.byId.get(selectedId),
    tutorial: tutorials[selectedId],
    hasVideos: Object.keys(tutorials).length > 0,
  });
  details.dataset.id = selectedId || "";
  if (same) details.querySelector(".details__body").scrollTop = scrolled;
  const again = key && details.querySelector(`[data-key="${CSS.escape(key)}"]`);
  if (again) {
    again.focus({ preventScroll: true });
    if (caret) again.setSelectionRange(...caret);
  }
}

function refresh() {
  if (!model) return;
  renderHeader(model, state);
  updateRoadmap(canvas, model, state, selectedId, tutorials);
  drawConnectors(canvas, model, state, selectedId);
  renderDetails();
  if (view === "plan") $("view-plan").innerHTML = planHTML(model, state);
  if (view === "practice") $("view-practice").innerHTML = practiceHTML(model, state);
  if (view === "stats") $("view-stats").innerHTML = statsHTML(model, state, tutorials);
  if (view === "about") $("view-about").innerHTML = aboutHTML(model);
}

/* ---------- selection and navigation ------------------------------------- */

function reveal(id) {
  const el = canvas.querySelector(`[data-id="${CSS.escape(id)}"]`);
  if (!el || !el.offsetParent) return;
  const behavior = calm.matches ? "auto" : "smooth";
  if (narrow.matches) return el.scrollIntoView({ block: "center", behavior });
  const box = el.getBoundingClientRect(), frame = scroller.getBoundingClientRect();
  if (box.top < frame.top + 56 || box.bottom > frame.bottom - 12) {
    scroller.scrollTo({ top: scroller.scrollTop + box.top - frame.top - frame.height / 2 + box.height, behavior });
  }
}

const isSheetOpen = () => app.classList.contains("is-sheet-open");

function setSheet(open) {
  const show = open && narrow.matches;
  // a history entry, so that the phone's Back gesture closes the sheet
  if (show && !history.state?.sheet) history.pushState({ sheet: true }, "");
  app.classList.toggle("is-sheet-open", show);
  $("backdrop").hidden = !show;
  // Keep keyboard and screen readers inside the sheet while it covers the page.
  [document.querySelector(".sidebar"), $("topbar"), document.querySelector(".roadmap")].forEach((el) => { el.inert = show; });
  document.body.style.overflow = show ? "hidden" : "";
}

function select(id, { open = false, scroll = false } = {}) {
  if (!model?.byId.has(id)) return;
  if (selectedId && selectedId !== id) notes.flush(selectedId);
  selectedId = id;
  remember.set("roadmap.selected", id);
  refresh();
  if (scroll) reveal(id);
  if (open && narrow.matches) {
    setSheet(true);
    details.querySelector(".details__body").focus({ preventScroll: true });
  }
}

function hideSheet() {
  if (!isSheetOpen()) return;
  if (selectedId) notes.flush(selectedId);
  setSheet(false);
  canvas.querySelector(`[data-id="${CSS.escape(selectedId)}"]`)?.focus({ preventScroll: true });
}

function closeSheet() {
  if (!isSheetOpen()) return;
  hideSheet();
  if (history.state?.sheet) history.back();   // drop the entry added on opening
}

function showView(name) {
  view = VIEWS.includes(name) ? name : "roadmap";
  VIEWS.forEach((v) => { $(`view-${v}`).hidden = v !== view; });
  document.querySelectorAll(".nav a").forEach((a) => {
    if (a.dataset.view === view) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  setSheet(false);
  refresh();
}

function goToNext() {
  if (!model) return;
  const node = nextUp(model, state);
  if (!node) { sfx.error(); toast("Everything is done."); return; }
  if (view !== "roadmap") { location.hash = "roadmap"; showView("roadmap"); }
  sfx.select();
  select(node.id, { open: true, scroll: true });
}

/* ---------- tutorial videos ---------------------------------------------- */

const player = createPlayer($("player"), {
  onSave({ id, position, watched }) {
    if (readOnly) return;
    state.videos[id] = { position, watched };
    saveVideo(id, position, watched).then(setOnline);
  },
  onClose(reason) {
    if (history.state?.player) history.back();   // drop the entry added on opening
    refresh();
    const target = reason === "practise" ? details.querySelector(".exercises input") : details.querySelector(".video-card");
    if (reason === "practise") details.querySelector(".exercises")?.scrollIntoView({ block: "start" });
    target?.focus({ preventScroll: true });
  },
});

function watch() {
  const tutorial = tutorials[selectedId];
  if (!tutorial) return;
  // a history entry, so that the phone's Back gesture closes the player
  history.pushState({ ...history.state, player: true }, "");
  player.open(tutorial, model.byId.get(selectedId), state.videos[tutorial.id]);
}

/* ---------- lessons ------------------------------------------------------- */

const reader = createReader($("reader"), {
  onClose(reason) {
    if (history.state?.reader) history.back();   // drop the entry added on opening
    refresh();
    if (view !== "roadmap") return;
    if (reason === "practise") details.querySelector(".exercises")?.scrollIntoView({ block: "start" });
    details.querySelector(reason === "practise" ? ".exercises input" : ".lesson-card")?.focus({ preventScroll: true });
  },
});

// a history entry, so that the phone's Back gesture closes the reader
function read(show) {
  if (!history.state?.reader) history.pushState({ ...history.state, reader: true }, "");
  show();
}

/* ---------- changing progress -------------------------------------------- */

// Each change shows at once. If the server refuses it, the screen goes back to
// what is really stored, so nothing looks saved when it isn't.
const stored = new Map();         // key -> last value the server confirmed
const inFlight = new Map();       // key -> writes not yet answered

async function commit(key, value, previous, send, restore) {
  if (!stored.has(key)) stored.set(key, previous);
  inFlight.set(key, (inFlight.get(key) || 0) + 1);
  const ok = await send();
  inFlight.set(key, inFlight.get(key) - 1);
  if (ok) stored.set(key, value);
  setOnline(ok);
  if (!ok && inFlight.get(key) === 0) {
    restore(stored.get(key));
    refresh();
    sfx.error();
    toast("Couldn't save, so the change was undone.");
  }
}

function putStatus(id, status) {
  state.nodes[id] = { notes: "", ...state.nodes[id], status };
}

function setStatus(id, status) {
  const previous = statusOf(state, id);
  if (readOnly || previous === status) return;
  const node = model.byId.get(id);
  const section = stageSteps(model, node.stage);
  const sectionWas = allRequiredDone(state, section), courseWas = allRequiredDone(state, model.nodes);

  putStatus(id, status);
  refresh();

  if (status === "done") {
    if (!courseWas && allRequiredDone(state, model.nodes)) { sfx.all(); toast("All steps done. Well done!"); }
    else if (!sectionWas && allRequiredDone(state, section)) {
      sfx.stage();
      toast(`Section complete: ${node.stage}`);
    } else sfx.done();
  } else if (previous === "done") sfx.undone();
  else sfx.select();

  commit(`node:${id}`, status, previous, () => saveStatus(id, status), (value) => putStatus(id, value));
}

function setExercise(id, done) {
  const previous = exerciseDone(state, id);
  if (readOnly || previous === done) return;
  state.exercises[id] = done;
  refresh();
  if (done) sfx.tick(); else sfx.untick();
  commit(`ex:${id}`, done, previous, () => saveExercise(id, done), (value) => { state.exercises[id] = value; });
}

async function exportProgress() {
  await notes.flushAll();
  const link = document.createElement("a");
  link.href = "/api/export";
  link.download = "roadmap-progress.json";
  link.click();
}

/** Read saved progress. Editing stays off until this works, so nothing stored is overwritten. */
async function loadProgress() {
  try {
    const before = writeCount();
    const saved = await loadState();
    // changed while we were reading: what is on screen is newer
    if (!readOnly && (writeCount() !== before || notes.hasUnsaved())) return;
    state = { nodes: saved.nodes || {}, exercises: saved.exercises || {}, videos: saved.videos || {} };
    stored.clear();
    readOnly = false;
    notes.restore(state);
    setOnline(true);
  } catch {
    // Once loaded, keep what is on screen: notes are still kept until they can be sent.
    if (!readOnly) return setOnline(false);
    setBanner("Can't load your saved progress, so editing is off. Run python3 app/server.py, then retry.");
  }
  $("exportBtn").disabled = readOnly;
}

/* ---------- events ------------------------------------------------------- */

function setCollapsed(collapsed) {
  app.classList.toggle("is-collapsed", collapsed);
  const button = $("collapseBtn");
  button.setAttribute("aria-expanded", String(!collapsed));
  button.setAttribute("aria-label", collapsed ? "Expand sidebar" : "Collapse sidebar");
}

function syncSoundSwitch() {
  $("sfxBtn").setAttribute("aria-checked", String(isSoundOn()));
  $("sfxIcon").innerHTML = icon(isSoundOn() ? "sound" : "mute");
}

canvas.addEventListener("click", (event) => {
  const step = event.target.closest(".node");
  if (!step) return;
  sfx.select();
  select(step.dataset.id, { open: true });
});

canvas.addEventListener("keydown", (event) => {
  const steps = [...canvas.querySelectorAll(".node")];
  if (!steps.includes(document.activeElement)) return;
  // follow what is on screen (the one-column layout reorders assignments)
  steps.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
  const here = steps.indexOf(document.activeElement);
  const target = { ArrowDown: here + 1, ArrowUp: here - 1, Home: 0, End: steps.length - 1 }[event.key];
  if (target === undefined) return;
  event.preventDefault();
  steps[Math.max(0, Math.min(steps.length - 1, target))].focus();
});

details.addEventListener("click", (event) => {
  const el = event.target.closest("[data-action]");
  if (!el) return;
  const { action, status, id } = el.dataset;
  if (action === "status") setStatus(selectedId, status);
  if (action === "select") {
    sfx.select();
    select(id, { scroll: true });
    details.querySelector(".details__body").focus({ preventScroll: true });   // the link is gone
  }
  if (action === "close") closeSheet();
  if (action === "watch") watch();
  if (action === "lesson") read(() => reader.lesson(model.byId.get(selectedId)));
});
details.addEventListener("change", (event) => {
  if (event.target.dataset.action === "exercise") setExercise(event.target.dataset.id, event.target.checked);
});
details.addEventListener("input", (event) => {
  if (event.target.id !== "notes" || readOnly) return;
  const { id } = event.target.dataset;
  state.nodes[id] = { status: "todo", ...state.nodes[id], notes: event.target.value };
  notes.edit(id, event.target.value);
  const count = event.target.value.length;
  $("noteStatus").textContent = count > 4500 ? `${count} / ${event.target.maxLength}` : "Saving…";
});
details.addEventListener("focusout", (event) => {
  if (event.target.id === "notes") notes.flush(event.target.dataset.id);
});

$("view-practice").addEventListener("click", (event) => {
  const el = event.target.closest("[data-action]");
  if (!el) return;
  const { action, id, index } = el.dataset;
  if (action === "document") read(() => reader.document(model.data.documents[Number(index)]));
  if (action === "lesson") read(() => reader.lesson(model.byId.get(id)));
  if (action === "open") {
    location.hash = "roadmap";
    showView("roadmap");
    select(id, { open: true, scroll: true });
  }
});

$("view-plan").addEventListener("click", (event) => {
  const el = event.target.closest('[data-action="open"]');
  if (!el) return;
  location.hash = "roadmap";
  showView("roadmap");
  select(el.dataset.id, { open: true, scroll: true });
});

const showsOptional = () => remember.get("roadmap.optional") === "shown";

/** Lay the roadmap out again, with or without the optional steps. */
function layOut() {
  model = buildModel(roadmap, showsOptional());
  const count = roadmap.nodes.filter((n) => n.optional).length;
  $("optionalBtn").textContent = `${showsOptional() ? "Hide" : "Show"} optional (${count})`;
  $("optionalBtn").setAttribute("aria-pressed", String(showsOptional()));
  renderRoadmap(canvas, model);
}

$("optionalBtn").addEventListener("click", () => {
  if (!model) return;
  remember.set("roadmap.optional", showsOptional() ? "hidden" : "shown");
  layOut();
  if (!model.byId.has(selectedId)) selectedId = (nextUp(model, state) || model.ordered[0])?.id;
  refresh();
});

$("view-stats").addEventListener("click", (event) => {
  if (event.target.closest('[data-action="export"]')) return exportProgress();
  const el = event.target.closest('[data-action="open"]');
  if (!el) return;
  location.hash = "roadmap";
  showView("roadmap");
  select(el.dataset.id, { open: true, scroll: true });
});

$("nextBtn").addEventListener("click", goToNext);
$("nextTab").addEventListener("click", goToNext);
$("exportBtn").addEventListener("click", exportProgress);
$("backdrop").addEventListener("click", closeSheet);
$("retryBtn").addEventListener("click", async () => {
  if (!model) return location.reload();
  if (readOnly) { await loadProgress(); refresh(); return; }
  await notes.flushAll();
  await loadProgress();
  tutorials = await loadTutorials();
  refresh();
});
$("sfxBtn").addEventListener("click", () => { setSound(!isSoundOn()); syncSoundSwitch(); });
$("collapseBtn").addEventListener("click", () => {
  const collapsed = !app.classList.contains("is-collapsed");
  setCollapsed(collapsed);
  remember.set("roadmap.sidebar", collapsed ? "collapsed" : "open");
});
laptop.addEventListener("change", () => { if (!remember.get("roadmap.sidebar")) setCollapsed(laptop.matches); });
narrow.addEventListener("change", () => setSheet(false));
window.addEventListener("hashchange", () => {
  const name = location.hash.slice(1);
  if (VIEWS.includes(name) && name !== view) showView(name);
});

document.addEventListener("keydown", (event) => {
  if (player.isOpen() || reader.isOpen()) return;      // the dialogs have their own keys
  if (event.key === "Escape") return closeSheet();
  if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
  if (event.target.matches("input[type=text], textarea")) return;
  if (event.key.toLowerCase() === "n") goToNext();
});

// Another device or tab may have changed things, and "today" may have moved on.
async function catchUp({ redraw }) {
  if (!model) return;
  if (player.isOpen() || reader.isOpen()) return;
  const before = JSON.stringify([state, tutorials]);
  if (!readOnly && !notes.hasUnsaved() && document.activeElement?.id !== "notes") await loadProgress();
  tutorials = await loadTutorials();           // more may have been rendered since
  // redrawing for nothing on focus could swallow the click that gave focus
  if (redraw || JSON.stringify([state, tutorials]) !== before) refresh();
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") notes.flushAll();
  else catchUp({ redraw: true });
});
window.addEventListener("focus", () => catchUp({ redraw: false }));
window.addEventListener("popstate", () => {
  if (history.state?.player || history.state?.reader) return;
  if (player.isOpen()) player.close();
  if (reader.isOpen()) reader.close();
  if (!history.state?.sheet) hideSheet();
});

// Drag the handle down to close the sheet.
let drag = null;
details.addEventListener("pointerdown", (event) => {
  const grab = event.target.closest(".details__grab");
  if (!grab) return;
  drag = { from: event.clientY, moved: 0 };
  grab.setPointerCapture(event.pointerId);
  details.style.transition = "none";
});
details.addEventListener("pointermove", (event) => {
  if (!drag) return;
  drag.moved = Math.max(0, event.clientY - drag.from);
  details.style.transform = `translateY(${drag.moved}px)`;
});
function endDrag(event) {
  if (!drag) return;
  const close = event.type === "pointerup" && drag.moved > 90;
  drag = null;
  details.style.transition = details.style.transform = "";
  if (close) closeSheet();
}
details.addEventListener("pointerup", endDrag);
details.addEventListener("pointercancel", endDrag);
window.addEventListener("pagehide", () => {
  notes.flushOnExit();
  const video = player.unsaved();
  if (video) saveVideoOnExit(video.id, video.position, video.watched);
});

/* ---------- start -------------------------------------------------------- */

async function start() {
  hydrateIcons();
  syncSoundSwitch();
  const sidebar = remember.get("roadmap.sidebar");
  setCollapsed(sidebar ? sidebar === "collapsed" : laptop.matches);

  try {
    roadmap = await loadRoadmap();
    model = buildModel(roadmap, showsOptional());
    $("brandName").innerHTML = `${esc(roadmap.title).replaceAll(" ", "<br>")}<br>Roadmap`;
  } catch (error) {
    console.error(error);
    canvas.innerHTML = error.problems
      ? `<div class="empty"><p>Fix these in <code>content/</code>, then reload:</p><ul>${error.problems.map((p) => `<li>${esc(p)}</li>`).join("")}</ul></div>`
      : '<p class="empty">Couldn\'t load the roadmap. Is python3 app/server.py running?</p>';
    setBanner("The roadmap data could not be loaded.");
    return;
  }
  [, tutorials] = await Promise.all([loadProgress(), loadTutorials()]);
  layOut();

  const last = remember.get("roadmap.selected");
  selectedId = model.byId.has(last) ? last : (nextUp(model, state) || model.ordered[0])?.id;
  showView(location.hash.slice(1));
  if (!narrow.matches && selectedId) reveal(selectedId);
  new ResizeObserver(() => drawConnectors(canvas, model, state, selectedId)).observe(canvas);
}

start();
