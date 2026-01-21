# Payment Gateway Deliverable 2

## Overview
Production-ready payment gateway with async processing, webhooks, refunds, idempotency, and embeddable SDK.

## Setup

1. Clone repo
2. cd pg-deliverable-2
3. docker-compose up -d (starts Postgres, Redis, API, worker)
4. cd backend && npm install
5. npm run dev (starts API)

Environment variables (.env in backend/):
- DATABASE_URL=postgresql://gateway_user:gateway_pass@localhost:5432/payment_gateway
- PORT=8000
- TEST_MODE=true (optional)

## API Endpoints

- GET /health → health check
- GET /api/v1/test-auth → auth test (headers: X-Api-Key, X-Api-Secret)
- POST /api/v1/payments → create payment (idempotency-key optional)
- POST /api/v1/payments/{id}/refunds → refund payment
- GET /api/v1/webhooks → webhook logs
- POST /api/v1/webhooks/{log_id}/retry → retry failed webhook

## Webhook Integration

- URL: configured in merchants table
- Secret: whsec_test_abc123
- Signature: X-Webhook-Signature (HMAC-SHA256 of payload)
- Events: payment.success / payment.failed / refund.processed
- Retry: 5 attempts (0s, 1min, 5min, 30min, 2hr)

## SDK Integration

Include:
```html
<script src="http://localhost:8000/checkout.js"></script>
Usage:
JavaScriptconst checkout = new PaymentGateway({
  key: 'key_test_abc123',
  orderId: 'order_12345',
  onSuccess: (res) => console.log('Success', res),
  onFailure: (err) => console.log('Failed', err)
});
checkout.open();