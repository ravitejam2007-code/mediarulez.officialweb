FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    TEMP_ROOT_DIR=/tmp/mediarulez-api-jobs

# Install system FFmpeg + TLS certs cleanly for yt-dlp / audio transcoding
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt /app/apps/api/requirements.txt
RUN pip install --no-cache-dir -r /app/apps/api/requirements.txt

COPY . /app/apps/api/

RUN addgroup --system mediarulez \
    && adduser --system --ingroup mediarulez mediarulez \
    && mkdir -p /tmp/mediarulez-api-jobs \
    && chown -R mediarulez:mediarulez /app /tmp/mediarulez-api-jobs

USER mediarulez

EXPOSE 8000

CMD ["uvicorn", "apps.api.main:app", "--host", "0.0.0.0", "--port", "8000"]
