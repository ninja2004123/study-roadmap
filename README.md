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
- Works on phones, and can be shared over a private network (see below).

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

## Hosting it over Tailscale

The roadmap can run on one Linux machine (the **host**), in the background, from boot.
Tailscale gives it a private HTTPS address that your phone, your laptop and people
you share the machine with can open. Nothing is exposed to the public internet,
and no firewall ports need opening.

> **There is no login.** Everyone who can open the address sees and edits the same
> progress and notes, and can open the files in `materials/`.

The commands are for a Fedora host and are run on it, except the copy in step 1.
Another Linux with systemd works too (install Tailscale its way); Windows and macOS
need different steps.

### 1. Put the project on the host

Skip this if the host is the computer you already use.

A `git clone` has the code and the content. Your own materials, your own videos and your
progress are not in git, so if you have any, copy the whole folder instead:

```bash
rsync -aL --exclude '.*.swp' --exclude __pycache__ --exclude tutorials/.venv \
  --exclude tutorials/.cache --exclude tutorials/models \
  ./ USER@HOST:study-roadmap/
```

`-L` copies the files behind links, such as a `materials/` entry that points elsewhere.
`rsync` goes over SSH, so SSH must be on at the host (`sudo systemctl enable --now sshd`).

- Copy when you are ready to switch, so your latest progress goes along. After that,
  use only the host's address, or your progress splits between two computers.
- If you copy again later to update the files, add `--exclude 'app/progress.db*'`, or
  you will overwrite the host's progress with an old copy.

### 2. Run it in the background

First stop any `python3 app/server.py` you started by hand (Ctrl+C). Then:

```bash
cd ~/study-roadmap                  # wherever the project is
./deploy/install-service.sh
```

It now starts at boot, restarts if it crashes, and keeps running after you log out.

#### On Fedora CoreOS: run it in a container

CoreOS has no Python, so instead of the installer run these on the host. The project
must be in `~/study-roadmap`:

```bash
mkdir -p ~/.config/containers/systemd
cp ~/study-roadmap/deploy/roadmap.container ~/.config/containers/systemd/
podman pull docker.io/library/python:3.14-slim
systemctl --user daemon-reload
systemctl --user start roadmap            # also starts at boot, no "enable" needed
sudo loginctl enable-linger "$USER"       # keeps it running after you log out
```

To stop it for good, delete the copied `roadmap.container` file, then run
`systemctl --user daemon-reload` and `systemctl --user stop roadmap`. In step 4, CoreOS
installs packages with `sudo rpm-ostree install tailscale` (then reboot), not `dnf`.

### 3. Stop the host from sleeping

A sleeping machine serves nothing.

```bash
sudo systemctl mask sleep.target suspend.target hibernate.target hybrid-sleep.target
```

This turns off suspend entirely (undo it with `unmask`). If the host is a laptop that
should keep running with the lid closed, also do this and reboot:

```bash
sudo mkdir -p /etc/systemd/logind.conf.d
printf '[Login]\nHandleLidSwitch=ignore\nHandleLidSwitchExternalPower=ignore\nHandleLidSwitchDocked=ignore\n' |
  sudo tee /etc/systemd/logind.conf.d/lid.conf
```

If the disk is encrypted, a reboot (for example after a power cut) stops at the
passphrase prompt, and the roadmap stays offline until someone types it.

### 4. Turn on Tailscale

```bash
sudo dnf install tailscale           # if it is not installed yet
sudo systemctl enable --now tailscaled
sudo tailscale up                    # opens a sign-in link; skip if already signed in
```

In the [admin console](https://console.tailscale.com/admin):

1. **DNS** page: turn on **MagicDNS**, then **Enable HTTPS** under *HTTPS Certificates*.
   This publishes the machine's name in a public certificate log, so rename the
   machine first (**Machines** page) if its name says something private.
2. **Machines** page: open the host's **⋯** menu and choose **Disable key expiry**.
   Otherwise it drops off the network after some months.

Then publish the roadmap to your tailnet:

```bash
sudo tailscale serve --bg 8765
tailscale serve status               # shows the address
```

The address looks like `https://HOST.YOUR-TAILNET.ts.net`. The `--bg` setting
survives reboots. Do **not** use `tailscale funnel`: that would put it on the
public internet, without a password.

### 5. Open it

**Your own devices:** install Tailscale, sign in to the same account, open the address.

**Another Tailscale account:** on the **Machines** page, open the host's **⋯** menu,
choose **Share**, and send the invite by email or link. They accept it, then open the
full `https://HOST.YOUR-TAILNET.ts.net` address (the short machine name will not work
for them).

**Limit what shared people can reach.** Sharing a machine shares more than the
roadmap: with the default rules they can reach other services on it too, such as SSH
or file shares. On the **Access controls** page, change the allow-all rule's source
from `"*"` to `"autogroup:member"` (your own users) and give shared users HTTPS only:

```json
"grants": [
  { "src": ["autogroup:member"], "dst": ["*"], "ip": ["*"] },
  { "src": ["autogroup:shared"], "dst": ["*"], "ip": ["443"] }
]
```

Edit your existing rules rather than pasting over the whole file. If your file says
`"acls"` instead of `"grants"`, make the same source change there. If you use tagged
devices, `autogroup:member` does not include them, so add their tags to the first rule.

**On a phone:** install the Tailscale app and sign in, open the address, then
*Share → Add to Home Screen* (iPhone) or *⋮ → Add to Home screen* (Android).

### Day to day

| To do this | Run |
| --- | --- |
| Check it is running | `systemctl --user status roadmap` |
| Read its log | `journalctl --user -u roadmap -n 50` |
| Restart (after changing a `.py` file in `app/`) | `systemctl --user restart roadmap` |
| Stop it until the next boot | `systemctl --user stop roadmap` |
| Remove the service | `systemctl --user disable --now roadmap` |
| Stop sharing over Tailscale | `sudo tailscale serve reset` |
| Back up your progress | `cp app/progress.db ~/roadmap-backup.db` |

`serve reset` clears every `tailscale serve` setting on the machine, not only this one.

### If it does not open

- **On the host, `curl -I http://127.0.0.1:8765/` fails:** the service is not running;
  read the log.
- **That works but the address does not:** check `tailscale serve status`, that the
  other device has Tailscale switched on, and that the access rules allow port 443.
- **The host is offline in the admin console:** it is asleep, switched off, waiting at
  the disk passphrase, or its key has expired.

## Layout

| Path | What it is |
| --- | --- |
| `app/server.py` | Serves the page, the materials, the videos and the progress API (SQLite) |
| `app/content.py` | Loads and checks `content/` |
| `app/index.html`, `app/css/`, `app/js/` | The roadmap UI, plain HTML, CSS and JavaScript |
| `content/`, `materials/demo/` | The demo subject |
| `tutorials/` | The video engine; `generated/` holds the built videos |
| `deploy/` | Running it as a background service |
