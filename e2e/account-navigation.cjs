const { chromium } = require("playwright");
const assert = require("node:assert/strict");

(async () => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL });
  try {
    for (const role of ["brand", "seller", "buyer", "guest"]) {
      const page = await browser.newPage();
      page.setDefaultTimeout(8000);
      const user = role === "guest" ? null : {
        id: "test", username: "test", role: "USER", isBrand: role === "brand",
        isSeller: role === "brand" || role === "seller", pendingSales: 0, pendingOffers: 0, cartCount: 1,
      };
      await page.route("**/*", route => {
        const url = new URL(route.request().url());
        if (url.hostname !== "127.0.0.1") return route.abort();
        if (!url.pathname.startsWith("/api/")) return route.continue();
        return route.fulfill({ json: { user, items: [], categories: [{ slug: "jeans", label: "Джинсы", subcategories: [] }], brands: ["TestBrand"], genders: [], perByn: {} } });
      });
      await page.goto("http://127.0.0.1:3786/rules", { waitUntil: "domcontentloaded", timeout: 90000 });
      const header = page.locator('header[data-chrome="app-bar"]');
      const account = header.getByRole("button", { name: "Меню гардероба" });
      await (user ? account : header.getByText("Войти", { exact: true })).waitFor();
      let desktop;
      for (const width of [1440, 320, 360, 375, 768, 1024, 1920]) {
        await page.setViewportSize({ width, height: 720 });
        if (user) {
          await account.click();
          await header.locator('a[href="/settings"]').waitFor();
        }
        const links = await page.locator('header[data-chrome="app-bar"] a:visible, [data-chrome="bottom-nav"] a:visible, footer a:visible').evaluateAll(els => els.map(el => el.getAttribute("href")));
        const info = role + " " + width;
        desktop ??= links;
        assert.deepEqual(desktop.filter(href => !links.includes(href)), [], info);
        if (user) {
          const menu = header.locator('a[href="/settings"]').locator("../..");
          const bounds = await menu.boundingBox();
          assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= width, info);
          if (width < 768) {
            const logo = await header.getByLabel("ichiba — на главную").boundingBox();
            const chats = await header.getByLabel("Сообщения").boundingBox();
            assert.ok(logo.x + logo.width <= chats.x, info);
          }
          await account.click();
          await menu.waitFor({ state: "hidden" });
          if (width === 320 || width === 1440) {
            await header.getByRole("button", { name: "Уведомления" }).click();
            await header.locator('a[href="/notifications"]').waitFor();
            await header.getByRole("button", { name: "Уведомления" }).click();
          }
        }
      }
      await page.setViewportSize({ width: 320, height: 720 });
      await header.getByRole("button", { name: "Каталог", exact: true }).click();
      await page.getByRole("button", { name: "Поиск по брендам" }).click();
      await page.locator('a[href="/?brand=TestBrand"]').waitFor();
      console.log(role, "OK");
      await page.close();
    }
  } finally {
    await browser.close();
  }
})();
