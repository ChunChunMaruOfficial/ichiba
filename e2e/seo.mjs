import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";

// Run against a local production build and a populated catalogue. The deck renderer uses the same Playwright installation.
const require = createRequire(process.env.PLAYWRIGHT_REQUIRE_FROM || join(homedir(), ".mcp-tools/ux/package.json"));
const { chromium } = require("playwright");
const baseURL = process.env.E2E_WEB || "http://localhost:3100";
const category = process.env.E2E_CATEGORY || "/c/outerwear";
const slogan = "всё, что тебе идёт";
const homeTitle = `ichiba — ${slogan}`;
const homeDescription = "Маркетплейс одежды, обуви и аксессуаров в Беларуси. Покупайте у брендов и магазинов или продавайте вещи из своего гардероба в разделе “Вторичка”";
let browser;

before(async () => {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
});
after(async () => { await browser?.close(); });

// The same assertions run on the HTTP document and on the DOM after the browser has loaded the page.
async function open(page, path) {
  const response = await page.goto(new URL(path, baseURL).href);
  assert.equal(response.status(), 200, path);
  const source = await response.text();
  const snapshots = [];
  for (const html of [source, null]) {
    snapshots.push(await page.evaluate((html) => {
      const doc = html === null ? document : new DOMParser().parseFromString(html, "text/html");
      const content = (selector) => Array.from(doc.querySelectorAll(selector), (node) => node.content);
      return {
        title: Array.from(doc.getElementsByTagNameNS("http://www.w3.org/1999/xhtml", "title"), (node) => node.textContent),
        description: content('meta[name="description"]'),
        ogTitle: content('meta[property="og:title"]'),
        ogDescription: content('meta[property="og:description"]'),
        twitterTitle: content('meta[name="twitter:title"]'),
        twitterDescription: content('meta[name="twitter:description"]'),
        canonical: Array.from(doc.querySelectorAll('link[rel="canonical"]'), (node) => node.href),
        robots: content('meta[name="robots"]'),
        h1: Array.from(doc.querySelectorAll("main h1"), (node) => node.textContent),
        footer: doc.querySelector("footer")?.textContent,
        main: doc.querySelector("main")?.textContent,
        schema: Array.from(doc.querySelectorAll('script[type="application/ld+json"]')).flatMap((node) => JSON.parse(node.textContent)),
      };
    }, html));
  }
  return snapshots;
}

test("home identity in the HTTP document, browser and feed fallback", async () => {
  const page = await browser.newPage();
  try {
    for (const path of ["/", "/?filters=1"]) {
      for (const data of await open(page, path)) {
        for (const key of ["title", "ogTitle", "twitterTitle"]) assert.deepEqual(data[key], [homeTitle], key);
        for (const key of ["description", "ogDescription", "twitterDescription"]) assert.deepEqual(data[key], [homeDescription], key);
        assert.deepEqual(data.h1, ["Маркетплейс одежды, обуви и аксессуаров в Беларуси"]);
        assert.ok(data.footer.includes(slogan));
        assert.ok(!data.main.includes(slogan));
        assert.equal(data.schema.find((entry) => entry["@type"] === "WebSite")?.name, "ichiba");
        assert.doesNotMatch(JSON.stringify(data), /открытых гардеробов/i);
        assert.equal(data.canonical.length, 1);
        assert.equal(new URL(data.canonical[0]).pathname, "/");
      }
    }
    const [fallback] = await open(page, "/sell");
    assert.deepEqual(fallback.title, ["ichiba"]);
    assert.doesNotMatch(fallback.description.join(" "), /открытых гардеробов/i);
  } finally {
    await page.close();
  }
});

test("category, item, brands and resale have their own metadata and destinations", async () => {
  const page = await browser.newPage();
  try {
    const titles = new Set([homeTitle]);
    const descriptions = new Set([homeDescription]);
    const categorySnapshots = await open(page, category);
    const products = page.locator('section[aria-labelledby="section-brands"]');
    assert.match(await products.locator("h2").first().innerText(), /Бренды и магазины/);
    const item = await products.locator('a[href^="/item/"]').first().getAttribute("href");
    const allLinks = await page.getByRole("link", { name: /^Смотреть все \d+/ }).evaluateAll((links) => links.map((a) => a.href));
    for (const href of allLinks) assert.equal(new URL(href).searchParams.get("available"), "0", href);

    for (const path of [category, item, "/brands", "/resale"]) {
      const snapshots = path === category ? categorySnapshots : await open(page, path);
      for (const data of snapshots) {
        for (const key of ["title", "description", "canonical", "ogTitle", "ogDescription", "twitterTitle", "twitterDescription"]) {
          assert.equal(data[key].length, 1, path + " " + key);
          assert.ok(data[key][0].trim());
        }
        assert.equal(new URL(data.canonical[0]).pathname, path);
        assert.ok(!titles.has(data.title[0]), path);
        assert.ok(!descriptions.has(data.description[0]), path);
        if (path === "/resale") {
          assert.deepEqual(data.h1, ["Вторичка"]);
          assert.match(data.description[0], /из личных гардеробов/);
          assert.doesNotMatch(data.robots.join(" "), /noindex/i);
        }
      }
      assert.deepEqual(snapshots[0].title, snapshots[1].title);
      assert.deepEqual(snapshots[0].description, snapshots[1].description);
      titles.add(snapshots[0].title[0]);
      descriptions.add(snapshots[0].description[0]);
    }
  } finally {
    await page.close();
  }
});
