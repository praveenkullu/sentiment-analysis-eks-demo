FROM python:3.11-slim

WORKDIR /app

# Install system dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    && rm -rf /var/lib/apt/lists/*

# Copy requirements
COPY services/inference/requirements.txt .

# Install Python dependencies
RUN pip install --no-cache-dir -r requirements.txt

# Copy proto files and generate Python code
COPY proto /app/proto
RUN python -m grpc_tools.protoc \
    -I/app/proto \
    --python_out=/app \
    --grpc_python_out=/app \
    /app/proto/inference.proto

# Copy model (if available locally, otherwise download at runtime)
# Note: In production, mount this as a volume or download from S3/HuggingFace
COPY services/inference/distilbert-base-uncased-finetuned-sst-2-english* ./distilbert-base-uncased-finetuned-sst-2-english/ 2>/dev/null || true

# Copy application code
COPY services/inference/*.py ./

# Create non-root user
RUN useradd -m -u 1000 inference && \
    chown -R inference:inference /app

USER inference

# Expose gRPC and metrics ports
EXPOSE 50051 8000

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3 \
  CMD python -c "import grpc; import inference_pb2_grpc as pb2_grpc; import inference_pb2 as pb2; channel = grpc.insecure_channel('localhost:50051'); stub = pb2_grpc.InferenceStub(channel); response = stub.HealthCheck(pb2.HealthCheckRequest()); exit(0 if response.status == 'SERVING' else 1)"

# Environment variables
ENV SERVICE_PORT=50051 \
    METRICS_PORT=8000 \
    USE_FP16=true \
    MAX_WORKERS=10 \
    MODEL_PATH=./distilbert-base-uncased-finetuned-sst-2-english/

CMD ["python", "server.py"]
