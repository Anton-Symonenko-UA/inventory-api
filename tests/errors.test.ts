import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { errorHandler, notFoundHandler } from "../src/app.js";
import { createTestApp, loginAsAdmin } from "./helpers.js";

describe("error responses", () => {
  it("returns 404 JSON for an unknown route to a logged-in Employee", async () => {
    const ctx = createTestApp();
    const token = await loginAsAdmin(ctx);

    const res = await request(ctx.app)
      .get("/no-such-route")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Not Found" });
  });

  it("returns 500 JSON without a stack trace for an unhandled error", async () => {
    const app = express();
    app.get("/boom", () => {
      throw new Error("secret detail");
    });
    app.use(notFoundHandler);
    app.use(errorHandler);
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    const res = await request(app).get("/boom");

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Internal Server Error" });
    expect(res.text).not.toContain("secret detail");
    consoleError.mockRestore();
  });

  describe.each(["/auth/login", "/employees"])("POST %s", (path) => {
    it("answers 400 for a body that is too large", async () => {
      const ctx = createTestApp();
      const token = await loginAsAdmin(ctx);

      const res = await request(ctx.app)
        .post(path)
        .set("Authorization", `Bearer ${token}`)
        // The default limit of express.json() is 100 KB.
        .send({ username: "x".repeat(200_000), password: "battery staple" });

      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "request entity too large" });
    });

    it("answers 400 for an unsupported charset", async () => {
      const ctx = createTestApp();
      const token = await loginAsAdmin(ctx);

      const res = await request(ctx.app)
        .post(path)
        .set("Authorization", `Bearer ${token}`)
        .set("Content-Type", "application/json; charset=foo")
        .send("{}");

      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: expect.any(String) });
    });
  });
});
