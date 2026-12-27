import { useState } from "react";
import type { EripTree } from "@/lib/types";
import { Button, Input } from "./ui";

// Suggested labels only. A bank can have several services with different identifiers.
const banks: Record<string, string> = {
  "Альфа-Банк": "Пополнение счета",
  "Банк БелВЭБ": "Пополнение счёта",
  "Банк ВТБ (Беларусь)": "",
  "Банк Дабрабыт": "Пополнение счета",
  "Банк Решение": "",
  "Белагропромбанк": "Пополнение платежной карточки",
  "Беларусбанк": "Пополнение счета",
  "Белгазпромбанк": "Пополнение расчетной карточки",
  "Белинвестбанк": "Пополнение счета",
  "БНБ-Банк": "Пополнение карты",
  "БСБ Банк": "Пополнение счета",
  "МТБанк": "Пополнение карты",
  "Нео Банк Азия": "",
  "Паритетбанк": "Пополнение карты",
  "Приорбанк": "Пополнение карточки",
  "РРБ-Банк": "",
  "Сбер Банк": "Пополнение счета с картой",
  "СтатусБанк": "Пополнение счета",
  "Технобанк": "Пополнение карты",
  "ТК Банк": "",
  "Цептер Банк": "",
};

export function PaymentTree({ tree }: { tree: EripTree }) {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState(false);
  return <div className="min-w-0 text-sm [overflow-wrap:anywhere]">
    <h3 className="mb-2 font-semibold">Дерево ЕРИП</h3>
    <ol className="ml-1 border-l border-line-strong">
      {["Банковские, финансовые услуги", "Банки, НКФО", tree.bank, ...tree.service.split("/").filter(Boolean)].map((part, i) =>
        <li key={i} className="relative py-1 pl-4 before:absolute before:left-0 before:top-3.5 before:w-2 before:border-t before:border-line-strong">{part.trim()}</li>)}
    </ol>
    <button type="button" className="mt-2 flex w-full items-center justify-between gap-3 rounded-xl bg-ink/5 px-3 py-3 text-left text-indigo"
      onClick={async () => {
        try { await navigator.clipboard.writeText(tree.account); setCopied(true); setError(false); }
        catch { setError(true); }
      }}>
      <span className="select-text font-semibold">{tree.account}</span>
      <span className="text-xs" aria-live="polite">{copied ? "Скопировано" : "Копировать"}</span>
    </button>
    {error && <p role="alert">Выделите реквизиты и скопируйте вручную.</p>}
  </div>;
}

export function TreeEditor({ initial, done, cancel }: { initial: EripTree | null; done: (tree: EripTree) => void; cancel: () => void }) {
  const [tree, set] = useState(initial ?? { bank: "", service: "", account: "" });
  const [custom, other] = useState(!!initial && !Object.hasOwn(banks, initial.bank));
  const [step, go] = useState(1);
  const ready = tree.bank.trim().length > 1 && tree.service.replaceAll("/", "").trim().length > 1 && !!tree.account.trim();
  return <div className="grid gap-4">
    <p className="text-sm text-muted">Дерево ЕРИП · {step} из 3</p>
    {step === 1 ? <>
      <label className="grid gap-2">Банк получателя
        <select className="w-full rounded-xl border border-line-strong bg-surface p-3 text-base" value={custom ? "other" : tree.bank}
          onChange={e => {
            const bank = e.target.value;
            other(bank === "other");
            set({ bank: bank === "other" ? "" : bank, service: banks[bank] ?? "", account: "" });
          }}>
          <option value="" disabled>Выберите банк</option>
          {Object.keys(banks).map(bank => <option key={bank}>{bank}</option>)}
          <option value="other">Другой банк</option>
        </select>
      </label>
      {custom && <Input caption="Название банка в ЕРИП" maxLength={70} value={tree.bank} onChange={e => set({ ...tree, bank: e.target.value })} />}
    </> : step === 2 ? <>
      <b>{tree.bank}</b>
      <Input caption="Услуга в ЕРИП" maxLength={100} value={tree.service} onChange={e => set({ ...tree, service: e.target.value })} />
      <p className="text-xs text-muted">Сверьте название в приложении банка. Если пунктов несколько, разделите их знаком «/».</p>
      <Input caption="Счёт, договор или телефон" autoComplete="off" maxLength={64} value={tree.account} onChange={e => set({ ...tree, account: e.target.value })} />
      <p className="text-xs text-muted">Телефон подходит, если банк подключил пополнение по номеру. Не вводите номер карты, CVV или коды из СМС.</p>
    </> : <>
      <PaymentTree tree={tree} />
      <p className="text-sm">Проверьте получателя в ЕРИП без перевода денег. Уточните в банке, подходит ли эта услуга для приёма оплаты за товары.</p>
    </>}
    <div className="flex justify-between gap-2">
      <Button variant="ghost" onClick={() => step === 1 ? cancel() : go(step - 1)}>{step === 1 ? "Отмена" : "Назад"}</Button>
      <Button disabled={step === 1 ? tree.bank.trim().length < 2 : !ready}
        onClick={() => step === 3 ? done({ bank: tree.bank.trim(), service: tree.service.trim(), account: tree.account.trim() }) : go(step + 1)}>
        {step === 3 ? "Готово" : "Далее"}
      </Button>
    </div>
  </div>;
}
