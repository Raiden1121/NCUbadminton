import { PrismaClient } from "@prisma/client";
import { AppError } from "../../../lib/errors.js";
import type { CompetitionApplication, CompetitionStore, CompetitionView } from "../application/competition-service.js";

function toView(competition: {
  id: string; title: string; category: string; description: string; startsAt: Date; location: string | null;
  registrationUrl: string | null; coverObjectPath: string | null; publishedAt: Date | null; archivedAt: Date | null;
}): CompetitionView {
  return competition;
}

export class PrismaCompetitionStore implements CompetitionStore, CompetitionApplication {
  constructor(private readonly prisma: PrismaClient) {}

  async listPublished(): Promise<CompetitionView[]> {
    const now = new Date();
    const competitions = await this.prisma.competition.findMany({
      where: { publishedAt: { lte: now }, archivedAt: null },
      orderBy: [{ startsAt: "asc" }, { createdAt: "desc" }],
    });
    return competitions.map(toView);
  }

  async create(input: {
    title: string; category: string; description: string; startsAt: Date; location?: string;
    registrationUrl?: string; publish: boolean; actorAdminId: string;
  }): Promise<CompetitionView> {
    const competition = await this.prisma.competition.create({
      data: {
        title: input.title.trim(), category: input.category.trim(), description: input.description.trim(), startsAt: input.startsAt,
        ...(input.location ? { location: input.location.trim() } : {}),
        ...(input.registrationUrl ? { registrationUrl: input.registrationUrl } : {}),
        ...(input.publish ? { publishedAt: new Date() } : {}),
      },
    });
    await this.prisma.auditLog.create({
      data: { actorAdminId: input.actorAdminId, action: "COMPETITION_CREATE", entityType: "Competition", entityId: competition.id, after: { published: input.publish } },
    });
    return toView(competition);
  }

  async archive(input: { competitionId: string; actorAdminId: string }): Promise<void> {
    const result = await this.prisma.competition.updateMany({ where: { id: input.competitionId, archivedAt: null }, data: { archivedAt: new Date() } });
    if (result.count !== 1) throw new AppError({ statusCode: 404, code: "COMPETITION_NOT_FOUND", message: "找不到可封存的競賽。" });
    await this.prisma.auditLog.create({ data: { actorAdminId: input.actorAdminId, action: "COMPETITION_ARCHIVE", entityType: "Competition", entityId: input.competitionId } });
  }
}
