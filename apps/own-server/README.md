# Run your own DFR server

This kit puts a server of your own on your computer. It signs Digital Facility Records (DFRs) in your organisation's name and keeps them, without Pyx.

## The one command

Open Docker Desktop first. Then paste this into the Terminal and press Enter:

```
curl -fsSL https://raw.githubusercontent.com/pyx-industries/pyx-toolkit/main/apps/own-server/install.sh | bash
```

It checks for curl, git and Docker, copies this repo into `~/pyx-toolkit` and starts the setup in `~/pyx-toolkit/apps/own-server`. The setup asks a few questions, builds your server, makes your DID and checks a first record. The first time takes about 15 minutes.

If you already have a copy of this repo, go into `apps/own-server` in the Terminal and run `bash setup.sh`.

The whole walk-through, with every question and what to answer, is in [GUIDE.md](GUIDE.md). To check exactly what the command does before you run it (each step, what it downloads, which ports it opens and how to undo it), read [WHAT-THE-SCRIPT-DOES.md](WHAT-THE-SCRIPT-DOES.md).

## Prerequisites

- **Git 2.24 or later.** On a Mac, `xcode-select --install` gives you a recent one.
- **Docker Desktop 4.24 or later** (it comes with Docker Compose 2.22, which the scripts need). On Linux, Docker Engine with the Compose plugin 2.22 or later works too.

**On Linux** (Debian, Ubuntu, Fedora, Arch) the setup can install all of these for you: it lists the exact commands and asks before it uses `sudo`. On a Mac, install them yourself first. [WHAT-THE-SCRIPT-DOES.md](WHAT-THE-SCRIPT-DOES.md) lists what gets installed.

In Docker Desktop, give Docker at least 4 GB of memory (Settings, Resources). The setup checks for 3.5 GB and stops with a clear message if there is less.

## Hardware

- **Memory:** 8 GB RAM is the recommended minimum. The first build uses nearly all of Docker's 4 GB for a few minutes.
- **Disk:** 20 GB free for the first start. Afterwards it uses less.

## Tested on

- **Browsers:** Chromium (Chrome) and Firefox. Safari may not open the sign-in page.
- **Systems:** macOS (MacBook Air with Apple silicon) and Linux. Windows hasn't been tried yet.
  If you try it on Windows: paste the one line into Git Bash (it comes with [Git for Windows](https://git-scm.com/download/win)), with Docker Desktop open.

## What you get

| Address | What it is |
|---|---|
| http://localhost:4200 | Issue a record, bring over an old one, and your library |
| http://localhost:4000 | The UN's playground: check a record yourself |
| http://localhost:3003 | The UN's Reference Implementation, which signs and keeps your records |

Only your own computer can open these.

The Pyx Community Tools logo and the links to the Pyx Community forum and chat at the bottom of every page are in `issuer/public/footer.html`: change that file, or delete it for no footer, then run `bash start.sh`.

**Keep a copy of `MY-PASSWORDS.txt` somewhere safe.** The setup makes it in the kit's folder, and nobody else has it. Without it the key of your DID and your records can't be opened again.

## Stop, start, take it off

In the kit's folder (`cd ~/pyx-toolkit/apps/own-server`, or wherever your copy is):

```
bash stop.sh                # stop; everything is kept
bash start.sh               # start again
bash remove-everything.sh   # take it all off this computer (asks first)
```

Read "What this can't do yet" in [GUIDE.md](GUIDE.md) before you count on this. One example: other people can't check your records yet.

## Bring a record over from the Pyx community

The setup's last screen says how: download the record's `.json` from My credentials on the community site, then on http://localhost:4200 press "Bring over a record" and choose that file.

## Tests

`bash test/prereqs.test.sh` checks the prerequisites step (which Linux, what's missing, the install commands, and that a dry run changes nothing) with fake tools: no Docker, no root, no network.
