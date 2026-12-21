import { HttpService } from '@nestjs/axios';
import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { of, throwError } from 'rxjs';
import { AppService } from './app.service';
import { ProviderClient } from './provider-client';

const start = Date.parse('2026-12-21T17:00:00Z');
const shark = {
  title: '- Example Game',
  dealID: 'deal%2Fid%3D',
  storeID: '25',
  isOnSale: '1',
  salePrice: '0.00',
  normalPrice: '16.99',
  thumb: 'https://images.test/img',
};
const giveaway = {
  title: 'Example Game (Epic Games) Giveaway',
  type: 'Game',
  status: 'Active',
  platforms: 'PC, Epic Games Store',
  worth: '$39.99',
  end_date: '2026-12-22 23:59:00',
  open_giveaway_url: 'https://www.gamerpower.com/open/example',
};
const game = {
  title: 'Example Game',
  productSlug: 'example',
  status: 'ACTIVE',
  price: {
    totalPrice: { originalPrice: 0, discountPrice: 0, currencyCode: 'USD' },
  },
  promotions: {
    promotionalOffers: [
      {
        promotionalOffers: [
          {
            startDate: '2026-12-21T16:00:00Z',
            endDate: '2026-12-21T17:01:00Z',
            discountSetting: { discountPercentage: 0 },
          },
        ],
      },
    ],
  },
};
const epicFeed = (...elements: unknown[]) => ({
  data: { Catalog: { searchStore: { elements } } },
});
const pc = {
  id: 123,
  type: 0,
  name: 'Special',
  currency: 'USD',
  discounted: true,
  original_price: 2000,
  final_price: 1500,
  discount_percent: 25,
  discount_expiration: start / 1000 + 300,
};
const gog = {
  title: 'GOG Game',
  productType: 'game',
  storeLink: 'https://www.gog.com/en/game/game',
  price: {
    baseMoney: { amount: '10.00', currency: 'USD' },
    finalMoney: { amount: '4.00', currency: 'USD' },
  },
};

