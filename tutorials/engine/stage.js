const ease = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const list = (s) => (s ? s.split(",").map(Number) : []);

/* Typing ("typing = true"): the lines that appear with a beat are written out letter by letter. */
const fresh = (beat) => [...document.querySelectorAll(".line[data-show]")].filter((l) => Number(l.dataset.show) === beat);
const textOf = (line) => {
  const text = line.querySelector("pre").textContent.trimEnd();
  const indent = text.length - text.trimStart().length;
  return { indent, length: text.length - indent };
};

window.typeLength = (beat) => fresh(beat).reduce((sum, line) => sum + textOf(line).length, 0);

window.setTyped = (beat, count) => {
  let left = count, caret = false;
  for (const line of document.querySelectorAll(".line")) {
    line.classList.remove("typing");
    line.querySelector("pre").style.clipPath = "";
  }
  for (const line of fresh(beat)) {
    const { indent, length } = textOf(line);
    const shown = Math.max(0, Math.min(left, length));
    left -= shown;
    if (shown >= length) continue;
    const pre = line.querySelector("pre");
    if (caret) {                        // not reached yet
      pre.style.clipPath = "inset(0 100% 0 0)";
      continue;
    }
    caret = true;                       // the cursor sits on the first unfinished line
    line.classList.add("typing");
    pre.style.setProperty("--col", indent + shown);
    pre.style.clipPath = `inset(0 calc(100% - ${indent + shown}ch - 4px) 0 0)`;
  }
};

window.setState = (beat, t) => {
  const e = ease(t);
  document.querySelector("main").style.opacity = beat === 0 ? e : 1;

  for (const el of document.querySelectorAll("[data-show]")) {
    const from = Number(el.dataset.show);
    const p = from < beat ? 1 : from === beat ? e : 0;
    el.style.opacity = p;
    if (el instanceof SVGElement) {
      const path = el.querySelector("path");
      if (path && el.classList.contains("edge")) {
        const length = path.getTotalLength();
        const dashed = el.classList.contains("dashed");
        path.style.strokeDasharray = dashed ? "14 10" : `${length}`;
        path.style.strokeDashoffset = dashed ? 0 : length * (1 - p);
        if (p > 0.9 && path.dataset.marker) path.setAttribute("marker-end", `url(#${path.dataset.marker})`);
        else path.removeAttribute("marker-end");
      }
    } else {
      el.style.transform = p < 1 ? `translateY(${(1 - p) * 16}px)` : "";
    }
  }

  for (const el of document.querySelectorAll("[data-hot]")) {
    const beats = list(el.dataset.hot);
    const was = beat > 0 && beats.includes(beat - 1) ? 1 : 0;
    const is = beats.includes(beat) ? 1 : 0;
    el.style.setProperty("--hot", lerp(was, is, e));
  }

  if (SCENE.focus) {
    const prev = SCENE.focus[Math.max(beat - 1, 0)];
    const next = SCENE.focus[beat];
    for (const line of document.querySelectorAll(".line")) {
      const n = Number(line.dataset.line);
      const dim = (set) => (!set || set.includes(n) ? 1 : 0.34);
      const lit = (set) => (set && set.includes(n) ? 1 : 0);
      const shown = line.dataset.show === undefined ? 1 : Number(line.style.opacity);
      line.style.opacity = shown * lerp(dim(prev), dim(next), e);
      line.style.setProperty("--hot", lerp(lit(prev), lit(next), e));
      line.style.transform = "";
    }
    const y = lerp(SCENE.scroll[Math.max(beat - 1, 0)], SCENE.scroll[beat], e);
    document.querySelector(".listing").style.transform = `translateY(${-y}px)`;
  }
};
