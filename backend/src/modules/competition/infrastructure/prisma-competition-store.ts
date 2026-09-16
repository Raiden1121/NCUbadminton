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
      where: { publishedAt: { lte: now }, archivedAt: null, startsAt: { gte: now } },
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

  async update(input: {
    competitionId: string;
    title: string;
    category: string;
    description: string;
    startsAt: Date;
    location?: string;
    registrationUrl?: string;
    publish: boolean;
    actorAdminId: string;
  }): Promise<CompetitionView> {
    const existing = await this.prisma.competition.findUnique({ where: { id: input.competitionId } });
    if (!existing || existing.archivedAt) throw new AppError({ statusCode: 404, code: "COMPETITION_NOT_FOUND", message: "找不到可編輯的競賽。" });
    if (existing.startsAt <= new Date() || input.startsAt <= new Date()) {
      throw new AppError({ statusCode: 409, code: "COMPETITION_ALREADY_STARTED", message: "已開始或已過期的競賽不能編輯。" });
    }
    const updated = await this.prisma.competition.update({
      where: { id: input.competitionId },
      data: {
        title: input.title.trim(),
        category: input.category.trim(),
        description: input.description.trim(),
        startsAt: input.startsAt,
        location: input.location?.trim() || null,
        registrationUrl: input.registrationUrl?.trim() || null,
        publishedAt: input.publish ? (existing.publishedAt ?? new Date()) : null,
      },
    });
    await this.prisma.auditLog.create({
      data: {
        actorAdminId: input.actorAdminId,
        action: "COMPETITION_UPDATE",
        entityType: "Competition",
        entityId: updated.id,
        before: { title: existing.title, category: existing.category, startsAt: existing.startsAt.toISOString(), publishedAt: existing.publishedAt?.toISOString() ?? null },
        after: { title: updated.title, category: updated.category, startsAt: updated.startsAt.toISOString(), publishedAt: updated.publishedAt?.toISOString() ?? null },
      },
    });
    return toView(updated);
  }

  async archivePastCompetitions(input: { now: Date }): Promise<{ scanned: number; changed: number }> {
    const candidates = await this.prisma.competition.findMany({
      where: { archivedAt: null, startsAt: { lte: input.now } },
      select: { id: true },
      orderBy: { startsAt: "asc" },
    });
    let changed = 0;
    for (const candidate of candidates) {
      const result = await this.prisma.competition.updateMany({ where: { id: candidate.id, archivedAt: null, startsAt: { lte: input.now } }, data: { archivedAt: input.now } });
      if (result.count === 1) {
        changed += 1;
        await this.prisma.auditLog.create({
          data: { action: "COMPETITION_EXPIRE", entityType: "Competition", entityId: candidate.id, after: { archivedAt: input.now.toISOString(), reason: "比賽已開始" } },
        });
      }
    }
    return { scanned: candidates.length, changed };
  }
}
