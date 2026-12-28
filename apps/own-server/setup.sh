#!/usr/bin/env bash
# Sets up your own server step by step: asks a few questions, then runs bash start.sh.
# Safe to run again: the second time it skips the questions and keeps your passwords, your DID and your records.
# Written for bash 3.2, the version that comes with a Mac.
#
# Without questions (for tests):
#   bash setup.sh --yes --org NAME --username NAME --demo-data N --community-test no [--install-prereqs yes]
#   The owner password comes from PYX_OWNER_PASSWORD, or a random one is made.
#   --install-prereqs yes lets it install what's missing on Linux (git, curl, openssl, Docker, Compose) with sudo;
#   without it, --yes stops and lists what it would install. PYX_DRY_RUN=1 only shows those commands, and stops before the setup questions
#   even when nothing is missing.
set -u
cd "$(dirname "$0")" || exit 1

PASSWORDS=MY-PASSWORDS.txt
ANSWERS=.setup-answers
PORTS='4200 3003 8080 3334 4000 8443'
NEED_MEMORY_MB=3500
NEED_DISK_MB=20000
DEMO_HELP=https://github.com/pyx-industries/pyx-toolkit/blob/main/apps/own-server/demo-data/README.md
UNTP_COMMIT=$(sed -n 's/^UNTP_COMMIT=\([0-9a-f]*\).*/\1/p' start.sh)

yes_mode=no org='' username='' demo='' community='' password='' install_prereqs=''
# For tests only: another start script, so the setup's own steps can be tried without building the server.
START_SH=${PYX_START_SH:-start.sh}
usage() {
	echo 'Use: bash setup.sh [--yes] [--org NAME] [--username NAME] [--demo-data 0-5] [--community-test yes|no] [--install-prereqs yes|no]'
	exit 2
}
while [ $# -gt 0 ]; do
	case $1 in
	--yes | -y) yes_mode=yes ;;
	--org) [ $# -ge 2 ] || usage; org=$2; shift ;;
	--username) [ $# -ge 2 ] || usage; username=$2; shift ;;
	--demo-data) [ $# -ge 2 ] || usage; demo=$2; shift ;;
	--community-test) [ $# -ge 2 ] || usage; community=$2; shift ;;
	--install-prereqs) [ $# -ge 2 ] || usage; install_prereqs=$2; shift ;;
	-h | --help) usage ;;
	*) echo "Unknown option: $1"; usage ;;
	esac
	shift
done

