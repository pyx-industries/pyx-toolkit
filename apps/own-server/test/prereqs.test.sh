#!/usr/bin/env bash
# Tests for prereqs.sh and the prerequisites step of setup.sh. No Docker, no root, no network:
# fake os-release files, and fake tools (docker, git, curl, openssl and the root helper) on a PATH of their own.
#   bash test/prereqs.test.sh
set -u
here=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
pass=0 fail=0
ok() { pass=$((pass + 1)); printf 'ok    %s\n' "$1"; }
bad() { fail=$((fail + 1)); printf 'FAIL  %s\n' "$1"; [ -z "${2:-}" ] || printf '      %s\n' "$2"; }
check() { if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$3], got [$2]"; fi; }
contains() { case $2 in *"$3"*) ok "$1" ;; *) bad "$1" "no [$3] in: $2" ;; esac; }
lacks() { case $2 in *"$3"*) bad "$1" "has [$3]: $2" ;; *) ok "$1" ;; esac; }
ROOT_HELPER=sudo

# os-release files
osr() { printf '%s\n' "$2" >"$work/$1"; }
osr ubuntu 'ID=ubuntu
ID_LIKE=debian
VERSION_CODENAME=noble'
osr debian 'ID=debian
VERSION_CODENAME=bookworm'
osr mint 'ID=linuxmint
ID_LIKE="ubuntu debian"'
osr fedora 'ID=fedora'
osr arch 'ID=arch'
osr alpine 'ID=alpine'

# A bin folder with the basic tools plus only the given fake ones. The fake docker reports the given Compose version.
fakebin() { # name compose_version tools...
	local dir=$work/$1 v=$2 t
	shift 2
	mkdir -p "$dir"
	for t in sed awk tr head cat mktemp rm mkdir printf id uname dirname sh bash cp mv grep cmp date df wc sort; do
		ln -sf "$(command -v "$t")" "$dir/$t" 2>/dev/null
	done
	for t in "$@"; do
		if [ "$t" = docker ]; then
			{
				echo '#!/bin/sh'
				echo 'case "$1 $2" in'
				echo "\"compose version\") if [ \"\$3\" = --short ]; then echo '$v'; else echo 'Docker Compose version v$v'; fi ;;"
				echo '"info "*) echo "Server Version: 27" ;;'
				echo '*) exit 0 ;;'
				echo 'esac'
			} >"$dir/docker"
		elif [ "$t" = "$ROOT_HELPER" ]; then
			printf '#!/bin/sh\necho CALLED >>"%s/root-helper-calls"\n' "$work" >"$dir/$t"
		else
			printf '#!/bin/sh\nexit 0\n' >"$dir/$t"
		fi
		chmod +x "$dir/$t"
	done
	echo "$dir"
}

lib() { # os bin snippet: runs the snippet with prereqs.sh loaded
	local os=$1 bin=$2
	shift 2
	PATH=$bin PYX_OS_RELEASE=$work/$os bash -c ". '$here/prereqs.sh'; $*"
}

all=$(fakebin all 2.29.1 git curl openssl docker "$ROOT_HELPER")

# --- which Linux
for pair in ubuntu:apt debian:apt mint:apt fedora:dnf arch:pacman alpine:unknown; do
	check "family of ${pair%%:*} is ${pair#*:}" "$(lib "${pair%%:*}" "$all" prereq_family)" "${pair#*:}"
done
check "Docker repo for Mint is ubuntu" "$(lib mint "$all" prereq_docker_repo)" ubuntu
check "Docker repo for Debian is debian" "$(lib debian "$all" prereq_docker_repo)" debian

# --- versions
if lib ubuntu "$all" 'prereq_version_ge 2.24.6 2.22.0'; then ok '2.24.6 >= 2.22.0'; else bad '2.24.6 >= 2.22.0'; fi
if lib ubuntu "$all" 'prereq_version_ge 2.22.0 2.22.0'; then ok '2.22.0 >= 2.22.0'; else bad '2.22.0 >= 2.22.0'; fi
if lib ubuntu "$all" 'prereq_version_ge 2.21.9 2.22.0'; then bad '2.21.9 < 2.22.0'; else ok '2.21.9 < 2.22.0'; fi
if lib ubuntu "$all" 'prereq_version_ge 10.0.0 2.22.0'; then ok '10.0.0 >= 2.22.0 (numbers, not text)'; else bad '10.0.0 >= 2.22.0'; fi

# --- what's missing
check 'nothing missing with everything there' "$(lib ubuntu "$all" prereq_missing | tr '\n' ' ')" ''
none=$(fakebin none 0 "$ROOT_HELPER")
check 'everything missing on an empty machine' "$(lib ubuntu "$none" prereq_missing | tr '\n' ' ')" 'git curl openssl docker compose '
old=$(fakebin old 2.20.2 git curl openssl docker "$ROOT_HELPER")
check 'an old Compose counts as missing' "$(lib ubuntu "$old" prereq_missing | tr '\n' ' ')" 'compose '
vprefix=$(fakebin vprefix v2.30.0 git curl openssl docker "$ROOT_HELPER")
check 'a v-prefixed Compose version is read' "$(lib ubuntu "$vprefix" prereq_missing | tr '\n' ' ')" ''

