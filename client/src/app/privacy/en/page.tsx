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
    <div className="page-standard py-8 md:py-12">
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
          <li>You pay the seller directly. For ERIP orders the seller reviews the receipt you send.</li>
          <li>Delivery requires contact details and an address or pickup point. The seller and carrier may receive these details.</li>
          <li>Listing photos and texts are checked by AI (Google, Mistral, Z.ai) — for autofill, hints and fraud protection.</li>
          <li>We do not sell your data and we do not run advertising trackers.</li>
          <li>
            You can delete your account in the{" "}
            <Link href="/settings#danger" className="font-medium text-ink underline underline-offset-4">
              settings
            </Link>{" "}
            once active deals and auctions with your bids are over. See section 8 for records that remain.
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
                ["Orders and shipping", "Items, price, status, comments, tailoring measurements, sender and recipient details, phones, addresses, pickup points, parcel details, shipping cost allocation, tracking number and history. Addresses are also saved in the shipping profile."],
                ["ERIP", "Seller link or service path, receipt image in chat, review status and seller response. Receipts may show names, amounts, dates, transaction references and bank details. Hide unnecessary details before sending."],
                ["Communication", "Attachments, shared locations, assistant conversations, private wardrobe notes, brand applications and supporting files. Chat messages (before a deal is confirmed — with contacts already masked and the kind of masked contact noted: phone, e-mail, link or nickname; the masked contact itself is not stored), price offers, bids and auto-bid limits (only you see the limit), reviews and replies to them, complaints."],
                ["Activity", "Favourites, follows, collections, cart, item views and swipes, photo zooms, time spent on an item page, which items the feed showed you — for recommendations and for the seller's anonymised statistics (how many times an item was viewed, without saying by whom)."],
                ["Enquiries", "Name, e-mail and the text of a complaint or enquiry sent through the site's form, its subject and our reply."],
                ["Technical data", "Session cookies, device identifiers, IP address for abuse prevention, AI request and output logs."],
                ["Visit statistics — only with your permission", "Which pages you open, clicks and scrolling, interaction recordings in the catalogue with text and images masked, device and browser, approximate city from your IP address. Collected by Yandex Metrica, Google Analytics and Microsoft Clarity through their cookies — only if you pressed «Allow» in cookie settings."],
              ]}
            />
            <p>
              Keep passwords, full card numbers, security codes, passport and health data out of chats and attachments. Text filtering cannot reliably hide such details in images.
            </p>
          </Section>

          <Section id="purposes" n={3} title="Why and on what basis">
            <Table
              rows={[
                ["Registration and sign-in", "Create an account, confirm the e-mail with a code, sign in. Basis — the contract: the terms of service you accept when creating an account."],
                ["Visit statistics", "Understand which pages and features work well and where people get stuck, so we can improve the site. Basis — your consent to analytics cookies; you can withdraw it at any time in «Cookie settings» at the bottom of the page."],
                ["Running the platform", "Publish listings, carry out deals and auctions, run the chat, show notifications on the site. E-mails are sent with sign-in and password-reset codes and, if you linked an e-mail in the settings, with deal notifications. Basis — the contract (terms of service)."],
                ["Handling enquiries", "Register a complaint or enquiry, e-mail you its copy with a number and our reply, look into a seller or a deal. Basis — legislation on enquiries and on consumer protection."],
                ["Order fulfilment", "Under the user agreement we share order details and tailoring measurements with the seller, display the receipt and review status to the parties, save addresses and assist with shipping quotes, registration and tracking. ichiba does not collect payments."],
                ["Safety", "Listing moderation, fraud protection in chat, automatic masking of contacts in messages before a deal is confirmed, handling complaints and disputes. Basis — the contract (the «Deals» and «Moderation» sections of the terms of service)."],
                ["Hints and recommendations", "The «for you» picks, price and size hints, bargaining advice, seller statistics. Basis — the contract (terms of service): this is part of the service you use."],
                ["Seller verification", "Review brand and shop documents to process applications and meet statutory and contractual duties."],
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
              Besides that, every chat message is checked automatically, before a deal is confirmed, for phone numbers, e-mails, nicknames and links. What is found is removed from the text before it is even saved: the original contact is not stored and is seen neither by the other person nor by us. If five such messages from one user pile up in a week, a moderator gets a flag with the number of messages; a human decides on any measures.
            </p>
            <p>Assistant queries, messages and images can contain personal information. Avoid unnecessary details. Photo search processes images and their vector representations.</p>
            <p>Automated moderation may refuse to publish a listing if it breaks the rules (for example, contacts in the description, or the photo does not look like the item). You will see the reason, can fix the listing and submit it again. Takedowns of published listings and account blocks are decided by a human moderator and can be appealed.</p>
          </Section>

          <Section id="sharing" n={6} title="Who the data is shared with">
            <ul>
              <li>
                <b>Users.</b> Nicknames, published listings, reviews and ratings may be public. Private wardrobe entries are not published. Sellers receive order details including measurements for tailoring. Contact and delivery details become available for handover after confirmation.
              </li>
              <li>
                <b>Service providers</b> depending on the features used: OOO «Nadyozhnye Programmy» (hoster.by, Belarus) — hosting of the site, application server, database and photo storage, sending confirmation codes and service e-mails; Cloudinary — media storage and delivery if enabled; Cloudflare — backups of the database and photos; Google — sign-in with Google and the Gemini models; Telegram — sign-in with Telegram (your Telegram ID, name and nickname) and, if you connected the bot, notifications in it (texts of deal, price-offer and message notifications); Mistral AI and Z.ai — AI models; OOO «Yandex» (Yandex Metrica), Google (Google Analytics) and Microsoft (Clarity) — visit statistics, only if you allowed it.
              </li>
              <li>
                <b>Seller and reviewers.</b> Your ERIP receipt appears in the order chat. Moderators may access the conversation in a dispute. You pay through your bank using the seller’s details.
              </li>
              <li>
                <b>Carriers.</b> CDEK may receive route and parcel details before checkout for pickup searches and quotes. Shipment registration sends names and phone numbers of both parties, service points, courier destination address where applicable, order and item details, values, weight and dimensions. Tracking uses the shipment ID. For manual shipping the seller supplies the necessary details to the chosen carrier, such as Belpochta or Evropochta.
              </li>
              <li>
                <b>Maps.</b> When a map loads, the tile provider (OpenStreetMap by default) receives the IP address and requested map area. A location you share is stored in the chat and shown to the recipient.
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
                ["Russia", "CDEK — shipping quotes, registration and tracking. OOO «Yandex» — Yandex Metrica, only with your consent to analytics cookies."],
                ["France (EU)", "Mistral AI — AI models."],
                ["UAE", "Telegram FZ-LLC — sign-in with Telegram (Telegram ID, name, nickname and profile photo) and notifications in the bot, if you connected it."],
                ["Singapore, China", "Z.ai (Zhipu AI) — the GLM models."],
              ]}
            />
            <p>
              Access rules and remedies may differ abroad. Transfers to countries without adequate protection require a legal basis under Belarusian law. Where consent is requested it can be withdrawn as described in section 10. Analytics cookies are controlled separately.
            </p>
          </Section>

          <Section id="retention" n={8} title="How long we keep personal data">
            <Table
              rows={[
                ["Account and profile", "As long as the account exists."],
                ["Account deletion", "We clear the profile, address book, measurements, shared coordinates and recipient contact fields in orders. A technical alias replaces the nickname. Media are unpublished and queued for cleanup. Deal history, ERIP status, reviews and chat text may remain, including details you typed. Deletion does not remove seller or carrier copies."],
                ["Backups", "Database backups are kept for 14 days; photo and video backups — while the file exists on the server plus 13 days after its deletion. So across all backups deleted data is gone within 15 days."],
                ["Confirmation codes", "Up to 24 hours."],
                ["AI request log", "90 days."],
                ["Read notifications", "180 days."],
                ["Views and swipes for recommendations", "12 months."],
                ["Which items the feed showed (without opening)", "14 days."],
                ["Service email queue", "Sent and failed entries are scheduled for deletion 30 days after creation."],
              ]}
            />
            <p>Technical cleanup runs daily. Contact {LEGAL.email} about retention of a specific order, receipt or complaint.</p>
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
              <li>withdraw consent and request cessation and deletion where applicable. The review period is 15 days;</li>
              <li>once a year, free of charge, get the list of whom your data was shared with — within 15 days;</li>
              <li>appeal our actions to the National Centre for Personal Data Protection of the Republic of Belarus or to a court.</li>
            </ul>
            <p>
              For requests under Articles 10–13 of Law No. 99-З, send a signed paper application to {LEGAL.address} or an electronic document with a digital signature. Include your full name, address, date of birth, request and identification details where required by law. Contact <b>{LEGAL.email}</b> for guidance. Withdrawal does not affect past processing or processing on another lawful basis.
            </p>
          </Section>

          <Section id="security" n={11} title="How we protect personal data">
            <ul>
              <li>the connection to the site is encrypted (HTTPS);</li>
              <li>passwords are stored only as hashes, confirmation codes too; the number of input attempts is limited;</li>
              <li>the sign-in cookie is inaccessible to page scripts; sessions of blocked and deleted accounts are terminated;</li>
              <li>EXIF data with geolocation is removed from photos; detected card numbers in chat text are masked;</li>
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
