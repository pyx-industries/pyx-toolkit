# Run your own DFR server

This guide takes you from nothing to your own server, with a signed Digital Facility Record (DFR) that passes its check, on your own computer and without Pyx. You don't need to know how to program. You paste one command and answer a few questions.

**What you get**
- A server of your own that signs records: the UN's Reference Implementation, "RI" from here on.
- A page where you fill in a DFR and issue it, bring over records from Pyx, and see all of them in your library.
- A playground: a page that checks any record.

**Prerequisites**
- Git 2.24 or later. Step 4 below shows which one you have.
- Docker Desktop 4.24 or later from docker.com, installed. It's a separate download, and it's free for personal use and small companies. On Linux, Docker Engine with the Compose plugin 2.22 or later is enough.

**Hardware**
- 8 GB of RAM is the recommended minimum, and 20 GB of free disk space for the first start.

**Tested on** macOS (a MacBook Air with Apple silicon) and Linux, with Chromium (Chrome) and Firefox. Safari may not open the sign-in page. Windows hasn't been tried yet.

**Time:** the setup says about 15 minutes. The first start downloads about 1.8 GB; when a download fails during the build, it waits and tries again by itself, up to 3 times in all. In our tests the first build took 9 to 23 minutes on a PC and 13 minutes on the MacBook Air. A slower connection takes longer. After that, starting takes about a minute.

## Part 1: Get ready

**1. Open Docker Desktop.** Wait until it says that the engine is running.

**2. Give Docker enough memory.** In Docker Desktop, go to Settings, then Resources. Memory should be at least 4 GB. If you changed it, click Apply & restart. The disk limit there should leave Docker room for about 20 GB more.

**3. Open the Terminal.** On a Mac, press Cmd and the space bar, type `Terminal` and press Enter.

**4. Check that you have Git,** the program that copies the kit and the UN's source code. Type `git --version` and press Enter. If you see 2.24 or a higher number, go on. If it's older, update Git first. If a window opens, click Install and wait until it's done. If you skip this, the next step tells you the same: `xcode-select --install`.

## Part 2: The one command

**5. Paste this line into the Terminal and press Enter:**
```
curl -fsSL https://raw.githubusercontent.com/pyx-industries/pyx-toolkit/main/apps/own-server/install.sh | bash
```
It gets the install script from this repo on GitHub.

*You see:* "Run your own DFR server: getting the kit", then "Copying the kit into" your home folder's `pyx-toolkit`, then the setup starts in its folder `apps/own-server`.

If git or Docker is missing, it says what to install and stops. Install it and paste the same line again. If curl is missing, the Terminal says it can't find curl: install curl first.

**Already have a copy of this repo?** In the Terminal, go into its folder `apps/own-server`, then type `bash setup.sh` and press Enter. From here on it's the same.

## Part 3: The setup's questions

Each question shows a suggested answer in square brackets. Press Enter alone to take it.

**6. Welcome.** It says what it sets up, that nothing contacts Pyx, and the six things the first start does in its 15 minutes, including why the computer is slow during the build. *Go on?* Press Enter for yes.

**7. Checking this computer.** You see a line with OK for each check: Docker installed and answering, docker compose, git, curl, openssl, Docker's memory, free disk space and the ports. If a check fails, it says what's wrong and what to do, and stops without changing anything. If a port is in use, it names the program if it can. Close that program and press Enter.

   **On Linux, if something is missing** (Docker, Compose, git, curl or openssl), it lists the exact commands that would install it and asks "Install them now?". Type yes to let it run them, or no to install them yourself. They use `sudo`, which asks for your computer password itself. If it adds you to the docker group, sign out and in again (or run `newgrp docker`), then run the same command again. On a Mac it installs nothing: install Docker Desktop and the Xcode tools first (Part 1).

**8. Your organisation.** Type your organisation's name exactly as it should be on your records and your DID, for example "River Bend Timber Pty Ltd". At most 100 characters. You can't change it later.

**9. Your sign-in.** A username for http://localhost:4200, `owner` if you press Enter. Use small letters, digits, dot and dash. Then a password:
- at least 8 characters,
- no spaces, no arrow or other control keys, and none of these: `$` `#` `'` `"` `\` `` ` ``,
- you don't see it while you type, and you type it twice.

Or press Enter alone and the setup makes a random one. Either way it's written only into `MY-PASSWORDS.txt` in the kit's folder.

**10. Community test copy.** *Use it?* Press Enter for no. Say yes only if the Pyx team asked you to try a record from the Pyx community test copy (see Part 6).

**11. Demo data.** *Add sample records?* Yes fills your library with 1 to 5 sample records (3 if you press Enter), so it isn't empty when you show it. They're named "EXAMPLE River Bend Sawmill 2" and so on. No is fine too. The screen shows where they come from: `demo-data/records.json` in the kit's folder. You can change them or put your own there before you answer; [demo-data/README.md](demo-data/README.md) says how.

