# Custom Redis image with configuration
FROM redis:7-alpine

# Copy custom configuration
COPY services/cache/redis.conf /usr/local/etc/redis/redis.conf

# Create data directory
RUN mkdir -p /data && chown redis:redis /data

# Expose port
EXPOSE 6379

# Health check
HEALTHCHECK --interval=5s --timeout=3s --start-period=5s --retries=3 \
  CMD redis-cli ping || exit 1

# Run Redis with custom config
CMD ["redis-server", "/usr/local/etc/redis/redis.conf"]
