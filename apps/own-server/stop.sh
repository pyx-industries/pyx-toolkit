#!/usr/bin/env bash
# Stops your own server. Your records, your DID and your passwords stay on this computer.
set -u
cd "$(dirname "$0")" || exit 1
if ! docker info >/dev/null 2>&1; then
	echo 'Docker does not answer, so your server is not running either. Nothing to stop.'
	exit 0
fi
echo 'Stopping your own server. This takes up to a minute.'
if ! docker compose -p eject-kit stop; then
	echo 'It did not stop cleanly. Try once more, or quit Docker Desktop: your records are kept either way.'
	exit 1
fi
echo 'Stopped. Everything is kept: bash start.sh brings it back.'
