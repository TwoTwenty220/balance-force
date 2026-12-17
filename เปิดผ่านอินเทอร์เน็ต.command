#!/bin/zsh
set -eu
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
echo 'โหมดทดลองผ่านอินเทอร์เน็ต'
echo 'ผู้ที่มีลิงก์จะเปิดหน้าเกมบน Mac นี้ได้'
echo 'ใช้ Cloudflare หรือ localhost.run เฉพาะเซิร์ฟเวอร์เกม กด Control + C เพื่อปิด'
if ! command -v node >/dev/null; then
  echo 'ต้องใช้ Node.js 22 ขึ้นไป'
  exit 1
fi
if command -v cloudflared >/dev/null; then
  tool=$(command -v cloudflared)
else
  release=2026.12.0
  case "$(uname -m)" in
    arm64) arch=arm64; digest=898c3fbb9660b56c1badc03e9cb978e9c503c206dc9ce611126da681de726d60 ;;
    x86_64) arch=amd64; digest=09d1bf18ac1659e14d008e4111be2e312b0227173ace39f96219c8e1fa3bf5a7 ;;
    *) echo 'ไม่รองรับสถาปัตยกรรมนี้'; exit 1 ;;
  esac
  cache="$HOME/Library/Caches/BalanceForce/$release-$arch"
  tool="$cache/cloudflared"
  if [[ ! -x "$tool" ]]; then
    mkdir -p "$cache"
    echo 'กำลังเตรียม cloudflared ครั้งแรกใน Library/Caches/BalanceForce'
    tmp=$(mktemp -d)
    trap 'rm -f "$tmp/cloudflared" "$tmp/tool.tgz"; rmdir "$tmp"' EXIT
    curl --retry 2 --max-time 120 -fsSL "https://github.com/cloudflare/cloudflared/releases/download/$release/cloudflared-darwin-$arch.tgz" -o "$tmp/tool.tgz"
    echo "$digest  $tmp/tool.tgz" | shasum -a 256 --check
    tar -xzf "$tmp/tool.tgz" -C "$tmp" cloudflared
    install -m 755 "$tmp/cloudflared" "$tool"
    rm -f "$tmp/cloudflared" "$tmp/tool.tgz"
    rmdir "$tmp"
    trap - EXIT
  fi
fi
"$tool" --version
if [[ "${1:-}" == '--prepare' ]]; then exit 0; fi
exec node internet.js "$tool"
