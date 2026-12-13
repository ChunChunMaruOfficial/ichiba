import logos from "./brand-logos.json";

export const brandNamesWithLogos = Object.keys(logos);
export const normalizeBrand = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\d]/gu, "");
const marks = new Map(Object.entries(logos).map(([name, slug]) => [normalizeBrand(name), `/brand-logos/${slug}.png`]));

export const brandLogo = (name: string) => marks.get(normalizeBrand(name));
