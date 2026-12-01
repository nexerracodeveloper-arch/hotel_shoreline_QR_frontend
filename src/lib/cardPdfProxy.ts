import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

function resolveBackendApiBase(): string {
  const envUrl = process.env.NEXT_PUBLIC_API_URL;
  if (!envUrl || envUrl.trim() === '') {
    return 'https://hotel-shoreline-qr-backend.onrender.com/api/v1';
  }
  let base = envUrl.trim().replace(/\/+$/, '');
  if (!base.endsWith('/api/v1')) {
    base = base.endsWith('/api') ? `${base}/v1` : `${base}/api/v1`;
  }
  return base;
}

/**
 * Proxies dynamic standee PDF generation from the backend for any room number.
 * Never falls back to Room 201 for other rooms.
 */
export async function serveRoomCardPdf(rawRoomNumber: string): Promise<NextResponse> {
  const roomNumber = decodeURIComponent(rawRoomNumber || '').trim();
  if (!roomNumber) {
    return NextResponse.json({ success: false, error: 'Room number is required' }, { status: 400 });
  }

  const fileName = `Shoreline-Vista-Room-${roomNumber}-QR-Card.pdf`;

  try {
    const backendUrl = `${resolveBackendApiBase()}/guest/room/card-pdf/${encodeURIComponent(roomNumber)}`;
    const upstream = await fetch(backendUrl, { cache: 'no-store' });
    if (upstream.ok && upstream.headers.get('content-type')?.includes('application/pdf')) {
      const pdfArrayBuffer = await upstream.arrayBuffer();
      return new NextResponse(pdfArrayBuffer, {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `inline; filename="${fileName}"`,
          'Cache-Control': 'no-store',
        },
      });
    }
  } catch {
    // Fall through to exact-room static file check only
  }

  const exactPublicPath = path.join(process.cwd(), 'public', fileName);
  if (fs.existsSync(exactPublicPath)) {
    const fileBuffer = fs.readFileSync(exactPublicPath);
    return new NextResponse(fileBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${fileName}"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  return NextResponse.json(
    { success: false, error: `QR Card PDF not found for Room ${roomNumber}` },
    { status: 404 }
  );
}
