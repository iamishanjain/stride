export type AddressLike = {
  city?: string | null;
  subregion?: string | null;
  district?: string | null;
  region?: string | null;
  country?: string | null;
};

/**
 * "City, Region": no street, no postcode. Falls back from city to subregion to district, and from region to
 * country. Returns null when there is nothing worth showing.
 */
export function formatPlaceName(address: AddressLike | null | undefined): string | null {
  if (!address) return null;
  const clean = (value?: string | null) => (value && value.trim() ? value.trim() : null);
  const primary = clean(address.city) ?? clean(address.subregion) ?? clean(address.district);
  const secondary = clean(address.region) ?? clean(address.country);
  if (primary && secondary && primary.toLowerCase() !== secondary.toLowerCase()) return `${primary}, ${secondary}`;
  return primary ?? secondary;
}
