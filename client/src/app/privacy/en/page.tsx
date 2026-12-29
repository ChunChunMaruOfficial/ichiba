import { TitleWithKanji } from "@/components/sections";
import type { Metadata } from "next";
import Link from "next/link";
import { LEGAL } from "@/lib/legal";
import { og } from "@/lib/og";
import { LimitedUse, Section, Table } from "../parts";

// The policy changes with edits: an hour of revalidation, not a year of s-maxage (next.config also caps it).
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "What personal data ichiba collects, why, who it is shared with, how long it is kept and how you can control it.",
  alternates: { canonical: "/privacy/en", languages: { ru: "/privacy", en: "/privacy/en" } },
  openGraph: og("/privacy/en", { title: "ichiba Privacy Policy", description: "What personal data ichiba collects, why, who it is shared with, how long it is kept and how you can control it." }),
};

const SECTIONS = [
  ["general", "General"],
  ["data", "What data we process"],
  ["purposes", "Why and on what basis"],
  ["google", "Data received from Google"],
  ["ai", "Automated processing and AI"],
  ["sharing", "Who the data is shared with"],
  ["abroad", "Transfers abroad"],
  ["retention", "How long we keep personal data"],
  ["cookies", "Cookies and browser storage"],
  ["rights", "Your rights and how to use them"],
  ["security", "How we protect personal data"],
  ["changes", "Changes to this policy"],
  ["contacts", "Contacts"],
] as const;

