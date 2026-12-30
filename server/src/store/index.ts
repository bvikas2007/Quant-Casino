import { resolve } from 'node:path';
import type { RoomStore } from '../types.js';
import { PostgresRoomStore } from './postgresStore.js';
import { SqliteRoomStore } from './sqliteStore.js';

export function createRoomStore(): RoomStore {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl) {
    return new PostgresRoomStore(databaseUrl);
  }

  const sqlitePath = resolve(
    process.cwd(),
    process.env.SQLITE_PATH ?? 'data/quant-casino.db'
  );
  return new SqliteRoomStore(sqlitePath);
}
