-- Возврат: вещи головных уборов обратно в «Аксессуары».
UPDATE "Listing" SET category = 'accessories'
WHERE category = 'headwear' AND subcategory IN ('hat', 'cap', 'beanie');
