import { Test, TestingModule } from '@nestjs/testing';
import { HttpService } from '@nestjs/axios';
import { INestApplication } from '@nestjs/common';
import { of, throwError } from 'rxjs';
import * as request from 'supertest';
import { AppModule } from './../src/app.module';

describe('AppController (e2e)', () => {
  let app: INestApplication;
  const get = jest.fn();

  beforeEach(async () => {
    get.mockReset();
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(HttpService)
      .useValue({ get })
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('/health (GET)', () => {
    return request(app.getHttpServer())
      .get('/health')
      .expect(200)
      .expect({ status: 'ok' });
  });

  it.each(['page=0', 'page=1.2', 'free=no', 'title=a&title=b'])(
    'rejects invalid input: %s',
    async (query) => {
      await request(app.getHttpServer()).get(`/?${query}`).expect(400);
      expect(get).not.toHaveBeenCalled();
    },
  );

  it('keeps the image proxy restricted to GG.deals', async () => {
    await request(app.getHttpServer())
      .get('/image?url=https://example.org/')
      .expect(400);
    expect(get).not.toHaveBeenCalled();
  });

  it('returns a plain list and flags partial outages in headers', async () => {
    get.mockImplementation((url: string) =>
      url.includes('www.cheapshark.com')
        ? of({
            status: 200,
            data: [
              {
                title: 'Game',
                storeID: '1',
                dealID: 'id',
                normalPrice: '19.99',
                salePrice: '0.00',
                isOnSale: '1',
              },
            ],
          })
        : throwError(() => ({ response: { status: 503 } })),
    );
    const result = await request(app.getHttpServer())
      .get('/?free=true&title=game')
      .expect(200);
    expect(result.headers['x-deals-unavailable']).toContain('Epic');
    expect(result.body).toMatchObject([
      { name: 'Game', new_price: 'Free', discount_percentage: '-100%' },
    ]);
  });

  it('returns 503 for a cold total outage and keeps liveness independent', async () => {
    get.mockReturnValue(throwError(() => new Error('offline')));
    await request(app.getHttpServer()).get('/?free=false').expect(503);
    await request(app.getHttpServer()).get('/health').expect(200);
  });
});
