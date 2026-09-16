import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const competitionFixture = vi.hoisted(() => ({
  id: "competition-1",
  title: "系羽盃",
  category: "校內賽",
  description: "歡迎報名",
  startsAt: "2026-09-16T09:30:00.000Z",
  location: null,
  registrationUrl: null,
  coverObjectPath: null,
  publishedAt: "2026-09-01T00:00:00.000Z",
  archivedAt: null,
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ isPending: false, isError: false, isSuccess: true, data: [competitionFixture] }),
}));

vi.mock("../src/lib/api-client.js", () => ({
  ApiClientError: class ApiClientError extends Error {},
  listCompetitions: vi.fn(),
}));

import { CompetitionsPage } from "../src/pages/CompetitionsPage.js";

describe("competition announcement date", () => {
  it("shows only the calendar date without hour or minute", () => {
    const markup = renderToStaticMarkup(React.createElement(CompetitionsPage));
    const dateText = markup.match(/class="competition-date">([^<]+)/)?.[1];

    expect(dateText).toBe("2026年9月16日");
  });
});
