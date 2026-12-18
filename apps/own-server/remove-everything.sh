#!/usr/bin/env bash
# Takes your own server off this computer: only what this kit made or downloaded, each thing by its own name.
# It shows the list first and does nothing until you type yes. It never forces anything.
# Only if bash setup.sh saw no images and no build cache in Docker before this kit, it offers afterwards,
# with its own yes, to clear Docker's build cache and its unused images ("prune"): then all of that is this kit's.
set -u
cd "$(dirname "$0")" || exit 1
PROJECT=eject-kit
ANSWERS=.setup-answers
PARTS='community-did issuer ri-worker ri untp-playground signer keycloak storage-service did-https db' # community-did: only there if extras/community-test.yml was used
VOLUMES='db storage issuer did-ca-private did-ca'

docker info >/dev/null 2>&1 || { echo 'Docker does not answer, so nothing can be removed. Open Docker Desktop and try again.'; exit 1; }

# ---- After the list: the build cache and the images left over, only if Docker had none before this kit
leftovers() {
	local images cache
	images=$(sed -n 's/^BASELINE_IMAGES=//p' "$ANSWERS" 2>/dev/null)
	cache=$(sed -n 's/^BASELINE_BUILD_CACHE=//p' "$ANSWERS" 2>/dev/null)
	if [ "$images" != 0 ] || { [ "$cache" != 0B ] && [ "$cache" != 0 ]; }; then
		cat <<'END'
Still on this computer:
- This folder, with MY-PASSWORDS.txt. Put it in the Trash if you don't need it any more.
- Docker's build cache: what it kept from building, several GB. Docker can't remove only this kit's share by name.
END
		[ -z "$images$cache" ] || echo '  Docker had images or build cache before this kit, so they are left as they are: see docker system df.'
		return 0
	fi
	images=$(docker image ls -a --format '{{.Repository}}:{{.Tag}} {{.Size}}')
	cache=$(docker system df --format '{{.Type}}={{.Size}}' | sed -n 's/^Build Cache=//p')
	echo 'Still on this computer: this folder, with MY-PASSWORDS.txt. Put it in the Trash if you do not need it any more.'
	if [ -z "$images" ] && { [ "$cache" = 0B ] || [ -z "$cache" ]; }; then
		echo 'Docker has no images and no build cache left.'
		return 0
	fi
	echo
	echo "Docker also keeps what it made while building: a build cache of ${cache:-0B}."
	[ -z "$images" ] || { echo 'And these images (Docker keeps any that a container still uses):'; printf '%s\n' "$images" | sed 's/^/  /'; }
	echo "When this kit was set up ($(sed -n 's/^BASELINE_DATE=//p' "$ANSWERS")), Docker had no images and no build cache. So all of this"
	echo 'came with the kit, unless you built or downloaded something else in Docker since then. If you did, type no.'
	printf 'Type yes to clear the build cache and these images too, or anything else to keep them: '
	read -r answer || answer=
	if [ "$answer" != yes ]; then
		echo 'Kept. Later: docker builder prune --all, then docker image prune --all.'
		return 0
	fi
	docker builder prune --all --force >/dev/null 2>&1 && echo '  cleared the build cache' || { left=1; echo '  KEPT the build cache: docker builder prune --all did not work.'; }
	docker image prune --all --force >/dev/null 2>&1 && echo '  cleared the unused images' || { left=1; echo '  KEPT the images: docker image prune --all did not work.'; }
}

# ---- What is there? Only things with exactly these names, and only if they carry this kit's label.
ours() { [ "$(docker "$1" inspect --format "$2" "$3" 2>/dev/null)" = $PROJECT ]; }
containers='' volumes='' network='' made='' downloaded=''
for part in $PARTS; do
	name=$PROJECT-$part-1
	if ours container '{{index .Config.Labels "com.docker.compose.project"}}' "$name"; then containers="$containers $name"; fi
done
for volume in $VOLUMES; do
	name=${PROJECT}_$volume
	if ours volume '{{index .Labels "com.docker.compose.project"}}' "$name"; then volumes="$volumes $name"; fi
done
if ours network '{{index .Labels "com.docker.compose.project"}}' ${PROJECT}_default; then network=${PROJECT}_default; fi
for repository in eject-kit-ri eject-kit-playground eject-kit-issuer; do
	made="$made $(docker image ls --format '{{.Repository}}:{{.Tag}}' "$repository" | grep -v '<none>' | tr '\n' ' ')"
done
for image in $(awk '$1 == "image:" && $2 ~ /@sha256:/ {print $2}' compose.yml); do
	if docker image inspect "$image" >/dev/null 2>&1; then downloaded="$downloaded $image"; fi
done
if [ -z "$(echo $containers $volumes $network $made $downloaded)" ]; then
	echo 'There is nothing of this kit in Docker. Nothing was removed.'
	left=0
	[ ! -f "$ANSWERS" ] || { echo; leftovers; }
	exit $left
fi

show() { # title, then the things
	[ $# -gt 1 ] || return 0
	printf '\n%s\n' "$1"
	shift
	printf '  %s\n' "$@"
}
echo 'This takes your own server off this computer.'
show 'The parts that run or ran:' $containers
show 'YOUR DATA: the signed records, the keys of your DID, the logins:' $volumes
show 'Their network:' $network
show 'Built on this computer:' $made
show 'Downloaded (if another program still uses one, Docker keeps it):' $downloaded
cat <<'END'

After this, your records and the keys of your DID are gone for good. Nobody can bring them back, and
nobody can ever sign with that DID again. A copy of MY-PASSWORDS.txt alone doesn't help.

END
printf 'Type yes to remove all of this, or anything else to keep it: '
read -r answer || answer=
if [ "$answer" != yes ]; then
	echo 'Nothing was removed.'
	exit 0
fi

# ---- Remove it. If something can't be removed, it says so and goes on with the rest.
left=0
remove() { # kind, name, extra option
	if message=$(docker "$1" rm ${3:-} "$2" 2>&1); then echo "  removed $2"; else left=1; printf '  KEPT %s: %s\n' "$2" "$message"; fi
}
echo
echo 'Stopping'
for name in $containers; do docker container stop "$name" >/dev/null 2>&1; done
echo 'Removing'
for name in $containers; do remove container "$name" --volumes; done # --volumes: only nameless ones of this container
for name in $volumes; do remove volume "$name"; done
for name in $network; do remove network "$name"; done
for name in $made $downloaded; do remove image "$name"; done

echo
if [ $left -eq 0 ]; then echo 'Done: the list above is gone.'; else echo 'Not everything is gone: the lines with KEPT say what is still there and why.'; fi
leftovers
exit $left
