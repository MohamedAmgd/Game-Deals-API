import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ProviderClient } from './provider-client';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true }),
    HttpModule.register({
      timeout: 4000,
      maxRedirects: 0,
      maxContentLength: 4 * 1024 * 1024,
      headers: {
        'User-Agent':
          'Game-Deals-API/1.1 (+https://github.com/MohamedAmgd/Game-Deals-API)',
      },
    }),
  ],
  controllers: [AppController],
  providers: [AppService, ProviderClient],
})
export class AppModule {}
