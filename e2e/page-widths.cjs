// Run against the client dev server on localhost:3786 with Playwright installed.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");

const seller = { id: "seller", username: "adam", role: "USER", isBrand: true, brand: "Darkstore", followers: 10 };
const fixtures = {
  "/api/shipping/desk/search": { rows: [], next: null, totals: { WAITING_HANDOVER: 0, IN_TRANSIT: 0, RETURNS: 0 } },
  "/api/journal/mine": { items: [] },
  "/api/auth/me": { user: seller },
  "/api/wardrobes/adam": { seller, isOwner: true, items: [], groups: [], drafts: [], counts: { all: 0 } },
  "/api/meta": { categories: [], genders: [], sizes: {}, conditions: [], colors: [], materials: [], styleTags: [], cities: [], brands: [] },
};

(async () => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL });
  try {
    const page = await browser.newPage();
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.hostname !== "localhost") return route.abort();
      if (!url.pathname.startsWith("/api/")) return route.continue();
      const json = fixtures[url.pathname];
      return route.fulfill(json ? { json } : { status: 404, json: {} });
    });
    for (const [path, size, max] of [["/", "wide", 1440], ["/wardrobe", "wide", 1440], ["/rules", "standard", 1280], ["/contacts", "narrow", 768]]) {
      await page.goto("http://localhost:3786" + path, { waitUntil: "domcontentloaded", timeout: 90000 });
      if (path === "/wardrobe") await page.getByText("Активные продажи", { exact: true }).first().waitFor();
      const content = page.locator("#main .page-" + size).first();
      await content.waitFor();
      for (const width of [320, 375, 768, 1024, 1440, 1920]) {
        await page.setViewportSize({ width, height: 850 });
        const result = await content.evaluate(el => {
          const header = document.querySelector('header[data-chrome="app-bar"] .page-wide');
          const left = node => node.getBoundingClientRect().left + parseFloat(getComputedStyle(node).paddingLeft);
          return {
            header: left(header), content: left(el), width: el.offsetWidth,
            available: header.parentElement.clientWidth, overflow: el.scrollWidth - el.clientWidth,
          };
        });
        const context = path + " at " + width + "px " + JSON.stringify(result);
        assert.equal(result.width, Math.min(max, result.available), context);
        assert.ok(Math.abs(result.content - (result.available - result.width) / 2 - (width >= 768 ? 24 : 16)) < 1, context);
        if (size === "wide") assert.equal(result.header, result.content, context);
        assert.ok(result.overflow <= 1, context);
      }
      console.log(path, "OK");
    }
    for (const [path, label] of [["/sales/shipping", "Службы доставки"], ["/journal/mine", "Написать статью"], ["/wardrobes", "Мои подписки"]]) {
      await page.goto("http://localhost:3786" + path, { waitUntil: "domcontentloaded" });
      const heading = page.locator("#main h1").first();
      const action = page.locator("#main").getByRole("link", { name: label, exact: true }).first();
      await action.waitFor();
      for (const width of [320, 375, 639, 640, 1024]) {
        await page.setViewportSize({ width, height: 800 });
        const h = await heading.boundingBox();
        const a = await action.boundingBox();
        assert.ok(a.x >= h.x + h.width - 1 && a.x + a.width <= width, path + " horizontal placement");
        assert.ok(a.y < h.y + h.height && h.y < a.y + a.height, path + " same row");
        assert.equal(await action.locator("svg").isVisible(), width < 640);
        if (width < 640) assert.ok(a.width >= 44 && a.height >= 44, path + " touch target");
      }
      console.log(path, "heading OK");
    }
  } finally {
    await browser.close();
  }
})();
