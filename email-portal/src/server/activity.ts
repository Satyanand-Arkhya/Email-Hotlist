import "server-only";
import type { ActivityAction, Prisma } from "@/generated/prisma/client";
import { db } from "./db";

type Client = Prisma.TransactionClient | typeof db;

export interface ActivityEntry {
  /** null = the system (for example "sign-in code emailed"). */
  actorId: string | null;
  subjectUserId: string | null;
  action: ActivityAction;
  /** Human-readable; never include passwords, codes or tokens. */
  details: string;
  entityType?: string;
  entityId?: string;
}

/** Writes one activity-log entry (PRD F10). Pass a transaction client to log as part of a larger change. */
export async function logActivity(entry: ActivityEntry, client: Client = db): Promise<void> {
  await client.activityLog.create({
    data: {
      actorId: entry.actorId,
      subjectUserId: entry.subjectUserId,
      action: entry.action,
      details: entry.details.slice(0, 2000),
      entityType: entry.entityType ?? null,
      entityId: entry.entityId ?? null,
    },
  });
}
