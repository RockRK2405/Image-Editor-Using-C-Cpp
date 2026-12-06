// Vercel Function: POST /api/process - runs the native C++ engine on a PNG
import { handleProcess } from '../server/handlers.js';

export function POST(request: Request) {
  return handleProcess(request);
}

export function GET(request: Request) {
  return handleProcess(request);
}

export function OPTIONS(request: Request) {
  return handleProcess(request);
}
