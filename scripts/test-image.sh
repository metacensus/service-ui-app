#!/bin/sh

set -eu

image=${1:?usage: test-image.sh IMAGE}
port=${PORT:-8080}
base="http://127.0.0.1:$port"

user=$(docker image inspect --format '{{.Config.User}}' "$image")
case "$user" in
'' | root | root:* | 0*) echo "FAIL: the image runs as '$user', not an unprivileged user"; exit 1 ;;
esac
echo "ok   the image runs as $user"

container=$(docker run -d -p "127.0.0.1:$port:8080" "$image")
trap 'docker rm -f "$container" >/dev/null 2>&1 || true' EXIT

fail() {
	echo "FAIL: $*"
	docker logs "$container" || true
	exit 1
}

get() {
	curl -s -D - "$base$1" || true
}

code() {
	printf '%s' "$1" | sed -n '1s/^HTTP[^ ]* \([0-9]*\).*/\1/p'
}

header() {
	printf '%s' "$1" | grep -qi "^$2.\{0,1\}\$"
}

i=0
root=$(get /)
until [ "$(code "$root")" = 200 ]; do
	i=$((i + 1))
	[ "$i" -lt 30 ] || fail "/ never returned 200 (last: $(code "$root"))"
	sleep 1
	root=$(get /)
done
echo "ok   / is served"

deep=$(get /topics/abc)
[ "$(code "$deep")" = 200 ] || fail "the deep link /topics/abc did not return 200"
printf '%s' "$deep" | grep -q '<div id="root"></div>' || fail "/topics/abc is not the app shell"
echo "ok   /topics/abc is the app shell"

missing=$(get /assets/does-not-exist.js)
[ "$(code "$missing")" = 404 ] || fail "a missing asset did not 404"
echo "ok   a missing asset is a 404"

pdfjs=$(awk '/^  pdfjs-dist@/ { sub(/^  pdfjs-dist@/, ""); sub(/:$/, ""); print; exit }' pnpm-lock.yaml)
worker=$(get "/assets/pdfjs-$pdfjs/pdf.worker.min.mjs")
[ "$(code "$worker")" = 200 ] && printf '%s' "$worker" | grep -qi '^Content-Type:.*javascript' || fail "pdf.js's worker is not served as JavaScript"
echo "ok   pdf.js's worker is JavaScript"

path=$(printf '%s' "$root" | grep -o '/assets/[^"]*\.js' | head -n 1)
[ -n "$path" ] || fail "/ links no hashed asset"
asset=$(get "$path")
unframed() {
	header "$2" "Content-Security-Policy: frame-ancestors 'none'" || fail "$1 does not send Content-Security-Policy: frame-ancestors 'none'"
	header "$2" 'X-Frame-Options: DENY' || fail "$1 does not send X-Frame-Options: DENY"
	echo "ok   $1 refuses to be framed"
}
unframed / "$root"
unframed /topics/abc "$deep"
unframed "$path" "$asset"
unframed /assets/does-not-exist.js "$missing"
