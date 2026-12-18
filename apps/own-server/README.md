# Run your own DFR server

This kit puts a server of your own on your computer. It signs Digital Facility Records (DFRs) in your organisation's name and keeps them, without Pyx.

## The one command

Open Docker Desktop first. Then paste this into the Terminal and press Enter:

```
curl -fsSL https://raw.githubusercontent.com/pyx-industries/pyx-toolkit/main/apps/own-server/install.sh | bash
```

It checks for curl, git and Docker, copies this repo into `~/pyx-toolkit` and starts the setup in `~/pyx-toolkit/apps/own-server`. The setup asks a few questions, builds your server, makes your DID and checks a first record. The first time takes about 15 minutes.

If you already have a copy of this repo, go into `apps/own-server` in the Terminal and run `bash setup.sh`.

The whole walk-through, with every question and what to answer, is in [GUIDE.md](GUIDE.md).

## What you need
- A Mac or a Linux PC with at least 8 GB of memory and 20 GB of free disk space. Windows hasn't been tried.
- Docker Desktop, with at least 4 GB of memory for Docker (Settings, Resources).
- The internet for the first start.
- Chrome or Firefox. Safari may not open the sign-in page.

## What you get

| Address | What it is |
|---|---|
| http://localhost:4200 | Issue a record, bring over an old one, and your library |
| http://localhost:4000 | The UN's playground: check a record yourself |
| http://localhost:3003 | The UN's Reference Implementation, which signs and keeps your records |

Only your own computer can open these.

**Keep a copy of `MY-PASSWORDS.txt` somewhere safe.** The setup makes it in the kit's folder, and nobody else has it. Without it the key of your DID and your records can't be opened again.

## Stop, start, take it off

In the kit's folder (`cd ~/pyx-toolkit/apps/own-server`, or wherever your copy is):

```
bash stop.sh                # stop; everything is kept
bash start.sh               # start again
bash remove-everything.sh   # take it all off this computer (asks first)
```

Read "What this can't do yet" in [GUIDE.md](GUIDE.md) before you count on this. One example: other people can't check your records yet.
