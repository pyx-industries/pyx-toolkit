#!/bin/sh
# Starts Caddy and hands the public half of its certificate authority to the other containers.
# The private half stays in this container's own volume.
set -e
caddy run --config /etc/caddy/Caddyfile --adapter caddyfile &
pid=$!
trap 'kill $pid; wait $pid' TERM INT
root=/data/caddy/pki/authorities/local/root.crt
while [ ! -s "$root" ]; do
	kill -0 $pid || exit 1
	sleep 1
done
cp "$root" /ca/root.crt.new
chmod 644 /ca/root.crt.new
mv /ca/root.crt.new /ca/root.crt
wait $pid
