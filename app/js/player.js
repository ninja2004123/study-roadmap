// The tutorial player: a dialog with the video, its chapters and speed control.
// Captions are shown under the picture, so they never cover the code in it.
import { esc, rich } from "./util.js";
import { icon } from "./icons.js";

export const CATEGORY = { concept: "Concept", walkthrough: "Walkthrough", assignment: "Assignment guide" };
const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

export const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

/** Where to pick up again: not if barely started, or all but finished. */
export const resumeAt = (tutorial, saved) =>
  saved && saved.position > 5 && saved.position < tutorial.duration - 10 ? saved.position : 0;

const pref = {
  get: (key) => { try { return localStorage.getItem(key); } catch { return null; } },
  set: (key, value) => { try { localStorage.setItem(key, value); } catch { /* blocked */ } },
};

export function createPlayer(dialog, { onSave, onClose }) {
  let current = null;     // { tutorial, watched, saved, full }
  const video = () => dialog.querySelector("video");

  function markup(tutorial, node) {
    return `
      <header class="player__head">
        <div>
          <p class="player__eyebrow">${esc(node.stage)} · ${CATEGORY[tutorial.category] || "Tutorial"} · ${clock(tutorial.duration)}</p>
          <h2 id="playerTitle">${esc(tutorial.title)}</h2>
        </div>
        <button type="button" class="player__close" data-player="close" aria-label="Close video">${icon("close")}</button>
      </header>
      <div class="player__body">
        <div class="player__main">
          <video controls playsinline preload="metadata" poster="${esc(tutorial.poster)}">
            <source src="${esc(tutorial.video)}" type="video/mp4">
            <track kind="captions" srclang="en" label="English" src="${esc(tutorial.captions)}">
          </video>
          <p class="player__caption" aria-hidden="true"></p>
          <p class="player__error" role="alert" hidden>The video didn't load. Check that the server is running, then open it again.</p>
          <div class="player__tools">
            <div class="speeds" role="group" aria-label="Playback speed">
              ${SPEEDS.map((s) => `<button type="button" data-player="speed" data-speed="${s}">${s}×</button>`).join("")}
            </div>
            <button type="button" class="btn" data-player="captions">Captions</button>
            <button type="button" class="btn" data-player="watched"></button>
            <button type="button" class="btn btn--primary" data-player="practise">Go to exercises ${icon("arrowRight")}</button>
          </div>
        </div>
        <div class="player__side">
          <h3>Chapters</h3>
          <ol class="chapters">
            ${tutorial.chapters.map((c, i) => `
              <li><button type="button" data-player="chapter" data-index="${i}">
                <span class="chapters__time">${clock(c.time)}</span><span>${esc(c.title)}</span>
              </button></li>`).join("")}
          </ol>
          <h3>You will learn to</h3>
          <ul class="player__goals">${tutorial.objectives.map((o) => `<li>${rich(o)}</li>`).join("")}</ul>
        </div>
      </div>`;
  }

  function paintWatched() {
    const button = dialog.querySelector('[data-player="watched"]');
    button.setAttribute("aria-pressed", String(current.watched));
    button.innerHTML = current.watched ? `${icon("check")} Watched` : "Mark as watched";
  }

  function setSpeed(speed) {
    video().playbackRate = video().defaultPlaybackRate = speed;
    dialog.querySelectorAll('[data-player="speed"]').forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.speed) === speed)));
  }

  const track = () => video().textTracks[0];
  function paintCaptions() {
    const t = track();
    const own = dialog.querySelector(".player__caption");
    dialog.querySelector('[data-player="captions"]').setAttribute("aria-pressed", String(t.mode !== "disabled"));
    own.hidden = t.mode !== "hidden";
    own.textContent = t.mode === "hidden" ? [...(t.activeCues || [])].map((c) => c.text.replace(/\n/g, " ")).join(" ") : "";
  }

  // In full screen only the video is visible, so it has to draw the captions itself.
  function fullScreen(on) {
    if (!current) return;
    if (on && track().mode === "hidden") { track().mode = "showing"; current.full = true; }
    else if (!on && current.full) { track().mode = "hidden"; current.full = false; }
    paintCaptions();
  }

  function paintChapter() {
    const now = video().currentTime;
    const active = current.tutorial.chapters.reduce((found, c, i) => (now >= c.time - 0.25 ? i : found), 0);
    dialog.querySelectorAll('[data-player="chapter"]').forEach((b, i) => {
      if (i === active) b.setAttribute("aria-current", "true");
      else b.removeAttribute("aria-current");
    });
  }

  /** The position to remember; the end of the video counts as "start again". */
  function snapshot() {
    const v = video();
    const position = v.ended || v.currentTime > current.tutorial.duration - 3 ? 0 : Math.round(v.currentTime * 10) / 10;
    return { id: current.tutorial.id, position, watched: current.watched };
  }

  function save(force = false) {
    if (!current || !current.started) return;
    const next = snapshot();
    const last = current.saved;
    if (!force && Math.abs(next.position - last.position) < 5 && next.watched === last.watched) return;
    if (next.position === last.position && next.watched === last.watched) return;
    current.saved = next;
    onSave(next);
  }

  function open(tutorial, node, saved) {
    current = { tutorial, watched: !!saved?.watched, saved: { position: saved?.position || 0, watched: !!saved?.watched }, started: false, full: false };
    dialog.innerHTML = markup(tutorial, node);
    const v = video();
    const from = resumeAt(tutorial, saved);
    paintWatched();
    setSpeed(SPEEDS.includes(Number(pref.get("roadmap.speed"))) ? Number(pref.get("roadmap.speed")) : 1);
    track().mode = pref.get("roadmap.captions") === "off" ? "disabled" : "hidden";
    track().addEventListener("cuechange", () => current && paintCaptions());
    v.textTracks.addEventListener("change", () => current && paintCaptions());
    paintCaptions();

    v.addEventListener("loadedmetadata", () => {
      if (from) v.currentTime = from;
      current.started = true;
      paintChapter();
    });
    v.addEventListener("timeupdate", () => {
      if (!current) return;
      if (!current.watched && v.currentTime > tutorial.duration * 0.9) { current.watched = true; paintWatched(); }
      paintChapter();
      save();
    });
    v.addEventListener("pause", () => save(true));
    v.addEventListener("ended", () => save(true));
    v.querySelector("source").addEventListener("error", () => { dialog.querySelector(".player__error").hidden = false; });
    v.addEventListener("webkitbeginfullscreen", () => fullScreen(true));   // iPhone
    v.addEventListener("webkitendfullscreen", () => fullScreen(false));

    dialog.showModal();
    v.focus({ preventScroll: true });
    v.play().catch(() => { /* the browser wants a tap on the play button first */ });
  }

  function close(reason) {
    if (!current) return;
    save(true);
    const v = video();
    current = null;
    v.pause();
    dialog.close();
    dialog.innerHTML = "";          // stops any download still running
    onClose(reason);
  }

  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) return close();                      // the dimmed area
    const el = event.target.closest("[data-player]");
    if (!el || !current) return;
    const action = el.dataset.player;
    if (action === "close") close();
    if (action === "practise") close("practise");
    if (action === "speed") { setSpeed(Number(el.dataset.speed)); pref.set("roadmap.speed", el.dataset.speed); }
    if (action === "chapter") {
      video().currentTime = current.tutorial.chapters[Number(el.dataset.index)].time;
      video().play().catch(() => {});
    }
    if (action === "captions") {
      track().mode = track().mode === "disabled" ? "hidden" : "disabled";
      pref.set("roadmap.captions", track().mode === "disabled" ? "off" : "on");
      paintCaptions();
    }
    if (action === "watched") {
      current.watched = !current.watched;
      current.started = true;
      paintWatched();
      save(true);
    }
  });
  dialog.addEventListener("cancel", (event) => { event.preventDefault(); close(); });   // Esc
  document.addEventListener("fullscreenchange", () => fullScreen(!!document.fullscreenElement));

  return {
    open,
    close,
    isOpen: () => current !== null,
    /** For pagehide: what still needs saving, if anything. */
    unsaved: () => (current && current.started ? snapshot() : null),
  };
}
