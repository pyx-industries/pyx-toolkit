#!/usr/bin/env bash
# install.sh: gets the kit and starts its setup. Made to be run as
#   curl -fsSL https://raw.githubusercontent.com/pyx-industries/pyx-toolkit/main/apps/own-server/install.sh | bash
# It checks curl, git and docker, copies the pyx-toolkit repo into ~/pyx-toolkit with git,
# then runs "bash setup.sh" in its folder apps/own-server.
# On Linux it only needs git here: if git is missing it offers to install it (it shows the command and asks first),
# and setup.sh then checks and offers to install the rest (Docker, Compose, curl, openssl).
# PYX_BRANCH (default main) installs another branch, for testing a change before it is merged. Works with the bash 3.2 that comes with macOS.
# Everything sits in one function, so bash has read the whole file before anything runs.

pyx_install() {
  set -u
  local url="${PYX_REPO_URL:-https://github.com/pyx-industries/pyx-toolkit.git}"
  local branch="${PYX_BRANCH:-main}"
  local dir="${PYX_DIR:-$HOME/pyx-toolkit}"
  local kit="apps/own-server"
  local tty="" ans missing="" t same

  # Under curl | bash, the keyboard is /dev/tty, not stdin.
  if (exec </dev/tty) 2>/dev/null; then tty=/dev/tty; fi
  ask() { ans=""; [ -n "$tty" ] && read -r ans <"$tty"; return 0; }

  echo
  echo "Run your own DFR server: getting the kit"
  echo

  local linux=no windows=no pm="" cmd="" crlf
  case "${PYX_UNAME:-$(uname -s)}" in
    Linux) linux=yes ;;
    MINGW* | MSYS* | CYGWIN*) windows=yes ;;
  esac
  for t in curl git docker; do
    # On Linux, setup.sh installs Docker if it's missing, so only the Mac needs it here.
    [ "$t" = docker ] && [ $linux = yes ] && continue
    command -v "$t" >/dev/null 2>&1 || missing="$missing $t"
  done
  # Linux without git: offer to install it with the system's package manager, after showing the command.
  if [ $linux = yes ] && [ "$missing" = " git" ]; then
    case " $(sed -n 's/^ID=//p;s/^ID_LIKE=//p' /etc/os-release 2>/dev/null | tr -d '"' | tr '\n' ' ') " in
      *" debian "* | *" ubuntu "*) cmd="apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y git" ;;
      *" fedora "*) cmd="dnf install -y git" ;;
      *" arch "*) cmd="pacman -Sy --needed --noconfirm git" ;;
    esac
    if [ -n "$cmd" ]; then
      [ "$(id -u)" = 0 ] || pm=sudo
      echo "git isn't installed. This would install it:"
      echo "    ${pm:+$pm }sh -c '$cmd'"
      printf "Install git now? [y/N] "
      ask
      case "$ans" in
        y|Y|yes|Yes|YES)
          if ${pm:+$pm} sh -c "$cmd"; then missing=""; else echo "Installing git didn't work (see above)."; fi ;;
      esac
    fi
  fi
  # On a Mac without the Xcode tools, /usr/bin/git is only a stub that fails: ask it for real.
  case "$missing" in *git*) ;; *) git --version >/dev/null 2>&1 || missing="$missing git" ;; esac
  if [ -n "$missing" ]; then
    for t in $missing; do
      case "$t" in
        git)    if [ $windows = yes ]; then echo "git isn't installed. Install Git for Windows from https://git-scm.com/download/win and run this in its Git Bash."
                else echo "git isn't installed. On a Mac, run:  xcode-select --install  and follow the window that opens."; fi ;;
        docker) echo "Docker isn't installed. Install Docker Desktop from https://www.docker.com/products/docker-desktop/ and start it once." ;;
        curl)   echo "curl isn't installed. Install it, for example with your system's package manager." ;;
      esac
    done
    echo
    echo "Then paste the same command again. Nothing has been changed on this computer."
    return 1
  fi

  while [ -e "$dir" ]; do
    echo "The folder $dir is already there."
    case "$(git -C "$dir" config --get remote.origin.url 2>/dev/null)" in
      "$url" | "${url%.git}" | "${url%.git}/" | git@github.com:pyx-industries/pyx-toolkit | git@github.com:pyx-industries/pyx-toolkit.git | ssh://git@github.com/pyx-industries/pyx-toolkit.git) same=yes ;;
      *) same=no ;;
    esac
    if [ "$same" = yes ]; then
      printf "It's a copy of the kit. Use it? [Y/n] "
      ask
      case "$ans" in
        ""|y|Y|yes|Yes|YES)
          echo "Getting the latest version of the kit ..."
          if ! { GIT_TERMINAL_PROMPT=0 git -C "$dir" fetch -q origin "$branch" &&
                 { [ "$(git -C "$dir" rev-parse --abbrev-ref HEAD)" = "$branch" ] || git -C "$dir" checkout -q "$branch"; } &&
                 git -C "$dir" merge -q --ff-only "origin/$branch"; }; then
            echo "Couldn't get the latest version (see above). Going on with the copy that's there."
          fi
          break ;;
        n|N|no|No|NO) ;;
        *) echo "That wasn't yes or no, so it stays as it is." ;;
      esac
    else
      echo "It isn't a copy of the kit, so it stays as it is."
    fi
    printf "Type another folder to use (for example ~/pyx-toolkit-2), or just press Enter to stop: "
    ask
    if [ -z "$ans" ]; then
      echo "Stopped. Nothing has been changed."
      return 1
    fi
    # A folder dragged in from Finder comes as /path/My\ Kits with a space at the end.
    while :; do case "$ans" in *" ") ans="${ans% }" ;; *) break ;; esac; done
    ans=$(printf '%s' "$ans" | sed 's/\\\(.\)/\1/g')
    case "$ans" in "~") ans="$HOME" ;; "~"/*) ans="$HOME/${ans#"~/"}" ;; esac
    dir="$ans"
  done

  if [ ! -e "$dir" ]; then
    echo "Copying the kit into $dir ..."
    # core.autocrlf false: Git for Windows would otherwise write the scripts with Windows line ends, and bash can't run those.
    if ! GIT_TERMINAL_PROMPT=0 git clone -q -c core.autocrlf=false -c core.eol=lf --branch "$branch" "$url" "$dir"; then
      echo
      echo "Couldn't copy the kit from $url (see above)."
      echo "Check the connection, then paste the same command again. Nothing else has been changed."
      return 1
    fi
  fi

  dir="$dir/$kit"
  cd "$dir" 2>/dev/null || { echo; echo "There is no $kit in that copy: it isn't the pyx-toolkit repo, or it is too old."; return 1; }
  if [ ! -f setup.sh ] && [ ! -f start.sh ]; then
    echo
    echo "The kit in $dir isn't complete (a copy that stopped halfway?)."
    echo "Move that folder away (or put it in the Bin), then paste the same command again."
    return 1
  fi
  if [ ! -f setup.sh ]; then
    echo
    echo "setup.sh not here yet: this copy of the kit is older than the one-command setup."
    echo "You can start it the older way:  cd \"$dir\" && bash start.sh"
    return 3
  fi

  # A copy made earlier by Git for Windows may have Windows line ends (CRLF): bash would stop on every line.
  crlf=""
  for t in setup.sh start.sh prereqs.sh stop.sh remove-everything.sh config/did-https/start.sh config/postgres/databases.sh; do
    [ -f "$t" ] && grep -q "$(printf '\r')\$" "$t" 2>/dev/null && crlf="$crlf $t"
  done
  if [ -n "$crlf" ]; then
    echo
    echo "The kit's files have Windows line ends, so bash can't run them:$crlf"
    echo "Git for Windows wrote them that way. These two lines write them again with the right line ends"
    echo "(your passwords and records are kept; changes you made to the kit's own files are not):"
    echo "    git -C \"${dir%/"$kit"}\" config core.autocrlf false"
    echo "    git -C \"${dir%/"$kit"}\" rm -q -r --cached . && git -C \"${dir%/"$kit"}\" reset -q --hard"
    echo "Then paste the same command again."
    return 1
  fi

  echo "Starting the setup in $dir"
  echo
  if [ -n "$tty" ]; then
    exec bash setup.sh "$@" </dev/tty
  else
    exec bash setup.sh "$@"
  fi
}

pyx_install "$@"
