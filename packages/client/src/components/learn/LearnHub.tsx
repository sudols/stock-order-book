import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, Clock, TrendingUp } from 'lucide-react';
import { LEARN_ARTICLES } from '@orderbook/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export default function LearnHub() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 pb-20 space-y-8">
      <section className="space-y-3 border-b pb-6">
        <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
          <BookOpen className="h-4 w-4" aria-hidden="true" />
          <span>Market Microstructure &amp; Exchange DBMS Knowledge Hub</span>
        </div>
        <h1 className="text-3xl font-bold tracking-tight">
          Learn Order Book Mechanics &amp; ACID Settlement
        </h1>
        <p className="max-w-3xl text-sm text-muted-foreground leading-relaxed">
          Explore the quantitative formulas, matching algorithms, and PostgreSQL concurrency invariants
          powering Glass-Box, then jump directly into live multi-symbol markets to watch them execute.
        </p>
      </section>

      <section aria-label="Knowledge Hub Guides">
        <ul className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {LEARN_ARTICLES.map((article) => (
            <li key={article.slug} className="list-none">
              <article className="h-full">
                <Card className="flex h-full flex-col justify-between transition-colors hover:border-foreground/30">
                  <CardHeader className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="outline" className="font-mono text-xs">
                        {article.targetSymbol}
                      </Badge>
                      <span className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        {article.readTimeMinutes} min read
                      </span>
                    </div>
                    <CardTitle className="text-lg leading-snug">
                      <Link
                        to={`/learn/${article.slug}`}
                        className="hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                      >
                        {article.title}
                      </Link>
                    </CardTitle>
                    <CardDescription className="text-xs leading-relaxed">
                      {article.description}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex flex-wrap gap-1.5">
                      {article.keywords.slice(0, 3).map((kw) => (
                        <Badge key={kw} variant="secondary" className="text-[11px] font-normal">
                          {kw}
                        </Badge>
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t">
                      <Button asChild size="sm" variant="default">
                        <Link to={`/learn/${article.slug}`} className="gap-1.5">
                          Read Guide
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </Button>
                      <Button asChild size="sm" variant="outline">
                        <Link to={`/market/${article.targetSymbol}`} className="gap-1.5 font-mono text-xs">
                          <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                          Live {article.targetSymbol} Book
                        </Link>
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </article>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
