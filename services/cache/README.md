# Cache Service (Redis)

Redis cache for sentiment analysis results.

## Features

- LRU eviction policy for automatic cache management
- 256MB memory limit (configurable)
- Optimized for cache-only workload (no persistence)
- Health check support

## Configuration

Edit `redis.conf` to customize:

- `maxmemory`: Maximum memory usage (default: 256mb)
- `maxmemory-policy`: Eviction policy (default: allkeys-lru)
- `requirepass`: Set password for production use

## Cache Strategy

**Key Format**: `sentiment:sha256(text)`

**Value Format**:
```json
{
  "score": 0.95,
  "label": "POSITIVE",
  "model": "distilbert-sst2",
  "timestamp": 1234567890
}
```

**TTL**: 3600 seconds (1 hour, configurable in API Gateway)

## Performance

- Average latency: <1ms
- Throughput: 100k+ ops/sec
- Memory efficient with LRU eviction

## Monitoring

Use Redis CLI to monitor:

```bash
# Connect to Redis
redis-cli

# Get stats
INFO stats

# Check memory usage
INFO memory

# Monitor commands in real-time
MONITOR

# Get cache hit ratio
INFO stats | grep keyspace
```

## Production Considerations

1. Enable password authentication
2. Use Redis Sentinel or Redis Cluster for high availability
3. Adjust maxmemory based on traffic patterns
4. Monitor eviction events
5. Consider Redis persistence if cache warming is needed
