// Match the canonical 14 administrative territories in public.uz_locations.
export const UZBEKISTAN_REGIONS = [
  "Qoraqalpog‘iston Respublikasi", "Andijon viloyati", "Buxoro viloyati",
  "Farg‘ona viloyati", "Jizzax viloyati", "Xorazm viloyati", "Namangan viloyati",
  "Navoiy viloyati", "Qashqadaryo viloyati", "Samarqand viloyati",
  "Sirdaryo viloyati", "Surxondaryo viloyati", "Toshkent viloyati", "Toshkent shahri",
] as const;

export type GeoRegion = typeof UZBEKISTAN_REGIONS[number];
export const isGeoRegion = (value: string): value is GeoRegion => (UZBEKISTAN_REGIONS as readonly string[]).includes(value);
