import { NextRequest } from 'next/server';
import { serveRoomCardPdf } from '@/lib/cardPdfProxy';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ roomNumber: string }> }
) {
  const { roomNumber } = await context.params;
  return serveRoomCardPdf(roomNumber);
}