say() { printf '%s\n' "$*"; }
screen() { printf '\n== %s\n\n' "$*"; }
stop_with() { # what happened, then what to do, one line each
	printf '\nIt stopped: %s\n' "$1"
	shift
	while [ $# -gt 0 ]; do printf '  %s\n' "$1"; shift; done
	printf '\nNothing is lost. Run bash setup.sh again when this is fixed.\n'
	exit 1
}
# ask "Question" default : the answer, or the default when Enter alone (or --yes)
ask() {
	local reply
	if [ $yes_mode = yes ]; then reply=$2; else
		printf '%s [%s]: ' "$1" "$2"
		read -r reply || { echo; stop_with 'no answer came in.' 'Run it in a terminal, or use --yes.'; }
		[ -n "$reply" ] || reply=$2
	fi
	answer=$reply
}
# yes_no "Question" yes|no : sets answer to yes or no
yes_no() {
	while :; do
		ask "$1 (yes/no)" "$2"
		case $answer in
		y | Y | yes | Yes | YES) answer=yes; return 0 ;;
		n | N | no | No | NO) answer=no; return 0 ;;
		esac
		[ $yes_mode = no ] || stop_with "\"$answer\" is not yes or no." 'Use yes or no.'
		say '  Please type yes or no.'
	done
}
# The answers file: plain NAME=value lines, read back without running anything in it.
answer_of() { sed -n "s/^$1=//p" "$ANSWERS" 2>/dev/null | head -n 1; }
save_answer() { # name, value: replaces an earlier line with that name
	local old
	old=$(grep -v "^$1=" "$ANSWERS" 2>/dev/null)
	{
		[ -z "$old" ] || printf '%s\n' "$old"
		printf '%s=%s\n' "$1" "$2"
	} >"$ANSWERS.new" && mv "$ANSWERS.new" "$ANSWERS"
}
valid_org() {
	[ -n "$1" ] || { say '  The name is empty.'; return 1; }
	[ ${#1} -le 100 ] || { say "  That's ${#1} characters. At most 100, please."; return 1; }
}
valid_username() {
	case $1 in
	'' | *[!a-z0-9.-]*) say '  Use small letters, digits, dot and dash, nothing else.'; return 1 ;;
	esac
}
valid_password() { # empty is fine: a random one is made
	[ -n "$1" ] || return 0
	case $1 in
	*[\$\#\'\"\\\`[:space:][:cntrl:]]*)
		say '  It has a space, a control key (like an arrow) or one of these: $ # quote backslash. The password file would cut it off there,'
		say '  and you could not sign in. Choose one without them.'
		return 1 ;;
	esac
	[ ${#1} -ge 8 ] || { say '  It needs at least 8 characters.'; return 1; }
}
valid_demo() {
	case $1 in
	[0-5]) return 0 ;;
	esac
	say '  A number from 1 to 5, please.'
	return 1
}

again=no
[ -f "$PASSWORDS" ] && again=yes

# ---- 1. Welcome
screen 'Your own server: setup'
if [ $again = yes ]; then
	say "This server was set up before ($PASSWORDS is here). The questions are skipped:"
	say 'it starts again with the same passwords, DID and records.'
else
	cat <<'END'
This sets up your own server on this computer: an issuer page, the UN's Reference Implementation,
a login and a signer, in Docker. Everything stays on this computer: the addresses work only here,
and nothing contacts Pyx.

What happens in the first start, about 15 minutes (9 to 23 in our tests):
  1. Checks Docker, git, curl, openssl, memory, disk and ports. Changes nothing.
  2. You answer a few questions. Still nothing is changed.
  3. Downloads the UN's source code (one fixed version from GitHub) and ready-made parts:
     the database, the login, the signer, its storage and a small web server.
  4. Builds the UN's Reference Implementation and its playground from that source.
     This is most of the time. The build uses nearly all the memory Docker has and
     most of the processor, so the computer is slow and the fans may run until it ends.
     Closing big programs helps. It needs about 20 GB of free disk space.
  5. Starts every part and waits until each one answers.
  6. Makes your DID, issues an example record and has the RI check it: "Passed".

After the first time, starting again takes about a minute: only the small issuer page is rebuilt, from cache.
Nothing is changed until you answer yes to "Start now?".
END
	say ''
	yes_no 'Go on?' yes
	[ "$answer" = yes ] || { say 'Nothing was changed.'; exit 0; }
fi

# ---- 2. Checks: the same as bash start.sh does, before any question
screen 'Checking this computer'
. ./prereqs.sh
system=$(prereq_system)
missing=$(prereq_missing | tr '\n' ' ')
missing=${missing% }
if [ -n "$missing" ]; then
	family=$(prereq_family)
	say "  Missing: $missing"
	if [ "$family" = unknown ]; then
		# A Mac, Windows, or a Linux this setup can't install on: say what to get, as before.
		case " $missing " in *" docker "* | *" compose "*)
			stop_with 'Docker (with Compose 2.22 or later) is not installed.' \
				'Install Docker Desktop from https://www.docker.com/products/docker-desktop/ and open it once.' \
				'On Linux: Docker Engine with the Compose plugin, from https://docs.docker.com/engine/install/' ;;
		esac
		[ "$system" != windows ] || stop_with "$missing not installed." \
			'On Windows, Git for Windows brings git, curl and openssl: https://git-scm.com/download/win' \
			'Run this setup in its Git Bash.'
		stop_with "$missing not installed." 'On a Mac, this command installs them: xcode-select --install' \
			"On Linux, install them with your system's package manager."
	fi
	# Linux inside Windows: Docker Desktop on Windows is the usual way, and then Docker isn't installed in here.
	if [ "$system" = wsl ]; then case " $missing " in *" docker "* | *" compose "*)
		say ''
		say '  This is Linux inside Windows (WSL). If Docker Desktop is on Windows, answer no and use it instead:'
		say '  in Docker Desktop, Settings, Resources, WSL integration, switch it on for this Linux, then run bash setup.sh again.'
		say '  Is Docker Desktop on and still missing here? Start Docker Desktop first.' ;;
	esac; fi
	# shellcheck disable=SC2086 # one name a word, on purpose
	plan=$(prereq_plan "$family" $missing)
	root=$(prereq_as_root)
	say ''
	say "This setup can install them for you. It would run these commands${root:+ with sudo}, in this order:"
	say ''
	printf '%s\n' "$plan" | sed 's/^/    /'
	say ''
	[ -z "$root" ] || say 'sudo asks for your own computer password. It goes to sudo only: this setup never sees it.'
	case $install_prereqs in
	yes) answer=yes ;;
	no) answer=no ;;
	*) if [ $yes_mode = yes ]; then answer=no; else yes_no 'Install them now?' no; fi ;;
	esac
	if [ "$answer" != yes ]; then
		stop_with "$missing not installed." 'Install them yourself with the commands above, or run bash setup.sh again and answer yes.' \
			'Without questions: bash setup.sh --yes --install-prereqs yes'
	fi
	say ''
	printf '%s\n' "$plan" | prereq_install || stop_with 'installing what was missing did not finish.' \
		'The line above it shows which command failed. Fix that, then run bash setup.sh again.'
	if [ "${PYX_DRY_RUN:-0}" = 1 ]; then
		say ''
		say 'PYX_DRY_RUN=1: nothing was run. Stopping here.'
		exit 0
	fi
	missing=$(prereq_missing | tr '\n' ' ')
	missing=${missing% }
	[ -z "$missing" ] || stop_with "$missing still missing after installing." 'The output above says why.'
	say '  OK  installed what was missing'
