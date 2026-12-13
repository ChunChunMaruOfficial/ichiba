import Link from "next/link";
import { IconChevronRight } from "./ui";
import { t } from "./auth/i18n";

export function SellerCta() {
  return (
  <Link
    href="/sellers"
    className="group mt-5 flex items-center gap-3 rounded-2xl bg-surface px-4 py-3 shadow-[inset_0_0_0_1px_var(--line)] transition-[box-shadow,background-color] hover:bg-surface hover:shadow-[inset_0_0_0_1px_var(--line-strong)]"
  >
    <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-shu font-brush text-lg leading-none text-on-shu">
      商
    </span>
    <span className="min-w-0 flex-1">
      <span className="block text-[15px] font-semibold">{t.seller}</span>
      <span className="block text-xs text-ink-2">{t.shop}</span>
    </span>
    <IconChevronRight className="size-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
  </Link>
  );
}
