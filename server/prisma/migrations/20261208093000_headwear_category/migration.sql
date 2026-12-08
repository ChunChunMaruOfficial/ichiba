-- Головные уборы — своя категория: существующие вещи переносятся из «Аксессуаров».
UPDATE "Listing" SET category = 'headwear'
WHERE category = 'accessories' AND subcategory IN ('hat', 'cap', 'beanie');
