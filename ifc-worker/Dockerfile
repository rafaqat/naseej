FROM python:3.12-slim

COPY --from=ghcr.io/astral-sh/uv:0.13.0 /uv /usr/local/bin/uv

ARG STANDARDS_BUILDS_COMMIT=afb4ed40e086a702f907ac03b96d9f0c8f9d548c

ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    PYTHONUNBUFFERED=1 \
    PATH="/app/.venv/bin:$PATH" \
    NASEEJ_REFERENCE_DIR=/app/reference-data \
    FASTEMBED_CACHE_PATH=/app/models \
    HF_HUB_DISABLE_TELEMETRY=1

WORKDIR /app

COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project

ADD https://raw.githubusercontent.com/buildingSMART/Standards-builds/${STANDARDS_BUILDS_COMMIT}/IFC/RELEASE/IFC4_3/HTML/IFC4X3_ADD2.exp /app/reference-data/cache/IFC4X3_ADD2.exp

COPY app ./app
RUN python -c "from app.embed import embed_texts; assert len(embed_texts(['warm up'])[0]) == 384" \
    && chmod -R a+rX /app/models /app/reference-data

COPY testdata ./testdata
COPY reference ./reference

RUN useradd --system --uid 10001 --no-create-home worker
USER worker
ENV HF_HUB_OFFLINE=1

EXPOSE 8001
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8001"]
