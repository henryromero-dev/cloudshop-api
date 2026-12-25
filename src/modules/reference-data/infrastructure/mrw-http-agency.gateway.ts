import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import type { Env } from '../../../config/env.js';
import {
  MrwAgency,
  MrwAgencyGateway,
  normalizeMrwState,
} from '../domain/mrw-agency.js';

const REQUEST_TIMEOUT_MS = 8_000;

const rawAgencySchema = z.object({
  agencia_id: z.coerce.number().int().positive(),
  codigo: z.string().min(1).max(20),
  nombre: z.string().min(1).max(120),
  direccion: z.string().min(1).max(400),
  estado: z.string().min(1).max(80),
});

const rawListSchema = z.array(rawAgencySchema);

const cleanText = (value: string): string => value.replace(/\s+/g, ' ').trim();

@Injectable()
export class MrwHttpAgencyGateway extends MrwAgencyGateway {
  private readonly logger = new Logger(MrwHttpAgencyGateway.name);
  private readonly url: string;

  constructor(config: ConfigService<Env, true>) {
    super();
    this.url = config.get('MRW_AGENCIES_URL', { infer: true });
  }

  public async fetchAll(): Promise<MrwAgency[]> {
    let response: Response;
    try {
      response = await fetch(this.url, {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      this.logger.warn(`MRW agencies request failed: ${String(error)}`);
      throw new Error('Could not reach MRW agencies API');
    }
    if (!response.ok) {
      this.logger.warn(`MRW agencies request -> ${response.status}`);
      throw new Error(`MRW agencies API failed (${response.status})`);
    }
    let json: unknown;
    try {
      // MRW serves JSON with a text/plain content-type header.
      json = JSON.parse(await response.text());
    } catch {
      this.logger.warn('MRW agencies API answered invalid JSON');
      throw new Error('MRW agencies API answered invalid JSON');
    }
    const parsed = rawListSchema.safeParse(json);
    if (!parsed.success) {
      this.logger.warn('MRW agencies API answered an unexpected payload');
      throw new Error('MRW agencies API answered an unexpected payload');
    }

    const agencies: MrwAgency[] = [];
    for (const item of parsed.data) {
      const state = normalizeMrwState(item.estado);
      if (!state) {
        continue;
      }
      agencies.push({
        id: item.agencia_id,
        code: cleanText(item.codigo),
        name: cleanText(item.nombre),
        address: cleanText(item.direccion),
        state,
      });
    }
    return agencies.sort(
      (a, b) => a.state.localeCompare(b.state, 'es') || a.name.localeCompare(b.name, 'es'),
    );
  }
}
