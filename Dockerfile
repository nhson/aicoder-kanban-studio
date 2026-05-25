# Stage 1: Build frontend
FROM node:22-slim AS frontend-builder

WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm test
RUN npm run build

# Stage 2: Backend
FROM ghcr.io/astral-sh/uv:python3.12-bookworm-slim

WORKDIR /app

COPY backend/pyproject.toml ./
RUN uv sync --no-dev

COPY backend/ ./
COPY --from=frontend-builder /frontend/out ./static

RUN mkdir -p /data

EXPOSE 8000
CMD ["uv", "run", "--no-dev", "uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