fi
if [ "${PYX_DRY_RUN:-0}" = 1 ]; then
	say ''
	say 'PYX_DRY_RUN=1: nothing is missing, and nothing was changed. Stopping here.'
	exit 0
fi
say '  OK  Docker is installed'
case $(prereq_docker_problem) in
ok) ;;
permission)
	stop_with "your user can't use Docker yet." \
		"If the setup has just added you to the docker group, sign out and in again (or run: newgrp docker)," \
		'then run bash setup.sh again. Otherwise: sudo usermod -aG docker $USER, then sign out and in.' ;;
not-running)
	stop_with 'Docker is installed, but it does not answer.' \
		'On a Mac or Windows: open Docker Desktop and wait until it says that the engine is running.' \
		'On Linux: sudo systemctl start docker' ;;
*)
	stop_with 'Docker is installed, but it does not answer.' \
		'Run: docker info   to see why. On a Mac or Windows, open Docker Desktop and wait until the engine is running.' ;;
esac
say '  OK  Docker answers'
say "  OK  docker compose $(docker compose version --short 2>/dev/null)"
for tool in git curl openssl; do say "  OK  $tool"; done
memory=$(($(docker info --format '{{.MemTotal}}') / 1048576))
[ "$memory" -ge $NEED_MEMORY_MB ] || stop_with "Docker may use $memory MB of memory, and this needs at least $NEED_MEMORY_MB MB." \
	'Docker Desktop: Settings, Resources, set Memory to 4 GB or more, then Apply & restart.' \
		'Docker Desktop on Windows takes its memory from WSL: in %UserProfile%\.wslconfig put [wsl2] and memory=6GB, run wsl --shutdown, open Docker Desktop.'
say "  OK  Docker may use $memory MB of memory"
if ! docker image inspect "eject-kit-ri:$UNTP_COMMIT" "eject-kit-playground:$UNTP_COMMIT" >/dev/null 2>&1; then
	free=$(df -Pk . | awk 'NR==2 {print int($4 / 1024)}')
	[ "$free" -ge $NEED_DISK_MB ] || stop_with "there is $free MB of free disk space, and the first start needs about $NEED_DISK_MB MB." \
		'Make some room. Afterwards it uses less than that.'
	say "  OK  $free MB of free disk space"
