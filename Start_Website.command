#!/bin/zsh
cd "$(dirname "$0")" || exit 1
export PORT=3005
if command -v lsof >/dev/null 2>&1 && lsof -iTCP:3005 -sTCP:LISTEN >/dev/null 2>&1; then
  echo "STEM Statics website is already running at http://localhost:3005"
  open "http://localhost:3005"
  exit 0
fi
echo "Starting STEM Statics Website & Admin Panel on http://localhost:3005 ..."
(sleep 1 && open "http://localhost:3005") &
node server.js
