import request from "supertest";
import { describe, expect, it } from "vitest";
import { createTestApp } from "./helpers.js";

describe("GET /health", () => {
  it("returns 200 when the database answers", async () => {
    const { app } = createTestApp();

    const res = await request(app).get("/health");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok", database: "ok" });
  });

  it("returns 503 when the database is unavailable", async () => {
    const { app, db } = createTestApp();
    db.$client.close();

    const res = await request(app).get("/health");

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: "error", database: "error" });
  });
});
