# Sentiment Analysis Application - Full Stack

A production-ready, scalable sentiment analysis application with caching, monitoring, and CI/CD pipelines designed for deployment on AWS EKS.

## Architecture Overview

This monorepo contains 5 microservices:

```
┌─────────────┐
│  Frontend   │ (React + Vite + Tailwind)
│  :8080      │ - Input validation
└──────┬──────┘ - Loading states
       │        - Error handling
       ▼
┌──────────────────┐
│  API Gateway     │ (Node.js + Express)
│  :3001           │ - Rate limiting
└─┬────────────┬───┘ - Request validation
  │            │     - Prometheus metrics
  │            ▼
  │       ┌────────┐
  │       │ Redis  │ Cache Service
  │       │ :6379  │ - LRU eviction
  │       └────────┘ - 256MB limit
  │
  ▼ (gRPC)
┌────────────────┐
│ Inference      │ (Python + gRPC)
│ :50051, :8000  │ - DistilBERT model
└────────────────┘ - FP16 optimization
                   - Prometheus metrics

┌─────────────────────────────┐
│ Monitoring Stack            │
│ - Prometheus :9090          │
│ - Grafana :3000             │
└─────────────────────────────┘
```

## Features

### Frontend
- ✅ Modern React UI with Tailwind CSS
- ✅ Client-side validation (5-1000 characters)
- ✅ Loading spinner during processing
- ✅ Error handling with toast notifications
- ✅ Real-time character counter
- ✅ Cache hit indication

### API Gateway
- ✅ Rate limiting (100 req/15min per IP)
- ✅ Redis caching with SHA256 key hashing
- ✅ gRPC client for inference service
- ✅ Prometheus metrics export
- ✅ Structured logging (Winston)
- ✅ Health check endpoint
- ✅ CORS and security headers (Helmet)

### Inference Service
- ✅ DistilBERT sentiment analysis model
- ✅ FP16/BFloat16 optimization
- ✅ gRPC server for high performance
- ✅ Prometheus metrics
- ✅ Health check support
- ✅ Graceful shutdown

### Cache Service
- ✅ Redis 7 with optimized config
- ✅ LRU eviction policy
- ✅ 1-hour TTL per entry
- ✅ Memory limit: 256MB

### Monitoring
- ✅ Prometheus for metrics collection
- ✅ Grafana for visualization
- ✅ Pre-configured dashboards
- ✅ Alerting rules
- ✅ Service discovery

## Quick Start

### Prerequisites
- Docker & Docker Compose
- Node.js 20+ (for local development)
- Python 3.11+ (for local development)
- AWS CLI (for EKS deployment)
- kubectl (for K8s deployment)

### Local Development

1. **Clone the repository**
```bash
git clone https://github.com/praveenkullu/app-sentiment-analysis-full.git
cd app-sentiment-analysis-full
```

2. **Download the ML model**
```bash
cd services/inference
python download_model.py
cd ../..
```

3. **Start all services**
```bash
make up
# OR
docker-compose up -d
```

4. **Access the application**
- Frontend: http://localhost:8080
- API Gateway: http://localhost:3001
- Prometheus: http://localhost:9090
- Grafana: http://localhost:3000 (admin/admin123)

5. **View logs**
```bash
make logs
# OR
docker-compose logs -f
```

6. **Stop services**
```bash
make down
# OR
docker-compose down
```

## Deployment to AWS EKS

### Prerequisites
1. AWS account with EKS cluster created
2. ECR repositories created for each service:
   - sentiment-frontend
   - sentiment-api-gateway
   - sentiment-inference
   - sentiment-cache

3. GitHub Secrets configured:
   - `AWS_ACCESS_KEY_ID`
   - `AWS_SECRET_ACCESS_KEY`

### Manual Deployment

1. **Build and push images to ECR**
```bash
# Login to ECR
aws ecr get-login-password --region us-east-2 | docker login --username AWS --password-stdin <ECR_REGISTRY>

# Build and push each service
docker build -f services/frontend/Dockerfile -t <ECR_REGISTRY>/sentiment-frontend:latest .
docker push <ECR_REGISTRY>/sentiment-frontend:latest

# Repeat for other services...
```

2. **Configure kubectl**
```bash
aws eks update-kubeconfig --region us-east-2 --name sentiment-analysis-cluster
```

3. **Deploy to K8s**
```bash
make deploy-k8s
# OR
kubectl apply -f k8s/
```

4. **Check deployment status**
```bash
make k8s-status
# OR
kubectl get all
```

### CI/CD Deployment

The repository includes GitHub Actions workflows with path-based triggers:

