"""
Inference Service - Sentiment Analysis
Optimized with metrics, health checks, and FP16 support
"""

from concurrent import futures
import grpc
import time
import os
import logging
import torch
from transformers import AutoTokenizer, AutoModelForSequenceClassification
import inference_pb2
import inference_pb2_grpc
from prometheus_client import start_http_server, Counter, Histogram, Gauge, Info
import signal
import sys

# ========== Logging Setup ==========
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

# ========== Prometheus Metrics ==========
inference_requests_total = Counter(
    'inference_requests_total',
    'Total number of inference requests',
    ['status']
)

inference_duration_seconds = Histogram(
    'inference_duration_seconds',
    'Duration of inference requests in seconds',
    buckets=[0.01, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0]
)

model_load_time_seconds = Gauge(
    'model_load_time_seconds',
    'Time taken to load the model'
)

model_info = Info(
    'model',
    'Model information'
)

active_predictions = Gauge(
    'active_predictions',
    'Number of predictions currently being processed'
)

# ========== Configuration ==========
LOCAL_MODEL_PATH = os.environ.get(
    'MODEL_PATH',
    './distilbert-base-uncased-finetuned-sst-2-english/'
)
SERVICE_PORT = int(os.environ.get('SERVICE_PORT', 50051))
METRICS_PORT = int(os.environ.get('METRICS_PORT', 8000))
USE_FP16 = os.environ.get('USE_FP16', 'true').lower() == 'true'

# Label mapping for SST-2
LABEL_MAP = {0: "NEGATIVE", 1: "POSITIVE"}

# Global variables
tokenizer = None
model = None
model_loaded = False

# ========== Model Initialization ==========
def load_model():
    """Load the sentiment analysis model"""
    global tokenizer, model, model_loaded

    logger.info(f"Loading DistilBERT model from {LOCAL_MODEL_PATH}...")
    start_time = time.time()

    try:
        # Load tokenizer
        tokenizer = AutoTokenizer.from_pretrained(LOCAL_MODEL_PATH)

        # Load model
        model = AutoModelForSequenceClassification.from_pretrained(
            LOCAL_MODEL_PATH,
            local_files_only=True
        )

        # Model optimization
        model.eval()

        # Enable FP16 if available and configured
        if USE_FP16 and torch.cuda.is_available():
            model = model.half()
            logger.info("FP16 mode enabled (CUDA)")
        elif USE_FP16:
            # Use bfloat16 for CPU if available
            try:
                model = model.to(torch.bfloat16)
                logger.info("BFloat16 mode enabled (CPU)")
            except Exception as e:
                logger.warning(f"Could not enable BFloat16: {e}")

        # Move to GPU if available
        device = 'cuda' if torch.cuda.is_available() else 'cpu'
        model = model.to(device)

        load_time = time.time() - start_time
        model_load_time_seconds.set(load_time)

        # Set model info
        model_info.info({
            'name': 'distilbert-sst2',
            'path': LOCAL_MODEL_PATH,
            'device': device,
            'fp16': str(USE_FP16 and (torch.cuda.is_available() or hasattr(torch, 'bfloat16'))),
            'load_time': f'{load_time:.2f}s'
        })

        model_loaded = True
        logger.info(f"Model loaded successfully in {load_time:.2f}s on {device}")

    except Exception as e:
        logger.error(f"Failed to load model: {e}")
        model_loaded = False
        raise


# ========== gRPC Servicer ==========
class InferenceServicer(inference_pb2_grpc.InferenceServicer):
    """gRPC service implementation"""

    def Predict(self, request, context):
        """Process sentiment prediction request"""
        if not model_loaded:
            context.set_code(grpc.StatusCode.UNAVAILABLE)
            context.set_details('Model not loaded')
            return inference_pb2.PredictResponse()

        text = request.text.strip()

        # Handle empty text
        if not text:
            return inference_pb2.PredictResponse(
                score=0.5,
                label="NEUTRAL",
                model="distilbert-sst2",
                timestamp=int(time.time())
            )

        # Track metrics
        start_time = time.time()
        active_predictions.inc()

        try:
            # Tokenize input
            device = 'cuda' if torch.cuda.is_available() else 'cpu'
            inputs = tokenizer(
                text,
                return_tensors="pt",
                padding=True,
                truncation=True,
                max_length=512
            ).to(device)

            # Run inference
            with torch.no_grad():
                outputs = model(**inputs)
                probs = torch.nn.functional.softmax(outputs.logits, dim=-1)
                pred_idx = torch.argmax(probs).item()
                confidence = probs[0, pred_idx].item()

            label = LABEL_MAP.get(pred_idx, "UNKNOWN")

            # Record metrics
            duration = time.time() - start_time
            inference_duration_seconds.observe(duration)
            inference_requests_total.labels(status='success').inc()

            logger.info(
                f"Prediction: '{text[:50]}...' => {label} "
                f"({confidence:.4f}) in {duration:.3f}s"
            )

            return inference_pb2.PredictResponse(
                score=confidence,
                label=label,
                model="distilbert-sst2",
                timestamp=int(time.time())
            )

        except Exception as e:
            inference_requests_total.labels(status='error').inc()
            logger.error(f"Prediction error: {e}")

            context.set_code(grpc.StatusCode.INTERNAL)
            context.set_details(str(e))
            return inference_pb2.PredictResponse()

        finally:
            active_predictions.dec()

    def HealthCheck(self, request, context):
        """Health check endpoint"""
        status = "SERVING" if model_loaded else "NOT_SERVING"
        model_status = "loaded" if model_loaded else "not_loaded"

        return inference_pb2.HealthCheckResponse(
            status=status,
            model_loaded=model_status
        )


# ========== gRPC Server ==========
def serve():
    """Start the gRPC server"""
    # Start Prometheus metrics server
    try:
        start_http_server(METRICS_PORT)
        logger.info(f"Metrics server started on port {METRICS_PORT}")
    except Exception as e:
        logger.error(f"Failed to start metrics server: {e}")

    # Load model
    load_model()

    # Create gRPC server
    max_workers = int(os.environ.get('MAX_WORKERS', 10))
    server = grpc.server(
        futures.ThreadPoolExecutor(max_workers=max_workers),
        options=[
            ('grpc.max_receive_message_length', 10 * 1024 * 1024),  # 10MB
            ('grpc.max_send_message_length', 10 * 1024 * 1024),     # 10MB
        ]
    )

    inference_pb2_grpc.add_InferenceServicer_to_server(
        InferenceServicer(),
        server
    )

    server.add_insecure_port(f'[::]:{SERVICE_PORT}')
    server.start()

    logger.info(f"gRPC server started on port {SERVICE_PORT}")
    logger.info(f"Max workers: {max_workers}")

    # Graceful shutdown handler
    def shutdown_handler(signum, frame):
        logger.info("Shutdown signal received, stopping server...")
        server.stop(grace=10)
        logger.info("Server stopped")
        sys.exit(0)

    signal.signal(signal.SIGTERM, shutdown_handler)
    signal.signal(signal.SIGINT, shutdown_handler)

    # Keep server running
    try:
        server.wait_for_termination()
    except KeyboardInterrupt:
        logger.info("Keyboard interrupt, shutting down...")
        server.stop(0)


if __name__ == "__main__":
    serve()
