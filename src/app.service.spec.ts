import { HttpService } from '@nestjs/axios';
import { of } from 'rxjs';
import { AppService } from './app.service';

describe('AppService deal prices', () => {
  const get = jest.fn();
  const service = new AppService({ get } as unknown as HttpService);
  const listing = (prices: string, name = 'Example Game') => `
    <div class="game-item">
      <div class="game-info-title title">${name}</div>
      ${prices}
    </div>
  `;
  const respondWith = (...items: string[]) => {
    get.mockReturnValue(
      of({
        data: `<div id="deals-list"><div class="list-items">${items.join(
          '',
        )}</div></div>`,
      }),
    );
  };

  beforeEach(() => {
    get.mockReset();
  });

  it('extracts prices from the GG.deals markup captured on 2026-12-11', async () => {
    respondWith(
      listing(
        `
          <span class="price-box price-box-line">
            <span class="price-wrapper d-flex lowest-recorded price-hl relative price-line-wrapper">
              <a class="price-inner-wrapper d-flex with-labels" href="/game/the-midnight-walk/">
                <span class="labels-inline d-flex labels-container">
                  <span class="label label-base-price label-plain"><span class="sr-only">Regular price: </span>$29.99</span>
                  <span class="label-discount with-tooltip label" title="Discount is based on &lt;strong&gt;Steam&lt;/strong&gt; recommended price"><span class="sr-only">Discount: </span>-73%</span>
                </span>
                <span class="price price-hl with-tooltip" title="Price before voucher: $7.80; Price with voucher: $7.18"><span class="sr-only">Current price: </span>~$8.07</span>
              </a>
            </span>
            <span class="labels-bottom d-flex labels-container price-hl price-labels-wrapper">
              <span class="hidden-mobile label-code copy-clipboard-action init-copyClipboard label">-8% code</span>
              <span class="price-label label-fee hidden-md">with ~$0.89&nbsp;fee</span>
            </span>
          </span>
        `,
        'The Midnight Walk',
      ),
    );

    expect(await service.getDeals()).toMatchObject([
      {
        name: 'The Midnight Walk',
        old_price: '$29.99',
        new_price: '~$8.07',
        discount_percentage: '-73%',
      },
    ]);
  });

  it('does not take the regular price from another current-layout offer', async () => {
    respondWith(
      listing(`
        <span class="price-wrapper">
          <span class="price">Free</span>
        </span>
        <span class="price-wrapper">
          <span class="label-base-price">$29.99</span>
          <span class="label-discount">-50%</span>
          <span class="price">$14.99</span>
        </span>
      `),
    );

    expect(await service.getDeals()).toMatchObject([
      { old_price: '', new_price: 'Free', discount_percentage: '' },
    ]);
  });

  it('extracts original and current prices from modern markup', async () => {
    respondWith(
      listing(`
        <div class="deal-price-wrapper">
          <span class="base-price"><span class="sr-only">Regular price:</span> $59.99</span>
          <span class="discount"><span class="sr-only">Discount:</span> -75%</span>
          <a class="price"><span class="sr-only">Current price:</span> $14.99</a>
        </div>
      `),
    );

    expect(await service.getDeals()).toMatchObject([
      { old_price: '$59.99', new_price: '$14.99', discount_percentage: '-75%' },
    ]);
  });

  it.each([true, false])(
    'extracts legacy prices (with wrapper: %s)',
    async (withWrapper) => {
      const prices = `
        <span class="price-old extra-class price-label"> $39.99 </span>
        <span class="label discount"> -50% </span>
        <a class="price"><span class="game-price-new extra-class price-inner"> $19.99 </span></a>
      `;
      respondWith(
        listing(
          withWrapper
            ? `<div class="deal-price-wrapper">${prices}</div>`
            : prices,
        ),
      );

      expect(await service.getDeals()).toMatchObject([
        {
          old_price: '$39.99',
          new_price: '$19.99',
          discount_percentage: '-50%',
        },
      ]);
    },
  );

  it('reads the current price value rather than the entire price link', async () => {
    respondWith(
      listing(`
        <div class="deal-price-wrapper">
          <span class="base-price">$49.99</span>
          <a class="price">
            <span class="sr-only">Current price:</span>
            <span class="price-inner"> ~$9.99 </span>
            <span class="code">Discount code: SAVE</span>
            with $0.50 fee
          </a>
        </div>
      `),
    );

    expect(await service.getDeals()).toMatchObject([
      { old_price: '$49.99', new_price: '~$9.99' },
    ]);
  });

  it('does not include old prices or discount labels in a plain price container', async () => {
    respondWith(
      listing(`
        <div class="deal-price-wrapper">
          <div class="price">
            <span class="base-price">$29.99</span>
            <span class="discount">-50%</span>
            $14.99
          </div>
        </div>
      `),
    );

    expect(await service.getDeals()).toMatchObject([
      { old_price: '$29.99', new_price: '$14.99', discount_percentage: '-50%' },
    ]);
  });

  it('keeps prices and discount together instead of mixing alternative offers', async () => {
    respondWith(
      listing(`
        <div class="deal-price-wrapper">
          <span class="price">Free</span>
        </div>
        <div class="deal-price-wrapper">
          <span class="base-price">$59.99</span>
          <span class="discount">-50%</span>
          <span class="price">$29.99</span>
        </div>
      `),
    );

    expect(await service.getDeals()).toMatchObject([
      { old_price: '', new_price: 'Free', discount_percentage: '' },
    ]);
  });

  it('does not use an original price as the current price', async () => {
    respondWith(
      listing(`
        <div class="deal-price-wrapper">
          <span class="base-price price">$59.99</span>
          <span class="price-old price">$49.99</span>
        </div>
      `),
    );

    expect(await service.getDeals()).toMatchObject([
      { old_price: '$59.99', new_price: '' },
    ]);
  });

  it('preserves free, zero, and localized prices independently for each deal', async () => {
    respondWith(
      listing(`
        <div class="deal-price-wrapper">
          <span class="base-price"> 19,99&nbsp;€ </span>
          <span class="price"> 0,00&nbsp;€ </span>
          <span class="discount"> -100% </span>
        </div>
      `),
      listing(
        `
          <div class="deal-price-wrapper">
            <span class="price"> Free </span>
          </div>
        `,
        'Another Game',
      ),
    );

    expect(await service.getDeals()).toMatchObject([
      {
        old_price: '19,99 €',
        new_price: '0,00 €',
        discount_percentage: '-100%',
      },
      { name: 'Another Game', old_price: '', new_price: 'Free' },
    ]);
  });

  it('returns empty fields when prices are missing, not a fabricated zero', async () => {
    respondWith(listing(''));

    expect(await service.getDeals()).toMatchObject([
      { old_price: '', new_price: '', discount_percentage: '' },
    ]);
  });

  it('returns an empty array for an empty listing', async () => {
    respondWith();

    expect(await service.getDeals()).toEqual([]);
  });
});
