"""Turn one scene into a self-contained 1920x1080 HTML page.

The page exposes setState(beat, t): t runs 0..1 as that beat appears, so the
renderer can capture any instant deterministically.
"""
import json
import re
from html import escape
from pathlib import Path

from pygments.lexers import get_lexer_by_name
from pygments.token import STANDARD_TYPES

from . import diagram
from .script import ScriptError, line_spec

HERE = Path(__file__).parent
CODE_AREA = 770          # pixels available for a code listing
CATEGORY = {"concept": "Concept", "walkthrough": "Walkthrough", "assignment": "Assignment guide"}


def rich(text):
    text = escape(text, quote=False)
    text = re.sub(r"`([^`]+)`", r"<code>\1</code>", text)
    return re.sub(r"\*\*([^*]+)\*\*", r"<b>\1</b>", text)


def highlight(lines, lang):
    """Syntax-highlight, returning one HTML string per source line."""
    lexer = get_lexer_by_name(lang, stripnl=False, ensurenl=False)
    out = [""]
    for token, value in lexer.get_tokens("\n".join(lines)):
        while token not in STANDARD_TYPES:
            token = token.parent
        cls = STANDARD_TYPES[token]
        for index, piece in enumerate(value.split("\n")):
            if index:
                out.append("")
            if piece:
                out[-1] += f'<span class="{cls}">{escape(piece, quote=False)}</span>' if cls else escape(piece, quote=False)
    return (out + [""] * len(lines))[:len(lines)]


def code_scene(scene, where):
    if len(scene.blocks) != 1:
        raise ScriptError(f"{where}: a code scene needs exactly one <<< block")
    block = scene.blocks[0]
    count = len(block.lines)
    longest = max(map(len, block.lines), default=0)
    if longest > 132:
        raise ScriptError(f"{where}: a code line is {longest} characters; keep it under 133")
    size = 37 if count <= 12 and longest <= 70 else 31 if count <= 16 and longest <= 86 else 27
    if longest > 96:                        # long lines: smaller, not cut off
        size = min(size, int(1600 / (longest * .6)))
    height = round(size * 1.55)

    focus, shown = [], {}
    for index, beat in enumerate(scene.beats):
        lines, reveal = line_spec(beat.spec, count, where)
        focus.append(sorted(lines) if lines else None)
        if reveal:
            for number in lines:
                shown.setdefault(number, index)
    scroll, position = [], 0
    for lines in focus:
        if lines:
            middle = (lines[0] - 1 + lines[-1]) / 2 * height
            top = (lines[0] - 1) * height
            position = min(middle - CODE_AREA / 2, max(top - height, 0))
        position = max(0, min(position, count * height - CODE_AREA + height))
        scroll.append(round(position))

    hidden = bool(shown)
    rows = []
    for number, content in enumerate(highlight(block.lines, block.lang), 1):
        show = f' data-show="{shown.get(number, 0)}"' if hidden else ""
        rows.append(f'<div class="line" data-line="{number}"{show}><i>{number}</i><pre>{content or " "}</pre></div>')
    caption = f'<div class="caption">{escape(block.caption)}</div>' if block.caption else ""
    visible = min(CODE_AREA, count * height)
    return (f'<div class="code" style="font-size:{size}px">{caption}<div class="viewport" style="height:{visible}px">'
            f'<div class="listing" style="line-height:{height}px">{"".join(rows)}</div></div></div>'), {"focus": focus, "scroll": scroll}


def console_scene(scene, where):
    if not scene.blocks:
        raise ScriptError(f"{where}: a console scene needs a <<< block")
    longest = max((len(l) for b in scene.blocks for l in b.lines), default=1) or 1
    side = len(scene.blocks) == 2 and longest <= 44
    total = (max if side else sum)(len(b.lines) for b in scene.blocks) + (0 if side else 2 * len(scene.blocks))
    tall = 38 if total <= 9 else 29 if total <= 17 else 25 if total <= 22 else 22
    wide = int((770 if side else 1640) / (longest * .61))       # pixels / mono character width
    size = min(tall, wide)
    if size < 21:
        raise ScriptError(f"{where}: a console line is {longest} characters; break it up")
    panes = []
    for block in scene.blocks:
        body = "\n".join(highlight(block.lines, block.lang))
        caption = f'<div class="caption">{escape(block.caption)}</div>' if block.caption else ""
        panes.append(f'<div class="pane" data-show="{block.beat}">{caption}<pre>{body}</pre></div>')
    return f'<div class="console {"side" if side else ""}" style="font-size:{size}px">{"".join(panes)}</div>', {}


