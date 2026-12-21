export interface Offer {
  store: string;
  name: string;
  old_price: string;
  new_price: string;
  discount_percentage: string;
  expiry_date: string;
  image_url: string;
  original_image_url: string;
  discount_url: string;
  is_historical_low: boolean;
}

export const pageSize = 48;

export interface Feed {
  offers: Offer[];
  excludedKeys?: Set<string>;
}

export function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function money(value: unknown): number {
  return /^\d+(\.\d{1,2})?$/.test(text(value)) ? Number(value) : NaN;
}

export function offer(
  store: string,
  name: string,
  original: number | undefined,
  price: number,
  url: string,
  image: string,
  expires?: number,
  discount?: number,
): Offer {
  if (
    !name ||
    !url ||
    !Number.isFinite(price) ||
    price < 0 ||
    (original === undefined
      ? price !== 0
      : !Number.isFinite(original) || original <= price) ||
    (expires !== undefined && !Number.isFinite(new Date(expires).getTime()))
  )
    return null;
  const cut =
    price === 0
      ? 100
      : Math.min(99, discount || Math.round((1 - price / original) * 100));
  const img = text(image).startsWith('https://') ? image : '';
  return {
    store,
    name,
    old_price: original ? `$${original.toFixed(2)}` : '',
    new_price: price === 0 ? 'Free' : `$${price.toFixed(2)}`,
    discount_percentage: `-${cut}%`,
    expiry_date: expires === undefined ? '' : new Date(expires).toISOString(),
    image_url: img,
    original_image_url: img,
    discount_url: url,
    is_historical_low: false,
  };
}

// A free weekend, pack or contest isn't a permanent license to the game.
export const excluded =
  /\b(dlc|demo|beta|playtest|trial|free weekend|free[- ]to[- ]play|starter pack|expansion|soundtrack|season pass|game pass|prime gaming|subscription|sweepstakes|raffle|contest)\b|\bpack$/i;

function identity(value: string) {
  return value.toLowerCase().replace(/[^\p{L}\p{N}+]+/gu, '');
}

export function offerKey(store: string, name: string) {
  return `${store}:${identity(name)}`;
}

// Ordered by source priority. Match only within one store, and combine
// metadata only for the same price. Filter after merging so an expired
// store promotion cannot reappear via an undated copy from another feed.
export function mergeOffers(offers: Offer[], free: boolean, title: string) {
  const unique = new Map<string, Offer>();
  for (const item of offers) {
    if (free && item.new_price !== 'Free') continue;
    if (item.new_price === 'Free' && excluded.test(item.name)) continue;
    const key = offerKey(item.store, item.name);
    const prior = unique.get(key);
    if (!prior) {
      unique.set(key, { ...item });
    } else if (prior.new_price === item.new_price) {
      prior.old_price ||= item.old_price;
      prior.expiry_date ||= item.expiry_date;
      prior.image_url ||= item.image_url;
      prior.original_image_url ||= item.original_image_url;
    }
  }
  const now = Date.now();
  const search = identity(title);
  return [...unique.values()].filter(
    (item) =>
      (!title ||
        (search
          ? identity(item.name).includes(search)
          : item.name.includes(title))) &&
      (item.store === 'gg' ||
        !item.expiry_date ||
        Date.parse(item.expiry_date) > now),
  );
}
