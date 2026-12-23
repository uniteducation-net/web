import { DurableObject } from "cloudflare:workers";

const DAY_MS = 86_400_000;

const today = () => new Date().toISOString().slice(0, 10);

/**
 * One person's use of the free AI on one day: an object per login, or per
 * address for visitors who aren't signed in. Counted here and nowhere else,
 * so nobody can change their own number. Empties itself after two quiet days.
 */
export class UsageCounter extends DurableObject {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.createTable();
  }

  private createTable() {
    this.ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS usage (day TEXT PRIMARY KEY, tokens INTEGER NOT NULL)",
    );
  }

  /** Tokens used today. */
  used(): number {
    const row = this.ctx.storage.sql
      .exec<{
        tokens: number;
      }>("SELECT tokens FROM usage WHERE day = ?", today())
      .toArray()[0];
    return row?.tokens ?? 0;
  }

  /** Books `tokens` before a call, unless the day's limit is already reached.
   *  Booking first keeps parallel calls from all passing the same check. */
  async reserve(tokens: number, limit: number): Promise<boolean> {
    if (this.used() >= limit) return false;
    await this.add(tokens);
    return true;
  }

  /** Adds tokens (or gives some back) and returns today's total. */
  async add(tokens: number): Promise<number> {
    const day = today();
    this.ctx.storage.sql.exec("DELETE FROM usage WHERE day <> ?", day);
    this.ctx.storage.sql.exec(
      `INSERT INTO usage (day, tokens) VALUES (?1, MAX(0, ?2))
       ON CONFLICT (day) DO UPDATE SET tokens = MAX(0, tokens + ?2)`,
      day,
      Math.round(tokens),
    );
    await this.ctx.storage.setAlarm(Date.now() + 2 * DAY_MS);
    return this.used();
  }

  async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
    this.createTable(); // this instance may still be asked
  }
}
