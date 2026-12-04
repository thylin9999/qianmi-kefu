import { connection } from "next/server";
import { NextResponse } from "next/server";

export async function GET(request: Request) {
  await connection();

  const headerIp = readForwardedIp(request);
  const host = request.headers.get("host") ?? "";
  const localHost = host.startsWith("localhost") || host.startsWith("127.0.0.1");

  if (headerIp && isPrivateIp(headerIp) && !localHost) {
    return NextResponse.json({ ip: headerIp, region: "本地网络" });
  }

  const ip = headerIp && !isPrivateIp(headerIp) ? headerIp : "";

  if (!ip && !localHost) {
    return NextResponse.json({ ip: "", region: "" });
  }

  const lookedUp = await lookupRegion(ip);

  return NextResponse.json({
    ip: lookedUp.ip || ip || (localHost ? "本地访问" : ""),
    region: lookedUp.region,
  });
}

function readForwardedIp(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for");
  const first = forwarded?.split(",")[0]?.trim();

  if (first) {
    return first;
  }

  return request.headers.get("x-real-ip")?.trim() ?? "";
}

function isPrivateIp(ip: string) {
  return (
    ip === "::1" ||
    ip.startsWith("127.") ||
    ip.startsWith("10.") ||
    ip.startsWith("192.168.") ||
    ip.startsWith("169.254.") ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip) ||
    ip.startsWith("fc") ||
    ip.startsWith("fd") ||
    ip.startsWith("fe80:")
  );
}

async function lookupRegion(ip: string) {
  const target = ip ? `https://ipwho.is/${encodeURIComponent(ip)}?lang=zh` : "https://ipwho.is/?lang=zh";

  try {
    const response = await fetch(target, { signal: AbortSignal.timeout(2500) });

    if (!response.ok) {
      return { ip, region: "" };
    }

    const data = (await response.json()) as {
      success?: boolean;
      ip?: string;
      country?: string;
      region?: string;
      city?: string;
    };

    if (!data.success) {
      return { ip: data.ip || ip, region: ip ? "" : "本地网络" };
    }

    const parts = [data.country, data.region, data.city].filter((part): part is string => Boolean(part));
    const region = parts.filter((part, index) => part !== parts[index - 1]).join(" ");

    return {
      ip: data.ip || ip,
      region,
    };
  } catch {
    return { ip, region: "" };
  }
}
