import { expect, test } from "vitest";
import { profileTitle, shopLabel } from "./public-name";

test("profile titles distinguish private wardrobes, stores and verified brands", () => {
  const user = { username: "an_store" };
  expect(profileTitle(user)).toBe("Гардероб @an_store");
  expect(profileTitle({...user, displayName:"Анна"})).toContain("Анна (@an_store)");
  const shop = {...user, isShop:true, displayName:"Archive Store"};
  expect(profileTitle(shop)).toBe("Archive Store · Магазин");
  expect(profileTitle({...shop, shopSpecialization:"VINTAGE", city:"Минск"})).toBe("Archive Store · Винтаж · Минск");
  expect(profileTitle({...shop, brand:"Марка"})).toBe("Марка (@an_store)");
  expect(shopLabel("constructor")).toBe("Магазин");
});