fi
if [ -z "$(docker ps -q --filter label=com.docker.compose.project=eject-kit)" ]; then
	for port in $PORTS; do
		while (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; do
			user=$(lsof -nP -iTCP:"$port" -sTCP:LISTEN 2>/dev/null | awk 'NR==2 {print $1}')
			[ $yes_mode = no ] || stop_with "port $port is already in use${user:+ by $user}." "Close that program and try again. This kit needs the ports $PORTS."
			printf '  Port %s is in use%s. Close it and press Enter. ' "$port" "${user:+ by $user}"
			read -r _ || stop_with "port $port is already in use." 'Close that program and try again.'
		done
	done
	say "  OK  the ports $PORTS are free"
else
	say '  OK  your server is running already, so its ports are ours'
fi

if [ $again = yes ]; then
	[ -n "$org" ] || org=$(answer_of ORG)
	[ -n "$demo" ] || demo=$(answer_of DEMO_DATA)
	username=$(sed -n 's/^OWNER_USERNAME=//p' "$PASSWORDS") # what the login really got
	if [ -z "$org" ]; then # set up with bash start.sh alone before: the DID still needs a name, if it isn't made yet
		ask 'Organisation name, for your DID if it is not made yet' 'My Organisation'
		org=$answer
		valid_org "$org" || org='My Organisation'
		save_answer ORG "$org"
	fi
	[ -n "$username" ] || username=owner
	[ -n "$demo" ] || demo=0
else
	# ---- 3. Organisation
	screen 'Your organisation'
	say 'The name your records and your DID carry, for example "River Bend Timber Pty Ltd".'
	while :; do
		ask 'Organisation name' "${org:-My Organisation}"
		org=$answer
		valid_org "$org" && break
		[ $yes_mode = no ] || stop_with 'the organisation name is not usable.' 'Give --org a name of 1 to 100 characters.'
		org=''
	done

	# ---- 4. Owner account
	screen 'Your sign-in'
	say 'You sign in at http://localhost:4200 with this username and password.'
	while :; do
		ask 'Username' "${username:-owner}"
		username=$(printf '%s' "$answer" | tr 'A-Z' 'a-z') # the login keeps usernames in small letters anyway
		valid_username "$username" && break
		[ $yes_mode = no ] || stop_with "the username \"$username\" is not usable." 'Use small letters, digits, dot and dash.'
		username=''
	done
	if [ $yes_mode = yes ]; then
		password=${PYX_OWNER_PASSWORD:-}
		valid_password "$password" || stop_with 'PYX_OWNER_PASSWORD is not usable.' 'See the line above.'
	else
		say ''
		say 'Password: at least 8 characters, without spaces, $, #, quotes or backslashes.'
		say 'It is not shown while you type. Press Enter alone for a random one.'
		while :; do
			printf '  Password: '
			read -r -s password || stop_with 'no answer came in.' 'Run it in a terminal.'
			echo
			valid_password "$password" || continue
			[ -n "$password" ] || break
			printf '  The same again: '
			read -r -s second || stop_with 'no answer came in.' 'Run it in a terminal.'
			echo
			[ "$password" = "$second" ] && break
			say '  The two were not the same. Once more, please.'
		done
		second=''
	fi
	if [ -n "$password" ]; then say "  Set. It goes only into $PASSWORDS."; else say "  A random one will be made and written into $PASSWORDS."; fi

	# ---- 5. Community test copy
	screen 'Community test copy'
	say 'Only for the exit test: lets your server also check records from the Pyx community test copy.'
	say 'It adds one small part (see extras/community-test.yml). Most people say no.'
	case $community in yes | no) answer=$community ;; *) yes_no 'Use it?' no ;; esac
	community=$answer

	# ---- 6. Demo data
	screen 'Demo data'
	say 'Fill the server with a few sample records, so the library is not empty? They are marked EXAMPLE.'
	say 'The demo data lives in this file. Change it or add your own records there before you start:'
	say "  $PWD/demo-data/records.json"
	say 'How to edit it: demo-data/README.md in the same folder, or'
	say "  $DEMO_HELP"
	case $demo in
	'') yes_no 'Add sample records?' no
		if [ "$answer" = yes ]; then
			while :; do
				ask 'How many, 1 to 5' 3
				valid_demo "$answer" && [ "$answer" != 0 ] && break
				[ $yes_mode = no ] || stop_with 'the number of sample records is not usable.' 'From 1 to 5.'
			done
			demo=$answer
		else demo=0; fi ;;
	*) valid_demo "$demo" || stop_with "--demo-data $demo is not usable." 'Use a number from 0 to 5.' ;;
	esac

	# ---- 7. Confirm
	screen 'Ready to start'
	say "  Organisation      $org"
	say "  Username          $username"
	if [ -n "$password" ]; then say '  Password          set'; else say '  Password          random, in MY-PASSWORDS.txt'; fi
	say "  Community copy    $community"
	if [ "$demo" = 0 ]; then say '  Sample records    no'; else say "  Sample records    $demo"; fi
	say ''
	yes_no 'Start now? It takes about 15 minutes.' yes
	[ "$answer" = yes ] || { say 'Nothing was changed. Run bash setup.sh again whenever you like.'; exit 0; }

	# What Docker held before the first build: remove-everything.sh only offers to clear all of Docker's
	# build cache and images if there were none before this kit.
	if [ -z "$(answer_of BASELINE_IMAGES)" ]; then
		df_lines=$(docker system df --format '{{.Type}}={{.TotalCount}}={{.Size}}')
		save_answer BASELINE_IMAGES "$(printf '%s\n' "$df_lines" | awk -F= '$1 == "Images" {print $2}')"
		save_answer BASELINE_BUILD_CACHE "$(printf '%s\n' "$df_lines" | awk -F= '$1 == "Build Cache" {print $3}')"
		save_answer BASELINE_DATE "$(date '+%Y-%m-%d %H:%M')"
	fi
	save_answer ORG "$org"
	save_answer USERNAME "$username"
	save_answer DEMO_DATA "$demo"
	save_answer COMMUNITY_TEST "$community"
	if [ "$community" = yes ]; then
		cp extras/community-test.yml compose.override.yml || stop_with 'it could not copy extras/community-test.yml.' 'Check that this folder is yours.'
	elif [ -f compose.override.yml ] && cmp -s extras/community-test.yml compose.override.yml; then
		rm -f compose.override.yml
	fi