def list_scene(scene, where):
    tag = "ol" if scene.kind == "steps" else "ul"
    rows, hot = [], {}
    for item in scene.items:
        text = re.sub(r"^(-|\d+\.)\s+", "", item.text)
        marks = str(item.beat) if scene.kind == "steps" else ""
        rows.append(f'<li data-show="{item.beat}" data-hot="{marks}">{rich(text)}</li>')
    dense = " dense" if len(rows) > 5 or sum(len(i.text) for i in scene.items) > 330 else ""
    return f'<{tag} class="list{dense}">{"".join(rows)}</{tag}>', {}


def compare_scene(scene, where):
    titles = [t.strip() for t in scene.heading.split("|")]
    if len(titles) != 2:
        raise ScriptError(f"{where}: compare needs 'Left | Right' as its heading")
    columns = ["", ""]
    for item in scene.items:
        if item.text[0] not in "<>":
            raise ScriptError(f"{where}: compare lines start with < or >")
        columns[item.text[0] == ">"] += f'<li data-show="{item.beat}">{rich(item.text[1:].strip())}</li>'
    cards = "".join(f'<section><h2>{rich(t)}</h2><ul>{c}</ul></section>' for t, c in zip(titles, columns))
    return f'<div class="compare">{cards}</div>', {}


def table_scene(scene, where):
    rows = [(i.beat, [c.strip() for c in i.text.strip("|").split("|")]) for i in scene.items]
    if len(rows) < 2 or len({len(cells) for _, cells in rows}) != 1:
        raise ScriptError(f"{where}: a table needs a header and rows of equal width")
    head = "".join(f"<th>{rich(c)}</th>" for c in rows[0][1])
    body = "".join(f'<tr data-show="{beat}">' + "".join(f"<td>{rich(c)}</td>" for c in cells) + "</tr>"
                   for beat, cells in rows[1:])
    dense = " dense" if len(rows) > 7 else ""
    return f'<table class="grid{dense}"><thead><tr>{head}</tr></thead><tbody>{body}</tbody></table>', {}


def title_scene(scene, meta):
    later = 1 if len(scene.beats) > 1 else 0
    goals = "".join(f'<li data-show="{later}">{rich(o)}</li>' for o in meta["objectives"])
    return (f'<div class="intro"><p class="badge">{CATEGORY[meta["category"]]}</p>'
            f'<h1>{rich(meta["title"])}</h1>'
            f'<p class="after" data-show="{later}">After this video you can</p><ul class="goals">{goals}</ul></div>'), {}


def outro_scene(scene, meta):
    tasks = "".join(f"<li>{rich(t)}</li>" for t in meta["exercises"])
    return (f'<div class="outro"><p class="badge">Your turn</p><h1>Now practise it</h1><ul class="tasks">{tasks}</ul>'
            f'<p class="after">Then tick the exercises and mark this step as done.</p></div>'), {}


def page(scene, meta, name):
    where = f"{name}:{scene.line}"
    heading = ""
    if scene.kind == "title":
        body, extra = title_scene(scene, meta)
    elif scene.kind == "outro":
        body, extra = outro_scene(scene, meta)
    else:
        if scene.kind == "diagram":
            body, extra = diagram.render(scene, where), {}
        else:
            maker = {"code": code_scene, "console": console_scene, "compare": compare_scene,
                     "table": table_scene}.get(scene.kind, list_scene)
            body, extra = maker(scene, where)
        if scene.kind != "compare":
            heading = f'<h1 class="heading">{rich(scene.heading)}</h1>'
    css = (HERE / "theme.css").read_text()
    js = (HERE / "stage.js").read_text()
    data = json.dumps(extra)
    # The script sits in a block: set_content() keeps the window, and a second top-level
    # `const` would stop every later scene's script (no highlighting, no scrolling).
    return f"""<!doctype html><meta charset="utf-8"><style>{css}</style>
<body class="{meta['category']} kind-{scene.kind}">
<header><span class="node">{escape(meta['section'])}</span><span>{escape(meta['title'])}</span></header>
<main>{heading}{body}</main>
<script>{{ const SCENE = {data};
{js} }}</script>"""
