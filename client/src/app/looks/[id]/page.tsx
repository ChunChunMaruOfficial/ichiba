import type { Metadata } from "next";
import { Suspense } from "react";
import { serverFetch } from "@/lib/server";
import LookClient from "./look-client";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const look = await serverFetch<{ isCollection?: boolean; title: string }>(`/looks/${encodeURIComponent(id)}`, 60);
  return {
    title: look?.isCollection ? `Коллекция «${look.title}»` : "Образ",
    description: look?.isCollection ? "Коллекция бренда на ichiba. Смотрите вещи, размеры и цены." : "Образ из вещей на ichiba: все предметы комплекта с ценами — можно купить целиком или по отдельности.",
    alternates: { canonical: `/looks/${encodeURIComponent(id)}` },
    robots: { index: false, follow: true },
  };
}

export default function LookPage() {
  return (
    <Suspense>
      <LookClient />
    </Suspense>
  );
}
