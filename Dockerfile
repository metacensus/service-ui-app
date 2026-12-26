# syntax=docker/dockerfile:1

# --- Build stage: compile the Vite SPA to static assets in /app/dist ---
# Pin to the native build platform ($BUILDPLATFORM), NOT the target arch: the
# output is static files (architecture-independent), so there's no reason to run
# the Node build and its native binaries under QEMU emulation for each target,
# which is needlessly slow. Only the Caddy runtime stage below varies per target
# architecture.
FROM --platform=$BUILDPLATFORM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS builder
# corepack, from npm since Node 25 ships without it, installs the pnpm that packageManager pins.
RUN npm install -g corepack@0.36.0 && corepack enable
WORKDIR /app

# Install dependencies against the committed lockfile for reproducible builds.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .

# The SPA calls the API with relative /metacensus/* paths and lets whatever
# fronts it (a load balancer, ingress or local proxy) route those to the API on the
# same origin.
RUN pnpm build

# Caddy v2.11.9 ships golang.org/x/net v0.60.0 (CVE-2026-78661, -97044, -97047) and klauspost/compress
# v1.20.1 (CVE-2026-116591): rebuilt on their fixes until a Caddy release carries them,
# natively and cross-compiled like the build.
FROM --platform=$BUILDPLATFORM caddy:2-builder-alpine@sha256:9b3b78b3c3217d80a9c3b1ed0bef225f88a08b13b6ab49d2acb9c25236ce2d8b AS caddy
ARG TARGETOS TARGETARCH
RUN GOOS=$TARGETOS GOARCH=$TARGETARCH xcaddy build v2.11.9 --replace golang.org/x/net=golang.org/x/net@v0.64.0 \
  --replace github.com/klauspost/compress=github.com/klauspost/compress@v1.20.2 --output /caddy

# --- Runner stage: host the static bundle with Caddy (no routing, no API proxy) ---
# Caddy is used here as a static-file host, not an edge/reverse-proxy:
# it serves /srv and rewrites unknown paths to index.html so TanStack Router's
# client-side routing works on deep links/refreshes. Routing /metacensus/* to
# the API is the consumer's edge concern, deliberately not baked into this image.
FROM caddy:2-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0 AS runner
RUN apk upgrade --no-cache
COPY --from=caddy /caddy /usr/bin/caddy
COPY --from=builder /app/dist /srv
COPY Caddyfile /etc/caddy/Caddyfile
# Runs as the unprivileged user 65532: Caddy keeps its state under /tmp,
# since the base image's /config and /data belong to root, and listens above 1024.
ENV XDG_CONFIG_HOME=/tmp/caddy/config XDG_DATA_HOME=/tmp/caddy/data
USER 65532:65532
EXPOSE 8080
