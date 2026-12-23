// Where the sign-in chain ends when something goes wrong: a readable page
// (src/app/(app)/workspace/auth-complete) instead of raw error data. It works
// in the small window and as a full page.

import { NextResponse } from "next/server";
import { AUTH_COMPLETE_PATH, type ConnectProblem } from "./auth-popup";

export function connectProblem(request: Request, problem: ConnectProblem) {
  const url = new URL(AUTH_COMPLETE_PATH, new URL(request.url).origin);
  url.searchParams.set("connect", problem);
  return NextResponse.redirect(url);
}
