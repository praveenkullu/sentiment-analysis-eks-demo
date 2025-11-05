# Inference Service

Sentiment analysis inference service using DistilBERT model.

## Features

- gRPC service for high-performance inference
- Prometheus metrics endpoint
- Health check support
- FP16/BFloat16 optimization for faster inference
- Graceful shutdown handling

## Setup

### Download Model

Before building the Docker image, download the model:

```bash
pip install transformers torch
python download_model.py
```

### Environment Variables

- `SERVICE_PORT`: gRPC service port (default: 50051)
- `METRICS_PORT`: Prometheus metrics port (default: 8000)
- `MODEL_PATH`: Path to model files (default: ./distilbert-base-uncased-finetuned-sst-2-english/)
- `USE_FP16`: Enable FP16 optimization (default: true)
- `MAX_WORKERS`: Max concurrent workers (default: 10)

## Metrics

Available at `http://localhost:8000/metrics`:

- `inference_requests_total`: Total inference requests
- `inference_duration_seconds`: Inference latency histogram
- `active_predictions`: Current active predictions
- `model_load_time_seconds`: Model initialization time
- `model_info`: Model metadata

## API

### Predict

Request: `PredictRequest { text: string }`
Response: `PredictResponse { score: float, label: string, model: string, timestamp: int64 }`

### HealthCheck

Request: `HealthCheckRequest {}`
Response: `HealthCheckResponse { status: string, model_loaded: string }`
