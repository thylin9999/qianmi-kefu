import { cookies } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";
import { CustomerFrame } from "@/components/customer-frame";
import { parseLocale, VISITOR_LOCALE_COOKIE } from "@/lib/locale";

export default function CustomerChatPage() {
  return (
    <Suspense fallback={<CustomerFrame initialLocale="zh-Hans" />}>
      <CustomerEntry />
    </Suspense>
  );
}

async function CustomerEntry() {
  await connection();
  const store = await cookies();

  return <CustomerFrame initialLocale={parseLocale(store.get(VISITOR_LOCALE_COOKIE)?.value)} />;
}
