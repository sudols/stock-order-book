import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  ExternalLink,
  Globe,
  RefreshCw,
  SearchCheck,
  Users,
} from 'lucide-react';
import {
  LEARN_ARTICLES,
  SUPPORTED_SYMBOLS,
  type GrowthFunnelSummary,
  type RouteSeoMeta,
} from '@orderbook/shared';
import { API_URL } from '../../trpc';
import { useStore } from '../../store';
import { resolveClientRouteSeo } from '../../lib/seo';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

const AUDIT_ROUTES = [
  '/',
  ...SUPPORTED_SYMBOLS.map((sym) => `/market/${sym}`),
  '/learn',
  ...LEARN_ARTICLES.map((a) => `/learn/${a.slug}`),
  '/growth',
];

export default function GrowthDashboard() {
  const user = useStore((s) => s.user);
  const marketParams = useStore((s) => s.marketParams);
  const [summary, setSummary] = useState<GrowthFunnelSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedRoute, setSelectedRoute] = useState('/market/TSLA');
  const [serverSeoMeta, setServerSeoMeta] = useState<RouteSeoMeta | null>(null);
  const [seoAuditError, setSeoAuditError] = useState<string | null>(null);

  const fetchSummary = useCallback(async () => {
    if (!user) {
      setLoading(false);
      setError('Administrator sign-in is required to load growth telemetry.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const token = await user.getIdToken();
      const res = await fetch(`${API_URL}/api/growth/summary`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error || `HTTP ${res.status}`);
      }
      const data = (await res.json()) as GrowthFunnelSummary;
      setSummary(data);
    } catch (err: any) {
      setError(err?.message || 'Unable to fetch AARRR summary');
    } finally {
      setLoading(false);
    }
  }, [user]);

  const fetchRouteSeo = useCallback(async (routePath: string) => {
    setSeoAuditError(null);
    try {
      const res = await fetch(`${API_URL}/api/seo/meta?path=${encodeURIComponent(routePath)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as RouteSeoMeta;
      setServerSeoMeta(data);
    } catch {
      setSeoAuditError('Server SEO metadata endpoint unavailable; displaying client preview.');
      setServerSeoMeta(resolveClientRouteSeo(routePath, marketParams));
    }
  }, [marketParams]);

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary]);

  useEffect(() => {
    fetchRouteSeo(selectedRoute);
  }, [selectedRoute, fetchRouteSeo]);

  const activeSeo = serverSeoMeta ?? resolveClientRouteSeo(selectedRoute, marketParams);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 pb-20 space-y-6">
      <section className="flex flex-wrap items-center justify-between gap-4 border-b pb-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
            <BarChart3 className="h-4 w-4" aria-hidden="true" />
            <span>Growth Hacking &amp; Technical SEO Telemetry</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight">
            SEO &amp; AARRR Funnel Inspector
          </h1>
          <p className="text-xs text-muted-foreground">
            Live acquisition, activation, retention, and Schema.org metadata audit for Glass-Box.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm">
            <a href="/robots.txt" target="_blank" rel="noreferrer" className="gap-1.5">
              robots.txt
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </Button>
          <Button asChild variant="outline" size="sm">
            <a href="/sitemap.xml" target="_blank" rel="noreferrer" className="gap-1.5">
              sitemap.xml
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </Button>
          <Button type="button" size="sm" onClick={fetchSummary} disabled={loading} className="gap-1.5">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh Funnel
          </Button>
        </div>
      </section>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* AARRR Funnel Metrics */}
      <section aria-label="AARRR Funnel Scorecard" className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <Card>
          <CardHeader className="pb-1 pt-4 px-4">
            <CardDescription className="text-[11px]">Unique Sessions</CardDescription>
            <CardTitle className="font-mono text-2xl flex items-center gap-2">
              <Users className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              {summary?.totalSessions ?? 0}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-3 text-[11px] text-muted-foreground">
            Active tracked visitors
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1 pt-4 px-4">
            <CardDescription className="text-[11px]">Acquisition Views</CardDescription>
            <CardTitle className="font-mono text-2xl">
              {summary?.stageCounts.acquisition_view ?? 0}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-3 text-[11px] text-muted-foreground">
            Organic &amp; direct landings
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1 pt-4 px-4">
            <CardDescription className="text-[11px]">Interactive Previews</CardDescription>
            <CardTitle className="font-mono text-2xl">
              {summary?.stageCounts.activation_interact ?? 0}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-3 text-[11px] text-emerald-600 dark:text-emerald-400 font-mono">
            {summary?.conversionRates.visitorToInteractPct ?? 0}% of visitors
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1 pt-4 px-4">
            <CardDescription className="text-[11px]">Signups Completed</CardDescription>
            <CardTitle className="font-mono text-2xl">
              {summary?.stageCounts.activation_signup ?? 0}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-3 text-[11px] text-emerald-600 dark:text-emerald-400 font-mono">
            {summary?.conversionRates.visitorToSignupPct ?? 0}% visitor → signup
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1 pt-4 px-4">
            <CardDescription className="text-[11px]">First Trades (Aha!)</CardDescription>
            <CardTitle className="font-mono text-2xl">
              {summary?.stageCounts.activation_first_trade ?? 0}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-3 text-[11px] text-emerald-600 dark:text-emerald-400 font-mono">
            {summary?.conversionRates.signupToFirstTradePct ?? 0}% of signups
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1 pt-4 px-4">
            <CardDescription className="text-[11px]">Replay Retention</CardDescription>
            <CardTitle className="font-mono text-2xl">
              {summary?.stageCounts.retention_replay ?? 0}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-3 text-[11px] text-muted-foreground font-mono">
            {summary?.conversionRates.visitorToReplayPct ?? 0}% replay rate
          </CardContent>
        </Card>
      </section>

      {/* Attribution & Landing Tables */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Globe className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              UTM Source &amp; Medium Attribution
            </CardTitle>
            <CardDescription className="text-xs">
              Try visiting{' '}
              <Link
                to="/market/TSLA?utm_source=google&utm_medium=organic"
                className="font-mono underline text-foreground"
              >
                /market/TSLA?utm_source=google&amp;utm_medium=organic
              </Link>{' '}
              to test attribution live.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {summary && summary.topUtmSources.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b text-muted-foreground">
                      <th scope="col" className="py-2 pr-3 font-medium">Source</th>
                      <th scope="col" className="py-2 pr-3 font-medium">Medium</th>
                      <th scope="col" className="py-2 pr-3 font-medium text-right">Sessions</th>
                      <th scope="col" className="py-2 font-medium text-right">Signups</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.topUtmSources.map((row) => (
                      <tr key={`${row.source}-${row.medium}`} className="border-b last:border-0">
                        <td className="py-2 pr-3 font-mono">{row.source}</td>
                        <td className="py-2 pr-3 font-mono text-muted-foreground">{row.medium}</td>
                        <td className="py-2 pr-3 text-right font-mono">{row.sessions}</td>
                        <td className="py-2 text-right font-mono">{row.signups}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">No UTM sessions recorded yet.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Activity className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              Top Programmatic Landing Pages
            </CardTitle>
            <CardDescription className="text-xs">
              Views across public market routes and Knowledge Hub articles.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {summary && summary.topLandingPaths.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b text-muted-foreground">
                      <th scope="col" className="py-2 pr-3 font-medium">Path</th>
                      <th scope="col" className="py-2 font-medium text-right">Views</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.topLandingPaths.map((row) => (
                      <tr key={row.path} className="border-b last:border-0">
                        <td className="py-2 pr-3 font-mono">
                          <Link to={row.path} className="hover:underline">
                            {row.path}
                          </Link>
                        </td>
                        <td className="py-2 text-right font-mono">{row.views}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">No landing page views recorded yet.</p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Live Route SEO & Schema.org Inspector */}
      <Card>
        <CardHeader className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <SearchCheck className="h-4 w-4 text-emerald-500" aria-hidden="true" />
                Live Route SEO &amp; Schema.org JSON-LD Audit
              </CardTitle>
              <CardDescription className="text-xs">
                Inspect dynamically resolved meta tags, canonical URLs, and structured data per route.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor="seo-route-select" className="text-xs text-muted-foreground">
                Inspect Route:
              </label>
              <select
                id="seo-route-select"
                value={selectedRoute}
                onChange={(e) => setSelectedRoute(e.target.value)}
                className="h-8 rounded-md border bg-background px-2 font-mono text-xs"
              >
                {AUDIT_ROUTES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {seoAuditError && (
            <p className="text-xs text-amber-600 dark:text-amber-400">{seoAuditError}</p>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-lg border bg-muted/20 p-4 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={activeSeo.robots.includes('noindex') ? 'secondary' : 'outline'} className="font-mono text-[10px]">
                {activeSeo.robots}
              </Badge>
              <span className="font-mono text-xs text-muted-foreground truncate">
                {activeSeo.canonicalUrl}
              </span>
            </div>
            <p className="text-base font-medium text-blue-600 dark:text-blue-400">
              {activeSeo.title}
            </p>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {activeSeo.description}
            </p>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {activeSeo.keywords.map((kw) => (
                <Badge key={kw} variant="secondary" className="text-[10px] font-normal">
                  {kw}
                </Badge>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <p id="jsonld-caption" className="text-xs font-medium text-muted-foreground">
              Schema.org JSON-LD Payload ({activeSeo.jsonLd.length} block{activeSeo.jsonLd.length === 1 ? '' : 's'})
            </p>
            <pre
              role="region"
              aria-labelledby="jsonld-caption"
              tabIndex={0}
              className="max-h-72 overflow-auto rounded-lg border bg-muted/40 p-3 font-mono text-[11px] leading-relaxed"
            >
              <code>{JSON.stringify(activeSeo.jsonLd, null, 2)}</code>
            </pre>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
