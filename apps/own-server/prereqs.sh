#!/usr/bin/env bash
# prereqs.sh: what this computer is missing for the kit, and, on Linux and only after a yes, installing it.
# setup.sh reads this file with "." and calls the functions. Written for bash 3.2 too (a Mac only uses the checks).
#
# Nothing here changes the computer except prereq_install, and that runs only the commands prereq_plan prints,
# one at a time, each shown first. With PYX_DRY_RUN=1 it only shows them. For tests: PYX_OS_RELEASE points at
# another os-release file.

PYX_OS_RELEASE=${PYX_OS_RELEASE:-/etc/os-release}
PYX_NEED_COMPOSE=2.22.0

# The value of a NAME= line in os-release, without quotes.
prereq_os_value() { sed -n "s/^$1=//p" "$PYX_OS_RELEASE" 2>/dev/null | head -n 1 | tr -d '"'"'"; }

# Which kind of Linux, by its package manager: apt, dnf, pacman, or unknown (also on a Mac).
prereq_family() {
	[ "$(uname -s)" = Linux ] || { echo unknown; return; }
	case " $(prereq_os_value ID) $(prereq_os_value ID_LIKE) " in
	*" debian "* | *" ubuntu "*) echo apt ;;
	*" fedora "*) echo dnf ;;
	*" arch "*) echo pacman ;;
	*) echo unknown ;;
	esac
}

# For Docker's own apt repository: ubuntu for Ubuntu and its kind (Mint, Pop!_OS), debian for the rest.
prereq_docker_repo() {
	case " $(prereq_os_value ID) $(prereq_os_value ID_LIKE) " in
	*" ubuntu "*) echo ubuntu ;;
	*) echo debian ;;
	esac
}

# version_ge 2.24.6 2.22.0: true when the first is the same or later.
prereq_version_ge() {
	awk -v a="$1" -v b="$2" 'BEGIN {
		n = split(a, x, "."); m = split(b, y, ".")
		for (i = 1; i <= 3; i++) { p = x[i] + 0; q = y[i] + 0; if (p > q) exit 0; if (p < q) exit 1 }
		exit 0 }'
}

# The Compose plugin, 2.22 or later.
prereq_compose_ok() {
	local v
	v=$(docker compose version --short 2>/dev/null) || return 1
	v=${v#v}
	[ -n "$v" ] && prereq_version_ge "$v" "$PYX_NEED_COMPOSE"
}

# What's missing, one name a line: git, curl, openssl, docker (the engine), compose (the plugin, or too old).
prereq_missing() {
	local t
	for t in git curl openssl; do command -v "$t" >/dev/null 2>&1 || echo "$t"; done
	if ! command -v docker >/dev/null 2>&1; then
		echo docker
		echo compose
		return 0
	fi
	prereq_compose_ok || echo compose
}

# The commands that install what's missing, one a line, each to be run as root. Nothing for a family it doesn't know.
# prereq_plan FAMILY NAME...
prereq_plan() {
	local family=$1 tools='' docker=no engine=no t repo
	shift
	for t in "$@"; do
		case $t in
		git | curl | openssl) tools="$tools $t" ;;
		docker) docker=yes engine=yes ;;
		compose) docker=yes ;;
		esac
	done
	case $family in
	apt)
		if [ $docker = yes ]; then
			# Docker's own repository: Debian's and older Ubuntus' packages don't have Compose 2.22.
			repo=$(prereq_docker_repo)
			# shellcheck disable=SC2086 # one name a word, on purpose; curl is in the line below already
			tools=$(printf '%s\n' $tools | grep -vx curl | tr '\n' ' ')
			tools=${tools% }
			echo 'apt-get update'
			echo "DEBIAN_FRONTEND=noninteractive apt-get install -y ca-certificates curl${tools:+ $tools}"
			echo 'install -m 0755 -d /etc/apt/keyrings'
			echo "curl -fsSL https://download.docker.com/linux/$repo/gpg -o /etc/apt/keyrings/docker.asc"
			echo 'chmod a+r /etc/apt/keyrings/docker.asc'
			echo "echo \"deb [arch=\$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/$repo \$(. /etc/os-release && echo \"\${UBUNTU_CODENAME:-\$VERSION_CODENAME}\") stable\" > /etc/apt/sources.list.d/docker.list"
			echo 'apt-get update'
			if [ $engine = yes ]; then
				echo 'DEBIAN_FRONTEND=noninteractive apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin'
			else
				# Docker is there already, only Compose is missing or old: add just the plugin, so the
				# system's own Docker packages (docker.io, containerd, runc) are left as they are.
				echo 'DEBIAN_FRONTEND=noninteractive apt-get install -y docker-compose-plugin'
			fi
		elif [ -n "$tools" ]; then
			echo 'apt-get update'
			echo "DEBIAN_FRONTEND=noninteractive apt-get install -y$tools"
		fi ;;
	dnf)
		# Fedora's own packages: moby-engine is Docker's engine, docker-compose is Compose 2.
		[ $engine = no ] || tools="$tools moby-engine"
		[ $docker = no ] || tools="$tools docker-compose"
		[ -z "$tools" ] || echo "dnf install -y$tools" ;;
	pacman)
		[ $engine = no ] || tools="$tools docker"
		[ $docker = no ] || tools="$tools docker-compose"
		[ -z "$tools" ] || echo "pacman -Sy --needed --noconfirm$tools" ;;
	*) return 0 ;;
	esac
	if [ $engine = yes ]; then
		# Start Docker now and at every boot. Skipped where there's no systemd (a container, WSL without it).
		echo 'if [ -d /run/systemd/system ]; then systemctl enable --now docker; fi'
		# So docker runs without sudo. It counts from the next sign-in.
		[ "$(prereq_user)" = root ] || echo "usermod -aG docker $(prereq_user)"
	fi
}

