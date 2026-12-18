# What the install script does

The README gives one line to paste. This page is for anyone who wants to know exactly what that line does before running it. Every step below is in the scripts in this folder, and you can read them first: `install.sh`, `setup.sh`, `start.sh`, `stop.sh` and `remove-everything.sh`. Nothing is installed outside Docker and the folder the script makes, with one exception: on Linux, if something the kit needs is missing, the setup offers to install it with your system's package manager (step 2 below). It shows every command first and runs nothing as root unless you answer yes.

## 1. `install.sh`: get the kit

Run as `curl -fsSL .../install.sh | bash`. The whole script is one function, so bash has read all of it before anything runs. A download cut off halfway runs nothing.

1. Checks that `curl`, `git` and `docker` are there. On a Mac it runs `git --version`, so the stub that only offers to install the Xcode tools counts as missing. If one is missing it says what to install and stops. Nothing is changed.
   On Linux it only needs `curl` and `git` here (the setup deals with Docker). If `git` is missing on Debian, Ubuntu, Fedora or Arch, it shows the one command that installs it and asks "Install git now?" (default no). Only a yes runs it, with `sudo` unless you're root.
2. Looks at `~/pyx-toolkit` (or `PYX_DIR`):
   - not there: `git clone --branch main https://github.com/pyx-industries/pyx-toolkit.git ~/pyx-toolkit`;
   - already a clone of this repo: asks "Use it?", `git fetch`, switches to `main` (or `PYX_BRANCH`) if it's on another branch, then a fast-forward-only `git merge`, which never overwrites a change of yours;
   - something else: leaves it alone and asks for another folder, or stops.
3. Goes into `~/pyx-toolkit/apps/own-server` and runs `bash setup.sh`, with the keyboard connected.

`PYX_BRANCH` installs another branch than `main`, for testing a change before it's merged. `PYX_REPO_URL` points it at a fork.

## 2. `setup.sh`: questions, then the start

1. **Welcome.** Says what the first start does and asks "Go on?". No changes yet.
2. **Checks.** The same checks as `start.sh`: Docker installed, running and with `docker compose` 2.22 or later; `git`, `curl` and `openssl`; at least 3500 MB of memory for Docker; 20 GB of free disk (only before the first build); and that ports 4200, 3003, 8080, 3334, 4000 and 8443 on 127.0.0.1 are free. If a port is busy it names the program (`lsof`) and waits.
   **If something is missing, on Linux** (Debian, Ubuntu and their kind, Fedora, Arch; the checks are in `prereqs.sh`): it lists the commands that would install it and asks "Install them now?" (default no). Only a yes runs them, one at a time, each shown first, with `sudo` unless you're root. `sudo` asks for your computer password itself; the setup never sees it. Without questions, it installs only with `--install-prereqs yes`, and `PYX_DRY_RUN=1` shows the commands without running any. What the commands do:
   - **Debian, Ubuntu:** `apt-get install` for the missing tools. For Docker, it adds Docker's own package repository (its signing key goes in `/etc/apt/keyrings/docker.asc`, the repository line in `/etc/apt/sources.list.d/docker.list`) and installs `docker-ce`, `docker-ce-cli`, `containerd.io`, `docker-buildx-plugin` and `docker-compose-plugin`. Debian's own packages and older Ubuntus' don't have Compose 2.22. If Docker is there already and only Compose is missing or too old, it installs just `docker-compose-plugin` from that repository and leaves the system's own Docker packages as they are.
   - **Fedora:** `dnf install` of the missing tools, and Fedora's own `moby-engine` and `docker-compose` for Docker.
   - **Arch:** `pacman -S --needed` of the missing tools, `docker` and `docker-compose`.
   - **After installing Docker:** `systemctl enable --now docker` (where systemd runs), and `usermod -aG docker <you>` so `docker` works without `sudo`. That counts from your next sign-in, so the setup then asks you to sign out and in (or run `newgrp docker`) and run it again.
   - **On a Mac, or another Linux:** it installs nothing. It says what to install and stops, as before.
3. **Questions.** Organisation name, username, password (at least 8 characters, typed twice, never shown), whether to use the community test copy (default no), and whether to add 1 to 5 sample records from `demo-data/records.json` (default no).
4. **Confirm.** A summary, and "Start now?". Answering no leaves everything as it was.
5. **Writes** `.setup-answers` (the answers, never the password, plus what `docker system df` showed before the first build) and, only if you chose the community test copy, `compose.override.yml` (a copy of `extras/community-test.yml`).
6. **Runs `bash start.sh`** (below).
7. **DID and records.** Stops the issuer for a moment and runs `node src/setup-run.js` in a one-off container of the issuer's image, with `demo-data/` mounted read-only. That makes the DID with your organisation's name, if there isn't one yet, issues the example record (and the sample records you chose) and waits for the RI's check of each one. It prints `Passed (4 of 4)` or what failed. Then it starts the issuer again. On a re-run it makes nothing twice.
8. **Done.** The addresses and the commands to stop, start and remove. On a Mac or a Linux desktop it offers to open http://localhost:4200.

`bash setup.sh` again skips the questions once `MY-PASSWORDS.txt` exists, and keeps the passwords, the DID and the records.

