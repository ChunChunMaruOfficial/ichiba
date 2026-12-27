"use client";

import Link from "next/link";
import { RequireAuth } from "@/components/require-auth";
import { TitleWithKanji } from "@/components/sections";
import { ShippingSettings } from "@/components/shipping-settings";

export default function ShippingPage() {
  return (
    <RequireAuth reason="чтобы настроить доставку">
      {(me) => (
        <div className="mx-auto max-w-3xl space-y-8 px-4 py-8 md:py-12">
          <Link href="/settings#shipping" className="text-sm text-ink-2 hover:underline">
            ← Настройки
          </Link>
          <TitleWithKanji kanji="配送">
            <h1 className="text-3xl font-bold md:text-4xl">Доставка</h1>
          </TitleWithKanji>
          <ShippingSettings me={me} />
        </div>
      )}
    </RequireAuth>
  );
}
