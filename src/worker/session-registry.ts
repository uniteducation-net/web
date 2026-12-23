import { DurableObject } from "cloudflare:workers";

/**
 * The live sessions of one login. The cookie carries the session itself; a
 * cookie whose id is no longer listed here is worthless, wherever a copy of it
 * went. Times are epoch seconds.
 */
export class SessionRegistry extends DurableObject {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.createTable();
  }

  private createTable() {
    this.ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, expires INTEGER NOT NULL)",
    );
  }

  private now() {
    return Math.floor(Date.now() / 1000);
  }

  async open(id: string, expires: number): Promise<void> {
    this.ctx.storage.sql.exec(
      "INSERT INTO sessions (id, expires) VALUES (?1, ?2) ON CONFLICT (id) DO UPDATE SET expires = ?2",
      id,
      expires,
    );
    await this.tidy();
  }

  isLive(id: string): boolean {
    return (
      this.ctx.storage.sql
        .exec(
          "SELECT 1 FROM sessions WHERE id = ? AND expires > ?",
          id,
          this.now(),
        )
        .toArray().length > 0
    );
  }

  async close(id: string): Promise<void> {
    this.ctx.storage.sql.exec("DELETE FROM sessions WHERE id = ?", id);
    await this.tidy();
  }

  async closeAll(): Promise<void> {
    this.ctx.storage.sql.exec("DELETE FROM sessions");
    await this.tidy();
  }

  async alarm(): Promise<void> {
    await this.tidy();
  }

  /** Drops expired sessions; without any left, the object keeps nothing. */
  private async tidy(): Promise<void> {
    this.ctx.storage.sql.exec(
      "DELETE FROM sessions WHERE expires <= ?",
      this.now(),
    );
    const { next } = this.ctx.storage.sql
      .exec<{
        next: number | null;
      }>("SELECT MIN(expires) AS next FROM sessions")
      .one();
    if (next === null) {
      await this.ctx.storage.deleteAll();
      this.createTable(); // this instance may still be asked
    } else {
      await this.ctx.storage.setAlarm(next * 1000);
    }
  }
}
