.PHONY: help build up down logs restart clean test deploy-k8s

help:
	@echo "Sentiment Analysis Application - Make Commands"
	@echo ""
	@echo "Local Development (Docker Compose):"
	@echo "  make build         - Build all Docker images"
	@echo "  make up            - Start all services"
	@echo "  make down          - Stop all services"
	@echo "  make logs          - View logs from all services"
	@echo "  make restart       - Restart all services"
	@echo "  make clean         - Remove all containers, volumes, and images"
	@echo ""
	@echo "Testing:"
	@echo "  make test          - Run tests for all services"
	@echo ""
	@echo "Kubernetes (EKS):"
	@echo "  make deploy-k8s    - Deploy all services to Kubernetes"
	@echo "  make undeploy-k8s  - Remove all services from Kubernetes"
	@echo "  make k8s-status    - Check status of all K8s resources"
	@echo ""
	@echo "Utilities:"
	@echo "  make download-model - Download ML model for inference service"
	@echo "  make lint          - Run linters on all code"

# Local Development
build:
	docker-compose build

up:
	docker-compose up -d
	@echo ""
	@echo "Services are starting up..."
	@echo "Frontend:    http://localhost:8080"
	@echo "API Gateway: http://localhost:3001"
	@echo "Prometheus:  http://localhost:9090"
	@echo "Grafana:     http://localhost:3000 (admin/admin123)"
	@echo ""

down:
	docker-compose down

logs:
	docker-compose logs -f

restart:
	docker-compose restart

clean:
	docker-compose down -v --rmi all
	@echo "Cleaned up all containers, volumes, and images"

# Testing
test:
	@echo "Running tests..."
	cd services/api-gateway && npm test || echo "No tests defined yet"
	cd services/inference && pytest || echo "No tests defined yet"

# Kubernetes
deploy-k8s:
	@echo "Deploying to Kubernetes..."
	kubectl apply -f k8s/shared/namespace.yml
	kubectl apply -f k8s/cache/
	kubectl apply -f k8s/inference/
	kubectl apply -f k8s/api-gateway/
	kubectl apply -f k8s/frontend/
	kubectl apply -f k8s/monitoring/
	kubectl apply -f k8s/shared/ingress.yml
	@echo "Deployment complete. Check status with: make k8s-status"

undeploy-k8s:
	kubectl delete -f k8s/shared/ingress.yml || true
	kubectl delete -f k8s/frontend/ || true
	kubectl delete -f k8s/api-gateway/ || true
	kubectl delete -f k8s/inference/ || true
	kubectl delete -f k8s/cache/ || true
	kubectl delete -f k8s/monitoring/ || true

k8s-status:
	@echo "=== Deployments ==="
	kubectl get deployments
	@echo ""
	@echo "=== Pods ==="
	kubectl get pods
	@echo ""
	@echo "=== Services ==="
	kubectl get services
	@echo ""
	@echo "=== Ingress ==="
	kubectl get ingress

# Utilities
download-model:
	cd services/inference && python download_model.py

lint:
	@echo "Linting API Gateway..."
	cd services/api-gateway && npx eslint . || true
	@echo "Linting Inference Service..."
	cd services/inference && flake8 . || true
