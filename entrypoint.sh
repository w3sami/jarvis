#!/bin/sh

# Check if we're in an Angular workspace
if [ ! -f "angular.json" ]; then
    echo "No Angular workspace detected. Creating new Angular project..."
    ng new jarvis \
        --directory ./ \
        --routing \
        --style scss \
        --skip-git \
        --skip-tests \
        --standalone \
        --defaults
fi

# Install front dependencies if needed
if [ ! -d "node_modules" ] || [ ! -d "node_modules/@angular-devkit" ]; then
    echo "Installing missing dependencies..."
    npm install
fi

# Install backend dependencies if needed
cd backend
if [ ! -d "node_modules" ] || [ ! -d "node_modules/fastify" ]; then
    echo "Installing backend dependencies..."
    npm install
fi
cd ..

# Start both servers
echo "Starting servers..."
(cd backend && npm run dev) &
ng serve --host 0.0.0.0 --port 4200
