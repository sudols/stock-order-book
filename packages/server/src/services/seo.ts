import {
  DEFAULT_MARKET_PARAMS,
  LEARN_ARTICLES,
  getLearnArticleBySlug,
  type MarketParams,
  type RouteSeoMeta,
} from '@orderbook/shared';

const DEFAULT_ORIGIN = 'http://localhost:5173';

export function resolveSiteOrigin(fallbackOrigin?: string): string {
  const configured = process.env.SITE_URL?.trim();
  const base = configured || fallbackOrigin?.trim() || DEFAULT_ORIGIN;
  return base.replace(/\/+$/, '');
}

function escapeHtmlAttr(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function escapeHtmlText(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function escapeXml(value: string): string {
  return escapeHtmlAttr(value).replaceAll("'", '&apos;');
}

function formatPriceForMeta(price: number, symbol: string): string {
  const currency = symbol === 'TSLA' ? '$' : '₹';
  return `${currency}${price.toFixed(2)}`;
}

function buildSoftwareAppJsonLd(origin: string): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'Glass-Box Stock Order Book & Market Microstructure Simulator',
    applicationCategory: 'FinanceApplication',
    operatingSystem: 'Web',
    url: origin,
    description:
      'Interactive multi-symbol limit order book simulator with ACID PostgreSQL settlements, double-entry ledgers, OBI telemetry, and Level 3 deterministic replay.',
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
  };
}

function buildMarketJsonLd(
  origin: string,
  params: MarketParams,
  canonicalUrl: string,
): Array<Record<string, unknown>> {
  const company = params.companyName || params.symbol;
  return [
    buildSoftwareAppJsonLd(origin),
    {
      '@context': 'https://schema.org',
      '@type': 'Dataset',
      name: `${params.symbol} (${company}) Live Order Book & L3 Replay Stream`,
      description: `Real-time bid/ask depth ladder, Order Book Imbalance (OBI), and deterministic Write-Ahead Log replay for ${params.symbol} (${company}).`,
      url: canonicalUrl,
      keywords: [
        `${params.symbol} order book`,
        `${company} market depth`,
        'order book imbalance',
        'price time priority',
      ],
      variableMeasured: [
        'Best Bid Price',
        'Best Ask Price',
        'Order Book Imbalance',
        'Last Traded Price',
      ],
    },
  ];
}

function buildLearnArticleJsonLd(
  origin: string,
  article: NonNullable<ReturnType<typeof getLearnArticleBySlug>>,
  canonicalUrl: string,
): Array<Record<string, unknown>> {
  return [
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
      keywords: article.keywords.join(', '),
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
  ];
}

/**
 * Resolve route-specific SEO metadata, canonical URL, Open Graph tags,
 * and Schema.org JSON-LD payloads for crawlers and client head synchronization.
 */
