import QRCode from 'qrcode';

export interface StandeeRoomInput {
  roomNumber: string | number;
  floor?: number | string | null;
  qrToken: string;
}

const CARD_WIDTH = 1008;
const CARD_HEIGHT = 1436;
const CARD_DPI = 300;

let cachedTemplatePromise: Promise<HTMLImageElement> | null = null;

function loadMasterTemplate(): Promise<HTMLImageElement> {
  if (!cachedTemplatePromise) {
    cachedTemplatePromise = new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = (err) => {
        cachedTemplatePromise = null;
        reject(err);
      };
      img.src = '/master_standee_template.png';
    });
  }
  return cachedTemplatePromise;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

const DEFAULT_QR_ORIGIN = 'https://shoreline.petabhuk.com';

export function resolveGuestRoomUrl(qrToken: string, originOverride?: string): string {
  const configuredOrigin = process.env.NEXT_PUBLIC_QR_BASE_URL?.trim();
  const baseOrigin = (originOverride || configuredOrigin || DEFAULT_QR_ORIGIN).replace(/\/+$/, '');
  return `${baseOrigin}/room/${qrToken}`;
}

/**
 * Renders the official 1008x1436 Shoreline Vista standee card onto an HTML5 Canvas
 * with the exact room number, floor badge, and room-specific QR code.
 */
export async function generateRoomStandeeCanvas(
  room: StandeeRoomInput,
  originOverride?: string
): Promise<HTMLCanvasElement> {
  const targetUrl = resolveGuestRoomUrl(room.qrToken, originOverride);

  const [templateImg, qrDataUrl] = await Promise.all([
    loadMasterTemplate(),
    QRCode.toDataURL(targetUrl, {
      width: 400,
      margin: 0,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
      errorCorrectionLevel: 'H',
    }),
  ]);

  const qrImg = await loadImage(qrDataUrl);

  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context');
  }

  // Draw pristine master template background
  ctx.drawImage(templateImg, 0, 0, CARD_WIDTH, CARD_HEIGHT);

  // 1. Update Room Number inside Navy Box (centered at x=457, below "PREMIUM ROOM")
  ctx.fillStyle = '#111729';
  ctx.fillRect(306, 197, 302, 58);

  const roomText = `ROOM ${room.roomNumber}`;
  let fontSize = 44;
  ctx.font = `600 ${fontSize}px -apple-system, BlinkMacSystemFont, "Helvetica Neue", Helvetica, Arial, sans-serif`;
  while (fontSize > 24 && ctx.measureText(roomText).width > 282) {
    fontSize -= 2;
    ctx.font = `600 ${fontSize}px -apple-system, BlinkMacSystemFont, "Helvetica Neue", Helvetica, Arial, sans-serif`;
  }
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(roomText, 457, 228);

  // 2. Update Floor Badge to the right of the Navy Box
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(638, 195, 190, 42);

  const floorVal = room.floor !== undefined && room.floor !== null && String(room.floor).trim() !== ''
    ? String(room.floor).trim()
    : '1';
  ctx.fillStyle = '#5e6878';
  ctx.font = '500 18px -apple-system, BlinkMacSystemFont, "Helvetica Neue", Helvetica, Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`Floor ${floorVal}`, 648, 212);

  // 3. Paste crisp room-specific QR code at x=348, y=775 (310x309)
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(344, 771, 318, 318);
  ctx.drawImage(qrImg, 348, 775, 310, 309);

  return canvas;
}

export async function generateRoomStandeePngDataUrl(
  room: StandeeRoomInput,
  originOverride?: string
): Promise<string> {
  const canvas = await generateRoomStandeeCanvas(room, originOverride);
  return canvas.toDataURL('image/png');
}

/**
 * Wraps a JPEG byte array into a valid single-page 300-DPI PDF Blob.
 */
export function buildJpegPdfBlob(
  jpegBytes: Uint8Array,
  widthPx = CARD_WIDTH,
  heightPx = CARD_HEIGHT,
  dpi = CARD_DPI
): Blob {
  const encoder = new TextEncoder();
  const widthPt = ((widthPx * 72) / dpi).toFixed(2);
  const heightPt = ((heightPx * 72) / dpi).toFixed(2);

  const contentStream = `q ${widthPt} 0 0 ${heightPt} 0 0 cm /Im0 Do Q`;

  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0]; // object 0
  let currentOffset = 0;

  const pushBytes = (bytes: Uint8Array) => {
    chunks.push(bytes);
    currentOffset += bytes.length;
  };
  const pushStr = (str: string) => pushBytes(encoder.encode(str));

  pushBytes(
    new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])
  );

  // 1: Catalog
  offsets.push(currentOffset);
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // 2: Pages
  offsets.push(currentOffset);
  pushStr('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

  // 3: Page
  offsets.push(currentOffset);
  pushStr(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [ 0 0 ${widthPt} ${heightPt} ] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`
  );

  // 4: Image XObject (JPEG)
  offsets.push(currentOffset);
  pushStr(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${widthPx} /Height ${heightPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
  );
  pushBytes(jpegBytes);
  pushStr('\nendstream\nendobj\n');

  // 5: Page Content Stream
  offsets.push(currentOffset);
  pushStr(
    `5 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}\nendstream\nendobj\n`
  );

  const xrefStart = currentOffset;
  pushStr(`xref\n0 ${offsets.length}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i < offsets.length; i++) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(
    `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`
  );

  const totalSize = chunks.reduce((acc, c) => acc + c.length, 0);
  const combined = new Uint8Array(totalSize);
  let pos = 0;
  for (const c of chunks) {
    combined.set(c, pos);
    pos += c.length;
  }

  return new Blob([combined], { type: 'application/pdf' });
}

export async function generateRoomStandeePdfBlob(
  room: StandeeRoomInput,
  originOverride?: string
): Promise<Blob> {
  const canvas = await generateRoomStandeeCanvas(room, originOverride);
  const jpegBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to encode standee JPEG'))),
      'image/jpeg',
      0.95
    );
  });
  const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
  return buildJpegPdfBlob(jpegBytes, CARD_WIDTH, CARD_HEIGHT, CARD_DPI);
}

export function triggerDownload(urlOrBlob: string | Blob, fileName: string) {
  const isBlob = urlOrBlob instanceof Blob;
  const href = isBlob ? URL.createObjectURL(urlOrBlob) : urlOrBlob;
  const link = document.createElement('a');
  link.href = href;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  if (isBlob) {
    setTimeout(() => URL.revokeObjectURL(href), 15000);
  }
}
