export interface TgWebAppUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
}

interface TelegramWebAppInstance {
  initData: string;
  initDataUnsafe?: {
    user?: TgWebAppUser;
  };
  colorScheme?: 'light' | 'dark';
  ready: () => void;
  expand: () => void;
  HapticFeedback?: {
    impactOccurred: (style: 'light' | 'medium' | 'heavy') => void;
    notificationOccurred: (type: 'error' | 'success' | 'warning') => void;
  };
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebAppInstance;
    };
  }
}

export function initTelegramWebApp(): {
  isInsideTelegram: boolean;
  initData: string;
  user: TgWebAppUser | null;
  colorScheme: 'light' | 'dark';
} {
  const tg = typeof window !== 'undefined' ? window.Telegram?.WebApp : undefined;
  if (tg && tg.initData) {
    try {
      tg.ready();
      tg.expand();
    } catch {
      // Ignore outside Telegram
    }
    return {
      isInsideTelegram: true,
      initData: tg.initData,
      user: tg.initDataUnsafe?.user || null,
      colorScheme: tg.colorScheme === 'dark' ? 'dark' : 'light',
    };
  }
  return {
    isInsideTelegram: false,
    initData: '',
    user: null,
    colorScheme: 'light',
  };
}

export function triggerHaptic(type: 'success' | 'error' | 'light'): void {
  const tg = typeof window !== 'undefined' ? window.Telegram?.WebApp : undefined;
  if (!tg?.HapticFeedback) return;
  try {
    if (type === 'light') {
      tg.HapticFeedback.impactOccurred('light');
    } else {
      tg.HapticFeedback.notificationOccurred(type);
    }
  } catch {
    // Ignore
  }
}
