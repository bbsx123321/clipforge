#!/usr/bin/env bash
# 官网部署脚本的公共设置（由 login.sh / deploy.sh source，不单独执行）。
#
# wrangler 不作为项目依赖，由 npx 临时拉取。版本固定：镜像源对新发布版本的依赖元数据同步有延迟，
# 用 latest 曾因 workerd 元数据不完整而安装失败（npm 报 Invalid Version）。升级前先确认镜像已同步完整。
#
# ClipForge 官网所在的 Cloudflare 账号与本机其他项目的登录账号不同，因此凭据放项目专属配置目录，
# 互不覆盖。默认目录（$APPDATA/xdg.config）属于其他项目的登录态，不要动。

WRANGLER_VERSION="4.167.0"
export WRANGLER_SEND_METRICS=false
export XDG_CONFIG_HOME="$APPDATA/xdg.config-clipforge"
