"use client";
import { pocketHome } from "@/lib/telegram-shop";

import { PreferredSizeFields } from "@/components/preferred-size-fields";
import { Select } from "@/components/select";
import { useHydrated } from "@/lib/countdown";
import { FloatingSelect, FloatingInput } from "@/components/floating-field";
import { ShippingSettings } from "@/components/shipping-settings";
import { NotifyEmailSection } from "@/components/notify-email";
import { TelegramSection, Switch } from "@/components/telegram-settings";
import { TitleWithKanji } from "@/components/sections";
import clsx from "clsx";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/avatar";
import { AvatarCropper } from "@/components/avatar-cropper";
import { useMeta, useSession } from "@/components/session";
import { useToast } from "@/components/toast";
import { tiersText } from "@/components/trust";
import { Button, Field, IconPhone, IconX, Input, Modal, Spinner, Textarea } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import useSWR from "swr";
import { uploadPhoto } from "@/lib/upload";
import { useMoney, useRates, convertFormat } from "@/lib/money";
import { BYN_NAME, CURRENCIES } from "@/lib/money-catalog";
import { usePrefs } from "@/lib/prefs";
import { DARK_THEME_ENABLED, type ThemeChoice } from "@/lib/theme";
import type { BodyMeasurements, BundleTier, CurrencyCode, Me, PreferredSizes, UiPrefs } from "@/lib/types";

export default function SettingsPage() {
  const { me, loading } = useSession();
  if (loading) {
    return (
      <div className="flex justify-center py-24">
        <Spinner />
      </div>
    );
  }
  return me ? <Settings me={me} /> : <GuestSettings />;
}

/** Signed out: the look settings live on this device; everything else needs an account. */
function GuestSettings() {
  const { openAuth } = useSession();
  return (
    <div className="mx-auto max-w-3xl px-4 py-6 md:px-6 md:py-10">
      <div className="mb-8">
        <TitleWithKanji kanji="設定">
          <h1 className="rise text-4xl font-bold">Настройки</h1>
        </TitleWithKanji>
      </div>
      <div className="flex flex-col gap-10">
        <AppearanceSection me={null} />
        <CurrencySection />
        <Section title="Аккаунт" hint="Телефон, размеры и уведомления — после входа. Выбранный здесь вид карточек перейдёт в аккаунт.">
          <Button onClick={() => openAuth()}>Войти</Button>
        </Section>
      </div>
    </div>
  );
}

/** Saves one settings section; shows field errors and a toast. */
function useSave() {
  const { refresh } = useSession();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const save = async (body: Record<string, unknown>, done = "Изменения сохранены") => {
    setSaving(true);
    setFields({});
    try {
      await api("/users/me", { method: "PATCH", body });
      await refresh();
      toast(done);
      return true;
    } catch (e) {
      if (e instanceof ApiError) setFields(e.fields);
      toast(e instanceof ApiError ? e.message : "Не удалось сохранить", { tone: "error" });
      return false;
    } finally {
      setSaving(false);
    }
  };
  return { saving, fields, save };
}

