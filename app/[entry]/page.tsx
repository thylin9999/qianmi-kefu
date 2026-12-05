import { notFound } from "next/navigation";

/** 监管台暂不上线。隐藏入口一律 404，避免加载改字、拦收相关请求。 */
export default function HiddenEntryPage() {
  notFound();
}
