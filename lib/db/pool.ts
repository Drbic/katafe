import "server-only";
import { Pool, types, type PoolClient, type QueryResultRow } from "pg";

// Datum zůstává řetězec "YYYY-MM-DD" (jinak by ho pg převedl na Date v pásmu serveru),
// čísla numeric/bigint jako number.
types.setTypeParser(1082, (v) => v);
types.setTypeParser(1700, (v) => parseFloat(v));
types.setTypeParser(20, (v) => Number(v));

const globalForPool = globalThis as unknown as { __katafePool?: Pool };

function createPool(): Pool {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL není nastavená (viz .env.example).");
  return new Pool({
    connectionString: url,
    ssl: { rejectUnauthorized: false },
    max: 5,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 10_000,
  });
}

export function pool(): Pool {
  return (globalForPool.__katafePool ??= createPool());
}

export async function query<T extends QueryResultRow = QueryResultRow>(text: string, params: unknown[] = []): Promise<T[]> {
  const res = await pool().query<T>(text, params);
  return res.rows;
}

export async function queryOne<T extends QueryResultRow = QueryResultRow>(text: string, params: unknown[] = []): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}

/** Transakce: při výjimce se vše vrátí zpět. */
export async function tx<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool().connect();
  try {
    await client.query("begin");
    const result = await fn(client);
    await client.query("commit");
    return result;
  } catch (err) {
    try {
      await client.query("rollback");
    } catch {
      // spojení se mohlo přerušit, původní chyba je důležitější
    }
    throw err;
  } finally {
    client.release();
  }
}

export function pgCode(err: unknown): string | undefined {
  return typeof err === "object" && err !== null && "code" in err ? String((err as { code: unknown }).code) : undefined;
}

/** 23P01 = porušení exclusion constraintu (stůl je v tu dobu už obsazený jinou rezervací). */
export const isConflict = (err: unknown) => pgCode(err) === "23P01";
/** 23503 = cizí klíč (např. stůl s historií rezervací nejde smazat). */
export const isForeignKey = (err: unknown) => pgCode(err) === "23503";
/** 23505 = duplicita (např. stejné číslo stolu v zóně). */
export const isUnique = (err: unknown) => pgCode(err) === "23505";
