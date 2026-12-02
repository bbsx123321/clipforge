#!/usr/bin/env bash
# 部署推广官网（store/site/）到 Cloudflare Pages：https://clipforge.bg0.top
# （Pages 默认域名 clipforge-bhg.pages.dev 同步生效；两个域名内容一致）
# 发新版流程：改 store/site 里的版本信息（app.js 的 RELEASE_BASE / FILES、两个 index.html 的
# 版本文案与脚本缓存标记）→ 提交 → 运行本脚本。
# 前置：执行过 scripts/site/login.sh；未登录或登录过期时 wrangler 会提示，届时重新执行 login.sh。
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "${SCRIPT_DIR}/../.."
source "${SCRIPT_DIR}/common.sh"

echo "[site] 部署 store/site → Cloudflare Pages 项目 clipforge（wrangler ${WRANGLER_VERSION}）……"
npx -y "wrangler@${WRANGLER_VERSION}" pages deploy store/site \
  --project-name=clipforge \
  --branch=main \
  --commit-dirty=true
