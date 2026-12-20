const USERNAME_REGEX = /^[A-Za-z][A-Za-z0-9_]{3,31}$/;
const REQUEST_ID_REGEX = /^[A-Za-z0-9\-_.:]{1,36}$/;
const PLAYER_ID_REGEX = /^[0-9]{4,20}$/;

export function normalizeTelegramUsername(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  let value = raw.trim();
  if (!value) return null;

  // Strip https://t.me/ or http://t.me/ or t.me/
  value = value.replace(/^https?:\/\/(t\.me|telegram\.me)\//i, '');
  value = value.replace(/^(t\.me|telegram\.me)\//i, '');
  value = value.replace(/^@+/, '');
  // Strip trailing slash or query params
  value = value.split(/[/?#]/)[0].trim();

  if (!USERNAME_REGEX.test(value)) {
    return null;
  }
  return value;
}

export function normalizePostLink(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  let value = raw.trim();
  if (!value) return null;

  if (!/^https?:\/\//i.test(value)) {
    if (/^(t\.me|telegram\.me)\//i.test(value)) {
      value = `https://${value}`;
    } else {
      return null;
    }
  }

  try {
    const parsed = new URL(value);
    const host = parsed.hostname.toLowerCase();
    if (host !== 't.me' && host !== 'telegram.me') {
      return null;
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    // Public channel post: /channel_name/123 or private supergroup/channel: /c/1234567890/45
    const publicMatch = /^\/[A-Za-z][A-Za-z0-9_]{3,31}\/[0-9]+$/.test(cleanPath);
    const privateMatch = /^\/c\/[0-9]{4,20}\/[0-9]+$/.test(cleanPath);
    if (!publicMatch && !privateMatch) {
      return null;
    }
    return `https://t.me${cleanPath}`;
  } catch {
    return null;
  }
}

export function validatePlayerId(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim();
  return PLAYER_ID_REGEX.test(cleaned) ? cleaned : null;
}

export function validateRequestId(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim();
  return REQUEST_ID_REGEX.test(cleaned) ? cleaned : null;
}

export function generateRequestId(prefix = 'sp'): string {
  const safePrefix = prefix.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 8) || 'sp';
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `${safePrefix}-${ts}-${rand}`.slice(0, 36);
}

export function validateTonConnectLink(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('tc://') || trimmed.length < 10 || trimmed.length > 2048) {
    return null;
  }
  return trimmed;
}

export function validateGiftComment(raw: string | undefined): { valid: boolean; cleaned: string } {
  if (!raw) return { valid: true, cleaned: '' };
  const cleaned = raw.trim();
  if (cleaned.length > 200) {
    return { valid: false, cleaned };
  }
  return { valid: true, cleaned };
}

export function formatUzs(amount: number): string {
  const rounded = Math.round(Number.isFinite(amount) ? amount : 0);
  return `${rounded.toLocaleString('uz-UZ').replace(/[\s\u00A0,]+/g, ' ')} UZS`;
}

export function formatCompactDate(unixSeconds: number): string {
  if (!unixSeconds) return '—';
  const date = new Date(unixSeconds * 1000);
  return date.toLocaleString('uz-UZ', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const FRAGMENT_SLUG_REGEX = /^[a-z0-9]{2,40}-[0-9]{1,10}$/;

/**
 * Converts a Telegram NFT collection name/id and serial number into the
 * official Fragment collectible slug (e.g. "Durov’s Cap", 342 -> "durovscap-342").
 */
export function buildFragmentGiftSlug(
  collectionOrId: string | undefined | null,
  num: number | string | undefined | null
): string | null {
  if (!collectionOrId || num === undefined || num === null) return null;
  const cleanCol = String(collectionOrId)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  const cleanNum = String(num).replace(/[^0-9]/g, '');
  if (!cleanCol || !cleanNum) return null;
  const slug = `${cleanCol}-${cleanNum}`;
  return FRAGMENT_SLUG_REGEX.test(slug) ? slug : null;
}

export function isValidFragmentGiftSlug(slug: string): boolean {
  return FRAGMENT_SLUG_REGEX.test(slug);
}

