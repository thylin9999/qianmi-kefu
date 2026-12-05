#!/usr/bin/env bash
# 本机打好可运行包 → 上传解压 → 直接 node start.sh（服务器不用再 npm install）
set -euo pipefail
cd "$(dirname "$0")"

echo ">>> npm run build"
npm run build

RELEASE="kefu-release"
rm -rf "${RELEASE}"
mkdir -p "${RELEASE}"

echo ">>> 组装 standalone 运行目录"
cp -R .next/standalone/. "${RELEASE}/"
mkdir -p "${RELEASE}/.next"
cp -R .next/static "${RELEASE}/.next/static"
cp -R public "${RELEASE}/public"
cp .env.production "${RELEASE}/.env.production"

cat > "${RELEASE}/start.sh" << 'EOF'
#!/usr/bin/env bash
cd "$(dirname "$0")"
export NODE_ENV=production
export HOSTNAME=0.0.0.0
export PORT="${PORT:-3000}"
node server.js
EOF
chmod +x "${RELEASE}/start.sh"

OUT="kefu-baota-$(date +%Y%m%d-%H%M).tar.gz"
# 不把 Mac 的扩展属性打进压缩包，Linux 解压时就不会刷一屏 LIBARCHIVE 提示。
COPYFILE_DISABLE=1 tar --no-xattrs -czf "${OUT}" "${RELEASE}"
rm -rf "${RELEASE}"

echo ">>> 已生成: ${OUT}"
echo ">>> 服务器: 解压后进入 kefu-release 目录，执行 ./start.sh"
echo ">>> 宝塔 Node 也可用启动文件: start.sh 或命令 node server.js，端口 3000"