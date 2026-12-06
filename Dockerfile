FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    BIND=0.0.0.0 \
    PORT=10000 \
    VSK_DB=/data/vsk_play.db

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt \
    && useradd --create-home --shell /bin/bash appuser \
    && mkdir -p /data \
    && chown -R appuser:appuser /data /app

COPY --chown=appuser:appuser requirements.txt server.py schema.sql ./
COPY --chown=appuser:appuser data ./data
COPY --chown=appuser:appuser public ./public

USER appuser
EXPOSE 10000

CMD ["python", "server.py"]
