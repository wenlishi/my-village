#!/usr/bin/env bash
# 在服务器上跑：把 SQLite 数据库 + 语音文件同步到 Tailscale 组网内的本地电脑。
# 用法：bash deploy/backup.sh
# 放进 crontab 每天凌晨 3 点：
#   0 3 * * * /opt/my-village/server/deploy/backup.sh >> /var/log/village-backup.log 2>&1
#
# 前提：服务器和本地电脑都装了 Tailscale 并 login，本地电脑安装了 rsync。
# 出方向流量会计入轻量机套餐（但每天几百 KB ~ 几 MB，可忽略）。

set -euo pipefail
HERE="$(cd "$(dirname "$0")/.." && pwd)"

# ↓↓↓ 改成你本地电脑的 Tailscale IP（100.x.y.z）和接收目录
REMOTE_USER="你的本地用户名"
REMOTE_HOST="100.x.y.z"
REMOTE_DIR="/Users/你的用户名/Backups/my-village"

DEST="${REMOTE_USER}@${REMOTE_HOST}:${REMOTE_DIR}"
STAMP="$(date +%Y%m%d_%H%M%S)"

# 1) 数据库热备份：SQLite 用 backup API 一致性快照，别直接 cp（WAL 模式下会不一致）
node --no-warnings -e "
  const { DatabaseSync } = require('node:sqlite');
  const src = new DatabaseSync('$HERE/data/village.db');
  const dst = new DatabaseSync('$HERE/data/village.snapshot.db');
  src.backup(dst);
  dst.close(); src.close();
"

# 2) rsync 推到 Tailscale 对端，按日期分目录，保留 30 天
rsync -az --delete \
  "$HERE/data/village.snapshot.db" \
  "$HERE/uploads/" \
  "$DEST/$STAMP/"

# 3) 本地电脑保留最近 30 份（这行在对端执行）
ssh "$REMOTE_USER@$REMOTE_HOST" \
  "cd '$REMOTE_DIR' && ls -1dt */ 2>/dev/null | tail -n +31 | xargs -r rm -rf"

echo "[$(date)] backup ok -> $DEST/$STAMP"
