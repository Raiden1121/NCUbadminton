import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

function readSource(relativePath: string): string {
  const file = new URL(relativePath, import.meta.url);
  return existsSync(file) ? readFileSync(file, "utf8") : "";
}

const dialogSource = readSource("../src/components/UserGuideDialog.tsx");
const appShellSource = readSource("../src/components/AppShell.tsx");
const loginSource = readSource("../src/pages/LoginPage.tsx");
const guideDocument = readSource("../../doc/USER_GUIDE.md");

describe("member user guide", () => {
  it("provides a readable dialog with the complete guide sections", () => {
    expect(dialogSource).toContain('role="dialog"');
    expect(dialogSource).toContain("系羽會員使用規範");

    for (const heading of [
      "登入與會員資格",
      "場地費用",
      "如何預約",
      "付款與報到",
      "取消預約",
      "違規與 Penalty",
      "Token 與記帳",
      "通知",
      "聯絡系羽",
      "常見問題",
    ]) {
      expect(dialogSource).toContain(heading);
    }
  });

  it("exposes the guide from the login page and authenticated top bar", () => {
    expect(loginSource).toContain("UserGuideDialog");
    expect(loginSource).toContain("user-guide-trigger");
    expect(appShellSource).toContain("UserGuideDialog");
    expect(appShellSource).toContain("user-guide-trigger");
  });

  it("organizes the Markdown guide with navigation and section subheadings", () => {
    expect(guideDocument).toContain("## 快速導覽");
    expect(guideDocument).toContain("### 預約排序");
    expect(guideDocument).toContain("### 計算期間");
    expect(guideDocument).toContain("### 何時會產生 Penalty");
    expect(guideDocument).toContain("### 登入問題");
  });
});