- **services/frontend/** → triggers frontend.yml
- **services/api-gateway/** or **proto/** → triggers api-gateway.yml
- **services/inference/** or **proto/** → triggers inference.yml
- **services/cache/** → triggers cache.yml
- **services/monitoring/** or **k8s/monitoring/** → triggers monitoring.yml

Push changes to trigger automatic deployment:

```bash
# Make changes to a service
vim services/api-gateway/server.js

# Commit and push
git add services/api-gateway/
git commit -m "feat: add new endpoint"
git push origin main

# GitHub Actions will automatically:
# 1. Run tests
# 2. Build Docker image
# 3. Push to ECR
# 4. Deploy to EKS
# 5. Run smoke tests
```

## Configuration

### Environment Variables

#### API Gateway
- `PORT`: HTTP port (default: 3001)
- `NODE_ENV`: Environment (development/production)
- `INFERENCE_ADDR`: Inference service gRPC address
- `REDIS_URL`: Redis connection string
- `CACHE_TTL`: Cache TTL in seconds (default: 3600)
- `RATE_LIMIT`: Max requests per 15 minutes (default: 100)
- `CORS_ORIGIN`: CORS allowed origins

#### Inference Service
- `SERVICE_PORT`: gRPC port (default: 50051)
- `METRICS_PORT`: Prometheus metrics port (default: 8000)
- `USE_FP16`: Enable FP16 optimization (default: true)
- `MAX_WORKERS`: Max concurrent workers (default: 10)
- `MODEL_PATH`: Path to model files

#### Cache (Redis)
- Configured via `services/cache/redis.conf`
- `maxmemory`: 256mb
- `maxmemory-policy`: allkeys-lru

## Monitoring & Metrics

### API Gateway Metrics
- `http_requests_total`: Total HTTP requests
- `http_request_duration_seconds`: Request latency
- `cache_hits_total`: Cache hits
- `cache_misses_total`: Cache misses
- `inference_requests_total`: Inference calls

### Inference Service Metrics
- `inference_requests_total`: Total predictions
- `inference_duration_seconds`: Inference time
- `model_load_time_seconds`: Model initialization time
- `active_predictions`: Concurrent predictions
- `model_info`: Model metadata

### Accessing Metrics

**Prometheus**
- URL: http://localhost:9090
- Query examples:
```promql
# Request rate
rate(http_requests_total[5m])

# Cache hit ratio
rate(cache_hits_total[5m]) / (rate(cache_hits_total[5m]) + rate(cache_misses_total[5m]))

# P95 inference latency
histogram_quantile(0.95, rate(inference_duration_seconds_bucket[5m]))
```

**Grafana**
- URL: http://localhost:3000
- Default credentials: admin/admin123
- Pre-configured dashboard: "Sentiment Analysis - Overview"

## Testing

### Run Tests
```bash
make test
```

### API Testing
```bash
# Test prediction endpoint
curl -X POST http://localhost:3001/api/predict \
  -H "Content-Type: application/json" \
  -d '{"text": "This product is amazing!"}'

# Expected response:
{
  "score": 0.9998,
  "label": "POSITIVE",
  "model": "distilbert-sst2",
  "timestamp": 1234567890,
  "cached": false
}

# Test health endpoint
curl http://localhost:3001/health
```

## Performance

### Expected Metrics
- **Cache Hit Ratio**: 60-80% (depends on traffic patterns)
- **Response Time**:
  - Cache hit: ~20ms
  - Cache miss: ~500-1000ms (first inference)
  - P95 latency: <100ms with cache
- **Throughput**: 5-10x improvement with caching
- **Cost Reduction**: 60-80% fewer inference calls

### Scaling Configuration

**API Gateway HPA**
- Min replicas: 3
- Max replicas: 20
- Target CPU: 70%

**Inference Service HPA**
- Min replicas: 2
- Max replicas: 10
- Target CPU: 70%

**Frontend HPA**
- Min replicas: 2
- Max replicas: 10
- Target CPU: 70%

## Troubleshooting

### Service won't start
```bash
# Check logs
docker-compose logs <service-name>

# Restart specific service
docker-compose restart <service-name>
```

### Cache not working
```bash
# Check Redis connection
docker-compose exec cache redis-cli ping

# Check cache stats
docker-compose exec cache redis-cli INFO stats
```

### High latency
```bash
# Check Prometheus metrics
open http://localhost:9090

# Check if inference service is overloaded
kubectl top pods -l app=inference
```

### Model not loading
```bash
# Download model manually
cd services/inference
python download_model.py

# Check model files
ls -la distilbert-base-uncased-finetuned-sst-2-english/
```

## Project Structure

```
.
├── .github/
│   └── workflows/          # CI/CD pipelines
│       ├── frontend.yml
│       ├── api-gateway.yml
│       ├── inference.yml
│       ├── cache.yml
│       ├── monitoring.yml
│       └── deploy-all.yml
├── k8s/                    # Kubernetes manifests
│   ├── frontend/
│   ├── api-gateway/
│   ├── inference/
│   ├── cache/
│   ├── monitoring/
│   └── shared/
├── proto/                  # gRPC protocol definitions
│   └── inference.proto
├── services/
│   ├── frontend/          # React + Vite
│   ├── api-gateway/       # Node.js + Express
│   ├── inference/         # Python + gRPC
│   ├── cache/             # Redis
│   └── monitoring/        # Prometheus + Grafana
├── docker-compose.yml     # Local development
├── Makefile              # Build & deploy commands
└── README.md             # This file
```

## Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## License

MIT License - see LICENSE file for details

## Support

For issues and questions:
- GitHub Issues: https://github.com/praveenkullu/app-sentiment-analysis-full/issues
- Original Project: https://github.com/praveenkullu/app-sentiment-analysis

## Credits

- ML Model: DistilBERT from HuggingFace
- Architecture inspired by modern microservices patterns
- Built for AWS EKS deployment
