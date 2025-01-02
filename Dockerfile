FROM node:20-alpine

# Install system packages as root
RUN apk update && \
    apk add \
    curl \
    git \
    bash

# Install global packages as root
RUN npm install -g npm@latest && \
    npm install -g @angular/cli

# Create app directory and node_modules with correct permissions
RUN mkdir -p /usr/src/app/node_modules && \
    chown -R node:node /usr/src/app /usr/local/lib/node_modules

# Switch to non-root user
USER node

# Set working directory
WORKDIR /usr/src/app

# Set shell to bash
SHELL ["/bin/bash", "-c"]

# Set the entrypoint
ENTRYPOINT ["./entrypoint.sh"]
