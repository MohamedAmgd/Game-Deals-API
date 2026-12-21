import { HttpService } from '@nestjs/axios';
import {
  BadRequestException,
  BadGatewayException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { firstValueFrom } from 'rxjs';
import { parseGgDeals } from './gg-deals';
import { mergeOffers, offerKey, pageSize } from './offers';
import { ProviderClient, SourceResult } from './provider-client';
import {
  cheapShark,
  epic,
  freeSteamGames,
  gamerPower,
  gog,
  steam,
} from './providers';

@Injectable()
export class AppService {
  private readonly logger = new Logger(AppService.name);

  constructor(
    private readonly sources: ProviderClient,
    private readonly http: HttpService,
  ) {}

  private cheapShark(free: boolean, page: number, title: string) {
    return this.sources.get(
      'CheapShark',
      'https://www.cheapshark.com/api/1.0/deals',
      free
        ? { onSale: '1', upperPrice: '0', pageSize: '60', pageNumber: '0' }
        : {
            onSale: '1',
            sortBy: 'DealRating',
            pageSize: String(pageSize),
            pageNumber: String(page - 1),
            ...(title && { title }),
          },
      cheapShark,
    );
  }

  private gog(free: boolean, page: number, title: string) {
    return this.sources.get(
      'GOG',
      'https://catalog.gog.com/v1/catalog',
      {
        countryCode: 'US',
        currencyCode: 'USD',
        locale: 'en-US',
        discounted: 'eq:true',
        productType: 'in:game',
        ...(free
          ? { price: 'between:0,0' }
          : {
              order: 'desc:trending',
              ...(title && { query: `like:${title}` }),
            }),
        limit: String(pageSize),
        page: String(free ? 1 : page),
      },
      gog,
    );
  }

  private giveaways() {
    return [
      this.sources.get(
        'Epic',
        'https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions',
        { locale: 'en-US', country: 'US', allowCountries: 'US' },
        epic,
      ),
      this.sources.get(
        'GamerPower',
        'https://www.gamerpower.com/api/giveaways',
        { platform: 'pc', type: 'game', 'sort-by': 'date' },
        gamerPower,
      ),
      this.sources.get(
        'FreeSteamGames.now',
        'https://www.freesteamgames.now/api/catalog',
        {},
        freeSteamGames,
        600_000,
      ),
    ];
  }

  private async general(page: number, title: string): Promise<SourceResult[]> {
    // Keep the primary ranking and page boundaries intact while it is healthy.
    const primary = await this.cheapShark(false, page, title);
    if (primary.state === 'ok') return [primary];
    const backups = [this.gog(false, page, title)];
    if (page === 1) {
      backups.push(
        this.sources.get(
          'Steam',
          'https://store.steampowered.com/api/featuredcategories',
          { cc: 'US', l: 'english' },
          steam,
        ),
        ...this.giveaways(),
      );
    }
    if (process.env.ENABLE_GG_DEALS === 'true') {
      backups.push(
        this.sources.get(
          'GG.deals',
          'https://gg.deals/deals/',
          { minRating: '1', page: String(page), ...(title && { title }) },
          parseGgDeals,
        ),
      );
    }
    const results = await Promise.all(backups);
    return [...results, primary];
  }

  async getDeals(free = false, page = 1, title = '') {
    const results = free
      ? await Promise.all([
          ...this.giveaways(),
          this.gog(true, 1, ''),
          this.cheapShark(true, 1, ''),
        ])
      : await this.general(page, title);
    const unavailable = results
      .filter((r) => r.state === 'unavailable')
      .map((r) => r.provider);
    const stale = results
      .filter((r) => r.state === 'stale')
      .map((r) => r.provider);
    // Store deadlines take precedence, then actual prices, then estimated worth.
    const ordered = [...results].sort(
      (a, b) =>
        Number(a.state === 'stale') - Number(b.state === 'stale') ||
        Number(a.provider === 'GamerPower') -
          Number(b.provider === 'GamerPower'),
    );
    const exclusions = results.find((r) => r.excludedKeys)?.excludedKeys;
    const merged = mergeOffers(
      ordered.flatMap((r) => {
        if (!exclusions || !['CheapShark', 'GamerPower'].includes(r.provider))
          return r.offers;
        return r.offers.filter(
          (item) =>
            item.new_price !== 'Free' ||
            !exclusions.has(offerKey(item.store, item.name)),
        );
      }),
      free,
      title,
    );
    if (!results.some((r) => r.state === 'ok') && !merged.length) {
      this.logger.error({
        event: 'all_providers_failed',
        free,
        page,
        unavailable,
        stale,
      });
      throw new ServiceUnavailableException('Deal providers unavailable');
    }
    const offset = free ? (page - 1) * pageSize : 0;
    const deals = merged.slice(offset, offset + pageSize).map((item) => {
      const deal = { ...item };
      delete deal.store;
      return deal;
    });
    if (unavailable.length || stale.length) {
      this.logger.warn({
        event: 'partial_deals',
        free,
        page,
        count: deals.length,
        unavailable,
        stale,
      });
    }
    return {
      deals,
      unavailable,
      stale,
      usedGamerPower: results.some(
        (r) => r.provider === 'GamerPower' && r.offers.length > 0,
      ),
    };
  }

  async getImage(url: string) {
    let imageUrl: URL;
    try {
      imageUrl = new URL(url);
    } catch {
      throw new BadRequestException('Invalid image URL');
    }
    if (
      imageUrl.origin !== 'https://img.gg.deals' ||
      imageUrl.username ||
      imageUrl.password
    ) {
      throw new BadRequestException('Only img.gg.deals images are allowed');
    }
    const result = await firstValueFrom(
      this.http.get(imageUrl.toString(), {
        responseType: 'arraybuffer',
        maxContentLength: 10 * 1024 * 1024,
        signal: AbortSignal.timeout(4000),
      }),
    ).catch((err) => {
      this.logger.warn({
        event: 'image_failed',
        provider: 'GG.deals',
        status: err?.response?.status,
        code: err?.code,
      });
      throw new BadGatewayException('Image provider unavailable');
    });
    const contentType = result.headers['content-type'];
    return {
      buffer: result.data,
      contentType:
        typeof contentType === 'string'
          ? contentType
          : 'application/octet-stream',
    };
  }
}
