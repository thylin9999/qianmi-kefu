import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "千米",
    template: "%s · 千米",
  },
  description: "千米在线客服。客户留言，客服同时接待多个会话。",
  icons: {
    icon: "/brand.svg",
    apple: "/brand.svg",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh-CN">
      <body className="min-h-dvh bg-[#f4f5f7] text-slate-950 antialiased">
        {children}
      </body>
    </html>
  );
}
