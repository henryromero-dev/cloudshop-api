import { VENEZUELA_STATES } from '../../../common/domain/venezuela.js';

export interface MrwAgency {
  id: number;
  code: string;
  name: string;
  address: string;
  /** Matched to `VENEZUELA_STATES` (with accents). */
  state: string;
}

const stripAccents = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const STATES_BY_KEY = new Map<string, string>(
  VENEZUELA_STATES.map((state) => [stripAccents(state), state]),
);

/** Maps an MRW state label (some come without accents) to the canonical `VENEZUELA_STATES` name. */
export const normalizeMrwState = (raw: string): string | null =>
  STATES_BY_KEY.get(stripAccents(raw)) ?? null;

export abstract class MrwAgencyGateway {
  public abstract fetchAll(): Promise<MrwAgency[]>;
}
