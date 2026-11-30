import { useEffect } from 'react';
import type { RouteSeoMeta } from '@orderbook/shared';

function upsertMetaTag(attrName: 'name' | 'property', attrValue: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attrName}="${attrValue}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonicalLink(href: string) {
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

/**
 * Synchronizes document title, meta tags, canonical URL, Open Graph tags,
 * and Schema.org JSON-LD structured data during client-side route transitions.
 */
export function SeoHead({ seo }: { seo: RouteSeoMeta }) {
  useEffect(() => {
    document.title = seo.title;
    upsertMetaTag('name', 'description', seo.description);
    upsertMetaTag('name', 'robots', seo.robots);
    upsertMetaTag('name', 'keywords', seo.keywords.join(', '));
    upsertMetaTag('property', 'og:type', seo.ogType);
    upsertMetaTag('property', 'og:title', seo.ogTitle);
    upsertMetaTag('property', 'og:description', seo.ogDescription);
    upsertMetaTag('property', 'og:url', seo.ogUrl);
    upsertMetaTag('name', 'twitter:title', seo.ogTitle);
    upsertMetaTag('name', 'twitter:description', seo.ogDescription);
    upsertCanonicalLink(seo.canonicalUrl);

    const existingScript = document.getElementById('glassbox-jsonld');
    if (seo.jsonLd.length > 0) {
      const script = existingScript ?? document.createElement('script');
      script.id = 'glassbox-jsonld';
      script.setAttribute('type', 'application/ld+json');
      script.textContent = JSON.stringify(
        seo.jsonLd.length === 1 ? seo.jsonLd[0] : seo.jsonLd,
      );
      if (!existingScript) {
        document.head.appendChild(script);
      }
    } else if (existingScript) {
      existingScript.remove();
    }
  }, [seo]);

  return null;
}