describe('Deal aggregation', () => {
  let now: number;
  let service: AppService;
  let get: jest.Mock;
  let feeds: Record<string, unknown>;
  let warn: jest.SpyInstance;
  let log: jest.SpyInstance;
  let error: jest.SpyInstance;
  beforeEach(() => {
    now = start;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    log = jest.spyOn(Logger.prototype, 'log').mockImplementation();
    error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    feeds = {
      'www.freesteamgames.now': { events: [] },
      'www.cheapshark.com': [shark],
      'www.gamerpower.com': [giveaway],
      'catalog.gog.com': { products: [] },
      'store-site-backend-static.ak.epicgames.com': epicFeed(game),
    };
    get = jest.fn((url: string) => {
      const data = feeds[new URL(url).hostname];
      return data === undefined
        ? throwError(() => ({ response: { status: 503 } }))
        : of({ data, status: 200 });
    });
    const http = { get } as unknown as HttpService;
    service = new AppService(new ProviderClient(http), http);
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('merges only same-store offers, preferring store dates and observed regular prices', async () => {
    feeds['www.cheapshark.com'] = [shark, { ...shark, storeID: '1' }];
    const { deals } = await service.getDeals(true);
    expect(deals).toHaveLength(2);
    expect(deals[0]).toEqual({
      name: 'Example Game',
      old_price: '$16.99',
      new_price: 'Free',
      discount_percentage: '-100%',
      expiry_date: '2026-12-21T17:01:00.000Z',
      discount_url: 'https://store.epicgames.com/en-US/p/example',
      image_url: shark.thumb,
      original_image_url: shark.thumb,
      is_historical_low: false,
    });
    expect(deals[1].discount_url).toBe(
      'https://www.cheapshark.com/redirect?dealID=deal%2Fid%3D',
    );
    now += 60_000;
    expect((await service.getDeals(true)).deals).toEqual([deals[1]]);
    expect(get).toHaveBeenCalledTimes(5);
  });

  it('rejects paid, permanent free, trial, DLC, unknown, future and expired giveaways', async () => {
    feeds['www.cheapshark.com'] = [
      { ...shark, title: 'Free game', normalPrice: '0.00' },
      { ...shark, salePrice: '1.00' },
      { ...shark, title: 'Train Pack' },
      { ...shark, salePrice: '' },
      { ...shark, isOnSale: '0' },
    ];
    feeds['www.gamerpower.com'] = [
      { ...giveaway, type: 'Loot' },
      { ...giveaway, status: 'Expired' },
      { ...giveaway, end_date: 'N/A' },
      { ...giveaway, end_date: '2026-12-20 23:59:00' },
      { ...giveaway, worth: 'N/A' },
      { ...giveaway, platforms: 'Xbox' },
      { ...giveaway, title: 'Test DLC' },
      { ...giveaway, description: 'Free weekend' },
      { ...giveaway, description: 'Requires a subscription' },
    ];
    feeds['store-site-backend-static.ak.epicgames.com'] = epicFeed(
      {
        ...game,
        promotions: {
          upcomingPromotionalOffers: game.promotions.promotionalOffers,
        },
      },
      { ...game, title: 'Mystery Game' },
      { ...game, status: 'INACTIVE' },
      {
        ...game,
        price: {
          totalPrice: {
            discountPrice: 100,
            originalPrice: 300,
            currencyCode: 'USD',
          },
        },
      },
    );
    expect(await service.getDeals(true)).toMatchObject({
      deals: [],
      unavailable: [],
      stale: [],
    });
  });

  it('shares concurrent requests and paginates after deduplication and title filtering', async () => {
    feeds['www.cheapshark.com'] = Array.from({ length: 55 }, (_, i) => ({
      ...shark,
      title: `Game ${i}`,
    }));
    const [first, second, search] = await Promise.all([
      service.getDeals(true),
      service.getDeals(true, 2),
      service.getDeals(true, 1, 'GAME 54'),
    ]);
    expect(get).toHaveBeenCalledTimes(5);
    expect(first.deals).toHaveLength(48);
    expect(second.deals).toHaveLength(8);
    expect(search.deals.map((d) => d.name)).toEqual(['Game 54']);
  });

  it('isolates provider failures and logs provider, reason, and response status without leaking request data', async () => {
    feeds = {
      'www.gamerpower.com': [giveaway],
      'catalog.gog.com': '<html>blocked</html>',
    };
    const result = await service.getDeals(true, 1, 'Example');
    expect(result.deals).toMatchObject([
      {
        name: 'Example Game',
        old_price: '$39.99',
        discount_url: giveaway.open_giveaway_url,
      },
    ]);
    expect(result.unavailable).toEqual([
      'Epic',
      'FreeSteamGames.now',
      'GOG',
      'CheapShark',
    ]);
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'provider_failed',
        provider: 'Epic',
        status: 503,
        fallback: 'unavailable',
      }),
    );
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ provider: 'GOG', reason: 'invalid_payload' }),
    );
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'partial_deals', count: 1 }),
    );
    expect(JSON.stringify(warn.mock.calls)).not.toContain('Example');
  });

  it('falls back to GOG and Steam specials on a CheapShark timeout', async () => {
    feeds = {
      'catalog.gog.com': { products: [gog] },
      'store.steampowered.com': { specials: { items: [pc] } },
    };
    get.mockReturnValueOnce(throwError(() => ({ code: 'ECONNABORTED' })));
    const { deals } = await service.getDeals();
    expect(deals).toMatchObject([
      { name: 'GOG Game', new_price: '$4.00', discount_percentage: '-60%' },
      {
        name: 'Special',
        old_price: '$20.00',
        new_price: '$15.00',
        discount_percentage: '-25%',
      },
    ]);
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ provider: 'CheapShark', reason: 'timeout' }),
    );
  });

  it('passes a safely encoded title and translates the general page number', async () => {
    feeds['www.cheapshark.com'] = [
      { ...shark, title: 'A & B', salePrice: '5.00' },
    ];
    const { deals } = await service.getDeals(false, 2, 'A & B');
    expect(deals[0].name).toBe('A & B');
    const url = new URL(get.mock.calls[0][0]);
    expect(url.searchParams.get('pageNumber')).toBe('1');
    expect(url.searchParams.get('title')).toBe('A & B');
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('respects Retry-After, logs recovery, and does not repeat page one on later pages', async () => {
    get.mockReturnValueOnce(
      throwError(() => ({
        response: { status: 429, headers: { 'retry-after': '60' } },
      })),
    );
    feeds['catalog.gog.com'] = { products: [gog] };
    await service.getDeals(false, 2);
    now += 35_000;
    const retry = await service.getDeals(false, 2);
    expect(retry.deals).toMatchObject([{ name: 'GOG Game' }]);
    expect(get).toHaveBeenCalledTimes(2);
    expect(new URL(get.mock.calls[1][0]).searchParams.get('page')).toBe('2');
    now += 25_000;
    await service.getDeals(false, 2);
    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'provider_recovered',
        provider: 'CheapShark',
      }),
    );
  });

  it('serves bounded stale data, removes expired offers, and eventually returns 503', async () => {
    feeds['www.cheapshark.com'] = [shark, { ...shark, title: 'Other' }];
    await service.getDeals(true);
    now += 601_000;
    feeds = {};
    const fallback = await service.getDeals(true);
    expect(fallback.deals.map((d) => d.name)).toEqual(['Other']);
    expect(fallback.stale).toHaveLength(5);
    now += 900_000;
    await expect(service.getDeals(true)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(error).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'all_providers_failed' }),
    );
  });

  it('does not present an expired-only cache as a successful empty feed', async () => {
    feeds = { 'store-site-backend-static.ak.epicgames.com': epicFeed(game) };
    expect((await service.getDeals(true)).deals).toMatchObject([
      { name: 'Example Game', old_price: '', new_price: 'Free' },
    ]);
    now += 121_000;
    feeds = {};
    await expect(service.getDeals(true)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('can serve a GOG-only discount and treats GamerPower 201 as an empty feed', async () => {
    feeds = {
      'www.freesteamgames.now': { events: [] },
      'catalog.gog.com': {
        products: [
          {
            ...gog,
            price: {
              ...gog.price,
              finalMoney: { amount: '0.00', currency: 'USD' },
            },
          },
          { ...gog, title: 'Paid game' },
        ],
      },
    };
    get
      .mockReturnValueOnce(of({ status: 200, data: epicFeed() }))
      .mockReturnValueOnce(of({ status: 201, data: { status: 0 } }));
    const result = await service.getDeals(true);
    expect(result.deals).toMatchObject([
      { name: 'GOG Game', discount_percentage: '-100%' },
    ]);
    expect(result.unavailable).toEqual(['CheapShark']);
  });

  it('checks recent cutoffs and DLC against the independent catalog while keeping active full games', async () => {
    const event = {
      title: 'Circle Empires',
      store: 'gog',
      category: 'keep',
      region: 'US',
      start: '2026-12-18T14:07:00Z',
      end: '2026-12-21T14:00:59Z',
      verifiedAt: '2026-12-21T13:52:00Z',
      originalPrice: '$8.99',
      storeUrl: 'https://www.gog.com/en/game/circle_empires',
    };
    const active = { ...event, title: 'Live', end: '2026-12-22T14:00:00Z' };
    feeds = {
      'www.freesteamgames.now': {
        events: [
          event,
          active,
          { ...active, title: 'Bonus', contentType: 'dlc' },
          { ...active, title: 'Timed', category: 'trial' },
          {
            ...active,
            title: 'Unknown',
            storeUrl: 'https://www.gog.com.example.org/game',
          },
          { ...active, title: 'Upcoming', start: '2026-12-22T08:00:00Z' },
        ],
      },
      'www.gamerpower.com': [
        {
          ...giveaway,
          title: 'Circle Empires (GOG) Giveaway',
          platforms: 'PC, GOG',
        },
      ],
      'www.cheapshark.com': [{ ...shark, title: 'Bonus', storeID: '7' }],
    };
    const { deals } = await service.getDeals(true);
    expect(deals).toMatchObject([
      {
        name: 'Live',
        old_price: '$8.99',
        expiry_date: '2026-12-22T14:00:00.000Z',
      },
    ]);
  });
});