prereq_user() { id -un 2>/dev/null || echo "${USER:-root}"; }

# How the commands run: as root directly, otherwise through sudo (which asks for the password itself, never us).
prereq_as_root() {
	if [ "$(id -u)" = 0 ]; then echo ''; else echo 'sudo'; fi
}

# Runs the plan's lines in order, showing each first. Stops at the first that fails and says which.
# prereq_install < plan
prereq_install() {
	local line root n=0
	root=$(prereq_as_root)
	while IFS= read -r line; do
		[ -n "$line" ] || continue
		n=$((n + 1))
		printf '  [%s] %s\n' "$n" "$line"
		if [ "${PYX_DRY_RUN:-0}" = 1 ]; then continue; fi
		if [ -n "$root" ]; then
			$root sh -c "$line" </dev/null || { printf '  That command failed (see above).\n'; return 1; }
		else
			sh -c "$line" </dev/null || { printf '  That command failed (see above).\n'; return 1; }
		fi
	done
	return 0
}

# Why "docker info" fails: permission (not in the docker group yet), not running, or something else.
# On Windows a stopped Docker Desktop says "error during connect" and names its pipe (//./pipe/docker...).
prereq_docker_problem() {
	local out
	out=$(docker info 2>&1 >/dev/null) && { echo ok; return; }
	case $out in
	*"permission denied"*) echo permission ;;
	*"Cannot connect"* | *"Is the docker daemon running"* | *"connect: no such file"*) echo not-running ;;
	*"error during connect"* | *"pipe/docker"*) echo not-running ;;
	*) echo other ;;
	esac
}

# What kind of computer: mac, linux, wsl (Linux inside Windows), windows (Git Bash, MSYS2 or Cygwin) or other.
# For tests: PYX_UNAME stands in for uname -s, PYX_PROC_VERSION for /proc/version.
prereq_system() {
	case ${PYX_UNAME:-$(uname -s)} in
	Darwin) echo mac ;;
	MINGW* | MSYS* | CYGWIN*) echo windows ;;
	Linux)
		if grep -qi microsoft "${PYX_PROC_VERSION:-/proc/version}" 2>/dev/null; then echo wsl; else echo linux; fi ;;
	*) echo other ;;
	esac
}

# A folder in the form Docker wants after -v. In Git Bash $PWD is /c/Users/..., which Docker Desktop
# can't use: there it's C:/Users/... Everywhere else the folder stays as it is.
prereq_host_path() {
	local p=''
	if [ "$(prereq_system)" = windows ]; then
		p=$(cygpath -m "$1" 2>/dev/null) || p=''
		[ -n "$p" ] || p=$(cd "$1" 2>/dev/null && pwd -W 2>/dev/null) || p=''
	fi
	printf '%s\n' "${p:-$1}"
}

# The command that opens an address in the browser, or nothing: open on a Mac, explorer.exe on Windows
# and in WSL (it hands the address to the Windows browser), xdg-open on other Linux.
prereq_opener() {
	case $(prereq_system) in
	mac) command -v open >/dev/null 2>&1 && echo open ;;
	windows | wsl)
		if command -v explorer.exe >/dev/null 2>&1; then echo explorer.exe
		elif command -v xdg-open >/dev/null 2>&1; then echo xdg-open; fi ;;
	*) command -v xdg-open >/dev/null 2>&1 && echo xdg-open ;;
	esac
	return 0
}

# Files that have Windows line ends (a CR before the newline), one name a line. Nothing when all is well.
# prereq_crlf_files FILE...
prereq_crlf_files() {
	local f cr
	cr=$(printf '\r')
	for f in "$@"; do
		[ -f "$f" ] && grep -q "$cr\$" "$f" 2>/dev/null && echo "$f"
	done
	return 0
}
