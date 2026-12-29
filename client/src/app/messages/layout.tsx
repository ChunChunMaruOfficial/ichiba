"use client";

import { useSelectedLayoutSegment } from "next/navigation";
import { RequireAuth } from "@/components/require-auth";
import { TitleWithKanji } from "@/components/sections";
import { ThreadList } from "@/components/thread-list";

export default function MessagesLayout({ children }: { children: React.ReactNode }) {
  const id = useSelectedLayoutSegment();
  return (
    <RequireAuth reason="чтобы открыть сообщения">
      {() => (
        <div
          data-chrome={id ? "thread-layout" : undefined}
          className={`page-standard flex flex-col lg:h-[calc(100dvh-var(--header-h,65px))] lg:pt-10 lg:pb-4 ${id ? "max-lg:px-0" : "max-lg:py-6 md:max-lg:py-10"}`}
        >
          <TitleWithKanji kanji="便り" className={id ? "mb-6 shrink-0 max-lg:hidden" : "mb-6 shrink-0"}>
            <h1 className="rise text-3xl font-bold tracking-tight md:text-4xl">Сообщения</h1>
          </TitleWithKanji>
          <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] lg:grid-cols-[380px_minmax(0,1fr)] lg:gap-6">
            <aside className={`min-h-0 lg:overflow-y-auto lg:overscroll-contain ${id ? "max-lg:hidden" : ""}`}>
              <ThreadList activeId={id ?? undefined} />
            </aside>
            {children}
          </div>
        </div>
      )}
    </RequireAuth>
  );
}