function Section({ id, title, hint, large, actions, children }: { id?: string; title: string; hint?: string; large?: boolean; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section id={id} className="rise scroll-mt-24 border-t border-line pt-8 first:border-t-0 first:pt-0">
      <div className="flex items-center justify-between gap-4">
        <h2 className={large ? "text-2xl font-bold" : "text-xl font-bold"}>{title}</h2>
        {actions}
      </div>
      {hint && <p className="mt-1 text-sm text-ink-2">{hint}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

/**
 * Section index: glides to the section instead of jumping, and follows the reading position — the section in
 * view is marked with a cinnabar bar that slides between items.
 */
function SettingsNav({ items }: { items: ReadonlyArray<readonly [string, string, string]> }) {
  const [active, setActive] = useState(items[0]?.[0] ?? "");
  useEffect(() => {
    const sections = items.map(([id]) => document.getElementById(id)).filter((el): el is HTMLElement => !!el);
    // The section whose top has passed a line a third down the screen is the one being read.
    const onScroll = () => {
      const line = window.innerHeight / 3;
      let current: string | undefined = sections[0]?.id;
      for (const el of sections) if (el.getBoundingClientRect().top <= line) current = el.id;
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) current = sections.at(-1)?.id;
      if (current) setActive(current);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [items]);
  const index = Math.max(0, items.findIndex(([id]) => id === active));
  return (
    <nav aria-label="Разделы настроек" className="hidden lg:sticky lg:top-24 lg:block lg:self-start">
      <ul className="relative flex flex-col gap-0.5">
        <span aria-hidden className="absolute left-0 top-0 h-11 w-[3px] rounded-full bg-shu transition-transform duration-300 ease-out" style={{ transform: `translateY(${index * 46}px)` }} />
        {items.map(([id, kanji, label]) => (
          <li key={id}>
            <a
              href={`#${id}`}
              aria-current={active === id ? "true" : undefined}
              onClick={(e) => {
                e.preventDefault();
                const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
                document.getElementById(id)?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
                history.replaceState(null, "", `#${id}`);
                setActive(id);
              }}
              className={clsx("group flex h-11 items-center gap-3 rounded-xl px-4 text-[15px] transition-colors hover:bg-ink/5", active === id ? "font-medium text-ink" : "text-ink-2 hover:text-ink")}
            >
              <span aria-hidden className={clsx("font-brush text-lg leading-none transition-colors", active === id ? "text-shu" : "text-shu/60 group-hover:text-shu")}>
                {kanji}
              </span>
              {label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function Settings({ me }: { me: Me }) {
  const { logout } = useSession();
  const toast = useToast();
  // Links like /settings#sizes land on the section once the page (rendered after the session loads) exists.
  // getElementById, not querySelector: a hash like "#1" or "#a:b" is not a valid selector and used to throw.
  useEffect(() => {
    try {
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (id) document.getElementById(id)?.scrollIntoView({ block: "start" });
    } catch {
      // A malformed %-escape in the hash: just stay at the top.
    }
  }, []);
  return (
    <div className="mx-auto max-w-[1280px] px-4 py-6 md:px-6 md:py-10">
      <div className="mb-8">
        <TitleWithKanji kanji="設定">
          <h1 className="rise text-4xl font-bold">Настройки</h1>
        </TitleWithKanji>
        <p className="rise mt-1 text-muted">
          @{me.username}
          {me.email ? ` · ${me.email}` : ""}
        </p>
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-10">
      <SettingsNav
        items={[
          ["profile", "名", "Профиль"],
          ["privacy", "隠", "Приватность профиля"],
          ["appearance", "装", "Карточки вещей"],
          ["phone", "電", "Телефон"],
          ["shipping", "便", "Доставка"],
          ["sizes", "寸", "Мои размеры"],
          ...(me.isBrand ? ([["bundle", "組", "Условия покупки"], ["journey", "道", "Путь покупателя"]] as const) : []),
          ...(me.isSeller || me.isBrand ? ([["notify", "便", "Уведомления на почту"]] as const) : []),
          ...(me.telegram?.available || me.telegram?.linked ? ([["telegram", "報", "Telegram"]] as const) : []),
          ["danger", "出", "Выход и удаление"],
        ]}
      />
      <div className="flex min-w-0 max-w-3xl flex-col gap-10">
      <ProfileSection me={me} />
      <PrivacySection />
      <AppearanceSection me={me} />
      <CurrencySection />
      <PhoneSection me={me} />
      <Section id="shipping" title="Доставка" hint="Основной адрес подставится при покупке, если продавец отправляет этой службой.">
        <ShippingSettings me={me} addressesOnly />
        <Link className="mt-5 inline-block font-medium text-indigo underline underline-offset-4" href="/settings/shipping#dispatch">
          Настройки отправки →
        </Link>
      </Section>
      <SizesSection me={me} />
      {me.isBrand && <><BundleSection me={me} /><Journey /></>}
      {(me.isSeller || me.isBrand) && <NotifyEmailSection me={me} Section={Section} />}
      <TelegramSection me={me} Section={Section} />
      {/* The only place to sign out (it is not in the account menu) and to delete the account. */}
      <AccountActions
        me={me}
        onLogout={async () => {
          try {
            await logout();
          } catch (e) {
            // No connection or the API is down: the session is still there, so say so instead of failing silently.
            toast(e instanceof ApiError ? e.message : "Не удалось выйти. Повторите", { tone: "error" });
            return;
          }
          window.location.replace(pocketHome()==="/telegram" ? "/telegram?signedOut=1" : "/");
        }}
      />
      <p className="text-sm text-ink-2">
        Как мы обращаемся с вашими данными — в{" "}
        <Link href="/privacy" className="font-medium text-ink underline underline-offset-4">
          Политике конфиденциальности
        </Link>
        .
      </p>
      </div>
      </div>
    </div>
  );
}

/** A row of exclusive choices drawn as cards (card style, theme); a choice may carry a small picture of itself. */
function Choices<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Array<[T, string, string, React.ReactNode?]>; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className={clsx("grid grid-cols-1 gap-2", options.length === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3")}>
      {options.map(([v, title, hint, picture]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={clsx(
            "flex items-start gap-4 rounded-2xl p-3.5 text-left transition-shadow",
            value === v ? "bg-indigo-soft shadow-[inset_0_0_0_1.5px_var(--indigo)]" : "bg-paper shadow-[inset_0_0_0_1px_var(--line-strong)] hover:shadow-[inset_0_0_0_1px_var(--line-control)]",
          )}
        >
          {picture}
          <span className="flex min-w-0 flex-col gap-1">
            <span className={clsx("text-[15px] font-semibold", value === v && "text-indigo")}>{title}</span>
            <span className="text-xs text-ink-2">{hint}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

/** A small drawing of an item card in one of the two styles: the photo with a price tag, or with the lines under it. */
function CardPicture({ detailed }: { detailed: boolean }) {
  return (
    <span aria-hidden className="block w-[76px] shrink-0">
      <span className="relative block aspect-[4/5] overflow-hidden rounded-[10px] bg-gradient-to-br from-skeleton to-line">
        {/* A tee, folded flat. */}
        <svg viewBox="0 0 40 50" className="absolute inset-0 size-full text-ink/15">
          <path d="M12 11 20 8l8 3 7 5-4 6-3-2v21H12V20l-3 2-4-6Z" fill="currentColor" />
        </svg>
        {!detailed && <span className="absolute bottom-1.5 left-1.5 h-3.5 w-7 rounded-[3px] bg-kraft" />}
      </span>
      {detailed && (
        <span className="mt-1.5 flex flex-col gap-[5px]">
          <span className="h-2.5 w-8 rounded-full bg-ink/75" />
          <span className="h-1.5 w-full rounded-full bg-ink/35" />
          <span className="h-1.5 w-2/3 rounded-full bg-ink/20" />
          <span className="flex items-center gap-1">
            <span className="size-2.5 rounded-full bg-shu/70" />
            <span className="h-1.5 w-6 rounded-full bg-ink/20" />
          </span>
        </span>
      )}
    </span>
  );
}

/**
 * How the site looks: the card style everywhere items are listed, and the theme («Васи» light / «Ёру» dark / as the
 * device) while it is on. Kept on this device and, with an account, in it (lib/prefs.ts).
 */
function AppearanceSection({ me }: { me: Me | null }) {
  const { prefs, set } = usePrefs();
  const cards: Array<["minimal" | "detailed", string, string, React.ReactNode]> = [
    ["minimal", "Минималистичные", "Фото и ценник; название, размер и кнопки появляются при наведении", <CardPicture key="m" detailed={false} />],
    ["detailed", "Подробные", "Цена, размер, название, состояние и продавец под каждым фото", <CardPicture key="d" detailed />],
  ];
  const themes: Array<[ThemeChoice, string, string]> = [
    ["system", "Как на устройстве", "Светлая днём, тёмная ночью — если так настроен телефон"],
    ["light", "Светлая", "Бумага васи и тушь"],
    ["dark", "Тёмная", "Ночная тушь, тёплая, не серая"],
  ];
  return (
    <>
      <Section id="appearance" title="Карточки вещей" hint={me ? undefined : "После входа выбор перейдёт в аккаунт"}>
        <Choices label="Карточки вещей" value={prefs.cardStyle} options={cards} onChange={(v) => void set({ cardStyle: v })} />
      </Section>
      {DARK_THEME_ENABLED && (
        <Section id="theme" title="Тема">
          <Choices label="Тема" value={prefs.theme} options={themes} onChange={(v) => void set({ theme: v })} />
        </Section>
      )}
    </>
  );
}

/** Валюта, в которой показывать цены: свой выбор или базовые BYN (курс — НБ РБ, lib/money.ts). */
function CurrencySection() {
  const { prefs, set } = usePrefs();
  const { currency, ratesNote, format } = useMoney();
  const rates = useRates();
  const native = useHydrated();
  const example = format(1000);
  const peek: CurrencyCode[] = prefs.peekCurrencies ?? ["USD", "RUB"];
  const togglePeek = (code: CurrencyCode, on: boolean) =>
    void set({ peekCurrencies: on ? [...peek, code] : peek.filter((c) => c !== code) });
  return (
    <Section id="currency" title="Валюта" hint={ratesNote ?? "Курс подтянется после открытия сайта"}>
      <div className="flex max-w-xs flex-col gap-1">
        {/* До гидрации — честный select: сервер не знает выбора устройства. */}
        <FloatingSelect
          value={currency}
          onChange={(e) => void set({ currency: e.target.value as UiPrefs["currency"] })}
          aria-label="Валюта цен"
        >
          <option value="BYN">{BYN_NAME}{native ? ` — ${format(1000)}` : ""}</option>
          {CURRENCIES.map((c) => (
            <option key={c.code} value={c.code}>
              {`${c.name} (${c.symbol})`}
            </option>
          ))}
        </FloatingSelect>
        {native && currency !== "BYN" && <p className="text-sm text-ink-2">Так будет выглядеть цена 1 000 BYN: {example}</p>}
      </div>
      <div className="mt-2 flex flex-col">
        <p className="text-[15px] font-medium">Валюты на ценнике</p>
        <p className="text-xs text-ink-2">Наведаясь на цену, видно её и в этих деньгах — по курсу. Белорусский рубль показывается всегда, если основная валюта другая.</p>
        <div className="mt-1 flex flex-col">
          {CURRENCIES.map((c) => (
            <Switch
              key={c.code}
              checked={peek.includes(c.code)}
              label={`${c.name} (${c.symbol})`}
              hint={native && peek.includes(c.code) && rates?.perByn[c.code] ? `≈ ${convertFormat(1000, rates.perByn[c.code], c)} за 1 000 BYN` : "Показывать рядом с основной ценой"}
              onChange={(v) => togglePeek(c.code, v)}
            />
          ))}
        </div>
      </div>
    </Section>
  );
}

/**
 * Profile: the photo, the nickname, the city and the «о себе» line — the fields the wardrobe page used to edit
 * inline with little pencils. One section, one «Сохранить»; verified brands can edit their public name too.
 */
function ProfileSection({ me }: { me: Me }) {
  const meta = useMeta();
  const { saving, fields, save } = useSave();
  const toast = useToast();
  const [username, setUsername] = useState(me.username);
  const [brandName, setBrandName] = useState(me.brandName ?? "");
  const [city, setCity] = useState(me.city ?? "");
  const [bio, setBio] = useState(me.bio ?? "");
  const [src, setSrc] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const close = () => {
    if (src) URL.revokeObjectURL(src);
    setSrc(null);
  };
  const uploadAvatar = async (file: File) => {
    setBusy(true);
    try {
      const photo = await uploadPhoto(file, undefined, undefined, "avatar");
      await save({ avatarId: photo.id }, "Фото профиля обновлено");
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Не получилось загрузить фото", { tone: "error" });
    } finally {
      setBusy(false);
    }
  };
  const submit = async () => {
    const nick = username.trim().toLowerCase().replace(/[^a-z0-9_]/g, "");
    if (nick !== me.username && !/^[a-z0-9_]{3,24}$/.test(nick)) {
      toast("Ник — латиница, цифры и _, от 3 до 24 символов", { tone: "error" });
      return;
    }
    await save(
      {
        ...(me.isBrand && brandName.trim() !== (me.brandName ?? "") ? { brandName: brandName.trim() } : {}),
        ...(nick !== me.username ? { username: nick } : {}),
        city: city.trim() || null,
        bio: bio.trim() || null,
      },
      "Профиль сохранён",
    );
  };
  const dirty = (me.isBrand && brandName.trim() !== (me.brandName ?? "")) || username !== me.username || city !== (me.city ?? "") || bio !== (me.bio ?? "");
  return (
    <Section
      id="profile"
      title="Профиль"
      large
      actions={
        <>
          {/* Сама аватарка — кнопка смены фото: больше прежней, стоит напротив заголовка. */}
          <button
            type="button"
            aria-label={me.avatar ? "Сменить фото" : "Загрузить фото"}
            disabled={busy}
            onClick={() => input.current?.click()}
            className={`shrink-0 rounded-full outline-offset-4 transition-opacity ${busy ? "opacity-60" : "hover:opacity-85"}`}
          >
            {me.avatar ? <Avatar username={me.username} avatar={me.avatar} ring className="size-20" /> : (
              <span aria-hidden className="grid size-20 -rotate-3 place-items-center rounded-full border-2 border-line bg-shu text-3xl font-bold uppercase text-[#f4efe6]">
                {me.username.slice(0, 1)}
              </span>
            )}
          </button>
          <input
            ref={input}
            type="file"
            accept="image/*"
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) setSrc(URL.createObjectURL(file));
            }}
          />
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <form className="flex flex-col gap-5" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <div className="grid grid-cols-2 gap-4">
            {me.isBrand && (
              <div className="col-span-2">
                <Field label="Название бренда" htmlFor="profile-brand" error={fields.brandName}>
                  <Input id="profile-brand" value={brandName} required minLength={2} maxLength={60} onChange={(e) => setBrandName(e.target.value)} />
                </Field>
              </div>
            )}
            <Field label="Ник" htmlFor="profile-username" hint="Латиница, цифры и _ — по нему вас находят" error={fields.username}>
              <Input id="profile-username" value={username} onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))} maxLength={24} autoComplete="username" spellCheck={false} />
            </Field>
            <Field label="Город" htmlFor="profile-city" hint="Показываем рядом с именем">
              <Select
                id="profile-city"
                value={city}
                onChange={setCity}
                options={[{ value: "", label: "Не указан" }, ...(meta?.cities ?? []).map((c) => ({ value: c, label: c }))]}
              />
            </Field>
          </div>
          <Field label="О себе" htmlFor="profile-bio" hint={`${bio.length}/160 · виден всем в гардеробе`}>
            <Textarea id="profile-bio" maxLength={160} value={bio} onChange={(e) => setBio(e.target.value)} className="min-h-20" placeholder="Пара слов о том, что вы продаёте" />
          </Field>
          <Button type="submit" loading={saving} disabled={!dirty} className="self-start">
            Сохранить
          </Button>
        </form>
      </div>
      {src && (
        <AvatarCropper
          key={src}
          src={src}
          open
          onClose={close}
          onSave={(file) => {
            close();
            void uploadAvatar(file);
          }}
        />
      )}
    </Section>
  );
}

/**
 * Settings → Профиль: кто что видит в обложке гардероба. Each switch hides one metric from the visitors —
 * by default everything is shown. The switches are the same as the Telegram notifications' ones.
 */
const HIDES: Array<{ key: "hideListingsCount" | "hideSoldCount" | "hideFollowers" | "hideRegistrationDate"; label: string; hint: string }> = [
  { key: "hideListingsCount", label: "Скрывать количество вещей", hint: "Чип «13 вещей» не увидит никто, кроме вас" },
  { key: "hideSoldCount", label: "Скрывать проданное", hint: "Чип «2 продано» будет виден только вам" },
  { key: "hideFollowers", label: "Скрывать подписчиков", hint: "Кто и сколько подписано — только ваша забота" },
  { key: "hideRegistrationDate", label: "Скрывать дату регистрации", hint: "Строка «на ichiba с июня 2026» исчезнет из профиля" },
];

function PrivacySection() {
  const { prefs, set } = usePrefs();
  return (
    <Section id="privacy" title="Приватность профиля" hint="Что из статистики гардероба видят другие посетители. Чипы пропадают и со страницы вещи тоже.">
      <div className="flex flex-col">
        {HIDES.map((h) => (
          <Switch key={h.key} checked={!!prefs[h.key]} label={h.label} hint={h.hint} onChange={(v) => void set({ [h.key]: v })} />
        ))}
      </div>
      <p className="text-xs text-muted">Настройка действует на этой устройстве и в вашем аккаунте — на всех устройствах сразу.</p>
    </Section>
  );
}

/**
 * The phone: the one profile field that stays in the settings — it is shown to the other side of a deal, not on the
 * page. The rest of the profile (photo, nickname, city, «о себе») lives in «Профиль» above.
 */
function PhoneSection({ me }: { me: Me }) {
  const { saving, fields, save } = useSave();
  const [phone, setPhone] = useState(me.phone ?? "");
  return (
    <Section id="phone" title="Телефон" hint="Покажем другой стороне только после подтверждения сделки">
      <form
        className="flex flex-col gap-3 sm:flex-row sm:items-start"
        onSubmit={(e) => {
          e.preventDefault();
          void save({ phone: phone || null }, phone ? "Телефон сохранён" : "Телефон убран");
        }}
      >
        <div className="min-w-0 flex-1">
          <div className="adorned-field relative rounded-2xl bg-paper">
            <IconPhone className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-ink-2" />
            <FloatingInput
              type="tel"
              autoComplete="tel"
              inputMode="tel"
              aria-label="Телефон"
              aria-invalid={!!fields.phone}
              aria-describedby={fields.phone ? "settings-phone-error" : undefined}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+375 29 123-45-67"
              className="h-14 rounded-2xl border text-[17px] tabular outline-none transition-colors"
            />
            {phone && (
              <button type="button" aria-label="Очистить" onClick={() => setPhone("")} className="absolute right-2 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full text-muted hover:bg-ink/5 hover:text-ink">
                <IconX className="size-4" />
              </button>
            )}
          </div>
          {fields.phone && <p id="settings-phone-error" className="mt-1.5 text-sm text-danger">{fields.phone}</p>}
        </div>
        <Button type="submit" loading={saving} disabled={phone === (me.phone ?? "")} className="h-14 shrink-0 px-6">
          Сохранить
        </Button>
      </form>
      <p className="mt-4 text-sm text-ink-2">
        Телефон нужен продавцу для связи о встрече или доставке.
      </p>
    </Section>
  );
}

const BODY: Array<{ key: keyof BodyMeasurements; label: string; hint: string; min: number; max: number }> = [
  { key: "chest", label: "Обхват груди", hint: "По самым выступающим точкам, лента горизонтально", min: 60, max: 170 },
  { key: "waist", label: "Обхват талии", hint: "По самой узкой части, не втягивая живот", min: 45, max: 170 },
  { key: "hips", label: "Обхват бёдер", hint: "По самым выступающим точкам ягодиц", min: 60, max: 180 },
  { key: "footLength", label: "Длина стопы", hint: "Встаньте на лист бумаги, от пятки до большого пальца", min: 18, max: 35 },
  { key: "height", label: "Рост", hint: "Без обуви", min: 120, max: 220 },
];

function SizesSection({ me }: { me: Me }) {
  const meta = useMeta();
  const { saving, fields, save } = useSave();
  const [sizes, setSizes] = useState<PreferredSizes>(me.sizes ?? {});
  const [body, setBody] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(me.bodyMeasurements ?? {}).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)])));
  const submit = () => {
    const bodyMeasurements: Record<string, number> = {};
    for (const b of BODY) {
      const v = Number(body[b.key]?.replace(",", "."));
      if (body[b.key] && Number.isFinite(v)) bodyMeasurements[b.key] = v;
    }
    void save({ sizes, bodyMeasurements: Object.keys(bodyMeasurements).length ? bodyMeasurements : null }, "Размеры сохранены — подсказки обновятся на всех вещах");
  };
  return (
    <Section id="sizes" title="Мои размеры" hint="По ним на каждой вещи мы подскажем, подойдёт ли она, и включим фильтр «Мой размер» в поиске. Видны только вам.">
      <div className="flex flex-col gap-5">
        {meta && <PreferredSizeFields meta={meta} sizes={sizes} onChange={setSizes} />}
        <div>
          <p className="text-sm font-medium">Замеры тела, см</p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {BODY.map((b) => (
              <Field key={b.key} label={b.label} htmlFor={`body-${b.key}`} hint={b.hint} error={fields[`bodyMeasurements.${b.key}`] ? `От ${b.min} до ${b.max} см` : undefined}>
                <Input id={`body-${b.key}`} inputMode="decimal" value={body[b.key] ?? ""} onChange={(e) => setBody((s) => ({ ...s, [b.key]: e.target.value.replace(/[^\d.,]/g, "").slice(0, 5) }))} placeholder="—" />
              </Field>
            ))}
          </div>
        </div>
        <Button loading={saving} className="self-start" onClick={submit}>
          Сохранить размеры
        </Button>
      </div>
    </Section>
  );
}

const presets = [
  { minItems: "3", percent: "5" },
  { minItems: "5", percent: "10" },
  { minItems: "7", percent: "15" },
];

function BundleSection({ me }: { me: Me }) {
  const { saving, fields, save } = useSave();
  const [tiers, setTiers] = useState(() => me.bundleDiscounts.map(t => ({ minItems: String(t.minItems), percent: String(t.percent) })));
  const [threshold, setThreshold] = useState(String(me.freeShippingFrom ?? ""));
  const [note, setNote] = useState(me.deliveryNote ?? "");
  const parsed: BundleTier[] = tiers.map(t => ({ minItems: Number(t.minItems), percent: Number(t.percent) }));
  const valid = parsed.every((t, i) => t.minItems >= 2 && t.minItems <= 10 && t.percent >= 1 && t.percent <= 50 &&
    (!i || (t.minItems > parsed[i-1].minItems && t.percent > parsed[i-1].percent)));
  const validSum = !threshold || (+threshold >= 1 && +threshold <= 1000000);
  const last = parsed.at(-1);
  return (
    <Section id="bundle" title="Условия покупки" hint="Скидка действует на все вещи вашей лавки в одном заказе. Применяется самая выгодная ступень.">
      <div className="space-y-5">
        <div>
          <h3 className="mb-3 text-lg font-bold">Скидка за комплект</h3>
          <div className="grid grid-cols-3 gap-2">
            {presets.map(p => {
              const active = tiers.find(t => t.minItems === p.minItems);
              return <button key={p.minItems} type="button" aria-pressed={!!active}
                disabled={!active && tiers.length === 3}
                onClick={() => setTiers(active ? tiers.filter(t => t !== active) : [...tiers, p].sort((a,b) => +a.minItems - +b.minItems))}
                className={clsx("rounded-2xl border py-3 text-center transition-colors disabled:opacity-40", active ? "aizome border-indigo text-white" : "border-line hover:border-indigo")}>
                <span className="block text-sm">От {p.minItems} шт.</span>
                <b className="tabular text-xl">−{active?.percent ?? p.percent}%</b>
              </button>;
            })}
          </div>
        </div>
        {tiers.map((t,i) => (
          <div key={i} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2">
            {(["minItems","percent"] as const).map(k => (
              <Field key={k} label={k === "minItems" ? "Вещей от" : "Скидка, %"} htmlFor={k+i}>
                <Input id={k+i} inputMode="numeric" value={t[k]} onFocus={e => e.target.select()}
                  onChange={e => setTiers(tiers.map((x,j) => i === j ? {...x, [k]: e.target.value.replace(/[^0-9]/g,"").slice(0,2)} : x))} />
              </Field>
            ))}
            <button type="button" className="grid size-10 place-items-center text-muted hover:text-danger" aria-label={"Удалить ступень " + (i+1)}
              onClick={() => setTiers(tiers.filter((_,j) => i !== j))}><IconX className="size-5" /></button>
          </div>
        ))}
        {tiers.length < 3 && (!last || (last.minItems < 10 && last.percent < 50)) &&
          <button type="button" className="text-sm font-medium text-indigo underline underline-offset-4" onClick={() =>
            setTiers([...tiers, { minItems: String(last ? last.minItems+1 : 2), percent: String(Math.min(50,(last?.percent ?? 0)+5)) }])}>+ Своя ступень</button>}
        {!valid && <p className="text-sm text-danger">Укажите от 2 до 10 вещей и от 1 до 50%. Количество и скидка должны расти с каждой ступенью.</p>}
        <h3 className="border-t border-line pt-5 text-lg font-bold">Доставка</h3>
        <Field label="Бесплатно от, BYN" htmlFor="free-from" hint="От этой суммы после скидок доставку оплачиваете вы. Оставьте поле пустым, чтобы убрать порог.">
          <Input id="free-from" inputMode="numeric" value={threshold} onChange={e => setThreshold(e.target.value.replace(/[^0-9]/g,"").slice(0,7))} />
        </Field>
        {!validSum && <p className="text-sm text-danger">Сумма от 1 до 1 000 000 BYN</p>}
        <Field label="Условия рядом с кнопкой покупки" htmlFor="dispatch-note" hint="Например, «Европочта от 4 BYN · отправляем за 1–2 дня». Только для вещей с доставкой.">
          <Textarea id="dispatch-note" rows={2} maxLength={120} value={note} onChange={e => setNote(e.target.value)} />
        </Field>
        {valid && validSum && <div className="pattern-shippo space-y-1 rounded-2xl bg-kraft/50 p-4 text-sm text-kraft-ink">
          <b>Покупатели увидят</b>
          {parsed.length > 0 && <p>Скидка за комплект · {tiersText(parsed)}</p>}
          {threshold && <p>Бесплатная доставка от {+threshold} BYN</p>}
          <p className="break-words">{note.trim() || "Службу доставки можно выбрать при оформлении."}</p>
        </div>}
        {Object.values(fields).map(msg => <p key={msg} className="text-sm text-danger">{msg}</p>)}
        <Button loading={saving} disabled={!valid || !validSum} onClick={() => void save({
          bundleDiscounts: parsed, freeShippingFrom: threshold ? +threshold : null, deliveryNote: note.trim() || null,
        }, "Условия покупки сохранены")}>Сохранить условия</Button>
      </div>
    </Section>
  );
}

type JourneyStats = {
  views: number | null; carts: number | null; favorites: number | null; checkouts: number | null;
  requests: number; accepted: number; completed: number; cancelled: number;
  average: number | null; buyers: number; repeat: number; bundles: number;
};

function Journey() {
  const [days, setDays] = useState(30);
  const { data, error, mutate } = useSWR<JourneyStats>("/stats/journey?days=" + days);
  return (
    <Section id="journey" title="Путь покупателя" hint="Действия в вашей лавке и судьба заказов, начатых за выбранный период.">
      <div className="mb-5 flex w-fit rounded-full bg-ink/5 p-1">
        {[7,30].map(n => <button key={n} type="button" aria-pressed={days === n} onClick={() => setDays(n)}
          className={clsx("rounded-full px-5 py-2 text-sm",days === n && "bg-indigo text-white")}>{n} дней</button>)}
      </div>
      {error ? <button onClick={() => void mutate()}>Не удалось загрузить. Повторить</button> : !data ? <Spinner /> : <>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {Object.entries({"Просмотры": data.views, "В избранное": data.favorites, "В корзину": data.carts, "Начали оформление": data.checkouts}).map(([name,count]) =>
            <div key={name}><dt className="text-sm text-ink-2">{name}</dt><dd className="tabular text-2xl font-bold">{count ?? 0}</dd></div>)}
        </dl>
        <p className="mt-2 text-xs text-muted">Учитываем повторные действия. Одно оформление может включать несколько вещей.</p>
        <div className="my-5 space-y-4 border-y border-line py-5">
          {Object.entries({"Получено заказов": data.requests, "Подтверждено": data.accepted, "Завершено": data.completed}).map(([name,n]) =>
            <div key={name}>
              <div className="mb-1 flex justify-between text-sm"><span>{name}</span><b className="tabular">{n}</b></div>
              <div className="h-1.5 overflow-hidden rounded-full bg-ink/10"><div className="h-full rounded-full bg-indigo" style={{width: (100*n/(data.requests || 1))+"%"}} /></div>
            </div>)}
          <p className="text-sm text-ink-2">{data.requests ? "Завершено " + Math.round(100*data.completed/data.requests) + "% заказов · отменено или отклонено " + data.cancelled : "За этот период заказов пока нет."}</p>
        </div>
        {data.completed > 0 && <dl className="mb-5 space-y-2 text-sm">
          {Object.entries({"Средний чек": Math.round(data.average ?? 0)+" BYN", "Продажи со скидкой за комплект":data.bundles,
            "Купили повторно за период": data.repeat+" из "+data.buyers}).map(([name,value]) =>
              <div key={name} className="flex justify-between gap-3"><dt>{name}</dt><dd className="shrink-0 font-semibold">{value}</dd></div>)}
        </dl>}
        <Link href="/sales/stats" className="text-sm font-medium text-indigo underline underline-offset-4">Статистика по вещам →</Link>
      </>}
    </Section>
  );
}

/** Sign out and delete the account side by side; deletion is confirmed in a dialog by typing the nickname. */
function AccountActions({ me, onLogout }: { me: Me; onLogout: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const { refresh } = useSession();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = () => (setOpen(false), setConfirm(""), setError(null));
  return (
    <div id="danger" className="rise flex scroll-mt-24 flex-wrap gap-3 border-t border-line pt-8">
      <Button variant="secondary" onClick={onLogout}>
        Выйти из аккаунта
      </Button>
      <Button variant="ghost" className="text-danger" onClick={() => setOpen(true)}>
        Удалить аккаунт
      </Button>
      <Modal open={open} onClose={close} title="Удалить аккаунт?">
        <p className="text-sm text-ink-2">Профиль, контакты, объявления, фото и видео, избранное, образы и статьи удалятся: с сайта — сразу, с сервера — в течение суток, из резервных копий — в течение 15 дней. Завершённые сделки и переписка останутся у второй стороны без вашего ника и без фото. Восстановить аккаунт нельзя.</p>
        <form
          className="mt-5 flex flex-col gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            try {
              await api("/users/me", { method: "DELETE", body: { confirm } });
              await refresh();
              toast("Аккаунт удалён");
              router.push(pocketHome());
            } catch (err) {
              setError(err instanceof ApiError ? (err.fields.confirm ?? err.message) : "Не удалось удалить аккаунт");
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label={`Введите ник @${me.username}, чтобы подтвердить`} htmlFor="delete-confirm" error={error ?? undefined}>
            <Input id="delete-confirm" autoComplete="off" spellCheck={false} autoCapitalize="none" value={confirm} onChange={(e) => setConfirm(e.target.value)} error={error ?? undefined} />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" variant="danger" loading={busy} disabled={confirm.replace(/^@/, "").toLowerCase() !== me.username.toLowerCase()}>
              Удалить навсегда
            </Button>
            <Button type="button" variant="ghost" onClick={close}>
              Отмена
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
