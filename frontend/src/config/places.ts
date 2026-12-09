// The categories of the Discover page's "Places to see" (the springs API holds
// them all), in tab order. The API refuses any other value.
export const PLACE_CATEGORIES = ["spring", "heritage", "other"] as const;
export type PlaceCategory = (typeof PLACE_CATEGORIES)[number];

export function isPlaceCategory(value: unknown): value is PlaceCategory {
  return typeof value === "string" && (PLACE_CATEGORIES as readonly string[]).includes(value);
}
