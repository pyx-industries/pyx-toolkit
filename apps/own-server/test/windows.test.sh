#!/usr/bin/env bash
# Tests for the Windows parts of the kit, run on Linux or a Mac: line ends (Git for Windows checks text out
# with CRLF by default), Git Bash's paths for Docker, the browser opener, and Docker Desktop's "not running".
# No Docker, no root, no network: real git on folders in a temporary directory, fake tools for the rest.
#   bash test/windows.test.sh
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
has_cr() { grep -q "$(printf '\r')\$" "$1"; }

# git as Git for Windows sets it up: core.autocrlf=true for this user. Nothing of the real user's config is read.
export GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=$work/gitconfig
git config --global core.autocrlf true
git config --global user.name test
git config --global user.email test@example.invalid
git config --global init.defaultBranch main
git config --global advice.detachedHead false

lib() { bash -c ". '$here/prereqs.sh'; $*"; }

# --- which computer
for pair in Darwin:mac MINGW64_NT-10.0-26100:windows MSYS_NT-10.0:windows CYGWIN_NT-10.0:windows FreeBSD:other; do
	check "${pair%%:*} is ${pair#*:}" "$(PYX_UNAME=${pair%%:*} lib prereq_system)" "${pair#*:}"
done
printf 'Linux version 6.6.87.2-microsoft-standard-WSL2 (gcc)\n' >"$work/proc-wsl"
printf 'Linux version 7.3.3-1-cachyos (gcc)\n' >"$work/proc-linux"
check 'Linux inside Windows is wsl' "$(PYX_UNAME=Linux PYX_PROC_VERSION=$work/proc-wsl lib prereq_system)" wsl
check 'other Linux is linux' "$(PYX_UNAME=Linux PYX_PROC_VERSION=$work/proc-linux lib prereq_system)" linux

