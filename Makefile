.PHONY: help deps browsers typecheck lint knip test build budget test-browser test-image e2e check
.DEFAULT_GOAL := help

help: ## — list the targets
	@awk -F':.*## ' '/^[a-z-]+:.*## /{printf "%-12s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

deps: ## — install from the lockfile
	pnpm install --frozen-lockfile

BROWSERS ?= chromium firefox webkit

browsers: ## — install the browsers in BROWSERS and, on Linux, their system libraries
	pnpm exec playwright install --with-deps $(BROWSERS)

typecheck: ## — tsc without emit
	pnpm -s tsc

lint: ## — eslint, refusing any warning; inline eslint comments are ignored, so a rule is turned off only in eslint.config.js
	pnpm exec eslint --no-inline-config --max-warnings 0 .

knip: ## — fail on a file, dependency or export nothing imports
	pnpm exec knip

test: ## — the Vitest tests
	pnpm test

build: ## — compile to dist
	pnpm -s build

budget: build ## — fail when the entry or a route's chunks outgrow their gzip kB in budget.json
	pnpm -s budget

test-browser: build ## — the browser specs against the build; PLAYWRIGHT_ARGS go to playwright test
	pnpm -s test:browser $(PLAYWRIGHT_ARGS)

test-image: ## — run the image SERVICE_IMAGE and probe what it serves
	scripts/test-image.sh $(SERVICE_IMAGE)

e2e: ## — Chromium against the standard API and Postgres (requires Docker)
	pnpm e2e

check: typecheck lint knip test budget test-browser ## — the required Node checks
