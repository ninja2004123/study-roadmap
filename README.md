# Study Roadmap

A self-hosted study planner. You describe what you want to learn in plain text files, and it
turns them into a roadmap with due dates, a day-by-day plan, lessons, quizzes, notes,
progress tracking and short narrated videos.

The repo ships with a small demo about **paper planes**, so you can try everything before
you replace it with your own subject.

![The roadmap with the paper-plane demo](docs/screenshot.png)

## Quick start

Needs Python 3.11 or newer. There is nothing to install.

```bash
python3 app/server.py          # then open http://127.0.0.1:8765/
```

Or, without installing Python: `docker compose up -d`.

## What it does

- **Roadmap:** steps grouped into sections, lines showing what builds on what, and side
  branches for assignments and checkpoints.
- **Plan:** every study day up to your target date, with the time each step needs.
  Steps marked ★ are the ones to do first if you fall behind.
- **Practice:** lessons with a hidden solution, True/False quizzes, a points table and
  plain-text documents.
- **Videos:** built on your computer from text scripts, with a neural voice, captions,
  chapters and speed control. The player remembers where you stopped.
- **Progress:** status, ticked exercises and notes, saved to SQLite and exportable as JSON.
- Works on phones, and runs in Docker if you prefer.

## Make it your own

Everything about the subject is in `content/`. The code holds none of it.

| Path | What it is |
| --- | --- |
| `content/course.toml` | Title, sections, study days, target date, points table |
| `content/steps/NN-name.md` | One file per step |
| `content/videos/name.md` | The script of the video for step `name` |
| `content/documents/*.txt` | Texts shown on the Practice page; the first line is the title |
| `materials/` | Files your steps link to |

Edit a file and reload the page. To check for mistakes and see the plan:

```bash
python3 app/content.py
```

### Add a step

Create `content/steps/65-paint-it.md`:

```toml
+++
title = "Paint it"
section = "Testing"             # one of the sections in course.toml
day = 3                         # study day, counted from 1
minutes = 15
requires = ["trim"]             # other steps, by file name without the number
summary = "Add colour without adding much weight."
exercises = ["Colour one wing and throw it again."]
+++
Text written here becomes the step's **lesson**.

## Solution

And this part stays hidden until you ask for it.
```

That is all: the step now has a place on the roadmap, a due date and a row in the plan.
The number in the file name sets the order within a day.

| Field | Meaning |
| --- | --- |
| `title`, `section`, `summary` | Required |
| `day`, `minutes` | Required, unless the step is optional |
| `optional` | Why it can be skipped; used instead of `day` and `minutes` |
| `kind` | `topic` (default), `build`, `assignment` or `checkpoint` (the last two branch to the side) |
| `requires` | Steps that come first |
| `priority` | `true` adds the ★ |
| `exercises`, `keypoints` | Lists of text; `keypoints` show as "Must know" |
| `links` | `[["Label", "https://…"]]` |
| `files` | `[["Label", "folder/file.pdf#page=3"]]`, inside `materials/` |
| `[[quiz]]` | Repeated table with `text`, `answer` (`true`/`false`), `why`, and optional `source`, `group` |

A lesson understands headings (`##`), lists, tables, quotes, code blocks, `` `code` ``,
`**bold**` and `@file path first-last`, which shows lines of a file in the project.
Put `[[quiz]]` tables last in the header, after all the other fields.

By default the plan starts today, so the demo never looks overdue. Set `start` in
`course.toml` to fix the dates.

### Your own files stay private

Everything in `materials/` except `materials/demo/` is ignored by git, and so is your
progress (`app/progress.db`). Keep books, slides and downloads there.

## Videos

The three demo videos are included. To make your own, write `content/videos/<step>.md`
and build it: see [tutorials/README.md](tutorials/README.md).

## Run it with Docker

```bash
docker compose up -d      # start, then open http://127.0.0.1:8765/
docker compose logs       # what it says
docker compose down       # stop; your progress is kept
```

`compose.yaml` runs this folder in the official Python image, so there is nothing to build.
The folder is mounted read-only, and edits to `content/` show when you reload the page. A link
in `materials/` that points outside the folder does not open inside the container.

With Docker, progress is kept in a volume, not in `app/progress.db`. To back it up:

```bash
docker compose cp roadmap:/data/progress.db progress-backup.db
```

`docker compose down -v` deletes that volume, progress included.

## Without Docker, in the background

On Linux with systemd, this starts it now and at every boot:

```bash
./deploy/install-service.sh            # optionally followed by a port
```

Check it with `systemctl --user status roadmap`, and remove it with
`systemctl --user disable --now roadmap`.

## Open it from other devices

By default only the computer running it can open it. **There is no login:** anyone who can
reach it can read and change your progress and notes, and open the files in `materials/`.

To let in the devices on your own network, create a file named `.env` next to `compose.yaml`
(git ignores it), with your computer's address:

```
ROADMAP_BIND=0.0.0.0
ROADMAP_HOSTS=192.168.1.20
```

Run `docker compose up -d` again, then open `http://192.168.1.20:8765/` on the other device.
`ROADMAP_HOSTS` lists the names or addresses typed into the browser, separated by commas.
Requests for any other name are refused. Your firewall may also need to allow the port.

Without Docker, the same is:

```bash
ROADMAP_HOSTS=192.168.1.20 python3 app/server.py --host 0.0.0.0
```

Do not open this port to the internet. To reach it from outside your network, use a VPN, or
a reverse proxy that adds HTTPS and a login, and add the public name to `ROADMAP_HOSTS`.

## Layout

| Path | What it is |
| --- | --- |
| `app/server.py` | Serves the page, the materials, the videos and the progress API (SQLite) |
| `app/content.py` | Loads and checks `content/` |
| `app/index.html`, `app/css/`, `app/js/` | The roadmap UI, plain HTML, CSS and JavaScript |
| `content/`, `materials/demo/` | The demo subject |
| `tutorials/` | The video engine; `generated/` holds the built videos |
| `compose.yaml` | Running it with Docker |
| `deploy/` | Running it as a systemd service |
