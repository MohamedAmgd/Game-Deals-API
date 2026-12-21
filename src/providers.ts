import { excluded, Feed, money, offer, Offer, offerKey, text } from './offers';

// Guard the envelope separately from individual rows. A challenge page or
// changed schema must not replace the last successful snapshot with [].
function rows<T>(items: T[], valid: (item: T) => boolean): T[] {
  if (!Array.isArray(items)) throw new Error('Expected array');
  const usable = items.filter((item) => item && valid(item));
  if (items.length && !usable.length) throw new Error('Invalid rows');
  return usable;
}

interface SharkDeal {
  title: string;
  storeID: string;
  dealID: string;
  isOnSale: string;
  normalPrice: string;
  salePrice: string;
  thumb: string;
}

const stores: Record<string, string> = {
  '1': 'steam',
  '7': 'gog',
  '25': 'epic',
  '30': 'indiegala',
};

export function cheapShark(data: SharkDeal[]): Offer[] {
  return rows(
    data,
    (d) =>
      !!text(d.title) &&
      !!text(d.dealID) &&
      /^\d+$/.test(d.storeID) &&
      Number.isFinite(money(d.salePrice)) &&
      Number.isFinite(money(d.normalPrice)),
  )
    .filter((d) => d.isOnSale === '1')
    .map((d) =>
      offer(
        stores[d.storeID] || `cheapshark-${d.storeID}`,
        d.title.replace(/^\s*-\s*/, '').trim(),
        money(d.normalPrice),
        money(d.salePrice),
        // CheapShark supplies URL-encoded IDs and requires its redirect links.
        `https://www.cheapshark.com/redirect?dealID=${d.dealID.replace(/&/g, '%26').replace(/#/g, '%23')}`,
        d.thumb,
      ),
    )
    .filter(Boolean);
}

interface Giveaway {
  title: string;
  type: string;
  status: string;
  platforms: string;
  description: string;
  worth: string;
  end_date: string;
  open_giveaway_url: string;
  image: string;
}

export function gamerPower(data: Giveaway[], status: number): Offer[] {
  if (status === 201) return [];
  const results: Offer[] = [];
  for (const d of rows(
    data,
    (d) => !!text(d.title) && !!text(d.status) && !!text(d.type),
  )) {
    if (
      d.status !== 'Active' ||
      d.type !== 'Game' ||
      !/\bPC\b/i.test(text(d.platforms)) ||
      excluded.test(`${d.title} ${text(d.description)}`) ||
      !/^https:\/\/www\.gamerpower\.com\/open\//.test(text(d.open_giveaway_url))
    )
      continue;
    const match = d.title.match(/^(.+?)\s+\(([^)]+)\)(?:\s+Key)?\s+Giveaway$/i);
    const platform = match?.[2] || text(d.platforms).split(',')[1] || 'pc';
    const store = platform
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .replace(/^epicgames(store)?$/, 'epic');
    const name = match?.[1] || d.title.replace(/\s+(key )?giveaway$/i, '');
    // GamerPower supplies no timezone. Use UTC as a conservative cutoff.
    const end = text(d.end_date);
    if (!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(end)) continue;
    const item = offer(
      store,
      name,
      money(text(d.worth).replace(/^\$/, '')),
      0,
      d.open_giveaway_url,
      d.image,
      Date.parse(end.replace(' ', 'T') + 'Z'),
    );
    if (item) results.push(item);
  }
  return results;
}

interface EpicGame {
  title: string;
  status: string;
  productSlug: string;
  offerMappings?: { pageSlug: string }[];
  keyImages: { type: string; url: string }[];
  price: {
    totalPrice: {
      originalPrice: number;
      discountPrice: number;
      currencyCode: string;
    };
  };
  promotions?: {
    promotionalOffers: {
      promotionalOffers: {
        startDate: string;
        endDate: string;
        discountSetting: { discountPercentage: number };
      }[];
    }[];
  };
}

export function epic(data: {
  data: { Catalog: { searchStore: { elements: EpicGame[] } } };
}): Offer[] {
  const games = rows(
    data?.data?.Catalog?.searchStore?.elements,
    (g) => !!text(g.title) && !!g.price?.totalPrice,
  );
  const results: Offer[] = [];
  for (const game of games) {
    const price = game.price.totalPrice;
    const slug =
      text(game.productSlug) || text(game.offerMappings?.[0]?.pageSlug);
    if (
      game.status !== 'ACTIVE' ||
      price.discountPrice !== 0 ||
      price.currencyCode !== 'USD' ||
      !/^[\w-]+$/.test(slug) ||
      /mystery game/i.test(game.title) ||
      excluded.test(game.title)
    )
      continue;
    const groups = game.promotions?.promotionalOffers;
    if (!Array.isArray(groups)) continue;
    const promo = groups
      .flatMap((g) => g?.promotionalOffers)
      .find(
        (p) =>
          p?.discountSetting?.discountPercentage === 0 &&
          Date.parse(p.startDate) <= Date.now() &&
          Date.parse(p.endDate) > Date.now(),
      );
    if (!promo) continue;
    const images = Array.isArray(game.keyImages) ? game.keyImages : [];
    const image = images.find((i) => i?.type === 'OfferImageWide') || images[0];
    // Vault promotions can have a 0/0 placeholder price. Other providers
    // can fill in the regular price without overriding Epic's deadline.
    const item = offer(
      'epic',
      game.title,
      price.originalPrice === 0 ? undefined : price.originalPrice / 100,
      0,
      `https://store.epicgames.com/en-US/p/${slug}`,
      image?.url,
      Date.parse(promo.endDate),
    );
    if (item) results.push(item);
  }
  return results;
}

