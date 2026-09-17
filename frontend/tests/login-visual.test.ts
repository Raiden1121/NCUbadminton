import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const loginSource = readFileSync(new URL("../src/pages/LoginPage.tsx", import.meta.url), "utf8");
const stylesSource = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
const visualMarkup = loginSource.slice(
  loginSource.indexOf('<section className="login-visual"'),
  loginSource.indexOf('<section className="login-panel"'),
);

describe("login visual presentation", () => {
  it("keeps the requested brand copy without adding visual-section text", () => {
    expect(visualMarkup).toContain("NCU MIS BADMINTON CLUB");
    expect(visualMarkup).toContain("中央大學");
    expect(visualMarkup).toContain("資訊管理");
    expect(visualMarkup).toContain("羽球隊");
    expect(visualMarkup).not.toContain("<p");
  });

  it("uses layered court artwork with a responsive mobile composition", () => {
    expect(stylesSource).toContain("isolation: isolate");
    expect(stylesSource).toContain(".login-visual::after");
    expect(stylesSource).toContain(".court-shuttle::before");
    expect(stylesSource).toContain(".login-visual-grid");
    expect(stylesSource).toMatch(/\.login-visual h1 \{[^}]*z-index: 2;/);
    expect(stylesSource).toContain("@media (max-width: 639px)");
    expect(stylesSource).toContain(".login-visual .court-lines");
  });
});
