import { Chochin } from "@/components/shop/chochin";

export default function MessagesPage() {
  return (
    <div className="hidden min-h-0 flex-col items-center justify-center rounded-[28px] border border-dashed border-line-strong text-center lg:flex">
      <Chochin ch="話" className="h-44" />
      <p className="mt-6 text-lg font-semibold">Выберите переписку</p>
    </div>
  );
}
