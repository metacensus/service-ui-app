.PHONY: help deps browsers typecheck knip test build test-browser test-image e2e check
.DEFAULT_GOAL := help

help: ## — list the targets
	@awk -F':.*## ' '/^[a-z-]+:.*## /{printf "%-12s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

deps: ## — install from the lockfile
	npm ci

BROWSERS ?= chromium firefox webkit

browsers: ## — install the browsers in BROWSERS and, on Linux, their system libraries
	npx playwright install --with-deps $(BROWSERS)

typecheck: ## — tsc without emit
	npm run -s tsc

knip: ## — fail on a file, dependency or export nothing imports
	npx knip

test: ## — the Vitest tests
	npm test

build: ## — compile to dist
	npm run -s build

test-browser: build ## — the browser specs, against the build, in light Chromium, Firefox for the passkey spec, and WebKit for the passkey and vote dialog specs
	npm run -s test:browser

test-image: ## — run the image SERVICE_IMAGE and probe what it serves
	scripts/test-image.sh $(SERVICE_IMAGE)

e2e: ## — Chromium against the standard API and Postgres (requires Docker)
	npm run e2e

check: typecheck knip test test-browser ## — the required Node checks
