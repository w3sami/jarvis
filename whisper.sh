#!/bin/bash
docker stop whisper-container
docker rm whisper-container
docker run -d --gpus all \
  --network ai_network \
  -p 3001:8000 \
  --name whisper-container \
  -e NVIDIA_REQUIRE_CUDA="cuda>=11.8" \
  -e OPENAI_API_KEY="local-dev-key" \
  -e OPENAI_BASE_URL="http://localhost:8000/v1/" \
  --volume hf-hub-cache:/home/ubuntu/.cache/huggingface/hub \
  --gpus=all \
  ghcr.io/speaches-ai/speaches:latest-cuda
