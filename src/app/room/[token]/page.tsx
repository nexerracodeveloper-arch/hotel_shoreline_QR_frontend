import GuestRoomClient from './GuestRoomClient';
import fallbackSnapshot from '@/data/shoreline_menu_fallback.json';

export const dynamic = 'force-dynamic';

function resolveServerApiBase(): string {
  const envUrl = process.env.NEXT_PUBLIC_API_URL;
  if (!envUrl || typeof envUrl !== 'string' || envUrl.trim() === '') {
    return 'https://hotel-shoreline-qr-backend.onrender.com/api/v1';
  }
  let base = envUrl.trim().replace(/\/+$/, '');
  if (!base.endsWith('/api/v1')) {
    if (base.endsWith('/api')) {
      base = `${base}/v1`;
    } else {
      base = `${base}/api/v1`;
    }
  }
  return base;
}

function parseRoomFromToken(qrToken: string): { roomNumber: string; floor: number } | null {
  const match = qrToken.match(/^qr_room_([a-z0-9]+)_/i);
  if (!match) return null;
  const roomNumber = match[1].toUpperCase();
  const digits = parseInt(roomNumber, 10);
  const floor = !isNaN(digits) && digits >= 100 ? Math.floor(digits / 100) : 1;
  return { roomNumber, floor };
}

async function getCachedCatalog(apiBase: string) {
  try {
    const res = await fetch(`${apiBase}/guest/catalog`, {
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(700),
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.success && Array.isArray(data.catalog) && data.catalog.length > 0) {
        return { hotel: data.hotel, catalog: data.catalog };
      }
    }
  } catch {
    // Fall back to bundled snapshot below
  }
  return fallbackSnapshot;
}

export default async function GuestRoomPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const apiBase = resolveServerApiBase();

  let initialRoomData: any = null;
  let isInitialFallback = false;

  try {
    const res = await fetch(`${apiBase}/guest/room/${encodeURIComponent(token)}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(1500),
    });

    if (res.ok) {
      const data = await res.json();
      if (data?.success && data?.room) {
        initialRoomData = data;
      }
    } else if (res.status === 404) {
      return <GuestRoomClient qrToken={token} initialRoomData={null} isInitialFallback={false} />;
    }
  } catch {
    // Backend timed out (e.g., cold start) — serve cached/bundled catalog immediately
  }

  if (!initialRoomData) {
    const parsedRoom = parseRoomFromToken(token);
    if (parsedRoom) {
      const catalogData = await getCachedCatalog(apiBase);
      initialRoomData = {
        success: true,
        hotel: catalogData.hotel,
        room: {
          id: '',
          roomNumber: parsedRoom.roomNumber,
          floor: parsedRoom.floor,
          type: 'PREMIUM',
          amenities: [],
          description: null,
        },
        activeGuest: null,
        catalog: catalogData.catalog,
        recentOrders: [],
        recentRequests: [],
      };
      isInitialFallback = true;
    }
  }

  return (
    <GuestRoomClient
      qrToken={token}
      initialRoomData={initialRoomData}
      isInitialFallback={isInitialFallback}
    />
  );
}
