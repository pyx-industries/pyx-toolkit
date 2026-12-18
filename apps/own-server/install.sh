#!/usr/bin/env bash
# install.sh: gets the kit and starts its setup. Made to be run as
#   curl -fsSL <link>/install.sh | bash
# It checks curl, git and docker, copies the kit into ~/pyx-own-server with git,
# then runs "bash setup.sh" there. Works with the bash 3.2 that comes with macOS.
# Everything sits in one function, so bash has read the whole file before anything runs.

pyx_install() {
  set -u
  local base="${PYX_BASE:-http://localhost:13300}"
  local url="${PYX_REPO_URL:-$base/dfr-kit/pyx-own-server.git}"
  local dir="${PYX_DIR:-$HOME/pyx-own-server}"
  local link="${base#*://}"
  local tty="" ans missing="" t

  # Under curl | bash, the keyboard is /dev/tty, not stdin.
  if (exec </dev/tty) 2>/dev/null; then tty=/dev/tty; fi
  ask() { ans=""; [ -n "$tty" ] && read -r ans <"$tty"; return 0; }

  echo
  echo "Run your own DFR server: getting the kit"
  echo

  for t in curl git docker; do
    command -v "$t" >/dev/null 2>&1 || missing="$missing $t"
  done
  # On a Mac without the Xcode tools, /usr/bin/git is only a stub that fails: ask it for real.
  case "$missing" in *git*) ;; *) git --version >/dev/null 2>&1 || missing="$missing git" ;; esac
  if [ -n "$missing" ]; then
    for t in $missing; do
      case "$t" in
        git)    echo "git isn't installed. On a Mac, run:  xcode-select --install  and follow the window that opens." ;;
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
    if [ "$(git -C "$dir" config --get remote.origin.url 2>/dev/null)" = "$url" ]; then
      printf "It's a copy of the kit. Use it? [Y/n] "
      ask
      case "$ans" in
        ""|y|Y|yes|Yes|YES)
          echo "Getting the latest version of the kit ..."
          if ! GIT_TERMINAL_PROMPT=0 git -C "$dir" pull -q --ff-only; then
            echo "Couldn't get the latest version (see above). Going on with the copy that's there."
          fi
          break ;;
        n|N|no|No|NO) ;;
        *) echo "That wasn't yes or no, so it stays as it is." ;;
      esac
    else
      echo "It isn't a copy of the kit, so it stays as it is."
    fi
    printf "Type another folder to use (for example ~/pyx-own-server-2), or just press Enter to stop: "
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
    if ! GIT_TERMINAL_PROMPT=0 git clone -q "$url" "$dir"; then
      echo
      echo "Can't reach the Pyx link at $link: is it open?"
      echo "Ask the Pyx team to open it, then paste the same command again."
      return 1
    fi
  fi

  cd "$dir" || return 1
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

  echo "Starting the setup in $dir"
  echo
  if [ -n "$tty" ]; then
    exec bash setup.sh "$@" </dev/tty
  else
    exec bash setup.sh "$@"
  fi
}

pyx_install "$@"
