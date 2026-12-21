import {
  BadRequestException,
  Controller,
  Get,
  Query,
  Res,
} from '@nestjs/common';
import { Response } from 'express';
import { AppService } from './app.service';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get('health')
  getHealth() {
    return { status: 'ok' };
  }

  @Get()
  async getDeals(
    @Res({ passthrough: true }) res: Response,
    @Query('free') free = 'false',
    @Query('page') page = '1',
    @Query('title') title = '',
  ) {
    if (!['true', 'false', '1', '0'].includes(free)) {
      throw new BadRequestException('free must be true, false, 1 or 0');
    }
    if (typeof page !== 'string' || !/^[1-9]\d{0,5}$/.test(page)) {
      throw new BadRequestException('page must be between 1 and 999999');
    }
    if (typeof title !== 'string' || title.length > 150) {
      throw new BadRequestException(
        'title must be a string of up to 150 characters',
      );
    }
    const { deals, unavailable, stale, usedGamerPower } =
      await this.appService.getDeals(
        free === 'true' || free === '1',
        Number(page),
        title.trim(),
      );
    if (unavailable.length)
      res.setHeader('X-Deals-Unavailable', unavailable.join(', '));
    if (stale.length) res.setHeader('X-Deals-Stale', stale.join(', '));
    if (usedGamerPower)
      res.setHeader(
        'Link',
        '<https://www.gamerpower.com/>; rel="author"; title="GamerPower"',
      );
    return deals;
  }

  // Endpoint to proxy deals' images
  @Get('image')
  async getImage(@Query('url') url: string, @Res() res: Response) {
    const image = await this.appService.getImage(url);
    res.setHeader('Content-Type', image.contentType);
    res.send(image.buffer);
  }
}
