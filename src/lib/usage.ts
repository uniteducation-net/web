// The free AI's daily allowance ("AI on us"), counted on the server in the
// UsageCounter Durable Object: per login, or per address for visitors who
// aren't signed in.
// Server-only module — never import from client components.

import { exports } from "cloudflare:workers";
import { euObject } from "./eu-object";
import { clientAddress } from "./host";
import { pseudonym } from "./server-key";

export const FREE_TIER_DAILY_TOKEN_LIMIT = 200_000;

export interface Allowance {
  /** Tokens used today. */
  used(): Promise<number>;
  /** Books a call before it runs. Null: today's allowance is used up. */
  open(estimate: number): Promise<Meter | null>;
}

export interface Meter {
  /** Reports what a step really used. A model that doesn't say counts as the
   *  whole estimate, never as free. */
  add(tokens: number | undefined): Promise<void>;
  /** Books another step of the same call before it runs. False: it doesn't fit
   *  into today's allowance any more, so stop here. */
  another(estimate: number): Promise<boolean>;
  /** The limit was reached while running. */
  readonly exhausted: boolean;
  /** The call is over: gives back what was booked but not used. A call that
   *  never gets here (a visitor who left) stays booked at its estimate. */
  close(): Promise<void>;
}

async function allowance(subject: string): Promise<Allowance> {
  const name = await pseudonym(subject);
  const counter = euObject(exports.UsageCounter, name);
  return {
    used: async () => await counter.used(),
    async open(estimate) {
      if (!(await counter.reserve(estimate, FREE_TIER_DAILY_TOKEN_LIMIT))) {
        return null;
      }
      let booked = estimate;
      let spent = 0;
      let exhausted = false;
      return {
        get exhausted() {
          return exhausted;
        },
        async add(tokens) {
          spent += tokens ?? estimate;
          if (spent <= booked) return;
          const extra = spent - booked;
          booked = spent;
          exhausted = (await counter.add(extra)) >= FREE_TIER_DAILY_TOKEN_LIMIT;
        },
        async another(next) {
          const extra = spent + next - booked;
          if (extra > 0) {
            booked += extra;
            exhausted =
              (await counter.add(extra)) > FREE_TIER_DAILY_TOKEN_LIMIT;
          }
          return !exhausted;
        },
        async close() {
          const unused = booked - spent;
          booked = spent;
          if (unused > 0) await counter.add(-unused);
        },
      };
    },
  };
}

export const allowanceForLogin = (login: string) =>
  allowance(`login:${login.toLowerCase()}`);

/** The day is part of the name, so days can't be linked to each other. */
export const allowanceForVisitor = (headers: Headers) =>
  allowance(
    `visitor:${new Date().toISOString().slice(0, 10)}:${clientAddress(headers)}`,
  );

/** Runs one counted call, or `otherwise` when today's allowance is used up. */
export async function withinAllowance<T extends { usageTokens: number }>(
  allowance: Allowance,
  estimate: number,
  call: () => Promise<T>,
  otherwise: () => T,
): Promise<T> {
  const meter = await allowance.open(estimate);
  if (!meter) return otherwise();
  try {
    const result = await call();
    await meter.add(result.usageTokens);
    return result;
  } finally {
    await meter.close();
  }
}
