// Vercel Function: GET /api/health
import { handleHealth } from '../server/handlers.js';

export function GET(request: Request) {
  return handleHealth(request);
}
