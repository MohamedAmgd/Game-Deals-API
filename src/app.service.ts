import { HttpService } from '@nestjs/axios';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as cheerio from 'cheerio';
import { firstValueFrom } from 'rxjs';
import * as https from 'https';

@Injectable()
export class AppService {
  constructor(private readonly httpService: HttpService) {}

  async getDeals(free?: boolean, page?: number, title?: string) {
    const deals_url = this.getDealsUrl(free, page, title);

    const result = await firstValueFrom(this.httpService.get(deals_url)).catch(
      (err) => {
        console.log(`Error fetching deals from ${deals_url} reason: ${err}`);
        throw new NotFoundException();
      },
    );
    const $ = cheerio.load(result.data);
    const deals_list_container = $('div[id="deals-list"]');
    const deals_list = $('.list-items', deals_list_container).children();
    const deals = [];
    const no_results =
      deals_list_container
        .find('div[class="d-flex flex-column wrap_items list emptyProvider"]')
        .text() != '';
    if (no_results) {
      return deals;
    }
    const cleanText = (text?: string) =>
      (text || '').replace(/\s+/g, ' ').trim();
    deals_list.each((_index, element) => {
      const dealPriceWrapper = $(
        '.deal-price-wrapper, .price-wrapper',
        element,
      ).first();
      // Keep all price fields scoped to the same offer in current and older
      // layouts, falling back to the listing only when it has no price wrapper.
      const priceContainer = dealPriceWrapper.length
        ? dealPriceWrapper
        : $(element);
      const priceText = (...selectors: string[]) => {
        for (const selector of selectors) {
          const selected = priceContainer.find(selector).first().clone();
          selected
            .find(
              '.sr-only, .label-base-price, .base-price, .price-old, .label-discount, .discount, .label-code, .code, .label-fee',
            )
            .remove();
          const text = cleanText(selected.text());
          if (text) {
            return text;
          }
        }
        return '';
      };

      const name =
        cleanText($('.game-info-title.title', element).first().text()) ||
        cleanText($('.game-info-title-wrapper', element).text());
      const old_price = priceText(
        '.label-base-price',
        '.base-price',
        '.price-old',
      );
      const new_price = priceText(
        '.game-price-new',
        '.price:not(.label-base-price):not(.base-price):not(.price-old) .price-inner',
        '.price:not(.label-base-price):not(.base-price):not(.price-old)',
      );
      const discount_percentage = priceText('.label-discount', '.discount');
      const expiry_date = $('span[class="expiry label"]', element)
        .find('time')
        .text();

      let image_url = $('a[class="main-image"]', element)
        .find('img')
        .attr('src');
      if (image_url?.includes('data:')) {
        image_url = $('a[class="main-image"]', element)
          .find('img')
          .attr('data-src');
      }
      const original_image_url = image_url?.replace('154x72', '308x144');
      const vercelHost =
        process.env.VERCEL_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL;
      const vercelUrl = vercelHost ? `https://${vercelHost}` : undefined;
      const new_image_url = new URL(
        process.env.APP_URL || vercelUrl || 'http://localhost:3000',
      );
      new_image_url.pathname = '/image';
      new_image_url.searchParams.set('url', original_image_url || '');
      image_url = new_image_url.toString();

      const discount_url = $(
        'a[class="d-flex flex-align-center flex-justify-center label-with-arrows action-btn-full-box action-btn cta-label-desktop with-arrows action-ext"]',
        element,
      ).attr('href');

      const is_historical_low: boolean =
        cleanText($('span[class="historical label"]', element).text()) ==
        'Historical low';
      deals.push({
        name: name,
        old_price: old_price,
        new_price: new_price,
        discount_percentage: discount_percentage,
        expiry_date: cleanText(expiry_date),
        image_url: image_url,
        original_image_url: original_image_url,
        discount_url: 'https://gg.deals'.concat(discount_url),
        is_historical_low: is_historical_low,
      });
    });
    return deals;
  }
  getDealsUrl(free?: boolean, page?: number, title?: string): string {
    let deals_url = 'https://gg.deals/deals/?minRating=1';
    if (free) {
      deals_url = deals_url.concat('&maxPrice=0');
    }
    if (page) {
      deals_url = deals_url.concat(`&page=${page}`);
    }
    if (title) {
      deals_url = deals_url.concat(`&title=${title}`);
    }
    return deals_url;
  }

  async getImage(url: string) {
    let imageUrl: URL;
    try {
      imageUrl = new URL(url);
    } catch {
      throw new BadRequestException('Invalid image URL');
    }

    if (
      imageUrl.protocol !== 'https:' ||
      imageUrl.hostname !== 'img.gg.deals'
    ) {
      throw new BadRequestException('Only img.gg.deals images are allowed');
    }

    const imageRequestAgent = new https.Agent({
      host: '167.99.223.123',
      port: 443,
      servername: 'img.gg.deals',
    });
    const result = await firstValueFrom(
      this.httpService.get(imageUrl.toString(), {
        responseType: 'arraybuffer',
        httpsAgent: imageRequestAgent,
        maxContentLength: 10 * 1024 * 1024,
      }),
    ).catch((err) => {
      console.log(`Error fetching image from ${url} reason: ${err}`);
      throw new NotFoundException();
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
