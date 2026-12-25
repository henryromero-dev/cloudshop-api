import { Injectable, Logger } from '@nestjs/common';
import { MrwAgency, MrwAgencyGateway } from '../domain/mrw-agency.js';

const CACHE_TTL_MS = 12 * 60 * 60 * 1000;

/**
 * Proxies and caches the public MRW Venezuela agencies list so the storefront avoids CORS blocks
 * and remains resilient if mrwve.com is slow or temporarily unavailable.
 */
@Injectable()
export class MrwAgenciesService {
  private readonly logger = new Logger(MrwAgenciesService.name);
  private cached: { items: MrwAgency[]; fetchedAt: number } | null = null;
  private inFlight: Promise<MrwAgency[]> | null = null;

  constructor(private readonly gateway: MrwAgencyGateway) {}

  public async list(): Promise<MrwAgency[]> {
    const now = Date.now();
    if (this.cached && now - this.cached.fetchedAt < CACHE_TTL_MS) {
      return this.cached.items;
    }
    if (!this.inFlight) {
      this.inFlight = this.refresh().finally(() => {
        this.inFlight = null;
      });
    }
    return this.inFlight;
  }

  private async refresh(): Promise<MrwAgency[]> {
    try {
      const items = await this.gateway.fetchAll();
      this.cached = { items, fetchedAt: Date.now() };
      return items;
    } catch (error) {
      if (this.cached) {
        this.logger.warn(`Serving stale MRW agencies cache: ${String(error)}`);
        return this.cached.items;
      }
      this.logger.warn(`MRW agencies unavailable on cold start: ${String(error)}`);
      return [];
    }
  }
}
