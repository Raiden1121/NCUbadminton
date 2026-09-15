import { describe, expect, it } from "vitest";
import { findRootEnvFile } from "../../src/lib/load-env.js";

describe("root environment discovery", () => {
  it("finds the repository env file when a workspace command runs in backend", () => {
    const envPath = findRootEnvFile("/workspace/backend", (candidate) => candidate === "/workspace/.env");

    expect(envPath).toBe("/workspace/.env");
  });

  it("prefers a workspace-local env file when one exists", () => {
    const envPath = findRootEnvFile("/workspace/backend", (candidate) => candidate === "/workspace/backend/.env");

    expect(envPath).toBe("/workspace/backend/.env");
  });
});
