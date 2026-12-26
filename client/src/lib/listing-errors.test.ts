import { expect, test } from "vitest";
import { emptyValues, toPayload, validate } from "./listing-form";
import { listingErrors, remainingErrors } from "./listing-errors";

test("every field sent to the listing API has a Russian correction", () => {
  const payload = toPayload(emptyValues(null), [], {}, undefined);
  for (const key of [...Object.keys(payload), "aiAttributes", "aiModelVersion", "at"]) {
    const [message] = Object.values(listingErrors({ [key]: "Invalid input" }));
    expect(message, key).toMatch(/[а-яё]/i);
    expect(message, key).not.toMatch(/Объявление —|Invalid input/);
  }
});

test("nested errors keep photo numbers, measurements and moderation reasons", () => {
  const errors = listingErrors({
    "photos.1.id": "Invalid UUID",
    "measurements.waist": "Too big",
    "measurements.hips": "Too small",
    "sizes.0": "Invalid",
    title: "Уберите ссылку",
  });
  expect(errors.photos).toContain("Фото №2");
  expect(errors.measurements).toMatch(/Талия.*Бёдра/);
  expect(errors.title).toContain("Уберите ссылку");
  expect(remainingErrors(errors, { sizeValue: "S" })).not.toHaveProperty("size");
});

test("auction limits are checked before sending the draft", () => {
  const values = emptyValues(null);
  values.saleType = "AUCTION";
  values.price = "20";
  values.auctionStep = "10001";
  values.auctionBuyNow = "120000";
  const errors = validate(values, undefined, [], "price");
  expect(errors.auctionStep).toContain("BYN");
  expect(errors.auctionBuyNow).toContain("BYN");
});
