#!/bin/bash
docker stop ollama-container
docker rm ollama-container
docker run -d  --gpus all \
--network ai-network \
-v ollama:/root/.ollama \
-p 11434:11434 \
--name ollama-container \
ollama/ollama
