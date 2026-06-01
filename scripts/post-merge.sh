#!/bin/bash
set -e

echo "=== Post-merge setup ==="

echo "Installing dependencies..."
npm install --legacy-peer-deps

echo "Pushing schema to database..."
echo "y" | npx drizzle-kit push

echo "=== Post-merge setup complete ==="
