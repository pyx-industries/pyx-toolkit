#!/usr/bin/env bash
# Starts your own server. Safe to run again: it keeps your passwords, your DID and your records.
# Written for bash 3.2, the version that comes with a Mac.
set -u
cd "$(dirname "$0")" || exit 1

UNTP_REPO=https://github.com/uncefact/tests-untp.git
UNTP_COMMIT=303573b56df0bf4775941b8d1d6027b00511a005 # 17 December 2026, RI 0.7.3
PASSWORDS=MY-PASSWORDS.txt
SOURCE=src/tests-untp
PORTS='4200 3003 8080 3334 4000 8443'
NEED_MEMORY_MB=3500
NEED_DISK_MB=20000

mkdir -p logs
began=$(date +%s)

say() { printf '%s\n' "$*"; }
stop_with() { # what happened, then what to do, one line each
	printf '\nIt stopped: %s\n' "$1"
	shift
	while [ $# -gt 0 ]; do printf '  %s\n' "$1"; shift; done
	printf '\nNothing is lost. Run bash start.sh again when this is fixed.\n'
	exit 1
}
compose() { UNTP_COMMIT=$UNTP_COMMIT docker compose --env-file "$PASSWORDS" "$@"; }
minutes() { # seconds, in words
	if [ "$1" -lt 90 ]; then printf '%s seconds' "$1"; else printf '%s minutes' $((($1 + 30) / 60)); fi
}
# Progress: in a terminal each long step gets a bar that moves; in a log file or a pipe, one line per step as before.
# The bar fills by time against how long the step took in our test runs, and waits at 95% until the step really ends.
bars=no
[ -t 1 ] && [ "${TERM:-dumb}" != dumb ] && bars=yes
step_no=0 steps=3 cols=80
[ $bars = no ] || cols=$(tput cols 2>/dev/null || echo 80)
case $cols in '' | *[!0-9]*) cols=80 ;; esac
usual() { # the step's log name: its usual time in seconds on a laptop
	case $1 in
	source.log) echo 30 ;; download.log) echo 240 ;; build-ri.log) echo 540 ;;
	build-playground.log) echo 180 ;; build-issuer.log) echo 60 ;; start.log) echo 90 ;; *) echo 60 ;;
	esac
}
bar() { # seconds so far, usual seconds: [#######-------------]  3:05
	local done=$(($1 * 20 / $2)) more
	[ $done -le 19 ] || done=19
	more=$((20 - done))
	printf '\r      [%s%s]  %d:%02d%s\033[K' "$(printf '%*s' $done '' | tr ' ' '#')" "$(printf '%*s' $more '' | tr ' ' '-')" \
		$(($1 / 60)) $(($1 % 60)) "$([ "$1" -le $(($2 * 2)) ] || [ "$cols" -lt 72 ] || echo '  (longer than usual, still busy)')"
}
# step "What it does" LOGFILE command... : runs it, writes the details to the log, shows that it's still busy
step() {
	local what=$1 log=logs/$2 from pid result ticks=0 usual
	shift 2
	step_no=$((step_no + 1))
	usual=$(usual "${log#logs/}")
	if [ $bars = yes ]; then printf '  [%d/%d] %s\n' $step_no $steps "$what"; bar 0 $usual; else printf '  %s' "$what"; fi
	from=$(date +%s)
	"$@" >"$log" 2>&1 &
	pid=$!
	trap 'pkill -P $pid 2>/dev/null; kill $pid 2>/dev/null; printf "\nStopped by you. Run bash start.sh to go on.\n"; exit 130' INT
	while kill -0 $pid 2>/dev/null; do
		sleep 1
		ticks=$((ticks + 1))
		if [ $bars = yes ]; then bar $(($(date +%s) - from)) $usual
		elif [ $((ticks % 60)) -eq 0 ]; then printf ' .. still busy, %s min' $((ticks / 60)); fi
	done
	wait $pid
	result=$?
	trap - INT
	if [ $bars = yes ]; then
		if [ $result -eq 0 ]; then
			printf '\r      [####################]  done in %s\033[K\n' "$(minutes $(($(date +%s) - from)))"
		else printf '\r      failed\033[K\n\nThe last lines of %s:\n' "$log"; tail -n 15 "$log" | cut -c 1-300; fi
	elif [ $result -eq 0 ]; then
		printf ' .. done in %s\n' "$(minutes $(($(date +%s) - from)))"
	else
		printf ' .. failed\n\nThe last lines of %s:\n' "$log"
		tail -n 15 "$log" | cut -c 1-300
	fi
	return $result
}