interface GogGame {
  productType: string;
  title: string;
  storeLink: string;
  coverHorizontal: string;
  price: {
    finalMoney: { amount: string; currency: string };
    baseMoney: { amount: string; currency: string };
  };
}

export function gog(data: { products: GogGame[] }): Offer[] {
  return rows(data?.products, (g) => !!text(g.title) && !!text(g.productType))
    .filter(
      (g) =>
        g.productType === 'game' &&
        g.price?.baseMoney?.currency === 'USD' &&
        g.price?.finalMoney?.currency === 'USD' &&
        /^https:\/\/www\.gog\.com\/en\/game\//.test(text(g.storeLink)),
    )
    .map((g) =>
      offer(
        'gog',
        g.title,
        money(g.price.baseMoney.amount),
        money(g.price.finalMoney.amount),
        g.storeLink,
        g.coverHorizontal,
      ),
    )
    .filter(Boolean);
}

interface SteamGame {
  type: number;
  id: number;
  name: string;
  discounted: boolean;
  currency: string;
  original_price: number;
  final_price: number;
  discount_percent: number;
  discount_expiration: number;
  header_image: string;
}

export function steam(data: { specials: { items: SteamGame[] } }): Offer[] {
  return rows(
    data?.specials?.items,
    (g) => !!text(g.name) && Number.isInteger(g.id),
  )
    .filter(
      (g) =>
        g.type === 0 &&
        g.discounted &&
        g.currency === 'USD' &&
        Number.isInteger(g.original_price) &&
        Number.isInteger(g.final_price),
    )
    .map((g) =>
      offer(
        'steam',
        g.name,
        g.original_price / 100,
        g.final_price / 100,
        `https://store.steampowered.com/app/${g.id}/`,
        g.header_image,
        g.discount_expiration ? g.discount_expiration * 1000 : undefined,
        g.discount_percent,
      ),
    )
    .filter(Boolean);
}

interface CatalogEvent {
  store: 'steam' | 'epic' | 'gog';
  title: string;
  region: string;
  category: string;
  contentType?: string;
  offerType?: string;
  start: string;
  end: string;
  verifiedAt: string;
  verificationMethod?: string;
  storeUrl: string;
  claimUrl?: string;
  originalPrice?: string;
  image: string;
}

const storefronts = {
  steam: 'https://store.steampowered.com/',
  epic: 'https://store.epicgames.com/',
  gog: 'https://www.gog.com/',
};

// The public catalog includes recent history: a precise cutoff can invalidate
// a giveaway that another source still lists until midnight.
export function freeSteamGames(data: {
  events: CatalogEvent[];
  refreshFailed?: boolean;
}): Feed {
  if (data?.refreshFailed) throw new Error('Catalog refresh failed');
  const excludedKeys = new Set<string>();
  const offers: Offer[] = [];
  const now = Date.now();
  const yesterday = now - 86_400_000;
  for (const event of rows(
    data?.events,
    (e) => !!text(e.title) && !!text(e.category),
  )) {
    const end = Date.parse(event.end);
    const url = text(event.claimUrl) || text(event.storeUrl);
    if (
      !Object.prototype.hasOwnProperty.call(storefronts, event.store) ||
      !url.startsWith(storefronts[event.store]) ||
      event.region !== 'US' ||
      !(Date.parse(event.start) <= now) ||
      !(end > yesterday)
    )
      continue;
    if (
      end <= now ||
      event.category !== 'keep' ||
      event.contentType === 'dlc' ||
      (event.offerType && event.offerType !== 'free-to-keep')
    ) {
      excludedKeys.add(offerKey(event.store, event.title));
      continue;
    }
    if (
      event.verificationMethod !== 'editorial' &&
      !(Date.parse(event.verifiedAt) > yesterday)
    )
      continue;
    const price = event.originalPrice
      ? money(text(event.originalPrice).replace(/^\$/, ''))
      : undefined;
    const item = offer(
      event.store,
      event.title,
      price,
      0,
      url,
      event.image,
      end,
    );
    if (item) offers.push(item);
  }
  return { offers, excludedKeys };
}
