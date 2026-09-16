import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const profileSource = readFileSync(new URL("../src/pages/ProfilePage.tsx", import.meta.url), "utf8");
const shellSource = readFileSync(new URL("../src/components/AppShell.tsx", import.meta.url), "utf8");
const apiClientSource = readFileSync(new URL("../src/lib/api-client.ts", import.meta.url), "utf8");

describe("avatar removal contract", () => {
  it("does not render avatar surfaces in the profile or top bar", () => {
    expect(profileSource).not.toContain('className="profile-avatar"');
    expect(shellSource).not.toContain('className="avatar-button"');
    expect(profileSource).not.toContain('type="file"');
    expect(profileSource).not.toContain("image/jpeg,image/png,image/webp");
    expect(profileSource).not.toContain("uploadAvatar");
    expect(shellSource).not.toContain("me.avatarUrl");
  });

  it("removes the browser avatar upload client", () => {
    expect(apiClientSource).not.toContain("uploadAvatar");
    expect(apiClientSource).not.toContain("/api/v1/me/avatar");
  });
});
