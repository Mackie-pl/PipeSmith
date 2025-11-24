FROM python:3.13-slim

WORKDIR /python-services

RUN apt-get update && \
    apt-get install -y --no-install-recommends \
    build-essential \
    g++ \
    python3-dev \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .

RUN pip install --no-cache-dir -r requirements.txt

COPY . .

CMD ["uvicorn", "ner-services/spacy_service:app", "--reload", "--host", "0.0.0.0", "--port", "8000"]
