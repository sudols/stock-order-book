import { describe, it, expect, beforeEach } from 'vitest';
import { DEFAULT_MARKET_PARAMS, LEARN_ARTICLES, SUPPORTED_SYMBOLS } from '@orderbook/shared';
import {
  generateRobotsTxt,
  generateSitemapXml,
  injectSeoIntoHtml,
  resolveRouteSeo,
} from './seo.js';
import { GrowthAnalyticsService } from './growth-analytics.js';
import { createAppRouter } from '../routers/app.js';
import { OrderBook } from '../orderbook.js';
import { PortfolioManager } from '../portfolio-manager.js';
import { MatchingEngine } from '../matching-engine.js';
import { extractBearerToken, isAdminClaims } from '../middleware/auth.js';

describe('SEO & Growth Hacking Services', () => {
  describe('Technical SEO & Programmatic Route Metadata', () => {
    it('generates valid robots.txt with sitemap pointer on localhost by default', () => {
      const txt = generateRobotsTxt();
      expect(txt).toContain('User-agent: *');
      expect(txt).toContain('Allow: /market/');
      expect(txt).toContain('Allow: /learn');
      expect(txt).toContain('Disallow: /api/');
      expect(txt).toContain('Disallow: /growth');
      expect(txt).toContain('Sitemap: http://localhost:5173/sitemap.xml');
    });

    it('generates XML sitemap containing all supported symbols and learn articles', () => {
      const xml = generateSitemapXml(DEFAULT_MARKET_PARAMS, 'http://localhost:5173');
      expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
      expect(xml).toContain('<loc>http://localhost:5173/</loc>');
      expect(xml).toContain('<loc>http://localhost:5173/learn</loc>');

      for (const sym of SUPPORTED_SYMBOLS) {
        expect(xml).toContain(`<loc>http://localhost:5173/market/${sym}</loc>`);
      }
      for (const article of LEARN_ARTICLES) {
        expect(xml).toContain(`<loc>http://localhost:5173/learn/${article.slug}</loc>`);
      }
    });

    it('resolves programmatic symbol metadata & Dataset JSON-LD case-insensitively', () => {
      const seo = resolveRouteSeo('/market/tsla', DEFAULT_MARKET_PARAMS, 'http://localhost:5173');
      expect(seo.path).toBe('/market/TSLA');
      expect(seo.canonicalUrl).toBe('http://localhost:5173/market/TSLA');
      expect(seo.title).toContain('TSLA');
      expect(seo.title).toContain('Tesla Inc');
      expect(seo.description).toContain('$197.00');
      expect(seo.robots).toBe('index, follow');
      expect(seo.jsonLd.some((s) => s['@type'] === 'Dataset')).toBe(true);
      expect(seo.jsonLd.some((s) => s['@type'] === 'SoftwareApplication')).toBe(true);
    });

    it('resolves Knowledge Hub article metadata with Article and FAQPage JSON-LD', () => {
      const seo = resolveRouteSeo(
        '/learn/order-book-imbalance',
        DEFAULT_MARKET_PARAMS,
        'http://localhost:5173',
      );
      expect(seo.ogType).toBe('article');
      expect(seo.canonicalUrl).toBe('http://localhost:5173/learn/order-book-imbalance');
      expect(seo.jsonLd.some((s) => s['@type'] === 'Article')).toBe(true);
      expect(seo.jsonLd.some((s) => s['@type'] === 'FAQPage')).toBe(true);
    });

    it('marks /growth and unknown paths as noindex', () => {
      const growthSeo = resolveRouteSeo('/growth', DEFAULT_MARKET_PARAMS);
      expect(growthSeo.robots).toBe('noindex, nofollow');

      const missingSeo = resolveRouteSeo('/does-not-exist', DEFAULT_MARKET_PARAMS);
      expect(missingSeo.robots).toBe('noindex, follow');
    });

    it('injects SEO metadata and deduplicates static OG/robots tags safely', () => {
      const template = `<!doctype html><html><head><meta name="description" content="old" /><meta name="robots" content="index, follow" /><meta property="og:title" content="Old OG" /><title>Old</title></head><body></body></html>`;
      const seo = resolveRouteSeo('/market/TCS', DEFAULT_MARKET_PARAMS, 'http://localhost:5173');
      const output = injectSeoIntoHtml(template, seo);

      expect(output).toContain('<title>TCS Live Order Book');
      expect(output).toContain('<link rel="canonical" href="http://localhost:5173/market/TCS" />');
      expect(output).toContain('application/ld+json');
      expect(output).not.toContain('<title>Old</title>');
      expect(output).not.toContain('Old OG');
      expect(output.match(/property="og:title"/g)?.length).toBe(1);
    });
  });

  describe('AARRR Growth Analytics Service', () => {
    let service: GrowthAnalyticsService;

    beforeEach(() => {
      service = new GrowthAnalyticsService(null);
    });

    it('aggregates unique sessions, UTM attribution, and AARRR funnel conversion rates', () => {
      service.recordEvent({
        stage: 'acquisition_view',
        path: '/market/TSLA',
        symbol: 'TSLA',
        utmSource: 'google',
        utmMedium: 'organic',
        sessionId: 'sess-1',
      });
      service.recordEvent({
        stage: 'activation_interact',
        path: '/market/TSLA',
        symbol: 'TSLA',
        utmSource: 'google',
        utmMedium: 'organic',
        sessionId: 'sess-1',
      });
      service.recordEvent({
        stage: 'activation_signup',
        path: '/market/TSLA',
        symbol: 'TSLA',
        utmSource: 'google',
        utmMedium: 'organic',
        sessionId: 'sess-1',
      });
      service.recordEvent({
        stage: 'activation_first_trade',
        path: '/market/TSLA',
        symbol: 'TSLA',
        utmSource: 'google',
        utmMedium: 'organic',
        sessionId: 'sess-1',
      });
      service.recordEvent({
        stage: 'acquisition_view',
        path: '/learn/order-book-imbalance',
        utmSource: 'linkedin',
        utmMedium: 'social',
        sessionId: 'sess-2',
      });

      const summary = service.getSummary();
      expect(summary.totalSessions).toBe(2);
      expect(summary.stageCounts.acquisition_view).toBe(2);
      expect(summary.stageCounts.activation_signup).toBe(1);
      expect(summary.conversionRates.visitorToInteractPct).toBe(50);
      expect(summary.conversionRates.visitorToSignupPct).toBe(50);
      expect(summary.conversionRates.signupToFirstTradePct).toBe(100);
      expect(summary.topUtmSources[0]).toMatchObject({
        source: 'google',
        medium: 'organic',
        sessions: 1,
        signups: 1,
      });
      expect(summary.topLandingPaths[0]).toMatchObject({
        path: '/market/TSLA',
        views: 1,
      });
    });

    it('rejects malformed growth event stages', () => {
      expect(() =>
        service.recordEvent({
          stage: 'invalid_stage' as any,
          path: '/',
          sessionId: 'sess-x',
        }),
      ).toThrow();
    });
  });

  describe('AI Tutor Auth Gating (Anti-Abuse)', () => {
    it('blocks unauthenticated AI Tutor calls when requireAuthForAiTutor is enabled', async () => {
      const books = new Map<string, OrderBook>([['TCS', new OrderBook('TCS')]]);
      const portfolioManager = new PortfolioManager();
      const matchingEngine = new MatchingEngine(books, portfolioManager);

      const router = createAppRouter({
        matchingEngine,
        portfolioManager,
        io: { to: () => ({ emit: () => {} }), emit: () => {} } as any,
        requireAuthForAiTutor: true,
      });

      const caller = router.createCaller({} as any);
      await expect(
        caller.aiTutor.askQuestion({ message: 'Why did TCS move?', symbol: 'TCS' }),
      ).rejects.toThrow(/Unauthorized/i);
    });
  });

  describe('Admin Auth Gating for Growth & SEO', () => {
    it('extracts bearer tokens from Authorization headers', () => {
      expect(extractBearerToken('Bearer abc.def.ghi')).toBe('abc.def.ghi');
      expect(extractBearerToken('bearer   xyz123  ')).toBe('xyz123');
      expect(extractBearerToken(undefined)).toBeNull();
      expect(extractBearerToken('Basic dXNlcjpwYXNz')).toBeNull();
      expect(extractBearerToken('Bearer ')).toBeNull();
    });

    it('grants admin access only for admin custom claims, ADMIN role, or ADMIN_EMAILS', () => {
      expect(isAdminClaims({ admin: true }, '')).toBe(true);
      expect(isAdminClaims({ role: 'ADMIN' }, '')).toBe(true);
      expect(isAdminClaims({ email: 'admin@glassbox.dev' }, undefined)).toBe(true);
      expect(isAdminClaims({ email: 'Boss@Example.com' }, 'ops@example.com, boss@example.com')).toBe(true);
      expect(isAdminClaims({ admin: false, role: 'STUDENT', email: 'student@example.com' }, 'boss@example.com')).toBe(false);
      expect(isAdminClaims({ email: 'normaluser@gmail.com' }, undefined)).toBe(false);
      expect(isAdminClaims({}, '')).toBe(false);
    });
  });
});
