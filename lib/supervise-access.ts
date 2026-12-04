/** 监管入口路径段，仅服务端配置；勿使用 NEXT_PUBLIC_ 暴露到前端打包产物。 */
export function getSuperviseAccessSegment(): string | null {
  const raw = process.env.SUPERVISE_ACCESS_PATH?.trim().replace(/^\/+|\/+$/g, "");

  if (!raw) {
    return null;
  }

  if (!/^[a-z0-9][a-z0-9_-]{7,63}$/i.test(raw)) {
    return null;
  }

  return raw;
}

export function superviseEntryBlocked(): boolean {
  return Boolean(getSuperviseAccessSegment());
}