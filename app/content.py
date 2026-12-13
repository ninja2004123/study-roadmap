#!/usr/bin/env python3
"""Load the roadmap from content/ and check it.

    python3 app/content.py      check content/ and print the plan

The server calls load() on every page load, so an edit shows up on refresh.
README.md ("Make it your own") describes the files.
"""
import graphlib
import html
import re
import sys
import tomllib
from datetime import date, timedelta
from pathlib import Path

PROJECT = Path(__file__).resolve().parent.parent
CONTENT = PROJECT / "content"
MATERIALS = PROJECT / "materials"

KINDS = ("topic", "build", "assignment", "checkpoint")
STEP_ID = re.compile(r"[a-z0-9]+(-[a-z0-9]+)*")
STEP_FIELDS = {"title": str, "section": str, "summary": str, "kind": str, "day": int, "minutes": int,
               "optional": str, "priority": bool, "requires": list, "keypoints": list,
               "exercises": list, "links": list, "files": list, "quiz": list}
INCLUDE = re.compile(r"@file (\S+)(?: (\d+)-(\d+))?")


class ContentError(Exception):
    def __init__(self, problems):
        super().__init__("\n".join(problems))
        self.problems = problems


def front_matter(path):
    """Split a file into its `+++` TOML header and the text after it.

    The header's lines are left blank in the text, so line numbers still match the file."""
    text = path.read_text(encoding="utf-8-sig")
    match = re.match(r"\+\+\+\n(.*?)^\+\+\+$\n?", text, re.S | re.M)
    if not match:
        raise ValueError("must start with a header between two +++ lines")
    return tomllib.loads(match.group(1)), "\n" * match.group(0).count("\n") + text[match.end():]


def include(line):
    """The text for `@file path` or `@file path first-last`, relative to the project folder."""
    match = INCLUDE.fullmatch(line.strip())
    if not match:
        raise ValueError(f"expected '@file path' or '@file path 3-9', got: {line}")
    name, first, last = match.groups()
    target = (PROJECT / name).resolve()
    if not target.is_relative_to(PROJECT) or not target.is_file():
        raise ValueError(f"@file {name}: no such file in the project")
    lines = target.read_text(encoding="utf-8-sig").splitlines()
    if first:
        if not 1 <= int(first) <= int(last) <= len(lines):
            raise ValueError(f"@file {name} {first}-{last}: the file has {len(lines)} lines")
        lines = lines[int(first) - 1:int(last)]
    return "\n".join(lines)


# ---- a small Markdown reader for lessons ------------------------------------

def inline(text):
    parts = text.split("`")
    for i, part in enumerate(parts):
        part = html.escape(part)
        if i % 2:
            parts[i] = f"<code>{part}</code>"
        else:
            part = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", part)
            parts[i] = re.sub(r"(?<![\w*])\*(?!\s)([^*]+?)\*(?![\w*])", r"<em>\1</em>", part)
    return "".join(parts)


def code_block(body, caption=""):
    head = f"<figcaption>{html.escape(caption)}</figcaption>" if caption else ""
    return f'<figure class="code">{head}<pre><code>{html.escape(body.rstrip())}</code></pre></figure>'


def to_html(text):
    """Headings, paragraphs, lists, tables, quotes, fenced code and @file includes."""
    lines, out, i = text.strip("\n").split("\n"), [], 0
    starts = re.compile(r"(```|@file |#{2,3} |> |\| |- |\d+\. )")
    while i < len(lines):
        line = lines[i]
        if not line.strip():
            i += 1
        elif line.startswith("```"):
            end = i + 1
            while end < len(lines) and not lines[end].startswith("```"):
                end += 1
            out.append(code_block("\n".join(lines[i + 1:end])))
            i = end + 1
        elif line.startswith("@file "):
            out.append(code_block(include(line), line.split()[1]))
            i += 1
        elif re.match(r"#{2,3} ", line):
            out.append(f"<h3>{inline(line.split(' ', 1)[1])}</h3>")
            i += 1
        elif line.startswith("> "):
            quote = []
            while i < len(lines) and lines[i].startswith(">"):
                quote.append(lines[i][1:].strip())
                i += 1
            out.append(f"<blockquote><p>{inline(' '.join(quote))}</p></blockquote>")
        elif line.startswith("| "):
            rows = []
            while i < len(lines) and lines[i].startswith("|"):
                rows.append([c.strip() for c in lines[i].strip().strip("|").split("|")])
                i += 1
            head, body = rows[0], rows[2:]
            out.append('<div class="table"><table><thead><tr>'
                       + "".join(f"<th>{inline(c)}</th>" for c in head) + "</tr></thead><tbody>"
                       + "".join("<tr>" + "".join(f"<td>{inline(c)}</td>" for c in r) + "</tr>" for r in body)
                       + "</tbody></table></div>")
        elif re.match(r"(- |\d+\. )", line):
            tag = "ul" if line.startswith("- ") else "ol"
            marker = re.compile(r"- " if tag == "ul" else r"\d+\. ")
            items = []
            while i < len(lines) and (marker.match(lines[i]) or lines[i].startswith("  ")):
                if marker.match(lines[i]):
                    items.append(marker.sub("", lines[i], count=1))
                else:
                    items[-1] += " " + lines[i].strip()
                i += 1
            out.append(f"<{tag}>" + "".join(f"<li>{inline(t)}</li>" for t in items) + f"</{tag}>")
        else:
            para = [line.strip()]
            i += 1
            while i < len(lines) and lines[i].strip() and not starts.match(lines[i]):
                para.append(lines[i].strip())
                i += 1
            out.append(f"<p>{inline(' '.join(para))}</p>")
    return "".join(out)