**12. Ready to start.** A summary of your answers. The password only shows as "set" or "random". *Start now?* Press Enter for yes. Nothing was changed before this.

**13. Building and starting.** Each step shows its number out of the total, for example `[4/6]`, and a bar that moves with the time so far, then how long it took. If a step takes more than twice its usual time, the bar says so (in a window at least 72 characters wide) and keeps going. In a log file or a pipe you get one line per step instead. The longest step is "Building the UN's Reference Implementation". Leave the computer alone while it runs.

**14. Your DID and records.** The setup makes your DID with your organisation's name, issues one example record and your sample records, and has your server check each one.
*You see:* a line like `EXAMPLE River Bend Sawmill: Passed (4 of 4)` for each record, and last `All 1 record: Passed` (or `All 4 records: Passed` with 3 samples). The four points are: the signature is real, it isn't cancelled, today is within its dates, and it follows the UN's rules.

**15. Done.** It lists your addresses and offers to open http://localhost:4200 in your browser.

**16. Keep your keys file safe.** `MY-PASSWORDS.txt` in the kit's folder has your password and the keys that protect your DID and your records. Without it they can't be opened any more. Make a copy somewhere safe, and don't send it to anyone.

## Part 4: What you get

| Address | What it is |
|---|---|
| http://localhost:4200 | Issue a record, bring over an old one, and your library |
| http://localhost:4000 | The UN's playground: check a record yourself |
| http://localhost:3003 | The UN's Reference Implementation, which signs and keeps your records |

Only your own computer can open these. The kit also uses the ports 8080, 3334 and 8443 for its own parts.

**17. Open http://localhost:4200** in Chrome or Firefox and click **Sign in**, with the username and password from step 9. If the setup made the password, open `MY-PASSWORDS.txt` and copy what's behind `OWNER_PASSWORD=`, without the = sign.

**18. Click Library.** Your example record is there, with the samples if you asked for them. Click one to see "The check" with its four points.

## Part 5: Issue a record, and check it in the playground

**19. Click Issue a record.** Fill in the form. To try it out, press Alt+Shift+D (Option+Shift+D on a Mac): that fills the empty boxes with an example, for testing. Then click **Issue the record**. A record stays in your library: you can't delete or cancel it on this page yet.
*You see:* "The record is signed and in your library". After a few seconds, "The check" says "Passed" with four points, or what's wrong.

**20. Open your record** and scroll to "Check it in your playground". Click **Open in your playground**. It opens in a new tab, and the address of the record is copied for you.

**21. In the playground, paste the address** in the box under "or paste a URL" and click **Fetch**.
*You see:* under "Digital Facility Record", a line with a long code that ends in `.json`, with a green tick. Click the code to see every check.

The playground doesn't check whether a record has been cancelled. Your own server does. The public playground on the internet can't check this record, because it can't reach your computer.

## Part 6: Bring over your records from Pyx

When you leave Pyx, your records can come with you.

**22. At Pyx, open your record and click Download (.json).** Do this for each record, while your Pyx account still works.

**23. On your own server, click Bring over a record** at the top of the page. Choose the file and click **Bring it over**.
*You see:* the page of your old record, marked "Brought over", with the result of a real check. It's in your library too. To check it in the playground, follow the steps at the bottom of that page: there you use the file, not an address.

Your old records still carry your old DID from Pyx. They can only be checked while Pyx keeps your old DID page and its list of cancelled records online.

### Trying it with the Pyx community test copy

Only for the Pyx community test copy, not for records from the real Pyx. Records from the test copy name a DID that only the Pyx team's test computer knows, so your server can't check them on its own.

1. Ask the Pyx team to open the link to the test copy. They tell you when it's open.
2. Switch it on. Either answer yes at "Community test copy" in the setup (step 10), or, if your server is already set up, run this in the kit's folder:
   ```
   cp extras/community-test.yml compose.override.yml
   bash start.sh
   ```
   That adds one small part that passes only DID pages and lists of cancelled records on to the test copy.
3. Bring over the record as in step 23. *You see:* "Passed". If it says "Failed" because the link wasn't open yet, open the record again once it is and click **Check again**.

Once the Pyx team closes the link, **Check again** on that record says "Failed". That's expected: an old record still needs Pyx's DID page.

To stop using it, delete `compose.override.yml`, then take the extra part off with `docker stop eject-kit-community-did-1` and `docker rm eject-kit-community-did-1`. `bash remove-everything.sh` removes it too.

## Part 7: Stop, start again, run it again

All of these are run in the kit's folder. After the one command that's `~/pyx-toolkit/apps/own-server`, so: `cd ~/pyx-toolkit/apps/own-server`. If you chose another folder, go to `apps/own-server` in it instead.

