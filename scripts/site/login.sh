#!/usr/bin/env bash
# 登录 ClipForge 官网所在的 Cloudflare 账号（Pages 项目 clipforge 的所有者）。
# 首次部署、或登录过期时执行一次：会打开浏览器，用该账号授权即可。
# 凭据存项目专属配置目录，不影响本机其他项目的 wrangler 登录态。
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "${SCRIPT_DIR}/../.."
source "${SCRIPT_DIR}/common.sh"

echo "[site] 登录 Cloudflare：请在打开的浏览器页面中，用 ClipForge 官网所在的账号授权……"
npx -y "wrangler@${WRANGLER_VERSION}" login
