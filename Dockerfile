# The whole app in one small image: the built frontend, served by the backend. Published
# as ghcr.io/afirooz/monkcharts for each version tag (.github/workflows/publish.yml);
# compose.yaml runs it and keeps the port on this machine only.

# The page is the same files on every processor, so it is built once, on the builder's own.
FROM --platform=$BUILDPLATFORM node:26-alpine AS frontend
WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# The Python packages, installed by uv. Only the folder they land in goes on.
FROM python:3.14-alpine AS packages
COPY --from=ghcr.io/astral-sh/uv:0.13.0 /uv /usr/local/bin/uv
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --locked --no-dev --no-cache

FROM python:3.14-alpine
WORKDIR /app
COPY --from=packages /app/.venv .venv
COPY LICENSE NOTICE config.toml ./
COPY backend/ backend/
COPY --from=frontend /frontend/dist frontend/dist
# For the keys volume (compose.yaml), which starts as a copy of this folder: the app's
# user owns it, and no other user gets in.
RUN mkdir -m 700 keys && chown 1000:1000 keys
ENV PATH="/app/.venv/bin:$PATH" MONKCHARTS_FRONTEND=frontend/dist
USER 1000:1000
# 0.0.0.0 is the container's own network; compose.yaml decides who can reach it. No access
# log: an open page asks for prices every few seconds, day and night.
CMD ["uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log", "--timeout-graceful-shutdown", "3"]