# ---- steps ------------------------------------------------------------------

def pairs(meta, field):
    """`links` and `files` are lists of [label, target]."""
    found = meta.get(field, [])
    if not all(isinstance(p, list) and len(p) == 2 and all(isinstance(x, str) for x in p) for p in found):
        raise ValueError(f'{field} must look like [["Label", "target"], ...]')
    return found


def read_step(path):
    meta, body = front_matter(path)
    sid = re.sub(r"^\d+-", "", path.stem)
    if not STEP_ID.fullmatch(sid):
        raise ValueError("name the file like 10-my-step.md (lower case, digits and dashes)")
    for key, value in meta.items():
        if key not in STEP_FIELDS:
            raise ValueError(f"unknown field '{key}'")
        if type(value) is not STEP_FIELDS[key]:
            raise ValueError(f"'{key}' must be a {STEP_FIELDS[key].__name__}")
    missing = [k for k in ("title", "section", "summary") if not meta.get(k)]
    if missing:
        raise ValueError(f"missing {', '.join(missing)}")
    for key in ("requires", "keypoints", "exercises"):
        if not all(isinstance(x, str) for x in meta.get(key, [])):
            raise ValueError(f"'{key}' must be a list of strings")
    kind = meta.get("kind", "topic")
    if kind not in KINDS:
        raise ValueError(f"kind must be one of {', '.join(KINDS)}")

    links = pairs(meta, "links")
    if not all(url.startswith(("https://", "http://")) for _, url in links):
        raise ValueError("links must start with http:// or https://")
    node = {
        "id": sid, "stage": meta["section"], "kind": kind, "title": meta["title"],
        "summary": meta["summary"], "requires": meta.get("requires", []),
        "materials": [{"label": label, "url": url} for label, url in links]
                     + [{"label": label, "path": name} for label, name in pairs(meta, "files")],
        "exercises": [{"id": f"{sid}.e{i}", "text": text}
                      for i, text in enumerate(meta.get("exercises", []), 1)],
        "optional": "optional" in meta,
    }
    for key in ("keypoints", "priority", "day", "minutes"):
        if key in meta:
            node[key] = meta[key]
    if node["optional"]:
        node["whyOptional"] = meta["optional"]

    # Text after the header is the lesson; "## Solution" splits off the hidden part.
    lesson, _, solution = body.partition("\n## Solution\n")
    quiz = meta.get("quiz", [])
    for number, question in enumerate(quiz, 1):
        if not (isinstance(question, dict) and isinstance(question.get("answer"), bool)
                and question.get("text") and question.get("why")):
            raise ValueError(f"quiz question {number} needs text, answer (true or false) and why")
    if lesson.strip() or solution.strip() or quiz:
        node.update(practice=True, lesson=to_html(lesson), solution=to_html(solution))
    if quiz:
        node["quiz"] = [{"group": "Check yourself", **q, "n": n} for n, q in enumerate(quiz, 1)]
    return node


def read_document(path):
    """content/documents/*.txt: the first line is the title."""
    title, _, text = path.read_text(encoding="utf-8-sig").partition("\n")
    return {"title": title.strip(), "text": text.strip("\n")}


# ---- the whole roadmap ------------------------------------------------------

