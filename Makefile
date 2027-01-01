.PHONY: help deps browsers typecheck lint knip token-lint test build budget test-browser measure-browser test-image e2e check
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

# The block below is library-ui's token-lint, copied from its Makefile.
# --- token-lint: the canonical colour-and-pixel literal gate. Consumers copy this block verbatim and change only TOKEN_LINT_TOKEN_FILES and TOKEN_LINT_DEMO_FILES. ---
# A colour or pixel literal lives in a token file; everything else names a token.
# The patterns are POSIX ERE matched with `-i`, so they run the same under macOS and GNU git: `\b` is not portable, and a boundary class stands for it.
# TOKEN_LINT_PATTERN: 6/8-digit hex (not after a word character or `&`, so a URL fragment, an issue reference or an HTML entity passes; not before `-`), colour functions (not method calls such as `tip.lab(`), and a Tailwind utility's arbitrary value: `-[#…]`, `-[rgb(…`, `-[hsl(…`, `-[Npx]`.
# TOKEN_LINT_PATTERN_CSS: 3/4-digit hex, in CSS only (elsewhere `#abc` is an anchor or an id).
TOKEN_LINT_FILES = '*.css' '*.ts' '*.tsx' '*.astro' '*.mdx' '*.html'
TOKEN_LINT_PATTERN = (^|[^&0-9A-Za-z_])\#[0-9a-f]{6}([0-9a-f]{2})?([^0-9A-Za-z_-]|$$)|(^|[^.0-9A-Za-z_])(rgba?|hsla?|oklch|oklab|lab|lch)\(|-\[(\#[0-9a-f]|(rgb|hsl)a?\(|-?[0-9.]+px\])
TOKEN_LINT_PATTERN_CSS = (^|[^&0-9A-Za-z_])\#[0-9a-f]{3,4}([^0-9A-Za-z_-]|$$)
TOKEN_LINT_TOKEN_FILES = src/app/globals.css
TOKEN_LINT_DEMO_FILES =
# Exempt in every repository, at any depth: test and browser directories, `*.test.*`, `*.spec.*`, `*.pw.*`, `public/`, golden files, generated files; and, per repository, the named demonstration files above, which show a colour as their subject or carry an inline sample image.
TOKEN_LINT_EXEMPT_SHARED = '**/test/**' '**/browser/**' '**/*.test.*' '**/*.spec.*' '**/*.pw.*' '**/public/**' '**/*.golden.json' '**/*.gen.*' '**/generated/**'
TOKEN_LINT_EXCLUDE = $(foreach f,$(TOKEN_LINT_TOKEN_FILES) $(TOKEN_LINT_DEMO_FILES) $(TOKEN_LINT_EXEMPT_SHARED),':(exclude,glob)$(patsubst '%',%,$(f))')

token-lint: ## — refuse a colour or pixel literal outside the token files
	@found=0; \
	scan() { eval "git grep -n -i -E \"\$$1\" -- $$2 $(TOKEN_LINT_EXCLUDE)"; rc=$$?; \
	  if [ $$rc -gt 1 ]; then echo 'token-lint: git grep failed' >&2; exit 2; fi; if [ $$rc = 0 ]; then found=1; fi; }; \
	scan '$(TOKEN_LINT_PATTERN)' "$(TOKEN_LINT_FILES)"; \
	scan '$(TOKEN_LINT_PATTERN_CSS)' "'*.css'"; \
	if [ $$found = 1 ]; then echo 'token-lint: colour or pixel literals above belong in a token file ($(TOKEN_LINT_TOKEN_FILES))' >&2; exit 1; fi
# --- end token-lint ---

test: ## — the Vitest tests
	pnpm test

build: ## — compile to dist
	pnpm -s build

budget: build ## — fail when the entry or a route's chunks outgrow their gzip kB in budget.json
	pnpm -s budget

test-browser: build ## — the browser specs against the build; PLAYWRIGHT_ARGS go to playwright test
	pnpm -s test:browser $(PLAYWRIGHT_ARGS)

measure-browser: ## — the chromium specs' durations and covered source lines against the baseline, in test-results/browser-measure.json
	node scripts/browser-measure.mjs

test-image: ## — run the image SERVICE_IMAGE and probe what it serves
	scripts/test-image.sh $(SERVICE_IMAGE)

e2e: ## — Chromium against the standard API and Postgres (requires Docker)
	pnpm e2e

check: typecheck lint knip token-lint test budget test-browser ## — the required Node checks
