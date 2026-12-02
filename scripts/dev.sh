#!/usr/bin/env bash
# 开发模式启动（electron-vite dev，热重载），日志输出到 logs/。
# 带参数时透传给应用进程（如 --smoke-overlay），用于在开发模式（dev server 加载）下跑冒烟流程。
set -euo pipefail
cd "$(dirname "$0")/.."

if [ ! -d node_modules ]; then
  echo "[dev] 未发现 node_modules，先执行依赖安装……"
  bash scripts/install.sh
fi

mkdir -p logs
if [ "$#" -gt 0 ]; then
  echo "[dev] 启动开发模式并透传参数：$*"
  exec npm run dev -- -- "$@"
fi

echo "[dev] 启动开发模式……"
exec npm run dev
