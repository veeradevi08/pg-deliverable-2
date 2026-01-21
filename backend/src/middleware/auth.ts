// backend/src/middleware/auth.ts

import type { Request, Response, NextFunction } from 'express';
import { pool } from '../db/connection.ts';

// Export the interface so index.ts can import it
export interface AuthenticatedRequest extends Request {
  merchant?: {
    id: string;
    email: string;
  };
}

export const authenticateMerchant = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) => {
  const apiKey = req.headers['x-api-key'] as string;
  const apiSecret = req.headers['x-api-secret'] as string;

  if (!apiKey || !apiSecret) {
    return res.status(401).json({
      error: {
        code: 'AUTHENTICATION_ERROR',
        description: 'X-Api-Key and X-Api-Secret headers are required'
      }
    });
  }

  try {
    const result = await pool.query(
      'SELECT id, email FROM merchants WHERE api_key = $1 AND api_secret = $2',
      [apiKey, apiSecret]
    );

    if (result.rowCount === 0) {
      return res.status(401).json({
        error: {
          code: 'INVALID_CREDENTIALS',
          description: 'Invalid API key or secret'
        }
      });
    }

    req.merchant = {
      id: result.rows[0].id,
      email: result.rows[0].email
    };

    next();
  } catch (err) {
    console.error('Auth error:', err);
    res.status(500).json({
      error: {
        code: 'SERVER_ERROR',
        description: 'Internal server error during authentication'
      }
    });
  }
};