export default function PrivacyEnPage() {
  return (
    <div className="mx-auto max-w-[1280px] px-4 py-8 md:px-6 md:py-12">
      <header className="max-w-3xl">
        <p className="text-sm text-muted">Last updated: {LEGAL.version}</p>
        <TitleWithKanji kanji="保護" className="mt-1">
          <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">Privacy Policy</h1>
        </TitleWithKanji>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
          This page explains in plain words what data about you the ichiba marketplace collects, what it is needed for, who we share it with and how you can control it. The policy is written in
          accordance with the Law of the Republic of Belarus of 7 May 2021 No. 99-З «On the Protection of Personal Data» (Закон «О защите персональных данных»). The Russian version at{" "}
          <Link href="/privacy" className="font-semibold text-ink underline">
            ichiba.by/privacy
          </Link>{" "}
          is the authoritative one; this translation is provided for convenience.
        </p>
      </header>

      <nav aria-label="Quick links" className="mt-4 flex max-w-3xl flex-wrap gap-x-4 gap-y-2 text-sm underline underline-offset-4">
        <a href="#google">Data received from Google</a>
        <a href="#retention">Data retention</a>
        <a href="#rights">Your rights</a>
        <a href="#security">Security</a>
        <a href="#contacts">Contact us</a>
      </nav>

      <aside className="mt-8 max-w-3xl rounded-3xl bg-surface p-5 md:p-6">
        <h2 className="font-semibold">The short version</h2>
        <ul className="mt-3 flex list-disc flex-col gap-1.5 pl-5 text-[15px] leading-relaxed text-ink-2">
          <li>An account needs only a nickname and an e-mail address. We do not collect passport data; card details are entered on the bank&apos;s page — we never see them.</li>
          <li>A phone number is optional. If you give one, only the other side of a deal sees it — and only after the seller confirms the deal.</li>
          <li>Listing photos and texts are checked by AI (Google, Mistral, Z.ai) — for autofill, hints and fraud protection.</li>
          <li>We do not sell your data and we do not run advertising trackers.</li>
          <li>
            You can delete your account in the{" "}
            <Link href="/settings#danger" className="font-medium text-ink underline underline-offset-4">
              settings
            </Link>{" "}
            — contacts and profile are erased immediately.
          </li>
        </ul>
      </aside>

      <div className="mt-10 grid grid-cols-1 gap-10 md:grid-cols-[minmax(0,1fr)_16rem] lg:gap-16">
        <article className="flex max-w-3xl flex-col gap-10">
          <Section id="general" n={1} title="General">
            <p>
              The personal data operator is <b>LLC «Dioxoid Digital» (ООО «Диоксоид Диджитал»), UNP 193959903, legal address: {LEGAL.address}</b> (hereinafter — «we», «the operator»). For any
              question about personal data, write to{" "}
              <a href={`mailto:${LEGAL.email}`} className="font-semibold text-ink underline">
                {LEGAL.email}
              </a>
              .
            </p>
            <p>The policy covers the ichiba website and all of its services: listings, deals, chat, auctions, notifications and the Telegram bot. You may use ichiba from the age of 16. The rules of using the platform are set out in the Terms of Service.</p>
            <p>Personal data is any information that relates to you and identifies you: nickname, e-mail, phone number, correspondence, photos if you are in them.</p>
          </Section>

          <Section id="data" n={2} title="What data we process">
            <Table
              rows={[
                ["Account", "Nickname; e-mail; contact phone number — if you gave one; password — only as an irreversible hash, if you set one; a Google or Telegram identifier if you sign in with them; the date and version of your consent."],
                ["Profile", "City, the «about me» text, your clothing sizes and body measurements (optional — for «does it fit» hints), bundle-discount settings."],
                ["Listings", "Photos and descriptions of items, prices, hand-over options, auction terms. When a photo is uploaded its service metadata (EXIF), including geolocation, is removed."],
                ["Deals", "Contents, prices and statuses of deals; delivery method; the recipient's name, delivery address and phone number; a note to the seller; tracking number."],
                ["Payments and payouts", "Amount, status and number of the payment, payment method and the last digits of the card — reported by the bank or payment service; refunds. For sellers — the details needed to pay out proceeds under the consignment agreement (name, UNP, account or card), payout history and consignment reports."],
                ["Communication", "Chat messages (before a deal is confirmed — with contacts already masked and the kind of masked contact noted: phone, e-mail, link or nickname; the masked contact itself is not stored), price offers, bids and auto-bid limits (only you see the limit), reviews and replies to them, complaints."],
                ["Activity", "Favourites, follows, collections, cart, item views and swipes, photo zooms, time spent on an item page, which items the feed showed you — for recommendations and for the seller's anonymised statistics (how many times an item was viewed, without saying by whom)."],
                ["Enquiries", "Name, e-mail and the text of a complaint or enquiry sent through the site's form, its subject and our reply."],
                ["Technical data", "Session cookies; IP address — kept only in RAM to protect against password and code guessing, never written to the database; a log of AI requests (which model and what it answered, without contacts)."],
                ["Visit statistics — only with your permission", "Which pages you open, clicks and scrolling, interaction recordings in the catalogue with text and images masked, device and browser, approximate city from your IP address. Collected by Yandex Metrica, Google Analytics and Microsoft Clarity through their cookies — only if you pressed «Allow» in cookie settings."],
              ]}
            />
            <p>
              <b>We do not collect:</b> passport details, full card numbers or CVV codes (they are entered on the bank&apos;s page; if a card number is written in chat it is masked automatically), special categories of personal data (health, beliefs, etc.).
            </p>
          </Section>

          <Section id="purposes" n={3} title="Why and on what basis">
            <Table
              rows={[
                ["Registration and sign-in", "Create an account, confirm the e-mail with a code, sign in. Basis — the contract: the terms of service you accept when creating an account."],
                ["Visit statistics", "Understand which pages and features work well and where people get stuck, so we can improve the site. Basis — your consent to analytics cookies; you can withdraw it at any time in «Cookie settings» at the bottom of the page."],
                ["Running the platform", "Publish listings, carry out deals and auctions, run the chat, show notifications on the site. E-mails are sent with sign-in and password-reset codes and, if you linked an e-mail in the settings, with deal notifications. Basis — the contract (terms of service)."],
                ["Handling enquiries", "Register a complaint or enquiry, e-mail you its copy with a number and our reply, look into a seller or a deal. Basis — legislation on enquiries and on consumer protection."],
                ["Payment, delivery and accounting", "Take payment under the sale agreement, hold it until the item is received, pay the item's owner under the consignment agreement or refund the buyer; arrange delivery; keep accounting and tax records and prepare consignment reports. Basis — the contract (terms of service and consignment agreement) and the requirements of the law."],
                ["Safety", "Listing moderation, fraud protection in chat, automatic masking of contacts in messages before a deal is confirmed, handling complaints and disputes. Basis — the contract (the «Deals» and «Moderation» sections of the terms of service)."],
                ["Hints and recommendations", "The «for you» picks, price and size hints, bargaining advice, seller statistics. Basis — the contract (terms of service): this is part of the service you use."],
                ["Legal requirements", "Answering requests from state bodies in the cases and under the procedure established by law."],
              ]}
            />
            <p>We do not use your data for third-party advertising and we do not sell it.</p>
          </Section>

          <Section id="google" n={4} title="Data received from Google">
            <p>
              If you sign in with the «Sign in with Google» button, we receive from Google only the profile details a sign-in needs: <b>your e-mail address, name and profile photo</b>, plus the technical Google account identifier we use to tell users apart. We use them for a single purpose — to create your ichiba account and let you onto the platform.
            </p>
            <p>
              Nothing more: we do not get access to your Gmail, Drive, Maps, Calendar or other Google services; we never publish or send anything on your behalf; your Google password is never shared with us — Google itself confirms the sign-in. We make no requests to data beyond the profile (access is «sign-in only»).
            </p>
            <p>
              Storage and protection: the e-mail, name, photo and Google identifier are stored with the account in a database on a server in Belarus and are protected by the same measures as the rest of the account data (HTTPS, staff access limited to what their tasks need, passwords and codes kept only as hashes — see sections 8 and 11).
            </p>
            <p>
              Sharing: we <b>do not sell</b> the data received from Google and do not pass it to third parties for advertising. Google acts as a processor only during the sign-in itself (sections 6 and 7 cover transfers and their bases).
            </p>
            <p>
              Retention — as long as the account exists (section 8). You can delete this data together with the account: in the{" "}
              <Link href="/settings#danger" className="font-medium text-ink underline underline-offset-4">
                settings
              </Link>{" "}
              or by a request to <b>{LEGAL.email}</b> — how to exercise the right is described in section 10.
            </p>
            <p>Our use of information received from Google complies with the <LimitedUse lang="en" />: the data is used only for sign-in and running the account, is not transferred to third parties except for that purpose, and is not used for advertising.</p>
          </Section>

          <Section id="ai" n={5} title="Automated processing and AI">
            <p>Some features work with the help of artificial intelligence models. We send them only what a given task needs:</p>
            <ul>
              <li>listing photos and texts — to autofill the listing, check photos, suggest a price and moderate;</li>
              <li>search queries — to turn a phrase into filters;</li>
              <li>the bargaining terms for a particular item — to advise «accept, decline, or counter-offer»;</li>
              <li>suspicious chat messages together with a few previous ones — to warn about fraud.</li>
            </ul>
            <p>
              Besides that, every chat message is checked automatically, before a deal is confirmed, against the rules (no AI and no people involved) for phone numbers, e-mails, nicknames and links. What is found is removed from the text before it is even saved: the original contact is not stored and is seen neither by the other person nor by us. If five such messages from one user pile up in a week, a moderator gets a flag with the number of messages; a human decides on any measures.
            </p>
            <p>We do not pass your phone number, e-mail or password to the models. But a listing or message text may contain things you wrote yourself — keep that in mind.</p>
            <p>Automated moderation may refuse to publish a listing if it breaks the rules (for example, contacts in the description, or the photo does not look like the item). You will see the reason, can fix the listing and submit it again. Takedowns of published listings and account blocks are decided by a human moderator and can be appealed.</p>
          </Section>

          <Section id="sharing" n={6} title="Who the data is shared with">
            <ul>
              <li>
                <b>Other users.</b> Everyone sees your nickname, wardrobe, listings, reviews and rating. The phone number and delivery address are seen only by the other side of a deal, after it is confirmed.
              </li>
              <li>
                <b>Processors</b> that help us operate under contract and only to the extent needed: OOO «Nadyozhnye Programmy» (hoster.by, Belarus) — hosting of the site, application server, database and photo storage, sending confirmation codes and service e-mails; Cloudflare — backups of the database and photos; Google — sign-in with Google and the Gemini models; Telegram — sign-in with Telegram (your Telegram ID, name and nickname) and, if you connected the bot, notifications in it (texts of deal, price-offer and message notifications); Mistral AI and Z.ai — AI models; OOO «Yandex» (Yandex Metrica), Google (Google Analytics) and Microsoft (Clarity) — visit statistics, only if you allowed it.
              </li>
              <li>
                <b>The bank or payment service</b> — payment and refund data, to take payment and settle with the item&apos;s owner.
              </li>
              <li>
                <b>Delivery services</b> (Belpochta, Evropochta, CDEK — as they are connected) — the recipient&apos;s and sender&apos;s name, phone number and address, for that one shipment only.
              </li>
              <li>
                <b>State bodies</b> — only on a lawful request, plus the information we must report under tax and accounting law.
              </li>
            </ul>
          </Section>

          <Section id="abroad" n={7} title="Transfers abroad">
            <p>Some processors are located outside Belarus, so data may be transferred to:</p>
            <Table
              rows={[
                ["European Union", "Cloudflare, Inc. (USA) — backups of the database and photos in the R2 storage («West Europe» region). The site itself, the application server, the database and the photos are hosted in Belarus."],
                ["USA", "Google LLC — sign-in with Google, the Gemini models, Google Analytics. Microsoft Corporation — Clarity. Statistics only with your consent."],
                ["Russia", "OOO «Yandex» — Yandex Metrica, only with your consent to analytics cookies."],
                ["France (EU)", "Mistral AI — AI models."],
                ["UAE", "Telegram FZ-LLC — sign-in with Telegram (Telegram ID, name, nickname and profile photo) and notifications in the bot, if you connected it."],
                ["Singapore, China", "Z.ai (Zhipu AI) — the GLM models."],
              ]}
            />
            <p>
              An adequate level of protection for the rights of personal data subjects is ensured in the member states of the European Union and in Russia (the list is approved by the order of the National Centre for Personal Data Protection of 15 November 2021 No. 14) and is not ensured in the USA, the UAE, Singapore or China. This means that if something goes wrong it can be harder to defend your rights there, and state bodies&apos; access to data is regulated differently than in Belarus. We transfer the minimum of data and do so on the basis of your consent, which you give when creating an account. You can withdraw it at any time by writing to us or deleting your account; without these processors the platform cannot work, so after a withdrawal the account is deleted.
            </p>
          </Section>

          <Section id="retention" n={8} title="How long we keep personal data">
            <Table
              rows={[
                ["Account and profile", "As long as the account exists."],
                ["After an account is deleted", "Nickname, e-mail, phone number, password, profile, measurements, favourites, follows, notifications, looks, journal articles and brand questionnaires are deleted immediately. Photos and videos — all of them, including photos of sold items, the avatar and chat media — are unpublished immediately, and the files and the photo-search data built from them are deleted from the server within 24 hours. Deals, correspondence and reviews stay with the other party in anonymised form: the nickname becomes «deleted_…», contacts and addresses are erased, item photos are gone."],
                ["Backups", "Database backups are kept for 14 days; photo and video backups — while the file exists on the server plus 13 days after its deletion. So across all backups deleted data is gone within 15 days."],
                ["Confirmation codes", "Up to 24 hours."],
                ["AI request log", "90 days."],
                ["Read notifications", "180 days."],
                ["Views and swipes for recommendations", "12 months."],
                ["Which items the feed showed (without opening)", "14 days."],
                ["Payments, payouts and consignment reports", "As long as accounting and tax law requires — including after the account is deleted."],
              ]}
            />
            <p>Deletion on these timelines runs automatically every day.</p>
          </Section>

          <Section id="cookies" n={9} title="Cookies and browser storage">
            <p>
              By continuing to use this site you accept essential cookies for sign-in, security and the shopping cart. Continued use does not imply permission for analytics. <b>Analytics</b> cookies of Yandex Metrica, Google Analytics and Microsoft Clarity are set only after you press «Allow» in cookie settings. There are no advertising trackers.
            </p>
            <Table
              rows={[
                ["Search analytics", "With analytics consent, we record search terms, filters, result counts, the first product opened and optional feedback. Records exclude account IDs and photos. We retain them for 90 days with daily cleanup."],
                ["ichiba_token", "The sign-in cookie: inaccessible to scripts (httpOnly), kept for 30 days or until sign-out."],
                ["ichiba_admin", "Moderators only: the moderation-area sign-in cookie, kept for 8 hours."],
                ["ichiba:recent-searches", "Browser storage: recent search queries — on your device only."],
                ["ichiba:guest-skips", "Browser storage: which items you swiped past without signing in — so they are not shown again."],
                ["ichiba:consent", "Browser storage: your choice in cookie settings — whether statistics are allowed."],
                ["_ym_*", "Only with your permission: Yandex Metrica cookies — to tell a repeat visit from a new one and count the session; kept up to 1 year."],
                ["_clck, _clsk", "Only with your permission: Microsoft Clarity ties catalogue views into a session. Advertising storage is off."],
                ["_ga, _ga_*", "Only with your permission: Google Analytics cookies — the same for Google; kept up to 2 years."],
              ]}
            />
            <p>You can change your choice at any time: the «Cookie settings» link in the site footer or Pocket settings. If you declined, the analytics cookies already set can be removed in your browser settings.</p>
            <p>Pocket remembers your buying or selling mode and when you last viewed likes. Ichiba verifies ALTCHA registration checks on its server and keeps the check identifier for up to six minutes to prevent reuse.</p>
            <p>The sign-in buttons for Google and Telegram load the scripts of those services, which may set their own cookies under their rules.</p>
          </Section>

          <Section id="rights" n={10} title="Your rights and how to use them">
            <ul>
              <li>get information about the processing of your data — we answer within 5 business days;</li>
              <li>correct your data — most of it can be changed in the settings, the rest on request, within 15 days;</li>
              <li>withdraw consent and demand that processing stop and the data be deleted — delete the account in the settings or write to us, within 15 days;</li>
              <li>once a year, free of charge, get the list of whom your data was shared with — within 15 days;</li>
              <li>appeal our actions to the National Centre for Personal Data Protection of the Republic of Belarus or to a court.</li>
            </ul>
            <p>
              To exercise a right, write to <b>{LEGAL.email}</b> from the address linked to your account, or file a written application at the operator&apos;s legal address: {LEGAL.address}. Withdrawing consent does not affect the lawfulness of processing before the withdrawal; without consent we cannot keep providing the service, so the account will be deleted.
            </p>
          </Section>

          <Section id="security" n={11} title="How we protect personal data">
            <ul>
              <li>the connection to the site is encrypted (HTTPS);</li>
              <li>passwords are stored only as hashes, confirmation codes too; the number of input attempts is limited;</li>
              <li>the sign-in cookie is inaccessible to page scripts; sessions of blocked and deleted accounts are terminated;</li>
              <li>EXIF data with geolocation is removed from photos; card numbers in chat are masked;</li>
              <li>staff access to data is limited to moderation and support tasks.</li>
            </ul>
          </Section>

          <Section id="changes" n={12} title="Changes to this policy">
            <p>We may update the policy — for example, when new features appear. The edition date is shown at the top of the page. We will warn you in advance about significant changes on the site. Current version: {LEGAL.version}.</p>
          </Section>

          <Section id="contacts" n={13} title="Contacts">
            <p>
              <b>LLC «Dioxoid Digital» (ООО «Диоксоид Диджитал»)</b>
              <br />
              UNP 193959903
              <br />
              Legal address: {LEGAL.address}
              <br />
              <a href={LEGAL.phone.href} className="underline">
                {LEGAL.phone.shown}
              </a>
              , {LEGAL.hours.shown}
              <br />
              The person responsible for internal control of personal data processing can be reached at{" "}
              <a href={`mailto:${LEGAL.email}`} className="underline">
                {LEGAL.email}
              </a>
            </p>
          </Section>
        </article>

        <nav aria-label="Contents" className="hidden md:block">
          <div className="sticky top-24">
            <p className="text-sm font-semibold">Contents</p>
            <ol className="mt-3 flex flex-col gap-1.5 text-sm">
              {SECTIONS.map(([id, label], i) => (
                <li key={id}>
                  <a href={`#${id}`} className="text-ink-2 hover:text-ink hover:underline">
                    <span className="tabular mr-1.5 text-muted">{i + 1}.</span>
                    {label}
                  </a>
                </li>
              ))}
            </ol>
          </div>
        </nav>
      </div>
    </div>
  );
}