export function resolveRouteSeo(
  rawPathname: string,
  marketParamsMap: Record<string, MarketParams> = DEFAULT_MARKET_PARAMS,
  originInput?: string,
): RouteSeoMeta {
  const origin = resolveSiteOrigin(originInput);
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
      jsonLd: [buildSoftwareAppJsonLd(origin)],
    };
  }

  const marketMatch = /^\/market\/([a-zA-Z0-9_-]+)$/.exec(cleanPath);
  if (marketMatch) {
    const requested = marketMatch[1].toUpperCase();
    const params = marketParamsMap[requested];
    if (params) {
      const company = params.companyName || params.symbol;
      const baseFormatted = formatPriceForMeta(params.basePrice, params.symbol);
      const tickFormatted = formatPriceForMeta(params.tickSize, params.symbol);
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
        jsonLd: buildMarketJsonLd(origin, params, canonicalUrl),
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
        'double entry exchange ledger',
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
        jsonLd: buildLearnArticleJsonLd(origin, article, canonicalUrl),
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

export function generateRobotsTxt(originInput?: string): string {
  const origin = resolveSiteOrigin(originInput);
  return [
    'User-agent: *',
    'Allow: /',
    'Allow: /market/',
    'Allow: /learn',
    'Disallow: /api/',
    'Disallow: /trpc/',
    'Disallow: /growth',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n');
}

export function generateSitemapXml(
  marketParamsMap: Record<string, MarketParams> = DEFAULT_MARKET_PARAMS,
  originInput?: string,
): string {
  const origin = resolveSiteOrigin(originInput);
  const today = new Date().toISOString().slice(0, 10);

  const entries: Array<{ loc: string; lastmod: string; changefreq: string; priority: string }> = [
    { loc: `${origin}/`, lastmod: today, changefreq: 'daily', priority: '1.0' },
    { loc: `${origin}/learn`, lastmod: today, changefreq: 'weekly', priority: '0.9' },
  ];

  for (const symbol of Object.keys(marketParamsMap)) {
    entries.push({
      loc: `${origin}/market/${encodeURIComponent(symbol)}`,
      lastmod: today,
      changefreq: 'hourly',
      priority: '0.9',
    });
  }

  for (const article of LEARN_ARTICLES) {
    entries.push({
      loc: `${origin}/learn/${encodeURIComponent(article.slug)}`,
      lastmod: article.updatedAt,
      changefreq: 'monthly',
      priority: '0.8',
    });
  }

  const urlNodes = entries
    .map(
      (entry) =>
        `  <url>\n    <loc>${escapeXml(entry.loc)}</loc>\n    <lastmod>${escapeXml(entry.lastmod)}</lastmod>\n    <changefreq>${escapeXml(entry.changefreq)}</changefreq>\n    <priority>${escapeXml(entry.priority)}</priority>\n  </url>`,
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlNodes}\n</urlset>\n`;
}

/**
 * Inject route-specific metadata, canonical URL, Open Graph tags,
 * and Schema.org JSON-LD into built HTML before sending to crawlers or browsers.
 */
export function injectSeoIntoHtml(templateHtml: string, seo: RouteSeoMeta): string {
  let html = templateHtml.replace(
    /<title>[\s\S]*?<\/title>/i,
    `<title>${escapeHtmlText(seo.title)}</title>`,
  );

  html = html.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${escapeHtmlAttr(seo.description)}" />`,
  );

  // Strip static template tags that are overridden per route to prevent duplicates
  html = html
    .replace(/\s*<meta\s+name="(?:robots|keywords|twitter:card|twitter:title|twitter:description)"\s+content="[^"]*"\s*\/?>/gi, '')
    .replace(/\s*<meta\s+property="og:(?:type|title|description|url)"\s+content="[^"]*"\s*\/?>/gi, '')
    .replace(/\s*<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/gi, '');

  const safeJsonLd = seo.jsonLd
    .map((schemaObj) => {
      const json = JSON.stringify(schemaObj).replace(/</g, '\\u003c');
      return `<script type="application/ld+json">${json}</script>`;
    })
    .join('\n    ');

  const extraHeadTags = [
    `<meta name="robots" content="${escapeHtmlAttr(seo.robots)}" />`,
    `<meta name="keywords" content="${escapeHtmlAttr(seo.keywords.join(', '))}" />`,
    `<link rel="canonical" href="${escapeHtmlAttr(seo.canonicalUrl)}" />`,
    `<meta property="og:type" content="${escapeHtmlAttr(seo.ogType)}" />`,
    `<meta property="og:title" content="${escapeHtmlAttr(seo.ogTitle)}" />`,
    `<meta property="og:description" content="${escapeHtmlAttr(seo.ogDescription)}" />`,
    `<meta property="og:url" content="${escapeHtmlAttr(seo.ogUrl)}" />`,
    `<meta name="twitter:card" content="summary" />`,
    `<meta name="twitter:title" content="${escapeHtmlAttr(seo.ogTitle)}" />`,
    `<meta name="twitter:description" content="${escapeHtmlAttr(seo.ogDescription)}" />`,
    safeJsonLd,
  ]
    .filter(Boolean)
    .join('\n    ');

  return html.replace('</head>', `    ${extraHeadTags}\n  </head>`);
}
