#!/bin/zsh
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null; then
  echo 'ต้องใช้ Node.js 22 ขึ้นไป'
  read -r
  exit 1
fi
export PORT=8787
export HOST=0.0.0.0
export BF_OPEN_LAN=1
exec node server.js