# ---- 1. Is this computer ready?
say 'Your own server: checking this computer'
command -v docker >/dev/null 2>&1 || stop_with 'Docker is not installed.' \
	'Install Docker Desktop from https://www.docker.com/products/docker-desktop/ and open it once.'
docker info >/dev/null 2>&1 || stop_with 'Docker is installed, but it does not answer.' \
	'Open Docker Desktop and wait until it says that the engine is running.'
docker compose version >/dev/null 2>&1 || stop_with 'this Docker has no "docker compose".' \
	'Update Docker Desktop to a recent version.'
for tool in git curl openssl; do
	command -v $tool >/dev/null 2>&1 || stop_with "$tool is not installed." 'On a Mac, this command installs it: xcode-select --install' \
		'On Windows, Git for Windows brings it (https://git-scm.com/download/win): run this in its Git Bash.'
done

memory=$(($(docker info --format '{{.MemTotal}}') / 1048576))
if [ "$memory" -lt $NEED_MEMORY_MB ]; then
	stop_with "Docker may use $memory MB of memory, and this needs at least $NEED_MEMORY_MB MB." \
		'Docker Desktop: Settings, Resources, set Memory to 4 GB or more, then Apply & restart.' \
		'Docker Desktop on Windows takes its memory from WSL: in %UserProfile%\.wslconfig put [wsl2] and memory=6GB, run wsl --shutdown, open Docker Desktop.'
fi

built=no
docker image inspect "eject-kit-ri:$UNTP_COMMIT" "eject-kit-playground:$UNTP_COMMIT" >/dev/null 2>&1 && built=yes
if [ $built = no ]; then
	free=$(df -Pk . | awk 'NR==2 {print int($4 / 1024)}')
	[ "$free" -ge $NEED_DISK_MB ] || stop_with "there is $free MB of free disk space, and the first start needs about $NEED_DISK_MB MB." \
		'Make some room. Afterwards it uses less than that.'
fi

