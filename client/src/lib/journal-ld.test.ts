import { EDITORIAL_AUTHOR } from "./journal-authors";
import { describe, expect, it } from "vitest";
import { assertArticleLd, articleCrumbs, articleLd, crumbsLd, faqLd } from "./journal-ld";
import { rubricBySlug } from "./journal-rubrics";
import type { Article } from "./journal";

/** A shape both article kinds produce; no real author, date or text is invented here beyond the sample's own. */
const sample: Article = {
  slug: "kak-prodat-kurtku",
  title: "Как продать куртку на ichiba",
  description: "Фотографии, замеры, цена и отправка: что указать в объявлении, чтобы вещь купили.",
  rubric: rubricBySlug("sell")!,
  author: { id: "team", name: "Редакция ichiba", role: "команда маркетплейса", bio: "Пишем о том, что видим в данных площадки.", kind: "team", links: [{ href: "/contacts", label: "Контакты" }] },
  publishedAt: "2026-12-16",
  updatedAt: "2026-12-17",
  cover: "/journal/kak-prodat-kurtku/cover.jpg",
  coverAlt: "Куртка на вешалке",
  tags: ["продажа"],
  catalog: [],
  summary: [],
  faq: [{ q: "Сколько ждать покупателя?", a: "Зависит от цены и сезона." }],
  related: [],
  draft: false,
  indexed: true,
  aiAssisted: false,
  minutes: 5,
  words: 900,
  community: false,
  body: "## Как это работает\nТекст.",
  headings: [{ id: "kak-eto-rabotaet", text: "Как это работает", depth: 2 }],
};

describe("articleLd", () => {
  it("carries every field Google's Article rich result needs", () => {
    const ld = articleLd(sample);
    expect(() => assertArticleLd(ld)).not.toThrow();
    expect(ld["@type"]).toBe("Article");
    expect(ld.headline).toBe(sample.title);
    expect(ld.datePublished).toBe("2026-12-16");
    expect(ld.dateModified).toBe("2026-12-17");
    expect(ld.mainEntityOfPage).toMatch(/\/journal\/kak-prodat-kurtku$/);
    expect(ld.image).toEqual(["http://localhost:3000/journal/kak-prodat-kurtku/cover.jpg"]);
  });

  it("accepts a full ISO timestamp with timezone (a reader's article)", () => {
    const ld = articleLd({ ...sample, publishedAt: "2026-12-16T09:30:00.000Z", updatedAt: "2026-12-17T21:00:00.000Z", cover: "https://media.example/x_1280.webp" });
    expect(() => assertArticleLd(ld)).not.toThrow();
    expect(ld.datePublished).toMatch(/^2026-12-16T\d{2}:\d{2}:\d{2}/);
    expect(ld.image).toEqual(["https://media.example/x_1280.webp"]);
  });

  it("names the author with a resolvable url and keeps the site as the publisher", () => {
    const ld = articleLd(sample);
    const author = ld.author as { "@type": string; name: string; url: string };
    expect(author.name).toBe("Редакция ichiba");
    expect(author.url).toMatch(/\/journal\/authors\/team$/);
    const publisher = ld.publisher as { name: string; logo: { url: string } };
    expect(publisher.name).toBe("ichiba");
    expect(publisher.logo.url).toMatch(/\/icon\.svg$/);
  });

  it("an organization author gets Organization, not Person", () => {
    const ld = articleLd({ ...sample, author: { ...sample.author, kind: "team" } });
    expect((ld.author as { "@type": string })["@type"]).toBe("Organization");
  });

  it("a missing headline fails the validation loudly", () => {
    const ld = articleLd({ ...sample, title: "" });
    expect(() => assertArticleLd(ld)).toThrow(/headline/);
  });
});

describe("crumbsLd / faqLd", () => {
  it("numbers breadcrumb items from 1 with absolute urls", () => {
    const ld = crumbsLd(articleCrumbs(sample)) as { itemListElement: Array<{ position: number; name: string; item?: string }> };
    expect(ld.itemListElement.map((i) => i.position)).toEqual([1, 2, 3, 4]);
    expect(ld.itemListElement[2]).toMatchObject({ name: "Продать", item: "http://localhost:3000/journal/sell" });
    expect(ld.itemListElement.at(-1)).toMatchObject({ name: sample.title });
  });

  it("mirrors the visible FAQ", () => {
    const ld = faqLd(sample.faq) as { mainEntity: Array<{ name: string }> };
    expect(ld.mainEntity).toHaveLength(1);
    expect(ld.mainEntity[0].name).toBe(sample.faq[0].q);
  });
});

it("credits the editorial writer without requiring a personal bio", () => {
  const ld = articleLd({ ...sample, author: EDITORIAL_AUTHOR, community: true });
  expect(ld.author).toMatchObject({
    "@type": "Person",
    name: "Адам Шеркауи",
    url: expect.stringMatching(/journal\/authors\/adam-sherkaui$/),
  });
});