- **Stop:** `bash stop.sh`. Your records stay.
- **Start again:** open Docker Desktop and run `bash start.sh`.
- If you don't stop it, it starts again by itself whenever Docker opens, and uses 2 to 3 GB of memory.
- **Run the setup again:** `bash setup.sh`, or paste the one command again (it asks "Use it?" about the folder that's there; press Enter, and it gets the latest version of the kit). The questions are skipped: you keep the same password, DID and records, and no record is issued twice.
- **Back up:** there's no tested way yet. Until there is, don't keep anything here that you can't lose.

## Part 8: Take it all off

```
bash remove-everything.sh
```
It lists what it will remove: the parts that run, your data (signed records, your DID's keys, the logins), their network, and the images it built or downloaded. It removes nothing until you type `yes`. After that, your records and your DID's keys are gone for good. A copy of `MY-PASSWORDS.txt` alone doesn't bring them back.

What stays afterwards:
- **The kit's folder,** with `MY-PASSWORDS.txt`. Put it in the Trash if you don't need it any more.
- **Docker's build cache,** several GB. If Docker had no images and no build cache before you set up this kit, it offers to clear those too, with its own `yes`. Answer no if you built or downloaded anything else in Docker since then. Otherwise it leaves them and tells you, because it can't tell this kit's share apart. You can clear them yourself later with `docker builder prune --all`, then `docker image prune --all`.
- **Docker itself,** and anything else the setup installed for you on Linux (with Docker's package source and your place in the `docker` group). Other programs may use Docker, so it stays. WHAT-THE-SCRIPT-DOES.md, "How to undo it", has the commands to remove it.

## What this can't do yet

- **Only you can check your records for now.** Your DID lives on `localhost`, which means your own computer. For records that others can check, your server needs its own web address with https. That's a job for someone who runs servers, and this guide doesn't cover it yet.
- **It's for one computer.** Don't put this set-up on the internet as it is.
- **The internet is needed for the first start.** After that, your server keeps a copy of the UN's pages with the rules for a record. In our test, issuing and checking still worked with the internet cut off. We haven't tried that right after a restart.
- **Your DID from Pyx doesn't come along.** You make a new one here. Keeping the old one is possible with Pyx's help, but the steps for that aren't built yet.
- **Links to your records only work on this computer.** Don't send them to anyone yet.

## If something goes wrong

Whatever stops it, the last lines say what happened and what to do. Fix that and run the same command again: `bash setup.sh` (or `bash start.sh`) goes on where it was and loses nothing.

| What you see | What to do |
|---|---|
| "Couldn't copy the kit from https://github.com/..." | Check the connection, then paste the same command again |
| "There is no apps/own-server in that copy" | The folder is an old copy of this repo, or another repo. Type another folder, or move it away and paste the command again |
| "there is a server from before ... but its password file is gone", after you used the older install from `~/pyx-own-server` | Both use the same server. Copy `MY-PASSWORDS.txt` from `~/pyx-own-server` into the new kit's folder `apps/own-server`, or remove the old one first with `bash remove-everything.sh` in `~/pyx-own-server` |
| "git isn't installed" | Run `xcode-select --install` on a Mac and follow the window, then paste the command again |
| "Docker is installed, but it does not answer" | Open Docker Desktop, wait until the engine is running, run it again |
| "port ... is already in use" | Another program uses that address. The message names it if it can. Close it, then run it again |
| "Docker may use ... MB of memory, and this needs at least 3500 MB" | Docker Desktop: Settings, Resources, Memory 4 GB or more, Apply & restart |
| It stops while building, with "killed", "heap" or "137" | Docker ran out of memory. Close other programs, look at step 2, run it again |
| "there is ... MB of free disk space" or "no space left" | Make room on the computer. If the computer has room, raise Docker's own disk limit in Settings, Resources |
| A building step takes much longer than usual | A download may have failed: it waits and tries again by itself, up to 3 times in all. If it still stops, check the internet and run it again. What already arrived is kept |
| "one of the parts did not get ready" | A computer that was busy or asleep can cause this. Run it again first |
| "The folder ... is already there. It isn't a copy of the kit" | Type another folder, for example `~/pyx-toolkit-2`, or press Enter to stop |
| A page doesn't open in Safari | Use Chrome or Firefox |
| "Your RI doesn't answer", right after starting | Wait a minute and click **Issue the record** again. What you typed is still on the page |
| A warning about the certificate at `did.localhost:8443` | That's normal: only your own server trusts that address. You don't need to open it |
| You've lost your password | It's in `MY-PASSWORDS.txt` |
| "there is a server from before ... but its password file is gone" | Put your copy of `MY-PASSWORDS.txt` back in the folder |
