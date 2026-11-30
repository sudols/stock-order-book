import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, ChevronRight, Clock, TrendingUp } from 'lucide-react';
import { LEARN_ARTICLES, getLearnArticleBySlug } from '@orderbook/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';

export default function LearnArticle() {
  const { slug } = useParams<{ slug: string }>();
  const article = slug ? getLearnArticleBySlug(slug.toLowerCase()) : undefined;

  if (!article) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 space-y-4">
        <h1 className="text-2xl font-bold">Guide Not Found</h1>
        <p className="text-sm text-muted-foreground">
          The requested microstructure article could not be found. Browse all available guides or return
          to the live order book simulator.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button asChild variant="default">
            <Link to="/learn">Browse Knowledge Hub</Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/market/TSLA">Open Live TSLA Book</Link>
          </Button>
        </div>
      </div>
    );
  }

  const relatedArticles = LEARN_ARTICLES.filter((a) => a.slug !== article.slug).slice(0, 3);

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 pb-20 space-y-8">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Link to="/" className="hover:text-foreground hover:underline">
          Simulator
        </Link>
        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        <Link to="/learn" className="hover:text-foreground hover:underline">
          Learn
        </Link>
        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="text-foreground font-medium truncate">{article.shortTitle}</span>
      </nav>

      <article className="space-y-6">
        <header className="space-y-3 border-b pb-6">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="font-mono text-xs">
              {article.targetSymbol}
            </Badge>
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              {article.readTimeMinutes} min read
            </span>
            <time dateTime={article.updatedAt} className="text-xs text-muted-foreground">
              Updated {article.updatedAt}
            </time>
          </div>
          <h1 className="text-3xl font-bold tracking-tight leading-tight">{article.title}</h1>
          <p className="text-base text-muted-foreground leading-relaxed">{article.description}</p>
        </header>

        <div className="space-y-6">
          {article.sections.map((section) => (
            <section key={section.heading} className="space-y-3">
              <h2 className="text-xl font-semibold tracking-tight">{section.heading}</h2>
              {section.paragraphs.map((paragraph, idx) => (
                <p key={idx} className="text-sm leading-7 text-foreground/90">
                  {paragraph}
                </p>
              ))}
              {section.formula && (
                <figure className="rounded-lg border bg-muted/40 p-4">
                  <figcaption className="mb-1.5 text-xs font-medium text-muted-foreground">
                    Key Microstructure Invariant
                  </figcaption>
                  <pre
                    role="region"
                    aria-label="Key microstructure formula"
                    tabIndex={0}
                    className="overflow-x-auto font-mono text-xs sm:text-sm text-foreground"
                  >
                    <code>{section.formula}</code>
                  </pre>
                </figure>
              )}
            </section>
          ))}
        </div>

        <Card className="border-primary/20 bg-muted/30">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-emerald-500" aria-hidden="true" />
              Try This Live on {article.targetSymbol}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted-foreground max-w-xl">
              Inspect the real-time {article.targetSymbol} depth ladder, OBI gauge, and deterministic WAL
              replay right away in guest preview mode — sign in anytime to place orders or query the AI Tutor.
            </p>
            <Button asChild size="sm" className="shrink-0">
              <Link to={`/market/${article.targetSymbol}`} className="gap-1.5">
                Launch {article.targetSymbol} Simulator
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </Button>
          </CardContent>
        </Card>

        <Separator />

        <section aria-label="Frequently asked questions" className="space-y-3">
          <h2 className="text-xl font-semibold tracking-tight">Frequently Asked Questions</h2>
          <div className="space-y-2">
            {article.faqs.map((faq) => (
              <details
                key={faq.question}
                name="faq"
                className="group rounded-lg border bg-card px-4 py-3"
              >
                <summary className="cursor-pointer font-medium text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm">
                  {faq.question}
                </summary>
                <p className="mt-2.5 text-sm text-muted-foreground leading-relaxed">
                  {faq.answer}
                </p>
              </details>
            ))}
          </div>
        </section>

        <Separator />

        <section aria-label="Related guides" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">Continue Learning</h2>
            <Button asChild variant="ghost" size="sm">
              <Link to="/learn" className="gap-1 text-xs">
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                All Guides
              </Link>
            </Button>
          </div>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {relatedArticles.map((rel) => (
              <li key={rel.slug} className="list-none">
                <Link
                  to={`/learn/${rel.slug}`}
                  className="block h-full rounded-lg border p-3 hover:border-foreground/40 transition-colors"
                >
                  <div className="flex items-center justify-between mb-1">
                    <Badge variant="outline" className="font-mono text-[10px]">
                      {rel.targetSymbol}
                    </Badge>
                    <span className="text-[11px] text-muted-foreground">
                      {rel.readTimeMinutes}m
                    </span>
                  </div>
                  <p className="text-xs font-medium leading-snug">{rel.shortTitle}</p>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </article>
    </div>
  );
}
