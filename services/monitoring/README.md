# Monitoring Service

Prometheus and Grafana stack for monitoring the sentiment analysis application.

## Components

### Prometheus
- Metrics collection and storage
- Alert evaluation
- Service discovery
- Port: 9090

### Grafana
- Metrics visualization
- Dashboard management
- Alerting (optional)
- Port: 3000

## Metrics Collected

### API Gateway (`/metrics` on port 3001)
- `http_requests_total`: Total HTTP requests
- `http_request_duration_seconds`: Request latency
- `cache_hits_total`: Cache hits
- `cache_misses_total`: Cache misses
- `inference_requests_total`: Inference service calls
- `inference_request_duration_seconds`: Inference service latency

### Inference Service (`/metrics` on port 8000)
- `inference_requests_total`: Total inference requests
- `inference_duration_seconds`: Inference processing time
- `model_load_time_seconds`: Model initialization time
- `active_predictions`: Concurrent predictions
- `model_info`: Model metadata

## Dashboards

### Overview Dashboard
- Request rate and error rate
- Cache hit ratio
- Inference latency percentiles (P50, P95, P99)
- Service health status

## Alerts

Configured alerts (see `prometheus-rules.yml`):

1. **HighErrorRate**: Error rate > 5% for 5 minutes
2. **HighInferenceLatency**: P95 latency > 2s for 5 minutes
3. **LowCacheHitRatio**: Cache hit ratio < 30% for 10 minutes
4. **ServiceDown**: Service unavailable for 2 minutes
5. **HighMemoryUsage**: Memory usage > 85% for 5 minutes

## Access

### Prometheus
- URL: http://localhost:9090 (local) or http://prometheus:9090 (internal)
- No authentication by default (add auth in production)

### Grafana
- URL: http://localhost:3000 (local)
- Default credentials: admin/admin (change on first login)

## Setup

### Local Development (Docker Compose)
```bash
docker-compose up -d prometheus grafana
```

### Kubernetes
```bash
kubectl apply -f k8s/monitoring/
```

## Querying Metrics

### PromQL Examples

```promql
# Request rate per second
rate(http_requests_total[5m])

# Error percentage
rate(http_requests_total{status=~"5.."}[5m]) / rate(http_requests_total[5m]) * 100

# Cache hit ratio
rate(cache_hits_total[5m]) / (rate(cache_hits_total[5m]) + rate(cache_misses_total[5m]))

# P95 inference latency
histogram_quantile(0.95, rate(inference_duration_seconds_bucket[5m]))

# Active predictions
sum(active_predictions)
```

## Production Considerations

1. **Storage**: Configure persistent volumes for Prometheus data
2. **Retention**: Set appropriate retention period (default 15 days)
3. **High Availability**: Deploy Prometheus in HA mode or use Thanos
4. **Alerting**: Configure Alertmanager for notifications
5. **Security**: Enable authentication and TLS
6. **Resource Limits**: Set CPU and memory limits
7. **Backup**: Regularly backup Grafana dashboards and Prometheus data
