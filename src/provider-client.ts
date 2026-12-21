import { HttpService } from '@nestjs/axios';
import { Injectable, Logger } from '@nestjs/common';
import { firstValueFrom } from 'rxjs';
import { Feed, Offer } from './offers';

export interface SourceResult extends Feed {
  provider: string;
  state: 'ok' | 'stale' | 'unavailable';
}

interface Snapshot {
  at: number;
  feed: Feed;
}

type Parser<T> = (data: T, status: number) => Offer[] | Feed;
const maxAgeMs = 900_000;
const timeoutMs = 4000;

@Injectable()
export class ProviderClient {
  private readonly logger = new Logger(ProviderClient.name);
  private readonly cache = new Map<string, Snapshot>();
  private readonly pending = new Map<string, Promise<SourceResult>>();
  private readonly retryAt = new Map<string, number>();

  constructor(private readonly http: HttpService) {}

  get<T>(
    provider: string,
    endpoint: string,
    params: Record<string, string>,
    parse: Parser<T>,
    freshMs = 120_000,
  ): Promise<SourceResult> {
    const url = new URL(endpoint);
    url.search = new URLSearchParams(params).toString();
    const key = url.toString();
    const cached = this.cache.get(key);
    if (cached && Date.now() - cached.at < freshMs) {
      return Promise.resolve({ provider, state: 'ok', ...cached.feed });
    }
    const pending = this.pending.get(key);
    if (pending) return pending;
    if (this.retryAt.get(provider) > Date.now()) {
      return Promise.resolve(this.fallback(provider, cached));
    }
    const request = this.refresh(provider, key, cached, parse).finally(() =>
      this.pending.delete(key),
    );
    this.pending.set(key, request);
    return request;
  }

  private fallback(provider: string, cached?: Snapshot): SourceResult {
    if (
      cached &&
      Date.now() - cached.at < maxAgeMs &&
      provider !== 'GG.deals'
    ) {
      return { provider, state: 'stale', ...cached.feed };
    }
    return { provider, state: 'unavailable', offers: [] };
  }

  private async refresh<T>(
    provider: string,
    url: string,
    cached: Snapshot | undefined,
    parse: Parser<T>,
  ): Promise<SourceResult> {
    const start = Date.now();
    const signal = AbortSignal.timeout(timeoutMs);
    let responseStatus: number | undefined;
    try {
      const { data, status } = await firstValueFrom(
        this.http.get<T>(url, { signal }),
      );
      responseStatus = status;
      const parsed = parse(data, status);
      const feed = Array.isArray(parsed) ? { offers: parsed } : parsed;
      this.cache.delete(url);
      if (this.cache.size >= 128)
        this.cache.delete(this.cache.keys().next().value);
      this.cache.set(url, { at: Date.now(), feed });
      const recovered =
        this.retryAt.get(provider) <= start && this.retryAt.delete(provider);
      this.logger.log({
        event: recovered ? 'provider_recovered' : 'provider_success',
        provider,
        status,
        durationMs: Date.now() - start,
        count: feed.offers.length,
      });
      return { provider, state: 'ok', ...feed };
    } catch (err) {
      const status = responseStatus ?? err?.response?.status;
      const retryAfter = err?.response?.headers?.['retry-after'];
      const delay = /^\d+$/.test(retryAfter)
        ? Number(retryAfter) * 1000
        : Date.parse(retryAfter) - Date.now();
      const retryMs = Math.max(30_000, Number.isFinite(delay) ? delay : 0);
      // One rejected search must not block all other queries. Respect
      // provider-wide throttling even if another request was already running.
      if (status !== 400 && status !== 422) {
        this.retryAt.set(
          provider,
          Math.max(this.retryAt.get(provider) || 0, Date.now() + retryMs),
        );
      }
      const result = this.fallback(provider, cached);
      this.logger.warn({
        event: 'provider_failed',
        provider,
        status,
        reason: responseStatus
          ? 'invalid_payload'
          : signal.aborted || err?.code === 'ECONNABORTED'
            ? 'timeout'
            : err?.code || (status ? 'http_error' : 'network_error'),
        durationMs: Date.now() - start,
        retryMs,
        fallback: result.state,
        count: result.offers.length,
      });
      return result;
    }
  }
}
