// The roadmap: builds the steps once, then only updates their state and
// redraws the connector lines.
import { esc, shortDate, daysUntil } from "./util.js";
import { icon, marker } from "./icons.js";
import { clock } from "./player.js";
import { isSide, isDone, isLocked, statusOf, exerciseCount, stageSteps, allRequiredDone, nextUp } from "./model.js";

const SVG = "http://www.w3.org/2000/svg";
const KIND = { topic: "Topic", build: "Build", assignment: "Assignment", checkpoint: "Checkpoint" };
const STATUS = { todo: "to do", doing: "in progress", done: "done" };
export const kindLabel = (node) => KIND[node.kind] || "Topic";

const find = (canvas, id) => canvas.querySelector(`[data-id="${CSS.escape(id)}"]`);

function stepHTML(node) {
  const extra = (node.practice ? " node--practice" : "") + (node.optional ? " node--optional" : "");
  const meta = `<span class="node__meta">
      ${node.practice ? '<span class="node__practice">Practice</span>' : ""}
      ${isSide(node) || node.practice ? "" : `<span>${kindLabel(node)}</span><span class="sep" aria-hidden="true"></span>`}
      <span class="node__due">${node.optional ? "Optional" : `Due ${shortDate(node.due)}`}</span>
      <span class="node__count" data-count></span>
      <span class="node__video" data-video></span>
      <span class="node__state" data-state></span>
      <span class="node__tag">Next</span>
    </span>`;
  const title = `<span class="node__title">${esc(node.title)}</span>`;
  if (isSide(node)) {
    return `<button type="button" class="node node--side${extra}" data-id="${node.id}" title="${esc(node.title)}">
      ${marker(node.kind)}<span class="side-card">${title}${meta}</span></button>`;
  }
  return `<button type="button" class="node node--main${extra}" data-id="${node.id}" title="${esc(node.title)}">
    ${marker(node.kind)}<span class="node__text">${title}${meta}</span>${icon("chevronRight", "node__chevron")}</button>`;
}

export function renderRoadmap(canvas, model) {
  const sections = model.sections.map((section) => {
    const rows = section.rows.map((row) => {
      // --order only matters in the one-column layout: assignments follow their step.
      const mainOrder = row.main ? model.position.get(row.main.id) * 2 : 0;
      const side = row.side.map((node) => {
        const anchor = model.anchors.get(node.id);
        const order = anchor && anchor.stage === section.stage ? model.position.get(anchor.id) * 2 + 1 : -1;
        return `<div class="cell cell--side" style="--order:${order}">${stepHTML(node)}</div>`;
      }).join("");
      return `<div class="row"><div class="cell cell--main" style="--order:${mainOrder}">${row.main ? stepHTML(row.main) : ""}</div>${side}</div>`;
    }).join("");
    return `<section class="section" data-stage="${esc(section.stage)}">
      <div class="section__head"><h2>${esc(section.title)}</h2><span class="section__count"></span></div>${rows}</section>`;
  }).join("");
  canvas.innerHTML = sections || '<p class="empty">There are no steps in roadmap.json.</p>';
}

/** Apply status, selection and due-date classes to the existing steps. */
export function updateRoadmap(canvas, model, state, selectedId, tutorials = {}) {
  const next = nextUp(model, state);
  model.nodes.forEach((node) => {
    const el = find(canvas, node.id);
    if (!el) return;
    const status = statusOf(state, node.id);
    const locked = isLocked(state, node);
    el.classList.toggle("is-done", status === "done");
    el.classList.toggle("is-doing", status === "doing");
    el.classList.toggle("is-locked", locked && status === "todo");
    el.classList.toggle("is-late", !node.optional && status !== "done" && daysUntil(node.due) < 0);
    el.classList.toggle("is-next", next?.id === node.id && selectedId !== node.id);
    el.classList.toggle("is-selected", selectedId === node.id);
    if (selectedId === node.id) el.setAttribute("aria-current", "true");
    else el.removeAttribute("aria-current");
    el.tabIndex = selectedId === node.id ? 0 : -1;          // one tab stop; arrows move inside

    const count = exerciseCount(state, node);
    el.querySelector("[data-count]").innerHTML = node.exercises.length
      ? `${icon("checkSquare")}${count}/${node.exercises.length}<span class="sr-only"> exercises</span>` : "";
    const video = tutorials[node.id];
    const mark = el.querySelector("[data-video]");
    const watched = !!(video && state.videos?.[video.id]?.watched);
    mark.classList.toggle("is-watched", watched);
    mark.innerHTML = video
      ? `${icon("play")}<span class="sr-only">video${watched ? ", watched," : ""} </span>${clock(video.duration)}` : "";
    const word = status === "doing" ? "In progress" : status === "done" ? "Done" : "";
    el.querySelector("[data-state]").innerHTML = word || `<span class="sr-only">${STATUS[status]}${locked ? ", waits for earlier steps" : ""}</span>`;
  });

  model.sections.forEach((section) => {
    const steps = stageSteps(model, section.stage);
    const el = canvas.querySelector(`[data-stage="${CSS.escape(section.stage)}"] .section__count`);
    if (!el) return;
    el.textContent = `${steps.filter((n) => isDone(state, n.id)).length} / ${steps.length} done`;
    el.classList.toggle("is-complete", allRequiredDone(state, steps));
  });
}