fi

# ---- 8. Build and start: start.sh does the work, with its own progress lines
screen 'Building and starting'
PYX_OWNER_USERNAME=$username PYX_OWNER_PASSWORD=$password bash "$START_SH"
result=$?
password=''
if [ $result -ne 0 ]; then
	printf '\nRun bash setup.sh again: nothing is lost.\n'
	exit $result
fi

# ---- 9. DID, sample records and their check (issuer/src/setup-run.js)
screen 'Your DID and records'
if [ -f issuer/src/setup-run.js ]; then
	# The issuer's database takes one writer: stop the issuer, run the step in its image, always start it again.
	kit() { UNTP_COMMIT=$UNTP_COMMIT docker compose --env-file "$PASSWORDS" -p eject-kit "$@"; }
	mkdir -p logs
	kit stop issuer >/dev/null 2>&1
	# In Git Bash, Docker gets the folder as C:/Users/..., and MSYS_NO_PATHCONV stops Git Bash from turning
	# /app/demo-data into a Windows path too. Elsewhere both change nothing.
	MSYS_NO_PATHCONV=1 kit run --rm --no-deps -T -v "$(prereq_host_path "$PWD/demo-data"):/app/demo-data:ro" \
		issuer node src/setup-run.js --org "$org" --demo "$demo" 2>>logs/setup-run.log
	rc=$?
	kit start issuer >/dev/null 2>&1
	i=0 healthy=no
	while [ $i -lt 30 ]; do
		case "$(kit ps issuer --format '{{.Status}}' 2>/dev/null)" in *"(healthy)"*) healthy=yes; break ;; esac
		sleep 1; i=$((i + 1))
	done
	[ $healthy = yes ] ||
		stop_with 'the issuer page did not come back after this step.' 'Run bash start.sh: it starts what is not running.'
	[ $rc -eq 0 ] ||
		stop_with 'making the DID or a record, or its check, did not work.' 'The lines above say which.' 'Your server is running: you can also do it on the issuer page.'
else
	say '  Skipped: this kit version makes the DID on the issuer page. Sign in there and follow it.'
fi

# ---- 10. Finish
screen 'Done'
cat <<END
  Issue a record, see your library   http://localhost:4200
  Sign in with                       $username, and the OWNER_PASSWORD in $PASSWORDS
  Check a record yourself            http://localhost:4000
  The Reference Implementation       http://localhost:3003

  Stop it, everything is kept        bash stop.sh
  Start it again                     bash start.sh
  Take it all off this computer      bash remove-everything.sh

Keep a copy of $PASSWORDS somewhere safe: without it your DID's keys can't be opened.
END

# ---- 11. Bringing a record over from the Pyx community (the exit)
screen 'Bring a record over from the Pyx community'
cat <<'END'
A record you issued on the Pyx community can come with you to this server:
  1. On the community site, open Credentials, then My credentials, then the record.
     Press Download (.json). The file lands in your Downloads folder.
  2. Here, open http://localhost:4200 and sign in.
  3. Press "Bring over a record", choose that .json file, then "Bring it over".
  4. After a few seconds it says "Brought over", with the check underneath.
     The record is in your Library from then on.
What the check can and can't say about a record from somewhere else: GUIDE.md in this folder,
Part 6, "Bring over your records from Pyx".
END
if [ $yes_mode = no ]; then
	opener=$(prereq_opener)
	if [ -n "$opener" ]; then
		say ''
		yes_no 'Open http://localhost:4200 in your browser now?' yes
		[ "$answer" = no ] || $opener http://localhost:4200 >/dev/null 2>&1 || true
	fi
fi
