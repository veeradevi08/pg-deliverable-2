// backend/src/index.ts — FINAL VERSION (payments + refund + webhook + retry + idempotency)

import express from 'express';
import dotenv from 'dotenv';
import { testDbConnection, pool } from './db/connection.ts';
import { authenticateMerchant } from './middleware/auth.ts';
import type { AuthenticatedRequest } from './middleware/auth.ts';

import { paymentQueue } from './queue.ts';
import crypto from 'crypto';

dotenv.config();

(async () => {
  console.log('Testing database connection...');
  const connected = await testDbConnection();
  if (connected) {
    console.log('✅ Database connected successfully!');
  } else {
    console.warn('⚠️ Database connection failed - continuing anyway');
  }
})();

const app = express();
const PORT = process.env.PORT || 8000;

app.use(express.json());

// Health check
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    message: 'Payment Gateway Deliverable 2 is alive! 🚀',
    time: new Date().toISOString(),
  });
});

// Test auth
app.get('/api/v1/test-auth', authenticateMerchant, (req: AuthenticatedRequest, res) => {
  res.json({
    message: 'Authentication successful!',
    merchant: req.merchant,
  });
});

// CREATE PAYMENT + IDEMPOTENCY + ENQUEUE JOB
app.post('/api/v1/payments', authenticateMerchant, async (req: AuthenticatedRequest, res) => {
  const { order_id, method, vpa } = req.body;
  const merchantId = req.merchant!.id;
  const idempotencyKey = req.headers['idempotency-key'] as string | undefined;

  if (!order_id || !method) {
    return res.status(400).json({
      error: { code: 'BAD_REQUEST', description: 'order_id and method are required' },
    });
  }

  // Idempotency check
  if (idempotencyKey) {
    const existing = await pool.query(
      'SELECT response FROM idempotency_keys WHERE key = $1 AND merchant_id = $2 AND expires_at > NOW()',
      [idempotencyKey, merchantId]
    );

    if ((existing.rowCount ?? 0) > 0) {
      console.log(`Idempotency hit for key ${idempotencyKey}`);
      return res.status(200).json(existing.rows[0].response);
    }
  }

  const paymentId = 'pay_' + Math.random().toString(36).slice(2);

  try {
    await pool.query(
      `
      INSERT INTO payments
      (id, merchant_id, order_id, amount, currency, method, vpa, status)
      VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending')
      `,
      [paymentId, merchantId, order_id, 50000, 'INR', method, vpa ?? null]
    );

    await paymentQueue.add('process-payment', { paymentId });

    const response = {
      id: paymentId,
      order_id,
      amount: 50000,
      currency: 'INR',
      status: 'pending',
    };

    // Store idempotency response
    if (idempotencyKey) {
      await pool.query(
        `
        INSERT INTO idempotency_keys (key, merchant_id, response, expires_at)
        VALUES ($1, $2, $3, NOW() + INTERVAL '24 hours')
        ON CONFLICT (key, merchant_id) DO NOTHING
        `,
        [idempotencyKey, merchantId, response]
      );
    }

    res.status(201).json(response);
  } catch (err) {
    console.error('Payment creation failed:', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', description: 'Failed to create payment' } });
  }
});

// REFUND ENDPOINT
app.post('/api/v1/payments/:payment_id/refunds', authenticateMerchant, async (req: AuthenticatedRequest, res) => {
  const { payment_id } = req.params;
  const { amount, reason } = req.body;
  const merchantId = req.merchant!.id;

  if (!amount || amount <= 0) {
    return res.status(400).json({ error: { code: 'BAD_REQUEST', description: 'amount must be positive' } });
  }

  try {
    const paymentCheck = await pool.query(
      'SELECT amount, status, merchant_id FROM payments WHERE id = $1',
      [payment_id]
    );

    if ((paymentCheck.rowCount ?? 0) === 0) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', description: 'Payment not found' } });
    }

    const payment = paymentCheck.rows[0];

    if (payment.merchant_id !== merchantId) {
      return res.status(403).json({ error: { code: 'FORBIDDEN', description: 'Not your payment' } });
    }

    if (payment.status !== 'success') {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', description: 'Payment not in success state' } });
    }

    // Calculate total refunded
    const refunded = await pool.query(
      'SELECT COALESCE(SUM(amount), 0) as total FROM refunds WHERE payment_id = $1 AND status IN ($2, $3)',
      [payment_id, 'pending', 'processed']
    );

    const available = payment.amount - Number(refunded.rows[0].total);

    if (amount > available) {
      return res.status(400).json({ error: { code: 'BAD_REQUEST', description: 'Refund amount exceeds available' } });
    }

    const refundId = 'rfnd_' + Math.random().toString(36).slice(2, 18);

    await pool.query(
      `INSERT INTO refunds (id, payment_id, merchant_id, amount, reason, status)
       VALUES ($1, $2, $3, $4, $5, 'pending')`,
      [refundId, payment_id, merchantId, amount, reason || null]
    );

    res.status(201).json({
      id: refundId,
      payment_id,
      amount,
      reason,
      status: 'pending',
      created_at: new Date().toISOString(),
    });
  } catch (err) {
    console.error('Refund failed:', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', description: 'Refund failed' } });
  }
});

// GET webhook logs
app.get('/api/v1/webhooks', authenticateMerchant, async (req: AuthenticatedRequest, res) => {
  const merchantId = req.merchant!.id;

  const result = await pool.query(
    'SELECT id, event, status, attempts, last_attempt_at, response_code FROM webhook_logs WHERE merchant_id = $1 ORDER BY created_at DESC LIMIT 10',
    [merchantId]
  );

  res.json({ data: result.rows, total: result.rowCount ?? 0 });
});

// Manual retry for failed webhooks
app.post('/api/v1/webhooks/:log_id/retry', authenticateMerchant, async (req: AuthenticatedRequest, res) => {
  const { log_id } = req.params;
  const merchantId = req.merchant!.id;

  try {
    const logRes = await pool.query(
      'SELECT * FROM webhook_logs WHERE id = $1 AND merchant_id = $2 AND status = $3',
      [log_id, merchantId, 'failed']
    );

    if ((logRes.rowCount ?? 0) === 0) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', description: 'Webhook log not found or not failed' } });
    }

    await pool.query(
      'UPDATE webhook_logs SET status = $1, attempts = 0, next_retry_at = NOW() WHERE id = $2',
      ['pending', log_id]
    );

    res.json({ message: 'Retry scheduled' });
  } catch (err) {
    console.error('Webhook retry failed:', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', description: 'Retry failed' } });
  }
});

app.listen(PORT, () => {
  console.log(`Server running → http://localhost:${PORT}`);
});