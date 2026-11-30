import {
  DEFAULT_MARKET_PARAMS,
  LEARN_ARTICLES,
  getLearnArticleBySlug,
  type MarketParams,
  type RouteSeoMeta,
} from '@orderbook/shared';
import { formatInstrumentPrice } from './format';

export function getClientSiteOrigin(): string {
  const configured = import.meta.env.VITE_SITE_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, '');
  }
  return 'http://localhost:5173';
}

export function resolveClientRouteSeo(
  rawPathname: string,
  marketParamsMap: Record<string, MarketParams> = DEFAULT_MARKET_PARAMS,
): RouteSeoMeta {
  const origin = getClientSiteOrigin();
  const cleanPath = (rawPathname.split('?')[0] || '/').replace(/\/+$/, '') || '/';

  if (cleanPath === '/') {
    const canonicalUrl = `${origin}/`;
    const title = 'Glass-Box — Multi-Symbol Stock Order Book & L3 Market Simulator';
    const description =
      'Explore live bid/ask order book depth, Order Book Imbalance (OBI), Price-Time Priority matching, and deterministic L3 replay across TSLA, TCS, INFY, RELIANCE, and HDFCBANK.';
    return {
      path: '/',
      title,
      description,
      canonicalUrl,
      robots: 'index, follow',
      keywords: [
        'stock order book simulator',
        'market microstructure simulator',
        'order book imbalance',
        'price time priority matching engine',
        'ACID stock exchange ledger',
      ],
      ogType: 'website',
      ogUrl: canonicalUrl,
      ogTitle: title,
      ogDescription: description,
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'SoftwareApplication',
          name: 'Glass-Box Stock Order Book & Market Microstructure Simulator',
          applicationCategory: 'FinanceApplication',
          operatingSystem: 'Web',
          url: origin,
          description,
          offers: {
            '@type': 'Offer',
            price: '0',
            priceCurrency: 'USD',
          },
        },
      ],
    };
  }

  const marketMatch = /^\/market\/([a-zA-Z0-9_-]+)$/.exec(cleanPath);
  if (marketMatch) {
    const requested = marketMatch[1].toUpperCase();
    const params = marketParamsMap[requested];
    if (params) {
      const company = params.companyName || params.symbol;
      const baseFormatted = formatInstrumentPrice(params.basePrice, params.symbol);
      const tickFormatted = formatInstrumentPrice(params.tickSize, params.symbol);
      const canonicalUrl = `${origin}/market/${params.symbol}`;
      const title = `${params.symbol} Live Order Book & L3 Replay — ${company} | Glass-Box`;
      const description = `Inspect the live ${params.symbol} (${company}) limit order book with ${baseFormatted} base price, ${tickFormatted} tick size, ±${params.circuitLimitPct}% circuit limits, OBI gauge, and time-travel WAL replay.`;

      return {
        path: `/market/${params.symbol}`,
        title,
        description,
        canonicalUrl,
        robots: 'index, follow',
        keywords: [
          `${params.symbol} order book`,
          `${company} depth chart`,
          `${params.symbol} L3 replay`,
          'order book imbalance',
        ],
        ogType: 'website',
        ogUrl: canonicalUrl,
        ogTitle: title,
        ogDescription: description,
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'Dataset',
            name: `${params.symbol} (${company}) Live Order Book & L3 Replay Stream`,
            description,
            url: canonicalUrl,
            keywords: [`${params.symbol} order book`, `${company} market depth`],
            variableMeasured: [
              'Best Bid Price',
              'Best Ask Price',
              'Order Book Imbalance',
              'Last Traded Price',
            ],
          },
        ],
      };
    }
  }

  if (cleanPath === '/learn') {
    const canonicalUrl = `${origin}/learn`;
    const title = 'Market Microstructure & Exchange DBMS Knowledge Hub | Glass-Box';
    const description =
      'Interactive guides on Order Book Imbalance (OBI), Price-Time Priority matching, PostgreSQL ACID row locks, double-entry ledgers, and Level 3 replay.';
    return {
      path: '/learn',
      title,
      description,
      canonicalUrl,
      robots: 'index, follow',
      keywords: [
        'market microstructure guide',
        'order book imbalance tutorial',
        'matching engine architecture',
      ],
      ogType: 'website',
      ogUrl: canonicalUrl,
      ogTitle: title,
      ogDescription: description,
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: title,
          description,
          url: canonicalUrl,
          hasPart: LEARN_ARTICLES.map((article) => ({
            '@type': 'Article',
            headline: article.title,
            url: `${origin}/learn/${article.slug}`,
          })),
        },
      ],
    };
  }

  const learnMatch = /^\/learn\/([a-z0-9-]+)$/i.exec(cleanPath);
  if (learnMatch) {
    const article = getLearnArticleBySlug(learnMatch[1].toLowerCase());
    if (article) {
      const canonicalUrl = `${origin}/learn/${article.slug}`;
      const title = `${article.title} | Glass-Box Learn`;
      return {
        path: `/learn/${article.slug}`,
        title,
        description: article.description,
        canonicalUrl,
        robots: 'index, follow',
        keywords: article.keywords,
        ogType: 'article',
        ogUrl: canonicalUrl,
        ogTitle: title,
        ogDescription: article.description,
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'Article',
            headline: article.title,
            description: article.description,
            url: canonicalUrl,
            dateModified: article.updatedAt,
            datePublished: article.updatedAt,
            author: {
              '@type': 'Organization',
              name: 'Glass-Box Market Simulator',
              url: origin,
            },
          },
          {
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            mainEntity: article.faqs.map((faq) => ({
              '@type': 'Question',
              name: faq.question,
              acceptedAnswer: {
                '@type': 'Answer',
                text: faq.answer,
              },
            })),
          },
        ],
      };
    }
  }

  if (cleanPath === '/growth') {
    const canonicalUrl = `${origin}/growth`;
    return {
      path: '/growth',
      title: 'SEO & AARRR Growth Hacking Inspector | Glass-Box',
      description: 'Internal SEO audit and AARRR acquisition-to-activation funnel dashboard.',
      canonicalUrl,
      robots: 'noindex, nofollow',
      keywords: ['growth hacking', 'AARRR funnel', 'SEO inspector'],
      ogType: 'website',
      ogUrl: canonicalUrl,
      ogTitle: 'SEO & AARRR Growth Hacking Inspector | Glass-Box',
      ogDescription: 'Internal SEO audit and AARRR funnel metrics.',
      jsonLd: [],
    };
  }

  const fallbackCanonical = `${origin}${cleanPath}`;
  return {
    path: cleanPath,
    title: 'Page Not Found | Glass-Box Stock Order Book',
    description: 'Explore live multi-symbol order books and market microstructure guides on Glass-Box.',
    canonicalUrl: fallbackCanonical,
    robots: 'noindex, follow',
    keywords: ['stock order book'],
    ogType: 'website',
    ogUrl: fallbackCanonical,
    ogTitle: 'Glass-Box Stock Order Book',
    ogDescription: 'Multi-symbol order book and market microstructure simulator.',
    jsonLd: [],
  };
}
