# The whole app in one image: the built frontend, served by the backend. Run it with
# `docker compose up -d` (compose.yaml), which keeps the port on this machine only.

FROM node:26-slim AS frontend
WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.14-slim
COPY --from=ghcr.io/astral-sh/uv:0.13.0 /uv /usr/local/bin/uv
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --locked --no-dev --no-cache
COPY LICENSE NOTICE ./
COPY backend/ backend/
COPY --from=frontend /frontend/dist frontend/dist
ENV PATH="/app/.venv/bin:$PATH" MONKCHARTS_FRONTEND=frontend/dist
USER 1000:1000
# 0.0.0.0 is the container's own network; compose.yaml decides who can reach it. No access
# log: an open page asks for prices every few seconds, day and night.
CMD ["uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log", "--timeout-graceful-shutdown", "3"]
