# Setup Guide - Sentiment Analysis Application

Complete setup guide for local development and production deployment.

## Table of Contents
1. [Prerequisites](#prerequisites)
2. [Local Development Setup](#local-development-setup)
3. [AWS EKS Setup](#aws-eks-setup)
4. [GitHub Actions Setup](#github-actions-setup)
5. [Common Issues](#common-issues)

## Prerequisites

### Required Software
- **Docker**: 20.10+ and Docker Compose 2.0+
- **Node.js**: 20+ (for local development)
- **Python**: 3.11+ (for local development)
- **AWS CLI**: 2.0+ (for EKS deployment)
- **kubectl**: 1.28+ (for K8s deployment)
- **Git**: 2.30+

### AWS Requirements
- AWS Account with appropriate permissions
- EKS cluster (1.28+)
- ECR repositories created
- VPC with public/private subnets
- IAM roles configured

## Local Development Setup

### Step 1: Clone Repository
```bash
git clone https://github.com/praveenkullu/app-sentiment-analysis-full.git
cd app-sentiment-analysis-full
```

### Step 2: Download ML Model
The inference service requires the DistilBERT model to be downloaded:

```bash
cd services/inference

# Install dependencies
pip install transformers torch

# Download model
python download_model.py

# Verify download
ls -la distilbert-base-uncased-finetuned-sst-2-english/

cd ../..
```

This will download ~250MB of model files.

### Step 3: Build Docker Images
```bash
# Build all services
docker-compose build

# Or build specific service
docker-compose build api-gateway
```

### Step 4: Start Services
```bash
# Start all services in detached mode
docker-compose up -d

# Or start with logs visible
docker-compose up
```

Wait 30-60 seconds for all services to initialize, especially the inference service which needs to load the model.

### Step 5: Verify Services

**Check container status:**
```bash
docker-compose ps
```

All services should show "Up" status.

**Test each service:**
```bash
# Frontend
curl http://localhost:8080

# API Gateway health
curl http://localhost:3001/health

# Prometheus
curl http://localhost:9090/-/healthy

# Grafana
curl http://localhost:3000/api/health

# Redis
docker-compose exec cache redis-cli ping
```

### Step 6: Test Sentiment Analysis

**Using Frontend:**
1. Open http://localhost:8080 in browser
2. Enter text: "This is an amazing product!"
3. Click "Analyze Sentiment"
4. See result: POSITIVE with confidence score

**Using API:**
```bash
curl -X POST http://localhost:3001/api/predict \
  -H "Content-Type: application/json" \
  -d '{"text": "I love this application!"}'
```

Expected response:
```json
{
  "score": 0.9998,
  "label": "POSITIVE",
  "model": "distilbert-sst2",
  "timestamp": 1234567890,
  "cached": false
}
```

### Step 7: Access Monitoring

**Prometheus:**
- URL: http://localhost:9090
- Try queries:
  - `rate(http_requests_total[5m])`
  - `cache_hits_total`
  - `inference_duration_seconds`

**Grafana:**
- URL: http://localhost:3000
- Login: admin / admin123
- Navigate to Dashboards → Sentiment Analysis - Overview

## AWS EKS Setup

### Step 1: Create EKS Cluster

```bash
# Set variables
export AWS_REGION=us-east-2
export CLUSTER_NAME=sentiment-analysis-cluster

# Create cluster (takes 15-20 minutes)
eksctl create cluster \
  --name $CLUSTER_NAME \
  --region $AWS_REGION \
  --version 1.28 \
  --nodegroup-name standard-workers \
  --node-type t3.medium \
  --nodes 3 \
  --nodes-min 2 \
  --nodes-max 6 \
  --managed
```

### Step 2: Create ECR Repositories

```bash
# Create repositories for each service
aws ecr create-repository --repository-name sentiment-frontend --region $AWS_REGION
aws ecr create-repository --repository-name sentiment-api-gateway --region $AWS_REGION
aws ecr create-repository --repository-name sentiment-inference --region $AWS_REGION
aws ecr create-repository --repository-name sentiment-cache --region $AWS_REGION

# Get ECR registry URL
export ECR_REGISTRY=$(aws ecr describe-repositories --region $AWS_REGION --query 'repositories[0].repositoryUri' --output text | cut -d'/' -f1)
echo "ECR Registry: $ECR_REGISTRY"
```

### Step 3: Install AWS Load Balancer Controller

```bash
# Create IAM policy
curl -o iam-policy.json https://raw.githubusercontent.com/kubernetes-sigs/aws-load-balancer-controller/main/docs/install/iam_policy.json

aws iam create-policy \
    --policy-name AWSLoadBalancerControllerIAMPolicy \
    --policy-document file://iam-policy.json

# Create service account
eksctl create iamserviceaccount \
  --cluster=$CLUSTER_NAME \
  --namespace=kube-system \
  --name=aws-load-balancer-controller \
  --attach-policy-arn=arn:aws:iam::<AWS_ACCOUNT_ID>:policy/AWSLoadBalancerControllerIAMPolicy \
  --approve

# Install controller using Helm
helm repo add eks https://aws.github.io/eks-charts
helm repo update

helm install aws-load-balancer-controller eks/aws-load-balancer-controller \
  -n kube-system \
  --set clusterName=$CLUSTER_NAME \
  --set serviceAccount.create=false \
  --set serviceAccount.name=aws-load-balancer-controller
```

### Step 4: Configure kubectl

```bash
aws eks update-kubeconfig --region $AWS_REGION --name $CLUSTER_NAME

# Verify connection
kubectl get nodes
```

### Step 5: Build and Push Docker Images

```bash
# Login to ECR
aws ecr get-login-password --region $AWS_REGION | docker login --username AWS --password-stdin $ECR_REGISTRY

# Build and push each service
for service in frontend api-gateway inference cache; do
  echo "Building $service..."
  docker build -f services/$service/Dockerfile -t $ECR_REGISTRY/sentiment-$service:latest .
  docker push $ECR_REGISTRY/sentiment-$service:latest
done
```

### Step 6: Deploy to EKS

```bash
# Update deployment manifests with ECR registry
export ECR_REGISTRY=$ECR_REGISTRY
export IMAGE_TAG=latest

# Deploy all services
kubectl apply -f k8s/shared/namespace.yml
kubectl apply -f k8s/cache/
kubectl apply -f k8s/inference/
kubectl apply -f k8s/api-gateway/
kubectl apply -f k8s/frontend/
kubectl apply -f k8s/monitoring/
kubectl apply -f k8s/shared/ingress.yml

# Wait for deployments
kubectl rollout status deployment/frontend
kubectl rollout status deployment/api-gateway
kubectl rollout status deployment/inference
```

### Step 7: Get Application URL

```bash
# Get ALB URL
kubectl get ingress sentiment-analysis-ingress

# Wait for ALB to be provisioned (takes 2-3 minutes)
export APP_URL=$(kubectl get ingress sentiment-analysis-ingress -o jsonpath='{.status.loadBalancer.ingress[0].hostname}')

echo "Application URL: http://$APP_URL"
```

### Step 8: Configure DNS (Optional)

```bash
# Point your domain to the ALB
# Create CNAME record:
# sentiment-analysis.example.com → <ALB_DNS>
```

## GitHub Actions Setup

### Step 1: Create AWS IAM User for CI/CD

```bash
# Create IAM user
aws iam create-user --user-name github-actions-sentiment-analysis

# Attach policies
aws iam attach-user-policy \
  --user-name github-actions-sentiment-analysis \
  --policy-arn arn:aws:iam::aws:policy/AmazonEC2ContainerRegistryPowerUser

aws iam attach-user-policy \
  --user-name github-actions-sentiment-analysis \
  --policy-arn arn:aws:iam::aws:policy/AmazonEKSClusterPolicy

# Create access key
aws iam create-access-key --user-name github-actions-sentiment-analysis
```

Save the Access Key ID and Secret Access Key.

### Step 2: Configure GitHub Secrets

Go to your GitHub repository → Settings → Secrets and variables → Actions

Add the following secrets:
- `AWS_ACCESS_KEY_ID`: From Step 1
- `AWS_SECRET_ACCESS_KEY`: From Step 1

### Step 3: Update Workflow Files

Edit `.github/workflows/*.yml` files and update:
- `AWS_REGION`: Your AWS region
- `EKS_CLUSTER_NAME`: Your cluster name
- `ECR_REPOSITORY`: Repository names

### Step 4: Test CI/CD

```bash
# Make a change to frontend
echo "// Test change" >> services/frontend/src/App.jsx

# Commit and push
git add services/frontend/
git commit -m "test: trigger frontend deployment"
git push origin main

# Watch GitHub Actions
# Go to: https://github.com/<your-repo>/actions
```

The workflow will:
1. Build Docker image
2. Push to ECR
3. Deploy to EKS
4. Run smoke tests

## Common Issues

### Issue: Model fails to load
**Error:** "Could not load model from ./distilbert..."

**Solution:**
```bash
cd services/inference
python download_model.py
# Rebuild Docker image
docker-compose build inference
```

### Issue: Redis connection refused
**Error:** "ECONNREFUSED redis://cache:6379"

**Solution:**
```bash
# Check Redis is running
docker-compose ps cache

# Restart cache service
docker-compose restart cache

# Check Redis logs
docker-compose logs cache
```

### Issue: High inference latency
**Cause:** CPU-bound inference without GPU

**Solution:**
- Use GPU instances (g4dn.xlarge) in EKS
- Enable FP16 optimization
- Increase replica count

### Issue: Cache hit ratio too low
**Cause:** Cache eviction or short TTL

**Solution:**
```bash
# Increase Redis memory
# Edit services/cache/redis.conf
maxmemory 512mb

# Increase TTL (API Gateway .env)
CACHE_TTL=7200
```

### Issue: GitHub Actions failing
**Error:** "Unable to connect to EKS cluster"

**Solution:**
1. Verify IAM permissions
2. Check EKS cluster name in workflow
3. Ensure AWS credentials are correct
4. Check cluster is in correct region

### Issue: Pods in CrashLoopBackOff
**Diagnosis:**
```bash
kubectl describe pod <pod-name>
kubectl logs <pod-name>
```

**Common causes:**
- Missing environment variables
- Model not found (inference service)
- Redis not accessible
- Resource limits too low

## Next Steps

After successful setup:

1. **Configure domain and SSL**
   - Add ACM certificate ARN to ingress
   - Update ingress host

2. **Enable monitoring alerts**
   - Configure Alertmanager
   - Set up Slack/Email notifications

3. **Optimize costs**
   - Use Spot instances for non-critical workloads
   - Implement cluster autoscaler
   - Enable HPA for all services

4. **Add observability**
   - Integrate with CloudWatch
   - Add distributed tracing (Jaeger/X-Ray)
   - Set up log aggregation (ELK/CloudWatch Logs)

5. **Implement security**
   - Enable network policies
   - Add authentication (OAuth2/JWT)
   - Implement secret management (AWS Secrets Manager)

## Support

For additional help:
- Check logs: `docker-compose logs` or `kubectl logs`
- Review metrics: http://localhost:9090
- GitHub Issues: https://github.com/praveenkullu/app-sentiment-analysis-full/issues
