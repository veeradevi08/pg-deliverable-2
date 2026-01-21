// backend/src/utils/webhook.ts
import crypto from 'crypto';
import { pool } from '../db/connection.ts';

export async function sendWebhook(merchantId: string, event: string, payload: any) {
  const merchantRes = await pool.query(
    'SELECT webhook_url, webhook_secret FROM merchants WHERE id = $1',
    [merchantId]
  );

  if (merchantRes.rowCount === 0 || !merchantRes.rows[0].webhook_url) {
    console.log('No webhook configured for merchant', merchantId);
    return;
  }

  const { webhook_url, webhook_secret } = merchantRes.rows[0];
  const payloadString = JSON.stringify(payload);
  const signature = crypto.createHmac('sha256', webhook_secret).update(payloadString).digest('hex');

  const logRes = await pool.query(
    `INSERT INTO webhook_logs (merchant_id, event, payload, status, attempts)
     VALUES ($1, $2, $3, 'pending', 0) RETURNING id`,
    [merchantId, event, payload]
  );

  const logId = logRes.rows[0].id;

  try {
    const response = await fetch(webhook_url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Webhook-Signature': signature,
      },
      body: payloadString,
    });

    const status = response.ok ? 'success' : 'failed';
    const responseCode = response.status;
    const responseBody = await response.text();

    await pool.query(
      `UPDATE webhook_logs 
       SET status = $1, attempts = attempts + 1, last_attempt_at = NOW(), 
           response_code = $2, response_body = $3
       WHERE id = $4`,
      [status, responseCode, responseBody, logId]
    );

    if (!response.ok && response.status >= 500) {
      const attempts = (await pool.query('SELECT attempts FROM webhook_logs WHERE id = $1', [logId])).rows[0].attempts;
      if (attempts < 5) {
        const delays = [60, 300, 1800, 7200]; // 1min, 5min, 30min, 2hr
        const next = new Date(Date.now() + delays[attempts - 1] * 1000);
        await pool.query('UPDATE webhook_logs SET next_retry_at = $1, status = \'pending\' WHERE id = $2', [next, logId]);
      }
    }
  } catch (err) {
    console.error('Webhook send failed:', err);
  }
}