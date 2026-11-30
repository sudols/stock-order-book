import type { GrowthEventInput, GrowthStage } from '@orderbook/shared';
import { API_URL } from '../trpc';

const SESSION_KEY = 'gb_growth_session_id';
const UTM_KEY = 'gb_growth_utm';
const FIRST_TRADE_KEY = 'gb_growth_first_trade_tracked';

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
  }
}

interface StoredUtm {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
}

export function getOrCreateGrowthSessionId(): string {
  if (typeof window === 'undefined') return 'ssr-session';
  try {
    let existing = window.sessionStorage.getItem(SESSION_KEY);
    if (!existing) {
      existing =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `sess-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      window.sessionStorage.setItem(SESSION_KEY, existing);
    }
    return existing;
  } catch {
    return `sess-${Date.now()}`;
  }
}

export function captureUtmFromLocation(search: string): StoredUtm {
  if (typeof window === 'undefined') return {};
  const params = new URLSearchParams(search);
  const utmSource = params.get('utm_source') || params.get('ref') || undefined;
  const utmMedium = params.get('utm_medium') || undefined;
  const utmCampaign = params.get('utm_campaign') || undefined;

  if (utmSource || utmMedium || utmCampaign) {
    const next: StoredUtm = {
      ...(utmSource ? { utmSource } : {}),
      ...(utmMedium ? { utmMedium } : {}),
      ...(utmCampaign ? { utmCampaign } : {}),
    };
    try {
      window.sessionStorage.setItem(UTM_KEY, JSON.stringify(next));
    } catch {
      // ignore storage failure
    }
    return next;
  }

  try {
    const raw = window.sessionStorage.getItem(UTM_KEY);
    return raw ? (JSON.parse(raw) as StoredUtm) : {};
  } catch {
    return {};
  }
}

export function trackGrowthEvent(
  stage: GrowthStage,
  options?: {
    path?: string;
    symbol?: string;
    meta?: Record<string, string | number | boolean>;
  },
): void {
  if (typeof window === 'undefined') return;

  // Fire activation_first_trade once per session for clean funnel conversion math
  if (stage === 'activation_first_trade') {
    try {
      if (window.sessionStorage.getItem(FIRST_TRADE_KEY) === '1') return;
      window.sessionStorage.setItem(FIRST_TRADE_KEY, '1');
    } catch {
      // ignore
    }
  }

  const utm = captureUtmFromLocation(window.location.search);
  const payload: GrowthEventInput = {
    stage,
    path: options?.path || window.location.pathname || '/',
    ...(options?.symbol ? { symbol: options.symbol } : {}),
    ...(utm.utmSource ? { utmSource: utm.utmSource } : {}),
    ...(utm.utmMedium ? { utmMedium: utm.utmMedium } : {}),
    ...(utm.utmCampaign ? { utmCampaign: utm.utmCampaign } : {}),
    ...(document.referrer ? { referrer: document.referrer.slice(0, 450) } : {}),
    sessionId: getOrCreateGrowthSessionId(),
    ...(options?.meta ? { meta: options.meta } : {}),
  };

  const url = `${API_URL}/api/growth/event`;
  try {
    if (typeof window.gtag === 'function') {
      window.gtag('event', stage, {
        page_path: payload.path,
        ...(payload.symbol ? { symbol: payload.symbol } : {}),
        ...(payload.utmSource ? { utm_source: payload.utmSource } : {}),
        ...(payload.utmMedium ? { utm_medium: payload.utmMedium } : {}),
        ...(payload.utmCampaign ? { utm_campaign: payload.utmCampaign } : {}),
        ...(payload.meta ? payload.meta : {}),
      });
    }
  } catch {
    // Non-blocking analytics failure should never affect trading UX
  }

  try {
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {
      // Non-blocking analytics failure should never affect trading UX
    });
  } catch {
    // ignore
  }
}
