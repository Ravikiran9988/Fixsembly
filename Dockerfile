# Multi-stage Dockerfile for the Fixsembly FastAPI backend.
FROM python:3.12-slim AS builder

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    curl \
    git \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir --prefix=/install -r requirements.txt

# Runtime API image. This is not the separate uploaded-code Pytest sandbox.
FROM python:3.12-slim AS runner

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    git \
    curl \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --system --gid 10001 fixsembly \
    && useradd --system --uid 10001 --gid fixsembly --create-home --shell /usr/sbin/nologin fixsembly \
    && mkdir -p /app/workspaces \
    && chown -R fixsembly:fixsembly /app

COPY --from=builder --chown=fixsembly:fixsembly /install /usr/local
COPY --chown=fixsembly:fixsembly . /app

ENV PYTHONUNBUFFERED=1 \
    HOME=/home/fixsembly

USER 10001:10001

EXPOSE 8000

CMD ["uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8000"]
