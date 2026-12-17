# Override when 8000 is taken: `make dev BACKEND_PORT=8010`
BACKEND_PORT ?= 8000
export BACKEND_PORT

.PHONY: dev test lint install image

install: frontend/node_modules
	uv sync

frontend/node_modules: frontend/package.json
	npm --prefix frontend install
	@touch frontend/node_modules

# Backend on 127.0.0.1:$(BACKEND_PORT), Vite on 127.0.0.1:5173 with /api proxied. Ctrl-C stops both.
dev: install
	@trap 'kill 0' INT TERM EXIT; \
	uv run uvicorn backend.main:app --host 127.0.0.1 --port $(BACKEND_PORT) --reload --reload-dir backend & \
	npm --prefix frontend run dev & \
	wait

test: install
	uv run pytest -q
	npm --prefix frontend test

lint: install
	uv run ruff check backend
	uv run ruff format --check backend
	npm --prefix frontend run typecheck

# The Docker image built from this code, under the published image's name, so that
# `docker compose up -d` runs it. `docker compose pull` goes back to the published one.
image:
	docker build -t ghcr.io/afirooz/monkcharts .