# --- the plans
p=$(lib ubuntu "$all" 'prereq_plan apt git curl openssl docker compose')
contains "apt plan adds Docker's repository for Ubuntu" "$p" 'download.docker.com/linux/ubuntu'
contains 'apt plan installs the Compose plugin' "$p" 'docker-compose-plugin'
contains 'apt plan installs the missing tools, curl once' "$p" 'apt-get install -y ca-certificates curl git openssl'
contains 'apt plan starts Docker' "$p" 'systemctl enable --now docker'
p=$(lib debian "$all" 'prereq_plan apt git')
check 'apt plan for git alone is two lines' "$p" 'apt-get update
DEBIAN_FRONTEND=noninteractive apt-get install -y git'
lacks 'apt plan for git alone leaves Docker alone' "$p" docker
p=$(lib debian "$all" 'prereq_plan apt docker compose')
contains "apt plan for Debian uses Docker's Debian repository" "$p" 'download.docker.com/linux/debian'
p=$(lib fedora "$all" 'prereq_plan dnf docker compose')
contains "dnf plan uses Fedora's Docker" "$p" 'dnf install -y moby-engine docker-compose'
p=$(lib arch "$all" 'prereq_plan pacman openssl docker compose')
contains 'pacman plan' "$p" 'pacman -Sy --needed --noconfirm openssl docker docker-compose'
# Docker there already, only Compose old or missing: just the plugin, the system's Docker packages left alone.
p=$(lib ubuntu "$all" 'prereq_plan apt compose')
contains 'apt plan for Compose alone adds the plugin only' "$p" 'apt-get install -y docker-compose-plugin'
lacks 'apt plan for Compose alone keeps the system Docker engine' "$p" 'docker-ce'
lacks 'apt plan for Compose alone leaves the Docker service alone' "$p" 'systemctl'
p=$(lib fedora "$all" 'prereq_plan dnf compose')
check 'dnf plan for Compose alone' "$p" 'dnf install -y docker-compose'
p=$(lib arch "$all" 'prereq_plan pacman compose')
check 'pacman plan for Compose alone' "$p" 'pacman -Sy --needed --noconfirm docker-compose'
check 'no plan for an unknown Linux' "$(lib alpine "$all" 'prereq_plan unknown git')" ''

# --- running a plan: a dry run shows and runs nothing
rm -f "$work/root-helper-calls"
out=$(PYX_DRY_RUN=1 lib ubuntu "$all" "printf 'apt-get update\napt-get install -y git\n' | prereq_install")
check 'dry run lists each command, numbered' "$out" '  [1] apt-get update
  [2] apt-get install -y git'
if [ ! -f "$work/root-helper-calls" ]; then ok 'dry run never asks for root'; else bad 'dry run never asks for root'; fi
# A real run, as a user who isn't root, goes through the root helper.
lib ubuntu "$all" "printf 'true\n' | prereq_install" >/dev/null
contains 'a real run goes through the root helper' "$(cat "$work/root-helper-calls" 2>/dev/null)" CALLED

# --- setup.sh without questions, on an Ubuntu missing git
kit=$work/kit
mkdir -p "$kit"
cp "$here/setup.sh" "$here/prereqs.sh" "$kit/"
printf 'UNTP_COMMIT=0000000000000000000000000000000000000000 # test\n' >"$kit/start.sh"
nogit=$(fakebin nogit 2.29.1 curl openssl docker "$ROOT_HELPER")
out=$(cd "$kit" && PATH=$nogit PYX_OS_RELEASE=$work/ubuntu bash setup.sh --yes 2>&1)
rc=$?
check 'setup --yes stops when something is missing' "$rc" 1
contains 'and lists what it would install' "$out" 'apt-get install -y git'
contains 'and says how to let it install' "$out" '--install-prereqs yes'
out=$(cd "$kit" && PATH=$nogit PYX_OS_RELEASE=$work/ubuntu PYX_DRY_RUN=1 bash setup.sh --yes --install-prereqs yes 2>&1)
rc=$?
check 'setup --install-prereqs yes in a dry run ends cleanly' "$rc" 0
contains 'and shows the numbered commands' "$out" '[2] DEBIAN_FRONTEND=noninteractive apt-get install -y git'
# A dry run on a computer that has everything stops before any question and never starts the server.
printf '#!/bin/sh\necho STARTED >>"%s/start-calls"\n' "$work" >"$work/start-standin.sh"
rm -f "$work/start-calls"
out=$(cd "$kit" && PATH=$all PYX_OS_RELEASE=$work/ubuntu PYX_DRY_RUN=1 PYX_START_SH=$work/start-standin.sh bash setup.sh --yes 2>&1)
rc=$?
check 'a dry run with nothing missing ends cleanly' "$rc" 0
contains 'and says nothing was changed' "$out" 'nothing is missing, and nothing was changed'
if [ ! -f "$work/start-calls" ]; then ok 'and never starts the server'; else bad 'and never starts the server'; fi
if [ ! -f "$kit/.setup-answers" ]; then ok 'and writes no answers'; else bad 'and writes no answers'; fi
out=$(cd "$kit" && PATH=$nogit PYX_OS_RELEASE=$work/alpine bash setup.sh --yes --install-prereqs yes 2>&1)
rc=$?
check 'on an unknown Linux it stops' "$rc" 1
contains "and says to use the system's package manager" "$out" 'package manager'
lacks 'and offers no commands' "$out" '[1]'

printf '\n%s passed, %s failed\n' "$pass" "$fail"
[ "$fail" = 0 ]
