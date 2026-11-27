/**
 * Background sender (PRD §5.3, §7): sends queued postings one recipient at a time, so a large posting keeps
 * sending after the user leaves the page. Started by worker/run.ts (its own process) and by tests.
 */
import { Worker, type Job } from "bullmq";
import { env } from "../src/server/env";
import { logger } from "../src/server/logger";
import { processRecipient, RetryLater } from "../src/server/sending/process";
import { QUEUE_NAME, redisConnection, requeueStuck, type SendJob } from "../src/server/sending/queue";

export function startWorker() {
  const e = env();
  const log = logger().child({ component: "worker" });

  const worker = new Worker<SendJob>(
    QUEUE_NAME,
    async (job: Job<SendJob>) => {
      const outcome = await processRecipient(job.data.recipientId, job.attemptsMade + 1, job.opts.attempts ?? 1);
      return { outcome };
    },
    {
      connection: redisConnection(),
      concurrency: e.SEND_CONCURRENCY,
      // Stay within the sending service's rate (per minute when set, e.g. Microsoft 365: about 30 per minute).
      limiter: e.SEND_RATE_PER_MINUTE
        ? { max: e.SEND_RATE_PER_MINUTE, duration: 60_000 }
        : { max: e.SEND_RATE_PER_SECOND, duration: 1000 },
    },
  );

  worker.on("failed", (job, err) => {
    // RetryLater is expected (temporary problem); anything else is unexpected.
    if (!(err instanceof RetryLater)) log.error({ err, jobId: job?.id }, "send job failed");
  });
  worker.on("error", (err) => log.error({ err }, "worker error"));

  // Safety net for recipients that were saved but never queued.
  const sweep = setInterval(() => {
    requeueStuck().catch((err: unknown) => log.error({ err }, "requeue failed"));
  }, 5 * 60_000);

  log.info(
    {
      concurrency: e.SEND_CONCURRENCY,
      ...(e.SEND_RATE_PER_MINUTE
        ? { ratePerMinute: e.SEND_RATE_PER_MINUTE }
        : { ratePerSecond: e.SEND_RATE_PER_SECOND }),
      testMode: Boolean(e.SEND_TEST_ALLOWLIST || e.SEND_TEST_MAX_RECIPIENTS),
    },
    "worker started",
  );
  return {
    worker,
    /** Stops taking new jobs and waits for the ones in progress. */
    async stop() {
      clearInterval(sweep);
      await worker.close();
    },
  };
}
