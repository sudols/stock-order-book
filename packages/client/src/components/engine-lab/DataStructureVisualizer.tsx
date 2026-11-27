import type {
  DataStructureConfig,
  IntraPriceQueueType,
  PriceIndexType,
} from '@orderbook/shared';
import { Badge } from '@/components/ui/badge';

const PRICE_INDEX_COMPLEXITY: Record<
  PriceIndexType,
  {
    label: string;
    insert: string;
    remove: string;
    best: string;
    note: string;
  }
> = {
  RED_BLACK_TREE: {
    label: 'Left-Leaning Red-Black Tree',
    insert: 'O(log p)',
    remove: 'O(log p)',
    best: 'O(1) cached',
    note: 'Self-balancing BST; zero array shift overhead across many price tiers.',
  },
  BINARY_SEARCH_ARRAY: {
    label: 'Binary Search Sorted Array',
    insert: 'O(log p + p)',
    remove: 'O(log p + p)',
    best: 'O(1)',
    note: 'Cache-friendly contiguous array; ideal when distinct active levels p < 200.',
  },
  BINARY_HEAP: {
    label: 'Min/Max Binary Heap',
    insert: 'O(log p)',
    remove: 'O(p)',
    best: 'O(1)',
    note: 'Fast best-price retrieval; arbitrary middle-price cancellation scans heap.',
  },
  NAIVE_ARRAY: {
    label: 'Naive Re-Sorted Array',
    insert: 'O(p log p)',
    remove: 'O(p)',
    best: 'O(1)',
    note: 'Baseline anti-pattern: re-sorts level array on every new price tier.',
  },
};

const QUEUE_COMPLEXITY: Record<
  IntraPriceQueueType,
  {
    label: string;
    enqueue: string;
    cancel: string;
    fifo: string;
    note: string;
  }
> = {
  DOUBLY_LINKED_LIST: {
    label: 'Doubly-Linked List',
    enqueue: 'O(1)',
    cancel: 'O(1)',
    fifo: 'Strict Head',
    note: 'O(1) arbitrary order cancellation via node pointer map.',
  },
  RING_BUFFER: {
    label: 'Circular Ring Buffer',
    enqueue: 'O(1) amort.',
    cancel: 'O(k)',
    fifo: 'Head Index',
    note: 'Zero-allocation head pops with contiguous L1 cache locality.',
  },
  ARRAY_SLICE: {
    label: 'Array Slice Queue',
    enqueue: 'O(1)',
    cancel: 'O(k)',
    fifo: 'Index 0',
    note: 'Simple JS array; splice shifts elements when k orders sit at one price.',
  },
};

