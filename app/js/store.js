// Saved progress: talks to the server's API and keeps unsaved notes safe.

const JSON_HEADERS = { "Content-Type": "application/json" };
const DRAFT_PREFIX = "roadmap.draft:";
export const NOTE_LIMIT = 5000;              // the server stores this much per note

async function getJSON(url) {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.json();
}

/** Built from content/ by the server; if that fails, the error lists why. */
export async function loadRoadmap() {
  const res = await fetch("roadmap.json", { cache: "no-store" });
  if (res.ok) return res.json();
  const { problems } = await res.json().catch(() => ({}));
  throw Object.assign(new Error(`roadmap.json: ${res.status}`), { problems });
}
export const loadState = () => getJSON("/api/state");
/** The rendered videos, by roadmap step id. Empty when none have been made. */
export const loadTutorials = () => getJSON("/tutorials/index.json").then((data) => data.tutorials || {}).catch(() => ({}));

/* ---------- writes ----------------------------------------------------- */

// One write at a time, in the order they were made: the server handles requests
// on separate threads, so two quick clicks could otherwise be stored backwards.
let queue = Promise.resolve();
let pending = 0;
let writes = 0;

/** Goes up with every change, to spot one made while progress was being read. */
export const writeCount = () => writes;

async function post(url, body) {
  try {
    const res = await fetch(url, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) });
    return res.ok;
  } catch {
    return false;
  }
}

function write(url, body) {
  pending += 1;
  writes += 1;
  const result = queue.then(() => post(url, body)).finally(() => { pending -= 1; });
  queue = result;
  return result;
}

export const saveStatus = (id, status) => write("/api/node", { id, status });
export const saveExercise = (id, done) => write("/api/exercise", { id, done });
export const saveVideo = (id, position, watched) => write("/api/video", { id, position, watched });
/** For a closing page: does not wait for earlier writes. */
export const saveVideoOnExit = (id, position, watched) =>
  fetch("/api/video", { method: "POST", keepalive: true, headers: JSON_HEADERS, body: JSON.stringify({ id, position, watched }) }).catch(() => {});

/* ---------- notes ------------------------------------------------------ */

const drafts = {
  get: (id) => { try { return localStorage.getItem(DRAFT_PREFIX + id); } catch { return null; } },
  set: (id, text) => { try { localStorage.setItem(DRAFT_PREFIX + id, text); } catch { /* full or blocked */ } },
  remove: (id) => { try { localStorage.removeItem(DRAFT_PREFIX + id); } catch { /* blocked */ } },
  ids: () => { try { return Object.keys(localStorage).filter((k) => k.startsWith(DRAFT_PREFIX)).map((k) => k.slice(DRAFT_PREFIX.length)); } catch { return []; } },
};

/**
 * Autosaves notes shortly after typing stops. Until the server confirms, the
 * text is also kept in the browser, so closing the tab or a stopped server
 * does not lose it.
 */
export function createNoteSaver(onResult) {
  const dirty = new Map();
  const timers = new Map();

  async function flush(id) {
    clearTimeout(timers.get(id));
    if (!dirty.has(id)) return true;
    const text = dirty.get(id);
    dirty.delete(id);
    const ok = await write("/api/note", { id, text });
    if (ok && drafts.get(id) === text) drafts.remove(id);
    if (!ok && !dirty.has(id)) dirty.set(id, text);
    onResult(id, ok);
    return ok;
  }

  return {
    edit(id, text) {
      dirty.set(id, text);
      drafts.set(id, text);
      clearTimeout(timers.get(id));
      timers.set(id, setTimeout(() => flush(id), 600));
    },
    flush,
    flushAll: () => Promise.all([...dirty.keys()].map(flush)),
    /** Page is closing: send what is left without waiting for the queue. */
    flushOnExit() {
      dirty.forEach((text, id) => {
        fetch("/api/note", { method: "POST", keepalive: true, headers: JSON_HEADERS, body: JSON.stringify({ id, text }) }).catch(() => {});
      });
    },
    /** Re-apply text that never reached the server last time. */
    restore(state) {
      drafts.ids().forEach((id) => {
        const text = drafts.get(id);
        if (text === null || text === (state.nodes[id]?.notes || "")) return drafts.remove(id);
        state.nodes[id] = { status: "todo", ...state.nodes[id], notes: text };
        this.edit(id, text);
      });
    },
    hasUnsaved: () => dirty.size > 0 || pending > 0,
  };
}
