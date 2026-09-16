import { AppError } from "../../../lib/errors.js";
import { normalizeCompetitionUrl } from "../domain/competition.js";

export interface CompetitionView {
  id: string;
  title: string;
  category: string;
  description: string;
  startsAt: Date;
  location: string | null;
  registrationUrl: string | null;
  coverObjectPath: string | null;
  publishedAt: Date | null;
  archivedAt: Date | null;
}

export interface CompetitionApplication {
  listPublished(): Promise<CompetitionView[]>;
  create(input: {
    title: string;
    category: string;
    description: string;
    startsAt: Date;
    location?: string;
    registrationUrl?: string;
    publish: boolean;
    actorAdminId: string;
  }): Promise<CompetitionView>;
  archive(input: { competitionId: string; actorAdminId: string }): Promise<void>;
  update?(input: {
    competitionId: string;
    title: string;
    category: string;
    description: string;
    startsAt: Date;
    location?: string;
    registrationUrl?: string;
    publish: boolean;
    actorAdminId: string;
  }): Promise<CompetitionView>;
  archivePastCompetitions?(input: { now: Date }): Promise<{ scanned: number; changed: number }>;
}

export interface CompetitionStore extends CompetitionApplication {}

export function createCompetitionApplication(input: { store: CompetitionStore }): CompetitionApplication {
  return {
    listPublished: () => input.store.listPublished(),
    async create(value) {
      if (!value.title.trim() || !value.category.trim() || !value.description.trim()) {
        throw new AppError({ statusCode: 400, code: "COMPETITION_CONTENT_INVALID", message: "競賽標題、分類與內容不可為空白。" });
      }
      let registrationUrl: string | undefined;
      if (value.registrationUrl) registrationUrl = normalizeCompetitionUrl(value.registrationUrl) ?? undefined;
      return input.store.create({ ...value, ...(registrationUrl ? { registrationUrl } : {}) });
    },
    archive: (value) => input.store.archive(value),
    ...(input.store.update ? {
      update: async (value) => {
        if (!value.title.trim() || !value.category.trim() || !value.description.trim()) {
          throw new AppError({ statusCode: 400, code: "COMPETITION_CONTENT_INVALID", message: "競賽標題、分類與內容不可為空白。" });
        }
        const registrationUrl = value.registrationUrl ? normalizeCompetitionUrl(value.registrationUrl) ?? undefined : undefined;
        return input.store.update!({ ...value, ...(registrationUrl ? { registrationUrl } : {}) });
      },
    } : {}),
    ...(input.store.archivePastCompetitions ? { archivePastCompetitions: (value) => input.store.archivePastCompetitions!(value) } : {}),
  };
}
