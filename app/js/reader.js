// The reader: a dialog with a step's lesson, its hidden solution and True/False quiz,
// or one of the documents. Lesson HTML is built by app/content.py.
import { esc, rich } from "./util.js";
import { icon } from "./icons.js";

function quizHTML(quiz) {
  const groups = [...new Set(quiz.map((q) => q.group))];
  return `${groups.map((group) => `
    <h3>${esc(group)}</h3>
    <ol class="quiz">
      ${quiz.map((q, i) => q.group !== group ? "" : `
        <li class="quiz__item" data-index="${i}">
          <p class="quiz__text"><b>${q.n}.</b> ${esc(q.text)}</p>
          <div class="quiz__answers" role="group" aria-label="Answer question ${q.n}">
            <button type="button" class="btn btn--small" data-reader="answer" data-value="true">True</button>
            <button type="button" class="btn btn--small" data-reader="answer" data-value="false">False</button>
          </div>
          <div class="quiz__why" role="status" hidden></div>
        </li>`).join("")}
    </ol>`).join("")}
    <p class="quiz__score" role="status"></p>`;
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;                               // e.g. opened over plain http on another device
  }
}

export function createReader(dialog, { onClose }) {
  let quiz = [];
  let answers = new Map();                      // question index -> was it right

  function show(eyebrow, title, body, foot = "") {
    dialog.innerHTML = `
      <header class="reader__head">
        <div><p class="reader__eyebrow">${esc(eyebrow)}</p><h2 id="readerTitle">${rich(title)}</h2></div>
        <button type="button" class="reader__close" data-reader="close" aria-label="Close">${icon("close")}</button>
      </header>
      <div class="reader__body" tabindex="-1">${body}</div>
      ${foot}`;
    dialog.querySelectorAll("figure.code").forEach((figure) => {
      figure.insertAdjacentHTML("beforeend", '<button type="button" class="code__copy" data-reader="copy">Copy</button>');
    });
    if (!dialog.open) dialog.showModal();
    dialog.querySelector(".reader__body").focus({ preventScroll: true });
    dialog.querySelector(".reader__body").scrollTop = 0;
  }

  function answer(button) {
    const item = button.closest(".quiz__item");
    const index = Number(item.dataset.index);
    if (answers.has(index)) return;
    const q = quiz[index];
    const right = (button.dataset.value === "true") === q.answer;
    answers.set(index, right);
    button.setAttribute("aria-pressed", "true");
    item.classList.add(right ? "is-right" : "is-wrong");
    item.querySelectorAll('[data-reader="answer"]').forEach((b) => { b.disabled = true; });
    const why = item.querySelector(".quiz__why");
    why.hidden = false;
    why.innerHTML = `<b>${right ? "Right" : "Wrong"}: ${q.answer ? "True" : "False"}.</b> ${esc(q.why)}` +
      (q.source ? ` <a href="${esc(q.source)}" target="_blank" rel="noopener">Source</a>` : "");
    const correct = [...answers.values()].filter(Boolean).length;
    dialog.querySelector(".quiz__score").textContent = `${correct} right of ${answers.size} answered (${quiz.length} questions)`;
  }

  dialog.addEventListener("click", async (event) => {
    if (event.target === dialog) return dialog.close();              // the backdrop
    const el = event.target.closest("[data-reader]");
    if (!el) return;
    const action = el.dataset.reader;
    if (action === "close") dialog.close();
    if (action === "practise") { dialog.close("practise"); }
    if (action === "answer") answer(el);
    if (action === "solution") {
      const solution = dialog.querySelector(".reader__solution");
      solution.hidden = !solution.hidden;
      el.setAttribute("aria-expanded", String(!solution.hidden));
      el.textContent = solution.hidden ? "Show solution" : "Hide solution";
    }
    if (action === "copy") {
      const ok = await copy(el.closest("figure").querySelector("code").textContent);
      el.textContent = ok ? "Copied" : "Select and copy";
      setTimeout(() => { el.textContent = "Copy"; }, 1600);
    }
  });

  dialog.addEventListener("close", () => onClose(dialog.returnValue));

  return {
    isOpen: () => dialog.open,
    close: () => dialog.close(),
    lesson(node) {
      quiz = node.quiz || [];
      answers = new Map();
      dialog.returnValue = "";
      const solution = node.solution ? `
        <h3>Solution</h3>
        <p class="reader__hint">Do the exercises yourself first.</p>
        <button type="button" class="btn" data-reader="solution" aria-expanded="false">Show solution</button>
        <div class="reader__solution" hidden>${node.solution}</div>` : "";
      show(["Practice", ...(node.counts || [])].join(" · "), node.title, `
        ${node.lesson}
        ${quiz.length ? quizHTML(quiz) : ""}
        ${solution}`,
        `<footer class="reader__foot"><button type="button" class="btn btn--primary" data-reader="practise">Go to exercises ${icon("arrowRight")}</button></footer>`);
    },
    document(doc) {
      dialog.returnValue = "";
      show("Document", doc.title, `<pre class="reader__original">${esc(doc.text)}</pre>`);
    },
  };
}
