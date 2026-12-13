"""Draw a box-and-arrow diagram from grid positions, as inline SVG.

    node id (col,row) Label | second line .colour
    group id (col,row)-(col,row) Label
    edge a -> b : label          ->  arrow   -->  dashed   -^  inherits   --  line
    ~ {+a +a>b *a} narration     +  reveals, *  highlights
"""
import re
from html import escape

from .script import ScriptError

WIDTH, HEIGHT = 1720, 760
NODE = re.compile(r"node\s+(\w+)\s+\(([\d.]+),\s*([\d.]+)\)\s+(.*?)(?:\s+\.(\w+))?$")
GROUP = re.compile(r"group\s+(\w+)\s+\(([\d.]+),\s*([\d.]+)\)-\(([\d.]+),\s*([\d.]+)\)\s+(.*?)(?:\s+\.(\w+))?$")
EDGE = re.compile(r"edge\s+(\w+)\s+(->|-->|-\^|--)\s+(\w+)(?:\s*:\s*(.*))?$")


def render(scene, where):
    nodes, groups, edges = {}, {}, []
    for item in scene.items:
        if match := NODE.match(item.text):
            key, col, row, label, colour = match.groups()
            label, _, sub = label.partition("|")
            nodes[key] = dict(col=float(col), row=float(row), label=label.strip(),
                              sub=sub.strip(), colour=colour or "")
        elif match := GROUP.match(item.text):
            key, c1, r1, c2, r2, label, colour = match.groups()
            groups[key] = dict(box=(float(c1), float(r1), float(c2), float(r2)),
                               label=label.strip(), colour=colour or "")
        elif match := EDGE.match(item.text):
            a, kind, b, label = match.groups()
            edges.append(dict(a=a, b=b, kind=kind, label=(label or "").strip(), key=f"{a}>{b}"))
        else:
            raise ScriptError(f"{where}: not a diagram line: {item.text}")

    known = set(nodes) | set(groups) | {e["key"] for e in edges}
    for edge in edges:
        if edge["a"] not in nodes or edge["b"] not in nodes:
            raise ScriptError(f"{where}: edge {edge['key']} names a missing node")

    # Which beat reveals what, and which beats highlight it.
    shown, hot = {}, {}
    for index, beat in enumerate(scene.beats):
        for token in beat.spec.strip("{}").split():
            sign, key = token[0], token[1:]
            if sign not in "+*" or key not in known:
                raise ScriptError(f"{where}: unknown diagram reference {token!r}")
            if sign == "+":
                shown.setdefault(key, index)
            else:
                hot.setdefault(key, []).append(index)
    uses_reveal = bool(shown)

    def attrs(key):
        beat = shown.get(key, 0 if not uses_reveal else None)
        if beat is None:                  # never revealed by name: there from the start
            beat = 0
        marks = ",".join(map(str, hot.get(key, [])))
        return f'data-show="{beat}" data-hot="{marks}"'

    cols = max([n["col"] for n in nodes.values()] + [g["box"][2] for g in groups.values()]) + 1
    rows = max([n["row"] for n in nodes.values()] + [g["box"][3] for g in groups.values()]) + 1
    cw, ch = WIDTH / cols, HEIGHT / rows
    # Leave room for an arrow (and its label) between neighbouring boxes.
    gap_x, gap_y = 90, 56
    for edge in edges:
        a, b = nodes[edge["a"]], nodes[edge["b"]]
        if a["row"] == b["row"] and abs(a["col"] - b["col"]) <= 1:
            gap_x = max(gap_x, len(edge["label"]) * 15.5 + 130 if edge["label"] else 90)
        if a["col"] == b["col"] and edge["label"]:
            gap_y = max(gap_y, 116)
    bw, bh = max(min(cw - gap_x, 440), 250), min(ch - gap_y, 150)

    def centre(node):
        return (node["col"] + .5) * cw, (node["row"] + .5) * ch

    def border(node, towards, gap=6):
        (x, y), (tx, ty) = centre(node), towards
        dx, dy = tx - x, ty - y
        scale = min((bw / 2 + gap) / abs(dx) if dx else 1e9, (bh / 2 + gap) / abs(dy) if dy else 1e9)
        return x + dx * scale, y + dy * scale

    out = [f'<svg class="diagram" viewBox="0 0 {WIDTH} {HEIGHT}" width="{WIDTH}" height="{HEIGHT}">',
           '<defs>'
           '<marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" class="head"/></marker>'
           '<marker id="inherit" viewBox="0 0 12 12" refX="11" refY="6" markerWidth="11" markerHeight="11" orient="auto-start-reverse"><path d="M1 1L11 6L1 11z" class="hollow"/></marker>'
           '</defs>']
    for key, group in groups.items():
        c1, r1, c2, r2 = group["box"]
        x, y, w, h = c1 * cw + 14, r1 * ch + 6, (c2 - c1 + 1) * cw - 28, (r2 - r1 + 1) * ch - 12
        out.append(f'<g class="group {group["colour"]}" {attrs(key)}>'
                   f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="22"/>'
                   f'<text x="{x + 24}" y="{y + 38}">{escape(group["label"])}</text></g>')
    labels = []
    for edge in edges:
        a, b = nodes[edge["a"]], nodes[edge["b"]]
        x1, y1 = border(a, centre(b))
        x2, y2 = border(b, centre(a))
        both = any(o["a"] == edge["b"] and o["b"] == edge["a"] for o in edges)
        if both:                          # keep a pair of opposite arrows apart
            length = max(((x2 - x1) ** 2 + (y2 - y1) ** 2) ** .5, 1)
            ox, oy = -(y2 - y1) / length * 24, (x2 - x1) / length * 24
            x1, y1, x2, y2 = x1 + ox, y1 + oy, x2 + ox, y2 + oy
        marker = {"->": "arrow", "-->": "arrow", "-^": "inherit", "--": ""}[edge["kind"]]
        dashed = " dashed" if edge["kind"] == "-->" else ""
        out.append(f'<g class="edge{dashed}" {attrs(edge["key"])}>'
                   f'<path d="M{x1:.1f} {y1:.1f}L{x2:.1f} {y2:.1f}" data-marker="{marker}"/></g>')
        if edge["label"]:
            x, y = (x1 + x2) / 2, (y1 + y2) / 2
            width = len(edge["label"]) * 15.5 + 30
            labels.append(f'<g class="label" {attrs(edge["key"])}>'
                          f'<rect x="{x - width / 2:.1f}" y="{y - 22:.1f}" width="{width:.1f}" height="44" rx="22"/>'
                          f'<text x="{x:.1f}" y="{y + 8:.1f}">{escape(edge["label"])}</text></g>')
    for key, node in nodes.items():
        x, y = centre(node)
        size = min(41, (bw - 36) / max(len(node["label"]), 1) / .55)
        sub_size = min(30, (bw - 30) / max(len(node["sub"]), 1) / .52)
        sub = f'<text class="sub" x="{x}" y="{y + 34}" style="font-size:{sub_size:.0f}px">{escape(node["sub"])}</text>' if node["sub"] else ""
        out.append(f'<g class="node {node["colour"]}" {attrs(key)}>'
                   f'<rect x="{x - bw / 2}" y="{y - bh / 2}" width="{bw}" height="{bh}" rx="18"/>'
                   f'<text x="{x}" y="{y + (0 if sub else size / 3)}" style="font-size:{size:.0f}px">{escape(node["label"])}</text>{sub}</g>')
    out += labels
    out.append("</svg>")
    return "".join(out)
