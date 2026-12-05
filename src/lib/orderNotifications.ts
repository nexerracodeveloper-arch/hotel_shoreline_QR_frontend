'use client';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  return sharedAudioCtx;
}

/**
 * Unlocks Web Audio on the first user gesture so background order chimes are never blocked.
 */
export function unlockOrderAudio(): void {
  const ctx = getAudioContext();
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
}

/**
 * Plays a clear multi-tone chime for incoming room service orders.
 */
export function playOrderAlertChime(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const playBell = (startOffset: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t0 = ctx.currentTime + startOffset;

      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, t0); // D5
      osc.frequency.setValueAtTime(880, t0 + 0.12); // A5
      osc.frequency.setValueAtTime(1174.66, t0 + 0.24); // D6

      gain.gain.setValueAtTime(0.35, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.65);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(t0);
      osc.stop(t0 + 0.65);
    };

    playBell(0);
    playBell(0.45);
  } catch {
    // Audio autoplay policy fallback
  }
}

export type BrowserNotifPermission = NotificationPermission | 'unsupported';

export function getBrowserNotificationPermission(): BrowserNotifPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<BrowserNotifPermission> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function showNewOrderBrowserNotification(order: {
  id: string;
  orderNumber?: string;
  roomNumber?: string | number;
  totalAmount?: number;
  items?: Array<{ quantity?: number; menuItemName?: string; name?: string; menuItem?: { name?: string } }>;
}): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    const itemSummary = (order.items || [])
      .slice(0, 4)
      .map((it) => `${it.quantity || 1}x ${it.menuItemName || it.name || it.menuItem?.name || 'Item'}`)
      .join(', ');

    const moreCount = (order.items || []).length > 4 ? ` +${(order.items || []).length - 4} more` : '';
    const amountText = order.totalAmount ? ` • ₹${order.totalAmount}` : '';

    const notif = new Notification(`🛎️ New Order — Room ${order.roomNumber || '—'}`, {
      body: `Order #${order.orderNumber || ''}${amountText}${itemSummary ? `\n${itemSummary}${moreCount}` : ''}`,
      icon: '/logo.png',
      tag: `shoreline-order-${order.id}`,
      requireInteraction: true,
    });

    notif.onclick = () => {
      window.focus();
      notif.close();
    };
  } catch {
    // Ignore environments that block direct Notification constructor
  }
}
