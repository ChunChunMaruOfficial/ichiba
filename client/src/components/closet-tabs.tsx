import Link from "next/link";
import { IconHanger } from "./ui";

const tabs = [
  ["sell", "Продаю"],
  ["wear", "Ношу"],
  ["want", "Хочу"],
  ["seek", "Ищу"],
  ["looks", "Образы"],
];
export function ClosetTabs({ active }: { active: string }) {
  return (
    <header className="mb-6 md:mb-9">
      <div className="mb-5 flex items-center justify-between">
        <h1 className="text-[28px] font-semibold tracking-tight md:text-[40px]">Мой гардероб</h1>
        <Link href="/purchases" className="text-sm text-indigo">
          Покупки ↗
        </Link>
      </div>
      <nav
        aria-label="Мой гардероб"
        className="flex items-center justify-between border-b border-line md:justify-start md:gap-12"
      >
        {tabs.map(([key, label]) => (
          <Link
            key={key}
            aria-current={active === key ? "page" : undefined}
            href={key === "sell" ? "/wardrobe" : "/wardrobe?space=" + key}
            className={
              "flex items-center gap-2 border-b-2 pb-3 text-[clamp(13px,3.8vw,19px)] font-semibold " +
              (active === key ? "border-indigo text-indigo" : "border-transparent text-ink-2 hover:text-indigo")
            }
          >
            {key === "wear" && <IconHanger className="hidden size-5 md:block" />}
            {label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