# --- fake tools
bin=$work/bin
mkdir -p "$bin"
printf '#!/bin/sh\n[ "$1" = -m ] && printf "C:/Users/test%%s\\n" "${2#/c/Users/test}"\n' >"$bin/cygpath"
for t in explorer.exe xdg-open open; do printf '#!/bin/sh\nexit 0\n' >"$bin/$t"; done
chmod +x "$bin"/*
basic=$work/basic
mkdir -p "$basic"
for t in sed awk tr head cat grep sh bash uname id dirname mktemp rm mkdir mv cp env date df; do ln -sf "$(command -v "$t")" "$basic/$t"; done

# --- paths for docker -v
check 'Git Bash folder becomes C:/ for Docker' \
	"$(PATH=$bin:$PATH PYX_UNAME=MINGW64_NT-10.0 lib 'prereq_host_path /c/Users/test/kit/demo-data')" 'C:/Users/test/kit/demo-data'
check 'a Linux folder stays as it is' \
	"$(PATH=$bin:$PATH PYX_UNAME=Linux PYX_PROC_VERSION=$work/proc-linux lib 'prereq_host_path /home/test/kit/demo-data')" '/home/test/kit/demo-data'
check 'Windows without cygpath keeps the folder rather than an empty one' \
	"$(PATH=$basic PYX_UNAME=MINGW64_NT-10.0 lib 'prereq_host_path /nowhere/demo-data')" '/nowhere/demo-data'

# --- the browser
check 'Windows opens with explorer.exe' "$(PATH=$bin:$basic PYX_UNAME=MINGW64_NT-10.0 lib prereq_opener)" explorer.exe
check 'WSL opens with explorer.exe' "$(PATH=$bin:$basic PYX_UNAME=Linux PYX_PROC_VERSION=$work/proc-wsl lib prereq_opener)" explorer.exe
check 'Linux opens with xdg-open' "$(PATH=$bin:$basic PYX_UNAME=Linux PYX_PROC_VERSION=$work/proc-linux lib prereq_opener)" xdg-open
check 'a Mac opens with open' "$(PATH=$bin:$basic PYX_UNAME=Darwin lib prereq_opener)" open
check 'nothing to open with, nothing said' "$(PATH=$basic PYX_UNAME=MINGW64_NT-10.0 lib prereq_opener)" ''

# --- Docker Desktop on Windows, not started
dd=$work/dd
mkdir -p "$dd"
printf '#!/bin/sh\necho "error during connect: Get \\"http://%%2F%%2F.%%2Fpipe%%2FdockerDesktopLinuxEngine/v1.47/info\\": open //./pipe/dockerDesktopLinuxEngine: The system cannot find the file specified." >&2\nexit 1\n' >"$dd/docker"
chmod +x "$dd/docker"
check "Docker Desktop's pipe error means not running" "$(PATH=$dd:$basic lib prereq_docker_problem)" not-running

# --- finding Windows line ends
printf 'a\r\nb\r\n' >"$work/crlf.sh"
printf 'a\nb\n' >"$work/lf.sh"
check 'a CRLF file is found, an LF one is not' "$(lib "prereq_crlf_files '$work/crlf.sh' '$work/lf.sh' '$work/none.sh'")" "$work/crlf.sh"

# --- a repo like the kit's, to copy from
make_repo() { # dir, with .gitattributes yes|no
	local r=$1
	mkdir -p "$r/apps/own-server/config/postgres" "$r/apps/own-server/issuer/packages"
	printf '#!/usr/bin/env bash\necho SETUP RAN "$@"\n' >"$r/apps/own-server/setup.sh"
	printf '#!/usr/bin/env bash\necho start\n' >"$r/apps/own-server/start.sh"
	cp "$here/config/postgres/databases.sh" "$r/apps/own-server/config/postgres/"
	cp "$here/config/did-https/Caddyfile" "$r/apps/own-server/Caddyfile"
	cp "$here/issuer/packages/pyx-industries-ri-client-0.1.0.tgz" "$r/apps/own-server/issuer/packages/"
	[ "$2" = no ] || cp "$here/.gitattributes" "$r/apps/own-server/"
	git -C "$r" init -q && git -C "$r" add -A && git -C "$r" commit -q -m kit
}
make_repo "$work/repo-attr" yes
make_repo "$work/repo-old" no

# --- .gitattributes: a plain clone under core.autocrlf=true keeps LF
git clone -q "$work/repo-attr" "$work/c-attr"
for f in setup.sh start.sh config/postgres/databases.sh Caddyfile; do
	if has_cr "$work/c-attr/apps/own-server/$f"; then bad ".gitattributes keeps $f LF under autocrlf=true"; else ok ".gitattributes keeps $f LF under autocrlf=true"; fi
done
if cmp -s "$here/issuer/packages/pyx-industries-ri-client-0.1.0.tgz" "$work/c-attr/apps/own-server/issuer/packages/pyx-industries-ri-client-0.1.0.tgz"; then
	ok 'the packed packages come out byte for byte'
else bad 'the packed packages come out byte for byte'; fi
# Control: without .gitattributes the same clone gets CRLF, so the checks above can see a fault.
git clone -q "$work/repo-old" "$work/c-old"
if has_cr "$work/c-old/apps/own-server/setup.sh"; then ok 'control: without .gitattributes, autocrlf=true writes CRLF'; else bad 'control: without .gitattributes, autocrlf=true writes CRLF'; fi

# --- install.sh: a new copy, from a branch without .gitattributes, still gets LF
run_install() { # repo, dir, then env assignments
	local repo=$1 dir=$2
	shift 2
	env HOME="$work/home" PYX_REPO_URL="$repo" PYX_DIR="$dir" PYX_BRANCH=main "$@" bash "$here/install.sh" 2>&1 </dev/null
}
mkdir -p "$work/home"
out=$(run_install "$work/repo-old" "$work/i-new" PATH="$bin:$PATH")
rc=$?
check 'install.sh on a fresh copy ends with the setup' "$rc" 0
contains 'and the setup ran' "$out" 'SETUP RAN'
if has_cr "$work/i-new/apps/own-server/setup.sh"; then bad 'install.sh writes LF under autocrlf=true'; else ok 'install.sh writes LF under autocrlf=true'; fi
check 'and keeps it that way for later updates' "$(git -C "$work/i-new" config --get core.autocrlf)" false

# --- install.sh: an older copy with CRLF stops with the two lines that put it right, and runs nothing
git clone -q "$work/repo-old" "$work/i-crlf"
out=$(run_install "$work/repo-old" "$work/i-crlf" PATH="$bin:$PATH")
rc=$?
check 'install.sh on a CRLF copy stops' "$rc" 1
lacks 'and does not run the setup' "$out" 'SETUP RAN'
contains 'and names the file' "$out" 'setup.sh'
contains 'and says how to put it right' "$out" 'config core.autocrlf false'
# Those two lines do put it right.
git -C "$work/i-crlf" config core.autocrlf false
git -C "$work/i-crlf" rm -q -r --cached . && git -C "$work/i-crlf" reset -q --hard
if has_cr "$work/i-crlf/apps/own-server/setup.sh"; then bad 'the two lines it gives write LF again'; else ok 'the two lines it gives write LF again'; fi

# --- install.sh in Git Bash with Docker Desktop missing, or git missing
nodocker=$work/nodocker
mkdir -p "$nodocker"
for t in sed tr id uname curl git bash grep; do ln -sf "$(command -v "$t")" "$nodocker/$t"; done
out=$(run_install "$work/repo-old" "$work/i-nodocker" PATH="$nodocker" PYX_UNAME=MINGW64_NT-10.0)
rc=$?
check 'Git Bash without Docker stops' "$rc" 1
contains 'and says to get Docker Desktop' "$out" 'Install Docker Desktop'
if [ ! -e "$work/i-nodocker" ]; then ok 'and copies nothing'; else bad 'and copies nothing'; fi
nogit=$work/nogit
mkdir -p "$nogit"
for t in sed tr id uname curl bash grep; do ln -sf "$(command -v "$t")" "$nogit/$t"; done
printf '#!/bin/sh\nexit 0\n' >"$nogit/docker" && chmod +x "$nogit/docker"
out=$(run_install "$work/repo-old" "$work/i-nogit" PATH="$nogit" PYX_UNAME=MINGW64_NT-10.0)
contains 'Windows without git is sent to Git for Windows' "$out" 'Git for Windows'
lacks 'not to the Mac tools' "$out" 'xcode-select'

# --- start.sh: the UN's source comes out LF under autocrlf=true, also over an older CRLF copy
un=$work/un
mkdir -p "$un/packages/reference-implementation"
printf '#!/bin/sh\nexec "$@"\n' >"$un/packages/reference-implementation/docker-entrypoint.sh"
git -C "$un" init -q && git -C "$un" add -A && git -C "$un" commit -q -m un
un_commit=$(git -C "$un" rev-parse HEAD)
sed -n '/^fetch_source() {/,/^}/p' "$here/start.sh" >"$work/fetch_source.sh"
contains 'fetch_source is found in start.sh' "$(cat "$work/fetch_source.sh")" 'core.autocrlf false'
fetch() { (cd "$work" && SOURCE=$1 UNTP_REPO=$un UNTP_COMMIT=$un_commit bash -c ". ./fetch_source.sh; fetch_source") >/dev/null 2>&1; }
if fetch "$work/src-new"; then ok 'fetch_source gets the source'; else bad 'fetch_source gets the source'; fi
if has_cr "$work/src-new/packages/reference-implementation/docker-entrypoint.sh"; then bad "the RI's entrypoint stays LF"; else ok "the RI's entrypoint stays LF"; fi
# An older copy: the same commit, checked out with CRLF, and clean in git's eyes.
git -C "$work" clone -q "$un" src-old
# Made days ago: git then trusts its index and would not look at the files again on its own.
find "$work/src-old" -path "$work/src-old/.git" -prune -o -exec touch -t 202001010000 {} +
git -C "$work/src-old" update-index -q --refresh
sleep 1
if has_cr "$work/src-old/packages/reference-implementation/docker-entrypoint.sh"; then ok 'control: the older copy has CRLF'; else bad 'control: the older copy has CRLF'; fi
fetch "$work/src-old"
if has_cr "$work/src-old/packages/reference-implementation/docker-entrypoint.sh"; then bad 'an older CRLF copy is written again with LF'; else ok 'an older CRLF copy is written again with LF'; fi

# --- setup.sh in Git Bash: the demo data folder goes to Docker as C:/..., with Git Bash's path changing off
kit=$work/c/Users/test/kit
mkdir -p "$kit/issuer/src" "$kit/demo-data" "$kit/extras"
cp "$here/setup.sh" "$here/prereqs.sh" "$kit/"
: >"$kit/issuer/src/setup-run.js"
: >"$kit/extras/community-test.yml"
printf 'UNTP_COMMIT=0000000000000000000000000000000000000000 # test\n' >"$kit/start.sh"
printf '#!/bin/sh\nexit 0\n' >"$work/start-standin.sh"
fake=$work/fake
mkdir -p "$fake"
cp "$bin/cygpath" "$fake/"
for t in git curl openssl; do printf '#!/bin/sh\nexit 0\n' >"$fake/$t"; done
cat >"$fake/docker" <<EOF
#!/bin/sh
case "\$*" in
"compose version --short") echo 2.29.1 ;;
"compose version") echo 'Docker Compose version v2.29.1' ;;
"info --format {{.MemTotal}}") echo \${FAKE_MEM:-8589934592} ;;
info) echo ok ;;
"ps -q --filter"*) echo abc123 ;;
*" run "*) printf 'MSYS_NO_PATHCONV=%s ARGS=%s\n' "\${MSYS_NO_PATHCONV:-}" "\$*" >>"$work/docker-run" ;;
*" ps issuer "*) echo 'Up 3 seconds (healthy)' ;;
esac
exit 0
EOF
chmod +x "$fake"/*
for t in sed awk tr head cat grep sh bash uname id dirname mktemp rm mkdir mv cp date df cmp sleep wc sort; do ln -sf "$(command -v "$t")" "$fake/$t" 2>/dev/null; done
# cygpath stand-in: /c/Users/test/... -> C:/Users/test/...; here the kit sits under $work/c/Users/test.
printf '#!/bin/sh\n[ "$1" = -m ] && printf "C:/Users/test%%s\\n" "${2#%s/c/Users/test}"\n' "$work" >"$fake/cygpath"
setup_run() { # uname
	rm -f "$work/docker-run" "$kit/.setup-answers"
	(cd "$kit" && PATH=$fake PYX_UNAME=$1 PYX_PROC_VERSION=$work/proc-linux PYX_START_SH=$work/start-standin.sh \
		bash setup.sh --yes --org Test --username test --demo-data 0 --community-test no 2>&1)
}
out=$(setup_run MINGW64_NT-10.0)
check 'setup in Git Bash runs to the end' "$?" 0
run=$(cat "$work/docker-run" 2>/dev/null)
contains 'the demo data goes to Docker as C:/' "$run" '-v C:/Users/test/kit/demo-data:/app/demo-data:ro'
contains "with Git Bash's path changing off" "$run" 'MSYS_NO_PATHCONV=1'
out=$(FAKE_MEM=2147483648 setup_run MINGW64_NT-10.0)
contains 'too little memory says where Windows sets it' "$out" '.wslconfig'
out=$(setup_run Linux)
run=$(cat "$work/docker-run" 2>/dev/null)
contains 'on Linux the demo data folder is as before' "$run" "-v $kit/demo-data:/app/demo-data:ro"

printf '\n%s passed, %s failed\n' "$pass" "$fail"
[ "$fail" = 0 ]