/* ---------- connector lines -------------------------------------------- */

export function drawConnectors(canvas, model, state, selectedId) {
  canvas.querySelector(".links")?.remove();
  if (!canvas.offsetParent) return;                          // view is hidden
  const origin = canvas.getBoundingClientRect();

  const spots = new Map();
  canvas.querySelectorAll(".node").forEach((el) => {
    const dot = el.querySelector("[data-marker]").getBoundingClientRect();
    const box = el.getBoundingClientRect();
    spots.set(el.dataset.id, {
      x: dot.left - origin.left + dot.width / 2,
      y: dot.top - origin.top + dot.height / 2,
      half: dot.height / 2,
      floor: box.bottom - origin.top - 1,                    // the gap under the step
    });
  });

  const layers = { base: [], top: [] };                      // highlighted lines go on top
  const add = (d, className, onTop = false) => layers[onTop ? "top" : "base"].push([d, className]);
  const R = 9;

  // learning order down the spine: solid where the next step really needs this one
  model.spine.slice(1).forEach((node, i) => {
    const prev = model.spine[i];
    const a = spots.get(prev.id), b = spots.get(node.id);
    const needs = node.requires.includes(prev.id);
    const active = needs && (selectedId === node.id || selectedId === prev.id);
    const done = isDone(state, prev.id) && isDone(state, node.id);
    const className = active ? (selectedId === node.id ? "link-active" : "link-after")
      : done ? "link-done" : needs ? "link-need" : "link-order";
    add(`M${a.x},${a.y + a.half}L${b.x},${b.y - b.half}`, className, active);
  });

  // from a step out to the assignment or checkpoint that builds on it
  const branch = (from, to) => {
    const a = spots.get(from), b = spots.get(to);
    if (b.x - a.x < 90) {                                    // one column: down, then right
      return `M${a.x},${a.y + a.half}V${b.y - R}Q${a.x},${b.y} ${a.x + R},${b.y}H${b.x - b.half}`;
    }
    return `M${a.x},${a.y + a.half}V${a.floor - R}Q${a.x},${a.floor} ${a.x + R},${a.floor}` +
           `H${b.x - R}Q${b.x},${a.floor} ${b.x},${a.floor + R}V${b.y - b.half}`;
  };

  // prerequisites that are not the step directly above: a curve in the left margin
  let lane = 0;
  const detour = (from, to) => {
    const a = spots.get(from), b = spots.get(to);
    const x = Math.min(a.x, b.x) - 22 - (lane++ % 3) * 8;
    return `M${a.x - a.half},${a.y}C${x},${a.y} ${x},${b.y} ${b.x - b.half},${b.y}`;
  };

  model.nodes.forEach((node) => node.requires.forEach((pid) => {
    const parent = model.byId.get(pid);
    if (!spots.has(pid) || !spots.has(node.id)) return;
    const incoming = selectedId === node.id, outgoing = selectedId === pid;
    const className = incoming ? "link-active" : outgoing ? "link-after" : null;
    const done = isDone(state, pid) && isDone(state, node.id);

    if (isSide(node) && !isSide(parent)) {
      // always show the main branch; other prerequisites only when selected
      if (model.anchors.get(node.id)?.id === pid || className) {
        add(branch(pid, node.id), className || (done ? "link-done" : "link-branch"), !!className);
      }
    } else if (isSide(node)) {                               // assignment -> checkpoint
      const a = spots.get(pid), b = spots.get(node.id);
      add(`M${a.x},${a.y + a.half}L${b.x},${b.y - b.half}`, className || (done ? "link-done" : "link-branch"), !!className);
    } else if (className && model.position.get(node.id) - model.position.get(pid) !== 1) {
      add(detour(pid, node.id), className, true);
    }
  }));

  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("class", "links");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("width", canvas.clientWidth);
  svg.setAttribute("height", canvas.clientHeight);
  [...layers.base, ...layers.top].forEach(([d, className]) => {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", d);
    path.setAttribute("class", className);
    svg.appendChild(path);
  });
  canvas.appendChild(svg);
}