def schedule(nodes, days, start, problems):
    """Give every step its place in the plan: order, due date and effort."""
    by_id = {n["id"]: n for n in nodes}
    if len(by_id) != len(nodes):
        problems.append("two step files have the same name after the number")
    for node in nodes:
        for need in node["requires"]:
            if need not in by_id:
                problems.append(f"{node['id']}: requires '{need}', which is not a step")
        if node["optional"]:
            if "day" in node or "minutes" in node:
                problems.append(f"{node['id']}: an optional step has no day or minutes")
        elif not (1 <= node.get("day", 0) <= len(days) and node.get("minutes", 0) > 0):
            problems.append(f"{node['id']}: needs a day from 1 to {len(days)} and minutes, or `optional`")
    try:
        graphlib.TopologicalSorter({n["id"]: n["requires"] for n in nodes}).prepare()
    except graphlib.CycleError as error:
        problems.append(f"steps require each other in a circle: {' -> '.join(error.args[1])}")
    if problems:
        return

    # `nodes` is in file-name order, so steps of one day keep that order.
    planned = sorted((n for n in nodes if not n["optional"]), key=lambda n: n["day"])
    for order, node in enumerate(planned + [n for n in nodes if n["optional"]]):
        node["order"] = order
        if node["optional"]:
            continue
        minutes = node["minutes"]
        node["due"] = (start + timedelta(days=node["day"] - 1)).isoformat()
        node["effort"] = "simple" if minutes <= 20 else "medium" if minutes <= 35 else "complex"
    for node in planned:
        for need in node["requires"]:
            if by_id[need]["optional"] or by_id[need]["order"] > node["order"]:
                problems.append(f"{node['id']}: needs '{need}', which the plan does not do first")


def load(today=None):
    """The data for roadmap.json. Raises ContentError listing everything that is wrong."""
    problems = []
    try:
        course = tomllib.loads((CONTENT / "course.toml").read_text(encoding="utf-8-sig"))
        title, sections, days = course["title"], course["sections"], course["days"]
        start = course.get("start") or today or date.today()
        target = {"name": course.get("target", "Target date"),
                  "date": (start + timedelta(days=len(days))).isoformat()}
    except KeyError as error:
        raise ContentError([f"content/course.toml: missing {error}"]) from None
    except (OSError, ValueError, TypeError) as error:
        raise ContentError([f"content/course.toml: {error}"]) from None

    nodes, documents = [], []
    for path in sorted((CONTENT / "steps").glob("*.md")):
        try:
            node = read_step(path)
            if node["stage"] not in sections:
                raise ValueError(f"section '{node['stage']}' is not listed in course.toml")
            nodes.append(node)
        except (OSError, ValueError) as error:
            problems.append(f"content/steps/{path.name}: {error}")
    for path in sorted((CONTENT / "documents").glob("*.txt")):
        documents.append(read_document(path))
    if problems:
        raise ContentError(problems)

    schedule(nodes, days, start, problems)
    criteria = course.get("criteria", [])
    by_id = {n["id"]: n for n in nodes}
    for row in criteria:
        if not (isinstance(row.get("name"), str) and isinstance(row.get("points"), int)):
            problems.append("content/course.toml: each [[criteria]] needs a name and whole points")
            continue
        for sid in row.setdefault("steps", []):
            if sid in by_id:
                by_id[sid].setdefault("counts", []).append(row["name"])
            else:
                problems.append(f"content/course.toml: criterion '{row['name']}' names unknown step '{sid}'")
    if problems:
        raise ContentError(problems)

    plan = [{"date": (start + timedelta(days=i)).isoformat(), "title": name,
             "steps": [n["id"] for n in sorted(nodes, key=lambda n: n["order"]) if n.get("day") == i + 1]}
            for i, name in enumerate(days)]
    return {"title": title, "target": target, "sections": sections, "plan": plan,
            "criteria": criteria, "documents": documents, "nodes": nodes}


def warnings(data):
    """Things worth fixing that do not stop the roadmap from loading."""
    found = []
    for node in data["nodes"]:
        for material in node["materials"]:
            name = material.get("path", "").split("#")[0]
            if name and not (MATERIALS / name).is_file():
                found.append(f"{node['id']}: materials/{name} is not on this computer")
    ids = {n["id"] for n in data["nodes"]}
    found += [f"content/videos/{p.name}: there is no step called {p.stem}"
              for p in sorted((CONTENT / "videos").glob("*.md")) if p.stem not in ids]
    return found


def main():
    try:
        data = load()
    except ContentError as error:
        print("Problems found:", *error.problems, sep="\n  - ")
        return 1
    by_id = {n["id"]: n for n in data["nodes"]}
    print(f"{data['title']}: {len(by_id)} steps, {sum(n['optional'] for n in by_id.values())} optional")
    for day in data["plan"]:
        minutes = sum(by_id[s]["minutes"] for s in day["steps"])
        print(f"  {day['date']}  {minutes:3} min  {day['title']}: {', '.join(day['steps'])}")
    print(f"  {data['target']['date']}  {data['target']['name']}")
    for warning in warnings(data):
        print("Warning:", warning)
    return 0


if __name__ == "__main__":
    sys.exit(main())
