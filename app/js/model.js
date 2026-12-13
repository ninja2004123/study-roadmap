// Pure functions over the roadmap data and the saved progress. No DOM in here.

// assignments and checkpoints branch off to the side
export const isSide = (node) => node.kind === "assignment" || node.kind === "checkpoint";

export function buildModel(data, showOptional = false) {
  // Required steps only depend on required steps, so hiding the rest breaks no chain.
  const nodes = data.nodes.filter((n) => showOptional || !n.optional)
    .map((n, i) => ({ ...n, order: n.order ?? i }));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const children = new Map(nodes.map((n) => [n.id, []]));
  nodes.forEach((n) => n.requires.forEach((r) => children.get(r)?.push(n.id)));
  const ordered = [...nodes].sort((a, b) => a.order - b.order);
  return { data, nodes, byId, children, ordered, ...buildLayout(nodes, ordered, byId, data.sections) };
}

/**
 * Group the steps into sections. Topic and build steps form the spine (in study
 * order); each assignment or checkpoint gets a row just after the last spine
 * step it depends on.
 */
function buildLayout(nodes, ordered, byId, stages) {
  const sections = stages
    .map((stage, i) => ({ stage, title: `${i + 1}. ${stage}`, rows: [] }))
    .filter((s) => nodes.some((n) => n.stage === s.stage));
  const sectionOf = (node) => sections.findIndex((s) => s.stage === node.stage);

  ordered.filter((n) => !isSide(n)).forEach((n) => sections[sectionOf(n)].rows.push({ main: n, side: [] }));

  const spine = sections.flatMap((s) => s.rows.map((r) => r.main));
  const position = new Map(spine.map((n, i) => [n.id, i]));

  const anchorOf = (node) => {
    const reqs = node.requires.map((r) => byId.get(r)).filter(Boolean);
    const main = reqs.filter((r) => !isSide(r)).sort((a, b) => position.get(b.id) - position.get(a.id));
    if (main.length) return main[0];
    return reqs.length ? anchorOf(reqs[0]) : null;
  };

  const anchors = new Map();
  ordered.filter(isSide).forEach((node) => {
    const anchor = anchorOf(node);
    if (anchor) anchors.set(node.id, anchor);
    const at = Math.max(sectionOf(node), anchor ? sectionOf(anchor) : 0);
    const rows = sections[at].rows;
    let row = anchor && sectionOf(anchor) === at ? rows.findIndex((r) => r.main === anchor) + 1 : 0;
    while (row < rows.length && rows[row].side.length) row += 1;
    if (row >= rows.length) rows.push({ main: null, side: [] });
    rows[row].side.push(node);
  });

  return { sections, spine, position, anchors };
}

/* ---------- progress -------------------------------------------------- */

export const statusOf = (state, id) => state.nodes[id]?.status || "todo";
export const isDone = (state, id) => statusOf(state, id) === "done";
export const noteOf = (state, id) => state.nodes[id]?.notes || "";
export const exerciseDone = (state, id) => !!state.exercises[id];

export const missingPrereqs = (state, node) => node.requires.filter((r) => !isDone(state, r));
export const isLocked = (state, node) => !isDone(state, node.id) && missingPrereqs(state, node).length > 0;

export const exerciseCount = (state, node) => node.exercises.filter((e) => exerciseDone(state, e.id)).length;

export const required = (model) => model.nodes.filter((n) => !n.optional);

export function progress(model, state) {
  const nodes = required(model);
  const total = nodes.length;
  const done = nodes.filter((n) => isDone(state, n.id)).length;
  const doing = nodes.filter((n) => statusOf(state, n.id) === "doing").length;
  const exTotal = nodes.reduce((sum, n) => sum + n.exercises.length, 0);
  const exDone = nodes.reduce((sum, n) => sum + exerciseCount(state, n), 0);
  // Never show 100% while something is still open.
  const percent = done === total ? 100 : Math.min(99, Math.round((100 * done) / total));
  return { total, done, doing, todo: total - done - doing, exTotal, exDone, percent, points: done * 10 + exDone * 2 };
}

/** Whatever is already in progress, otherwise the first open step in the plan. */
export function nextUp(model, state) {
  const open = model.ordered.filter((n) => !n.optional && !isDone(state, n.id));
  return open.find((n) => statusOf(state, n.id) === "doing")
    || open.find((n) => missingPrereqs(state, n).length === 0)
    || open[0]
    || null;
}

export const stageSteps = (model, stage) => required(model).filter((n) => n.stage === stage);

/** Optional steps never hold back "section complete" or "all done". */
export const allRequiredDone = (state, nodes) => nodes.every((n) => n.optional || isDone(state, n.id));
