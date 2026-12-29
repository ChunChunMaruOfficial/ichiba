// Run with the client dev server on localhost:3786. All API responses are synthetic.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");

const order = {
  id: "test", number: 12, status: "IN_TRANSIT", deliveryMethod: "DELIVERY", role: "buyer",
  createdAt: "2026-01-02T00:00:00Z", priceTotal: 100, counterpart: { username: "seller" },
  items: [{ title: "Сумка на длинном ремешке", price: 100 }],
};
const piece = {
  id: "piece-1", cover: null, price: 100, date: order.createdAt,
  fields: { title: "Винтажная сумка", sizeValue: "M", brand: "Пример", material: "Кожа" },
};
(async () => {
  const browser = await chromium.launch();
  try {
    for (const touch of [false, true]) {
      const page = await browser.newPage({ hasTouch: touch, viewport: { width: touch ? 320 : 1440, height: 850 } });
      page.setDefaultTimeout(10000);
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      await page.route("**/*", route => {
        const url = new URL(route.request().url());
        if (url.hostname !== "localhost") return route.abort();
        if (!url.pathname.startsWith("/api/")) return route.continue();
        const fixtures = {
          "/api/auth/me": { user: { id: "buyer", username: "buyer", role: "USER" } },
          "/api/purchases": { items: url.searchParams.get("tab") === "active" ? [order] : [], counts: { active: 1, completed: 1, cancelled: 0 } },
          "/api/closet": [piece],
          "/api/offers": { items: [] },
          "/api/auctions/mine": { items: [] },
        };
        const json = fixtures[url.pathname];
        return route.fulfill(json ? { json } : { status: 404, json: {} });
      });
      await page.goto("http://localhost:3786" + (touch ? "/wardrobe?space=wear" : "/purchases"), { waitUntil: "domcontentloaded", timeout: 90000 });
      const action = page.locator('#wardrobe a[href="/sell?owned=piece-1"]');
      await action.waitFor();
      const cookie = page.locator('[data-chrome="cookie"] button').last();
      if (await cookie.isVisible()) await cookie.click();
      await page.locator("#main [data-tile] article").first().waitFor();
      assert.equal(new URL(page.url()).pathname, "/purchases");
      for (const width of (touch ? [320, 375, 768] : [1440, 1024, 768])) {
        await page.setViewportSize({ width, height: 850 });
        const overflow = await page.locator("#main *").evaluateAll(nodes => nodes.filter(e =>
          e.clientWidth && !e.matches("[data-tile]:has(>footer), [data-tile] > footer") && e.scrollWidth > e.clientWidth + 4 && getComputedStyle(e).overflowX === "visible"
        ).map(e => [e.scrollWidth - e.clientWidth, e.outerHTML.slice(0, 68)]));
        assert.deepEqual(overflow, [], "Unexpected overflow at " + width + "px " + JSON.stringify(overflow));
      }
      const opacity = () => action.evaluate(el => getComputedStyle(el).opacity);
      if (!touch) {
        assert.equal(await opacity(), "0");
        await page.locator("#wardrobe article").first().hover();
        await page.waitForTimeout(350);
        assert.equal(await opacity(), "1");
        await page.mouse.move(1, 1);
        await action.focus();
        await page.waitForTimeout(350);
      }
      assert.equal(await opacity(), "1");
      assert.deepEqual(errors, []);
      await page.getByRole("button", { name: /Отменённые/ }).first().click();
      await page.waitForURL("**/purchases?tab=cancelled");
      assert.ok(await action.isVisible());
      if (touch) await action.tap();
      else {
        await page.locator("#wardrobe article").first().hover();
        await action.click();
      }
      await page.waitForURL("**/sell?owned=piece-1");
      console.log(touch ? "touch OK" : "desktop OK");
      await page.close();
    }
  } finally {
    await browser.close();
  }
})();
