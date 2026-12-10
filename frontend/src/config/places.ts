// The categories of the Discover page's "Places to see" (the springs API holds
// them all), in tab order. The API refuses any other value.
export const PLACE_CATEGORIES = ["spring", "heritage", "other"] as const;
// Place ids are GUIDs; anything else can never be a place.
export const PLACE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export type PlaceCategory = (typeof PLACE_CATEGORIES)[number];

export function isPlaceCategory(value: unknown): value is PlaceCategory {
  return typeof value === "string" && (PLACE_CATEGORIES as readonly string[]).includes(value);
}
