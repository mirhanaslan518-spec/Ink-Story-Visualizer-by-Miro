#!/bin/sh
# Run Ink Story Visualizer (needs Node.js from https://nodejs.org)
cd "$(dirname "$0")"
[ -d node_modules ] || npm install
npm start
