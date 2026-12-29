"use client";

import { Suspense } from "react";
import { RequireAuth } from "@/components/require-auth";
import { PersonalWardrobe } from "@/components/personal-wardrobe";

export default function MyWardrobePage() {
  return <RequireAuth reason="чтобы вести свой гардероб и продавать вещи">{(me) => (
        <Suspense>
          <PersonalWardrobe username={me.username} />
        </Suspense>
      )}</RequireAuth>;
}