export function DataStructureVisualizer({
  config,
}: {
  config: DataStructureConfig;
}) {
  const indexMeta = PRICE_INDEX_COMPLEXITY[config.priceIndex];
  const queueMeta = QUEUE_COMPLEXITY[config.intraPriceQueue];

  return (
    <div className="space-y-3 rounded-lg border bg-muted/20 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Active Memory Architecture
        </span>
        <div className="flex items-center gap-1.5">
          <Badge variant="secondary" className="font-mono text-[11px]">
            {config.priceIndex}
          </Badge>
          <span className="text-xs text-muted-foreground">+</span>
          <Badge variant="outline" className="font-mono text-[11px]">
            {config.intraPriceQueue}
          </Badge>
        </div>
      </div>

      {/* Schematic Diagram */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-md border bg-background p-2.5">
          <div className="text-[11px] font-medium text-muted-foreground">
            Price Level Index: {indexMeta.label}
          </div>
          <div className="mt-2 flex items-center justify-center gap-1.5 font-mono text-[11px]">
            {config.priceIndex === 'RED_BLACK_TREE' && (
              <div className="flex flex-col items-center gap-1">
                <span className="rounded border border-foreground/40 bg-zinc-900 px-2 py-0.5 text-white">
                  1500.00 (B)
                </span>
                <div className="flex gap-4">
                  <span className="rounded border border-rose-500 bg-rose-500/15 px-1.5 py-0.5 text-rose-600">
                    1499.50 (R)
                  </span>
                  <span className="rounded border border-rose-500 bg-rose-500/15 px-1.5 py-0.5 text-rose-600">
                    1500.50 (R)
                  </span>
                </div>
              </div>
            )}
            {config.priceIndex === 'BINARY_SEARCH_ARRAY' && (
              <div className="flex items-center gap-1">
                {[1500.0, 1500.5, 1501.0, 1502.0].map((p, idx) => (
                  <span
                    key={p}
                    className={`rounded border px-1.5 py-1 ${
                      idx === 0
                        ? 'border-emerald-500 bg-emerald-500/10 font-semibold'
                        : 'bg-muted/40'
                    }`}
                  >
                    {p.toFixed(1)}
                  </span>
                ))}
              </div>
            )}
            {config.priceIndex === 'BINARY_HEAP' && (
              <div className="flex flex-col items-center gap-1">
                <span className="rounded border border-emerald-500 bg-emerald-500/10 px-2 py-0.5 font-semibold">
                  Top: 1500.00
                </span>
                <div className="flex gap-3">
                  <span className="rounded border bg-muted/40 px-1.5 py-0.5">
                    1500.50
                  </span>
                  <span className="rounded border bg-muted/40 px-1.5 py-0.5">
                    1501.00
                  </span>
                </div>
              </div>
            )}
            {config.priceIndex === 'NAIVE_ARRAY' && (
              <div className="flex items-center gap-1">
                {['sort()', '1500.0', '1500.5', '1502.0'].map((tag) => (
                  <span
                    key={tag}
                    className="rounded border border-amber-500/50 bg-amber-500/10 px-1.5 py-1"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </div>
          <p className="mt-2 text-[11px] text-muted-foreground">{indexMeta.note}</p>
        </div>

        <div className="rounded-md border bg-background p-2.5">
          <div className="text-[11px] font-medium text-muted-foreground">
            Intra-Price FIFO Queue: {queueMeta.label}
          </div>
          <div className="mt-2 flex items-center justify-center gap-1 font-mono text-[11px]">
            {['O1 (Head)', 'O2', 'O3 (Tail)'].map((node, i) => (
              <div key={node} className="flex items-center gap-1">
                <span
                  className={`rounded border px-1.5 py-1 ${
                    i === 0 ? 'border-primary bg-primary/10 font-semibold' : 'bg-muted/40'
                  }`}
                >
                  {node}
                </span>
                {i < 2 && (
                  <span className="text-muted-foreground">
                    {config.intraPriceQueue === 'DOUBLY_LINKED_LIST' ? '⇄' : '→'}
                  </span>
                )}
              </div>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-muted-foreground">{queueMeta.note}</p>
        </div>
      </div>

      {/* Big-O Complexity Table */}
      <div className="overflow-x-auto rounded-md border bg-background">
        <table className="w-full text-left text-xs">
          <thead className="border-b bg-muted/40 text-[11px] text-muted-foreground">
            <tr>
              <th className="px-2.5 py-1.5">Layer</th>
              <th className="px-2.5 py-1.5">Insert / Enqueue</th>
              <th className="px-2.5 py-1.5">Cancel / Remove</th>
              <th className="px-2.5 py-1.5">Best Price / Head</th>
            </tr>
          </thead>
          <tbody className="divide-y font-mono text-[11px]">
            <tr>
              <td className="px-2.5 py-1.5 font-sans font-medium">Price Index</td>
              <td className="px-2.5 py-1.5">{indexMeta.insert}</td>
              <td className="px-2.5 py-1.5">{indexMeta.remove}</td>
              <td className="px-2.5 py-1.5 text-emerald-600">{indexMeta.best}</td>
            </tr>
            <tr>
              <td className="px-2.5 py-1.5 font-sans font-medium">Order Queue</td>
              <td className="px-2.5 py-1.5">{queueMeta.enqueue}</td>
              <td className="px-2.5 py-1.5">{queueMeta.cancel}</td>
              <td className="px-2.5 py-1.5 text-emerald-600">{queueMeta.fifo}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
