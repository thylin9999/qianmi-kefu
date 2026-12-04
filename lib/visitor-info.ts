export type VisitorInfo = {
  ip?: string;
  region?: string;
  page_url?: string;
  referrer?: string;
  browser?: string;
  os?: string;
  language?: string;
  timezone?: string;
  screen?: string;
  viewport?: string;
  device?: string;
};

export function collectClientVisitorInfo(): VisitorInfo {
  const agent = window.navigator.userAgent;
  const described = describeUserAgent(agent);

  return {
    page_url: window.location.href,
    referrer: document.referrer,
    language: window.navigator.language,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    screen: `${window.screen.width} × ${window.screen.height}`,
    viewport: `${window.innerWidth} × ${window.innerHeight}`,
    browser: described.browser,
    os: described.os,
    device: described.device,
  };
}

export function describeUserAgent(agent: string) {
  let os = "未知系统";

  if (/Windows/i.test(agent)) {
    os = "Windows";
  } else if (/Android/i.test(agent)) {
    os = "Android";
  } else if (/iPhone|iPad|iPod/i.test(agent)) {
    os = "iOS";
  } else if (/Mac OS X/i.test(agent)) {
    os = "macOS";
  } else if (/Linux/i.test(agent)) {
    os = "Linux";
  }

  let browser = "未知浏览器";

  if (/Edg\//.test(agent)) {
    browser = "Edge";
  } else if (/Firefox\//.test(agent)) {
    browser = "Firefox";
  } else if (/Chrome\//.test(agent)) {
    browser = "Chrome";
  } else if (/Safari\//.test(agent)) {
    browser = "Safari";
  }

  const device = /Mobile|Android|iPhone|iPad|iPod/i.test(agent) ? "手机" : "电脑";

  return { os, browser, device };
}