running=$(docker ps -q --filter label=com.docker.compose.project=eject-kit)
if [ -z "$running" ]; then
	for port in $PORTS; do
		if (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then
			user=$(lsof -nP -iTCP:"$port" -sTCP:LISTEN 2>/dev/null | awk 'NR==2 {print $1}')
			stop_with "port $port is already in use${user:+ by $user}." 'Close that program and try again. This kit needs the ports '"$PORTS."
		fi
	done
fi
say "  Docker answers, with $memory MB of memory. The ports are free or already ours."

# ---- 2. Passwords, only the first time
# bash setup.sh can choose the owner's username and password: PYX_OWNER_USERNAME and PYX_OWNER_PASSWORD.
owner_name=${PYX_OWNER_USERNAME:-owner}
owner_password=${PYX_OWNER_PASSWORD:-}
if [ ! -f "$PASSWORDS" ]; then
	case $owner_name in
	'' | *[!a-z0-9.-]*) stop_with "the username \"$owner_name\" has a character this kit can't use." 'Use small letters, digits, dot and dash.' ;;
	esac
	case $owner_password in
	*[\$\#\'\"\\\`[:space:][:cntrl:]]*) stop_with 'the owner password has a space, a control key or one of these: $ # quote backslash.' 'Choose one without them: the password file cuts it off there.' ;;
	esac
	[ -z "$owner_password" ] || [ ${#owner_password} -ge 8 ] || stop_with 'the owner password is shorter than 8 characters.' 'Choose a longer one.'
	if docker volume inspect eject-kit_db >/dev/null 2>&1; then
		stop_with "there is a server from before on this computer, but its password file ($PASSWORDS) is gone." \
			"Put your copy of $PASSWORDS back in this folder. Without it the keys of your DID can't be opened." \
			'Only if you want to throw away that server with all its records: docker compose -p eject-kit down -v'
	fi
	(
		umask 077
		random() { openssl rand -hex "$1"; }
		{
			echo '# The passwords and keys of your own server. Made on this computer, sent nowhere.'
			echo '# Keep a copy somewhere safe: without SIGNER_KEY and RI_DATA_KEY your records and the key of'
			echo "# your DID can't be opened again. Don't share this file, and don't change it after the first start."
			echo
			echo "# To sign in at http://localhost:4200. The username is: $owner_name"
			echo "OWNER_USERNAME=$owner_name"
			echo "OWNER_PASSWORD=${owner_password:-$(random 12)}"
			echo
			echo '# To manage logins at http://keycloak.localhost:8080. The username is: admin'
			echo "KEYCLOAK_ADMIN_PASSWORD=$(random 12)"
			echo
			echo '# What the parts use among themselves'
			for name in DB_ADMIN_PASSWORD RI_DB_PASSWORD SIGNER_DB_PASSWORD KEYCLOAK_DB_PASSWORD ISSUER_LOGIN_SECRET RI_LOGIN_SECRET \
				RI_SERVICE_SECRET SIGNER_API_KEY STORAGE_API_KEY SIGNER_KEY RI_DATA_KEY RI_SESSION_SECRET ISSUER_SESSION_SECRET; do
				echo "$name=$(random 32)"
			done
		} >"$PASSWORDS.new"
	) && mv "$PASSWORDS.new" "$PASSWORDS" || stop_with "it could not write $PASSWORDS." 'Check that this folder is yours and not read-only.'
	say "  Made new passwords, in the file $PASSWORDS. Keep a copy of it somewhere safe."
fi

# ---- 3. The parts that have to be built here, because nobody publishes them ready-made
# Line ends stay as they are in the UN's repo (core.autocrlf false). Git for Windows would otherwise check its
# shell scripts out with CRLF, and the RI's container could not start its docker-entrypoint.sh. A copy made
# before that setting gets every file written again (the index is removed, so checkout rewrites them all).
fetch_source() {
	if [ "$(git -C "$SOURCE" rev-parse HEAD 2>/dev/null)" = $UNTP_COMMIT ] && [ "$(git -C "$SOURCE" config --get core.autocrlf 2>/dev/null)" = false ] &&
		[ -z "$(git -C "$SOURCE" status --porcelain 2>/dev/null)" ]; then return 0; fi
	mkdir -p "$SOURCE" &&
		git -C "$SOURCE" init -q &&
		git -C "$SOURCE" config core.autocrlf false &&
		git -C "$SOURCE" config core.eol lf &&
		git -C "$SOURCE" fetch --depth 1 "$UNTP_REPO" $UNTP_COMMIT &&
		rm -f "$SOURCE/.git/index" &&
		git -C "$SOURCE" checkout -q -f FETCH_HEAD
}
# The UN's own build files, with three lines more. NODE_OPTIONS and CIRCLE_NODE_TOTAL: Next.js otherwise starts one
# worker per core for the pages, and on a computer with many cores the build takes about 4 GB of memory, which Docker
# often doesn't have. One page worker and a 1536 MB heap for the main build keep it lower and make it a little slower.
# NEXT_TELEMETRY_DISABLED and CHECKPOINT_DISABLE, from the first step on: Next.js and Prisma don't report the build to their makers.
# The npm_config_fetch_* line: on slow or patchy Wi-Fi, npm and pnpm wait longer and try each download again.
build_files() {
	local name file
	for name in reference-implementation untp-playground; do
		file=$SOURCE/packages/$name/Dockerfile
		awk '{ print } /^FROM / && !f { print "ENV NEXT_TELEMETRY_DISABLED=1 CHECKPOINT_DISABLE=1"; print "ENV npm_config_fetch_retries=6 npm_config_fetch_retry_mintimeout=20000 npm_config_fetch_retry_maxtimeout=120000 npm_config_fetch_timeout=600000"; f = 1 } /^FROM deps AS builder/ { print "ENV NODE_OPTIONS=--max-old-space-size=1536 CIRCLE_NODE_TOTAL=1"; n++ } END { exit n != 1 }' "$file" >"src/$name.Dockerfile" || return 1
	done
}
# build_again LOG SERVICE: build; if it failed on a download (not memory or disk), wait and try again, 3 times in all.
# What was already built is kept between tries, so a second try goes on from where the first stopped.
build_again() {
	local log=logs/$1 n=1
	while :; do
		compose build "$2" && return 0
		[ $n -lt 3 ] || return 1
		grep -q -E 'ETIMEDOUT|ECONNRESET|ECONNREFUSED|EAI_AGAIN|ENOTFOUND|socket hang up|temporary error|i/o timeout|TLS handshake timeout|unexpected EOF|Could not resolve host|ERR_PNPM_META_FETCH|fetch failed|exit code: 99' "$log" || return 1
		n=$((n + 1))
		echo "-- A download failed (internet). Trying again in $((n * 15)) s, try $n of 3."
		sleep $((n * 15))
	done
}
build_help='If it says "killed", "heap" or "137", Docker ran out of memory: close other programs, or give Docker more memory (Settings, Resources).'
disk_help='If it says "no space left", Docker has reached its own disk limit, also when your computer has room: raise it in Docker Desktop (Settings, Resources).'
[ $built = yes ] || steps=6
if [ $built = no ]; then
	say ''
	say 'First start: downloading and building. This takes a while, and only happens once.'
	step "Getting the UN's source code" source.log fetch_source || stop_with "the UN's source code did not arrive." 'Check your internet connection.'
	build_files || stop_with "the UN's build files are not what this kit expects." 'Remove the folder src and try again.'
fi
step 'Downloading the ready-made parts' download.log compose pull --policy missing db keycloak did-https signer storage-service ||
	stop_with 'a download failed.' 'Check your internet connection and try again: what already arrived is kept.' "$disk_help"
if [ $built = no ]; then
	# Not while an earlier version is running: building and running together don't fit in Docker's memory.
	[ -z "$running" ] || bash stop.sh || stop_with 'the version that is running now did not stop.' 'Run bash stop.sh and try again.'
	# One at a time: together they need more memory than Docker has.
	step "Building the UN's Reference Implementation (the longest step)" build-ri.log build_again build-ri.log ri ||
		stop_with 'the Reference Implementation did not build.' "$build_help" "$disk_help" 'The whole log: logs/build-ri.log'
	step "Building the UN's playground" build-playground.log build_again build-playground.log untp-playground ||
		stop_with 'the playground did not build.' "$build_help" "$disk_help" 'The whole log: logs/build-playground.log'
fi
step 'Building the issuer page' build-issuer.log build_again build-issuer.log issuer ||
	stop_with 'the issuer page did not build.' "$build_help" "$disk_help" 'The whole log: logs/build-issuer.log'

# ---- 4. Start, and wait until everything really answers
say ''
say 'Starting'
step 'Starting all parts and waiting until they are ready' start.log compose up -d --wait --wait-timeout 900 || {
	say ''
	compose ps -a --format 'table {{.Service}}\t{{.Status}}'
	stop_with 'one of the parts did not get ready. The list above shows which one is not "healthy".' \
		'See what it says with: docker compose -p eject-kit logs NAME' 'A computer that was busy or asleep can cause this too. Just try again first.'
}
answers() { # name, address, extra curl options
	local name=$1 url=$2 try=0
	shift 2
	while ! curl -fsS -o /dev/null --max-time 10 "$@" "$url" 2>>logs/answers.log; do
		try=$((try + 1))
		[ $try -lt 30 ] || stop_with "$name does not answer at $url." 'Is a VPN or a firewall on? Switch it off and try again.'
		sleep 2
	done
}
answers 'The issuer page' http://localhost:4200/healthz
answers 'The Reference Implementation' http://localhost:3003/api/health
answers 'The login' http://keycloak.localhost:8080/realms/ri-local/.well-known/openid-configuration --resolve keycloak.localhost:8080:127.0.0.1
answers 'The playground' http://localhost:4000/
say '  Every part answers from your browser side too.'

owner_name=$(sed -n 's/^OWNER_USERNAME=//p' "$PASSWORDS")
cat <<END

Your own server is running (it took $(minutes $(($(date +%s) - began)))).

  Issue a record, see your library   http://localhost:4200
  Sign in with                       ${owner_name:-owner}, and the OWNER_PASSWORD in $PASSWORDS
  Check a record yourself            http://localhost:4000
  The Reference Implementation       http://localhost:3003

Only this computer can open these addresses. Stop with bash stop.sh: everything is kept.
If you don't stop it, it starts again by itself whenever Docker opens, and uses 2 to 3 GB of memory.
END
