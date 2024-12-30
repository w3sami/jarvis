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

# Install dependencies if needed
if [ ! -d "node_modules" ] || [ ! -d "node_modules/@angular-devkit" ]; then
    echo "Installing missing dependencies..."
    npm install
fi

# Start Angular development server
echo "Starting Angular development server..."
exec ng serve --host 0.0.0.0 --port 4200
