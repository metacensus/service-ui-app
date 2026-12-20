#!/bin/sh

set -eu

image=${1:?usage: test-image.sh IMAGE}
port=${PORT:-8080}
base="http://127.0.0.1:$port"

container=$(docker run -d -p "127.0.0.1:$port:8080" "$image")
trap 'docker rm -f "$container" >/dev/null 2>&1 || true' EXIT

fail() {
	echo "FAIL: $*"
	docker logs "$container" || true
	exit 1
}

status() {
	curl -s -o /dev/null -w '%{http_code}' "$base$1" || true
}

i=0
until [ "$(status /)" = 200 ]; do
	i=$((i + 1))
	[ "$i" -lt 30 ] || fail "/ never returned 200 (last: $(status /))"
	sleep 1
done
echo "ok   / is served"

[ "$(status /topics/abc)" = 200 ] || fail "the deep link /topics/abc did not return 200"
curl -s "$base/topics/abc" | grep -q '<div id="root"></div>' || fail "/topics/abc is not the app shell"
echo "ok   /topics/abc is the app shell"

[ "$(status /assets/does-not-exist.js)" = 404 ] || fail "a missing asset did not 404"
echo "ok   a missing asset is a 404"

pdfjs=$(jq -r '.packages["node_modules/pdfjs-dist"].version' package-lock.json)
worker=$(curl -s -o /dev/null -w '%{http_code} %{content_type}' "$base/assets/pdfjs-$pdfjs/pdf.worker.min.mjs" || true)
echo "$worker" | grep -q '^200 .*javascript' || fail "pdf.js's worker is not served as JavaScript ($worker)"
echo "ok   pdf.js's worker is JavaScript"

asset=$(curl -s "$base/" | grep -o '/assets/[^"]*\.js' | head -n 1)
[ -n "$asset" ] || fail "/ links no hashed asset"
for path in / /topics/abc "$asset" /assets/does-not-exist.js; do
	got=$(curl -s -o /dev/null -D - "$base$path" || true)
	printf '%s' "$got" | grep -qi "^Content-Security-Policy: frame-ancestors 'none'.\{0,1\}$" || fail "$path does not send Content-Security-Policy: frame-ancestors 'none'"
	printf '%s' "$got" | grep -qi '^X-Frame-Options: DENY.\{0,1\}$' || fail "$path does not send X-Frame-Options: DENY"
	echo "ok   $path refuses to be framed"
done
