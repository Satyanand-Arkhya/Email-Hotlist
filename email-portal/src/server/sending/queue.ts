import "server-only";
import { Queue } from "bullmq";
import { db } from "../db";
import { env } from "../env";

/** One job per recipient (PRD §5.3: each person gets their own copy; postings keep sending in the background). */
export const QUEUE_NAME = "email-send";

export interface SendJob {
  recipientId: string;
}

const globalForQueue = globalThis as unknown as { sendQueue?: Queue<SendJob> };

/** BullMQ needs maxRetriesPerRequest: null on its Redis connections (it manages blocking commands itself). */
export function redisConnection() {
  return { url: env().REDIS_URL, maxRetriesPerRequest: null };
}

export function sendQueue(): Queue<SendJob> {
  globalForQueue.sendQueue ??= new Queue<SendJob>(QUEUE_NAME, { connection: redisConnection() });
  return globalForQueue.sendQueue;
}

/**
 * Queues recipients for sending. The job id is the recipient id, so queuing the same recipient twice adds only
 * one job. Retries: SEND_MAX_ATTEMPTS tries with exponential back-off from SEND_RETRY_BASE_MS.
 */
export async function enqueueRecipients(recipientIds: string[]): Promise<void> {
  const e = env();
  for (let i = 0; i < recipientIds.length; i += 1000) {
    await sendQueue().addBulk(
      recipientIds.slice(i, i + 1000).map((recipientId) => ({
        name: "send",
        data: { recipientId },
        opts: {
          jobId: recipientId,
          attempts: e.SEND_MAX_ATTEMPTS,
          backoff: { type: "exponential", delay: e.SEND_RETRY_BASE_MS },
          removeOnComplete: { age: 24 * 3600, count: 50_000 },
          removeOnFail: { age: 7 * 24 * 3600 },
        },
      })),
    );
  }
}

/**
 * Safety net, run by the worker every few minutes: recipients still PENDING after `olderThanMs` that nobody is
 * working on (for example queuing failed after the posting was saved) are queued again. A recipient that was
 * already processed is skipped by the worker, so this can never send twice.
 */
export async function requeueStuck(olderThanMs = 5 * 60_000): Promise<number> {
  const cutoff = new Date(Date.now() - olderThanMs);
  const stuck = await db.emailRecipient.findMany({
    where: {
      status: "PENDING",
      createdAt: { lt: cutoff },
      OR: [{ claimedAt: null }, { claimedAt: { lt: new Date(Date.now() - 10 * 60_000) } }],
    },
    select: { id: true },
    take: 5000,
  });
  if (stuck.length === 0) return 0;
  // Remove finished/failed jobs with the same id first, otherwise BullMQ would ignore the new job.
  const q = sendQueue();
  for (const { id } of stuck) {
    const job = await q.getJob(id);
    if (job && ((await job.isCompleted()) || (await job.isFailed()))) await job.remove();
  }
  await enqueueRecipients(stuck.map((s) => s.id));
  return stuck.length;
}
