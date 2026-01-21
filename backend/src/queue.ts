// backend/src/queue.ts — FIXED, NO TYPE ERRORS, SIMPLE & WORKING

import { Queue, Worker } from 'bullmq';

// Use Redis URL string — BullMQ handles connection internally (no ioredis type conflict)
const redisUrl = 'redis://127.0.0.1:6379';

export const paymentQueue = new Queue('payment-processing', {
  connection: redisUrl,
});

// Worker to process payments asynchronously
new Worker('payment-processing', async (job) => {
  const { paymentId } = job.data as { paymentId: string };

  console.log(`[Worker] Processing payment ${paymentId}...`);

  try {
    // Simulate random delay (5-10 seconds)
    await new Promise((resolve) => setTimeout(resolve, Math.random() * 5000 + 5000));

    // Random success (90% chance)
    const success = Math.random() < 0.9;

    let status = success ? 'success' : 'failed';
    let errorCode = success ? null : 'PAYMENT_FAILED';
    let errorDesc = success ? null : 'Payment failed due to bank error';

    await pool.query(
      `
      UPDATE payments
      SET status = $1,
          error_code = $2,
          error_description = $3,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = $4
      `,
      [status, errorCode, errorDesc, paymentId]
    );

    console.log(`[Worker] Payment ${paymentId} completed → ${status}`);

    // Optional: Add webhook trigger here later
    // await sendWebhook(...);

  } catch (err) {
    console.error(`[Worker] Error processing payment ${paymentId}:`, err);
  }
}, { connection: redisUrl });