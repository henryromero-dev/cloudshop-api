import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { sql } from 'drizzle-orm';
import { NodePgDatabase, NodePgQueryResultHKT, drizzle } from 'drizzle-orm/node-postgres';
import { PgDatabase } from 'drizzle-orm/pg-core';
import pg from 'pg';
import type { Env } from '../config/env.js';
import * as schema from './schema.js';

/**
 * Anything that can run queries: the root client or the transaction currently in flight.
 */
export type Executor = PgDatabase<NodePgQueryResultHKT, typeof schema>;

@Injectable()
export class Database implements OnApplicationShutdown {
  private readonly pool: pg.Pool;
  private readonly root: NodePgDatabase<typeof schema>;
  private readonly active = new AsyncLocalStorage<Executor>();

  constructor(config: ConfigService<Env, true>) {
    this.pool = new pg.Pool({
      connectionString: config.get('DATABASE_URL', { infer: true }),
      max: config.get('DATABASE_POOL_MAX', { infer: true }),
    });
    // Idle connections can be dropped by the server (restart, failover). Without this listener Node would crash.
    this.pool.on('error', (error) => new Logger(Database.name).error(`Idle database connection lost: ${error.message}`));
    this.root = drizzle(this.pool, { schema });
  }

  /**
   * Repositories always query through this getter, so they transparently join the surrounding transaction.
   */
  public get client(): Executor {
    return this.active.getStore() ?? this.root;
  }

  public async transaction<T>(work: () => Promise<T>): Promise<T> {
    if (this.active.getStore()) {
      return work();
    }
    return this.root.transaction((tx) => this.active.run(tx, work));
  }

  public async ping(): Promise<void> {
    await this.root.execute(sql`select 1`);
  }

  public async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}
