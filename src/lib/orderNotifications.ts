'use client';

import { api } from './api';

let sharedAudioCtx: AudioContext | null = null;
let swRegistrationPromise: Promise<ServiceWorkerRegistration | null> | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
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
 * Plays one clean alert chime for incoming room service orders.
 */
export function playOrderAlertChime(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const t0 = ctx.currentTime;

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

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function registerOrderServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  if (!swRegistrationPromise) {
    swRegistrationPromise = navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then(() => navigator.serviceWorker.ready)
      .catch(() => null);
  }
  return swRegistrationPromise;
}

/**
 * Registers the Service Worker and subscribes the device to backend Web Push (FCM / APNs),
 * allowing Chrome mobile notifications even when staff are using WhatsApp or Chrome is closed.
 */
export async function ensureOrderPushSubscription(promptIfNeeded: boolean): Promise<{
  permission: BrowserNotifPermission;
  subscribed: boolean;
  endpoint?: string;
}> {
  let permission = getBrowserNotificationPermission();
  if (permission === 'unsupported') {
    return { permission, subscribed: false };
  }

  if (permission === 'default' && promptIfNeeded) {
    permission = await requestBrowserNotificationPermission();
  }

  if (permission !== 'granted') {
    return { permission, subscribed: false };
  }

  const reg = await registerOrderServiceWorker();
  if (!reg || !('pushManager' in reg)) {
    return { permission, subscribed: false };
  }

  try {
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const vapidRes = await api.admin.getPushVapidKey();
      if (!vapidRes?.publicKey) {
        return { permission, subscribed: false };
      }
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidRes.publicKey),
      });
    }

    const subJson = sub.toJSON();
    await api.admin.subscribePush(subJson);
    return { permission, subscribed: true, endpoint: sub.endpoint };
  } catch {
    return { permission, subscribed: false };
  }
}

export async function showNewOrderBrowserNotification(order: {
  id: string;
  orderNumber?: string;
  roomNumber?: string | number;
  totalAmount?: number;
  items?: Array<{
    quantity?: number;
    menuItemName?: string;
    name?: string;
    menuItem?: { name?: string };
  }>;
}): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  const itemSummary = (order.items || [])
    .slice(0, 4)
    .map((it) => `${it.quantity || 1}x ${it.menuItemName || it.name || it.menuItem?.name || 'Item'}`)
    .join(', ');

  const moreCount = (order.items || []).length > 4 ? ` +${(order.items || []).length - 4} more` : '';
  const amountText = order.totalAmount ? ` • ₹${order.totalAmount}` : '';
  const title = `🛎️ New Order — Room ${order.roomNumber || '—'}`;
  const body = `Order #${order.orderNumber || ''}${amountText}${
    itemSummary ? `\n${itemSummary}${moreCount}` : ''
  }`;
  const tag = `shoreline-order-${order.id}`;

  // Prefer ServiceWorkerRegistration.showNotification (required on Android Chrome)
  const reg = await registerOrderServiceWorker();
  if (reg && 'showNotification' in reg) {
    try {
      await reg.showNotification(title, {
        body,
        icon: '/icon-192.png',
        badge: '/icon-192.png',
        tag,
        requireInteraction: true,
        data: { url: '/admin/order-desk' },
      });
      return;
    } catch {
      // Fall back to window Notification on desktop if SW showNotification fails
    }
  }

  try {
    const notif = new Notification(title, {
      body,
      icon: '/icon-192.png',
      tag,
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
