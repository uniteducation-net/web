import { RequestError } from "octokit";
import { APICallError } from "ai";
import { expect, test } from "vitest";
import { describeError } from "./log";

test("GitHub errors are logged without the request that failed", () => {
  const error = new RequestError("Not here", 404, {
    request: {
      method: "PUT",
      url: "https://api.github.com/repos/ada/school",
      headers: {},
      body: { content: "private text" },
    },
    response: {
      status: 404,
      url: "",
      headers: { "x-github-request-id": "AB:12" },
      data: {},
    } as never,
  });
  expect(describeError(error)).toEqual({
    name: "HttpError",
    status: 404,
    requestId: "AB:12",
  });
});

test("AI errors are logged without what the provider answered", () => {
  const error = new APICallError({
    message: "Incorrect API key: sk-secret",
    url: "https://example.org",
    requestBodyValues: { prompt: "private text" },
    statusCode: 401,
    responseBody: "sk-secret",
  });
  expect(JSON.stringify(describeError(error))).not.toMatch(/secret|private/);
});

test("our own errors keep their message", () => {
  expect(describeError(new Error("Not a file"))).toEqual({
    name: "Error",
    message: "Not a file",
  });
  expect(describeError("x")).toEqual({ name: "string" });
});
