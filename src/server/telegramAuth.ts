import crypto from 'node:crypto';

export interface VerifiedTelegramUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  verified: boolean;
}

export function verifyTelegramInitData(
  initData: string | undefined,
  botToken: string | undefined
): VerifiedTelegramUser | null {
  if (!initData || !botToken) return null;

  try {
    const params = new URLSearchParams(initData);
    const hash = params.get('hash');
    if (!hash) return null;

    const authDateStr = params.get('auth_date');
    if (authDateStr) {
      const authDate = Number(authDateStr);
      const nowSec = Math.floor(Date.now() / 1000);
      // Reject initData older than 24 hours
      if (!Number.isFinite(authDate) || nowSec - authDate > 86400) {
        return null;
      }
    }

    const pairs: string[] = [];
    for (const [key, value] of params.entries()) {
      if (key !== 'hash') {
        pairs.push(`${key}=${value}`);
      }
    }
    pairs.sort();
    const dataCheckString = pairs.join('\n');

    const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
    const expectedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

    const a = Buffer.from(hash, 'hex');
    const b = Buffer.from(expectedHash, 'hex');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }

    const userRaw = params.get('user');
    if (!userRaw) return null;
    const parsedUser = JSON.parse(userRaw) as {
      id?: number;
      first_name?: string;
      last_name?: string;
      username?: string;
      language_code?: string;
    };
    if (!parsedUser.id) return null;

    return {
      id: parsedUser.id,
      first_name: parsedUser.first_name || 'Foydalanuvchi',
      last_name: parsedUser.last_name,
      username: parsedUser.username,
      language_code: parsedUser.language_code,
      verified: true,
    };
  } catch {
    return null;
  }
}