## 3. `start.sh`: build and start

1. The same checks as above.
2. **Passwords, the first time only.** Makes `MY-PASSWORDS.txt` (mode 600) with your owner username and password and random keys for every part (`openssl rand`). This file is the only copy: without `SIGNER_KEY` and `RI_DATA_KEY` your DID's keys and your records can't be opened again.
3. **The UN's source code**, the first time only: `git fetch --depth 1` of commit `303573b56df0bf4775941b8d1d6027b00511a005` (RI 0.7.3) from https://github.com/uncefact/tests-untp.git into `src/tests-untp`. It writes the UN's own Dockerfiles for the RI and the playground to `src/`, with lines added that keep the build within Docker's memory, turn off the build tools' telemetry and retry slow downloads.
4. **Downloads** the ready-made images that aren't there yet, each pinned by digest in `compose.yml`:
   - `postgres:17-alpine@sha256:af0fdbc877fc571fd90e131fc083cd84b6ab35e2123a34192592c016cffb8428` (the database)
   - `quay.io/keycloak/keycloak:26.8.3@sha256:d4b6ba7b426d96b94d4b47d631d6eaa435c86a4857785491522aec92c51bc222` (the login)
   - `caddy:2-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0` (the https server for your DID pages)
   - `ghcr.io/uncefact/project-vckit:1.2.2@sha256:2efc4c7074fc0013075d5d11cfcec9d26a65326ff89728a778930beee41a6df6` (the signer)
   - `ghcr.io/uncefact/project-storage-service:4.0.2@sha256:3ada23d3e44308e91e0812bb8afeb7882123786c4bc29b930123dce1c65b286c` (stores the signed records)
5. **Builds**, the first time only, the RI (`eject-kit-ri`) and the playground (`eject-kit-playground`) from the UN's source. Their Dockerfiles download their own base images and the npm and pnpm packages in the UN's lock files. This is most of the 15 minutes, and it uses most of Docker's memory and processor. A download that fails is tried again, up to 3 times in all.
6. **Builds the issuer page** (`eject-kit-issuer`) from `issuer/`, on `node:24-alpine` (not pinned by digest: the `node:24-alpine` Docker already has, or the newest one if it has none), with `npm ci` from `issuer/package-lock.json` and the two packages in `issuer/packages/`.
7. **Starts** everything as the Docker Compose project `eject-kit` and waits until each part says it's healthy, then checks four addresses from this computer.

Each step writes its full output to `logs/`.

## Ports

Every port is bound to 127.0.0.1, so only this computer can open it. Nothing listens on your network.

| Port | What answers there |
|---|---|
| 4200 | The issuer page: issue a record, bring one over, your library |
| 3003 | The UN's Reference Implementation (the RI) |
| 4000 | The UN's playground, which checks a record |
| 8080 | The login (Keycloak), at keycloak.localhost:8080 |
| 8443 | Your DID pages and status lists over https, at did.localhost:8443 |
| 3334 | The storage service, which serves the signed records |

The parts talk to each other on a Docker network of their own. With the community test copy switched on, one more part (`community-did`) connects out to port 13332 on this computer. It opens no port.

The parts restart by themselves when Docker starts, until you run `bash stop.sh`. Together they use 2 to 3 GB of memory while they run.

## What's on disk afterwards

- The folder `~/pyx-toolkit`, and in it, in `apps/own-server`: `MY-PASSWORDS.txt`, `.setup-answers`, `logs/`, `src/` (the UN's source) and, if chosen, `compose.override.yml`.
- In Docker: the images above, the three built images, the build cache, and five volumes: `eject-kit_db` (the RI's, the signer's and the login's data, with your DID's keys), `eject-kit_storage` (the signed records), `eject-kit_issuer` (the issuer page's list), `eject-kit_did-ca-private` and `eject-kit_did-ca` (the certificate for your DID pages).

## How to undo it

1. `bash stop.sh` stops it and keeps everything.
2. `bash remove-everything.sh` lists what it will remove and does nothing until you type `yes`. Then it removes the `eject-kit` containers, the five volumes (your records and your DID's keys with them), its network and the images it built or downloaded, each by its own name. If Docker had no images and no build cache before this kit (from `.setup-answers`), it then offers, with a second yes, to clear Docker's build cache and the images that are left. Otherwise it leaves those alone, because some may not be the kit's.
3. What stays: the folder. Delete `~/pyx-toolkit` yourself when you no longer need `MY-PASSWORDS.txt`. If you said no to the second question, Docker's build cache stays too: `docker system df` shows it, and `docker builder prune` clears it (that includes the cache of anything else you built).
4. Also left in place, if the setup installed them for you on Linux: Docker and the other packages it installed, Docker's package source on Debian and Ubuntu (`/etc/apt/sources.list.d/docker.list` and its key, `/etc/apt/keyrings/docker.asc`), and your place in the `docker` group. Other programs may use Docker, so the kit doesn't remove them. To remove them yourself on Debian or Ubuntu: `sudo apt-get remove docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin`, then `sudo rm /etc/apt/sources.list.d/docker.list /etc/apt/keyrings/docker.asc`, and `sudo gpasswd -d $USER docker`.
