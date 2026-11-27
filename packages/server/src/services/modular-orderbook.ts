import { DoublyLinkedList, DoublyLinkedListNode } from '@datastructures-js/linked-list';
import type {
  DataStructureConfig,
  DepthLevel,
  HotSwapReport,
  IntraPriceQueueType,
  OBIMetrics,
  Order,
  PriceIndexType,
} from '@orderbook/shared';
import { OrderBook } from '../orderbook.js';

// ─────────────────────────────────────────────────────────────
// 1. PLUGGABLE INTRA-PRICE QUEUE CONTAINERS
// ─────────────────────────────────────────────────────────────

interface IPriceQueue {
  readonly length: number;
  enqueue(order: Order): void;
  peek(): Order | null;
  remove(order: Order): boolean;
  toArray(): Order[];
  clear(): void;
}

class ArraySliceQueue implements IPriceQueue {
  private items: Order[] = [];

  get length(): number {
    return this.items.length;
  }

  enqueue(order: Order): void {
    this.items.push(order);
  }

  peek(): Order | null {
    return this.items[0] ?? null;
  }

  remove(order: Order): boolean {
    const idx = this.items.indexOf(order);
    if (idx === -1) return false;
    this.items.splice(idx, 1);
    return true;
  }

  toArray(): Order[] {
    return [...this.items];
  }

  clear(): void {
    this.items = [];
  }
}

class LinkedListQueue implements IPriceQueue {
  private list = new DoublyLinkedList<Order>();
  private nodeMap = new Map<string, DoublyLinkedListNode>();

  get length(): number {
    return this.list.count();
  }

  enqueue(order: Order): void {
    const node = this.list.insertLast(order);
    this.nodeMap.set(order.id, node);
  }

  peek(): Order | null {
    return this.list.head()?.getValue() ?? null;
  }

  remove(order: Order): boolean {
    const node = this.nodeMap.get(order.id);
    if (!node) return false;
    this.nodeMap.delete(order.id);
    this.list.remove(node);
    return true;
  }

  toArray(): Order[] {
    const out: Order[] = [];
    this.list.forEach((node) => out.push(node.getValue()));
    return out;
  }

  clear(): void {
    this.list.clear();
    this.nodeMap.clear();
  }
}

class RingBufferQueue implements IPriceQueue {
  private buffer: Array<Order | undefined>;
  private head = 0;
  private tail = 0;
  private count = 0;

  constructor(initialCapacity: number = 16) {
    this.buffer = new Array(initialCapacity);
  }

  get length(): number {
    return this.count;
  }

  enqueue(order: Order): void {
    if (this.count === this.buffer.length) {
      this.grow();
    }
    this.buffer[this.tail] = order;
    this.tail = (this.tail + 1) % this.buffer.length;
    this.count++;
  }

  peek(): Order | null {
    return this.count === 0 ? null : (this.buffer[this.head] ?? null);
  }

  remove(order: Order): boolean {
    if (this.count === 0) return false;
    // Fast path: head removal (FIFO match)
    if (this.buffer[this.head] === order) {
      this.buffer[this.head] = undefined;
      this.head = (this.head + 1) % this.buffer.length;
      this.count--;
      return true;
    }

    // Compact remaining elements while preserving FIFO order
    const cap = this.buffer.length;
    let foundIdx = -1;
    for (let i = 0; i < this.count; i++) {
      const phys = (this.head + i) % cap;
      if (this.buffer[phys] === order) {
        foundIdx = i;
        break;
      }
    }
    if (foundIdx === -1) return false;

    for (let i = foundIdx; i < this.count - 1; i++) {
      const cur = (this.head + i) % cap;
      const next = (this.head + i + 1) % cap;
      this.buffer[cur] = this.buffer[next];
    }
    this.tail = (this.tail - 1 + cap) % cap;
    this.buffer[this.tail] = undefined;
    this.count--;
    return true;
  }

  toArray(): Order[] {
    const out: Order[] = [];
    const cap = this.buffer.length;
    for (let i = 0; i < this.count; i++) {
      const item = this.buffer[(this.head + i) % cap];
      if (item) out.push(item);
    }
    return out;
  }

  clear(): void {
    this.buffer = new Array(16);
    this.head = 0;
    this.tail = 0;
    this.count = 0;
  }

  private grow(): void {
    const ordered = this.toArray();
    const newCap = this.buffer.length * 2;
    this.buffer = new Array(newCap);
    for (let i = 0; i < ordered.length; i++) {
      this.buffer[i] = ordered[i];
    }
    this.head = 0;
    this.tail = ordered.length;
  }
}

function createPriceQueue(type: IntraPriceQueueType): IPriceQueue {
  switch (type) {
    case 'DOUBLY_LINKED_LIST':
      return new LinkedListQueue();
    case 'RING_BUFFER':
      return new RingBufferQueue();
    case 'ARRAY_SLICE':
    default:
      return new ArraySliceQueue();
  }
}

// ─────────────────────────────────────────────────────────────
// 2. PLUGGABLE PRICE LEVEL INDEX CONTAINERS
// ─────────────────────────────────────────────────────────────

interface IPriceIndex {
  insert(price: number): void;
  remove(price: number): void;
  peekBest(): number | null;
  getOrderedPrices(): number[];
  clear(): void;
}

class BinarySearchArrayIndex implements IPriceIndex {
  private prices: number[] = [];

  constructor(private readonly dir: 'asc' | 'desc') {}

  insert(price: number): void {
    let lo = 0;
    let hi = this.prices.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      const goRight =
        this.dir === 'desc' ? this.prices[mid] > price : this.prices[mid] < price;
      if (goRight) lo = mid + 1;
      else hi = mid;
    }
    if (this.prices[lo] !== price) {
      this.prices.splice(lo, 0, price);
    }
  }

  remove(price: number): void {
    let lo = 0;
    let hi = this.prices.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (this.prices[mid] === price) {
        this.prices.splice(mid, 1);
        return;
      }
      const goRight =
        this.dir === 'desc' ? this.prices[mid] > price : this.prices[mid] < price;
      if (goRight) lo = mid + 1;
      else hi = mid - 1;
    }
  }

  peekBest(): number | null {
    return this.prices[0] ?? null;
  }

  getOrderedPrices(): number[] {
    return [...this.prices];
  }

  clear(): void {
    this.prices = [];
  }
}

class NaiveArrayIndex implements IPriceIndex {
  private prices: number[] = [];

  constructor(private readonly dir: 'asc' | 'desc') {}

  insert(price: number): void {
    if (!this.prices.includes(price)) {
      this.prices.push(price);
      this.prices.sort((a, b) => (this.dir === 'desc' ? b - a : a - b));
    }
  }

  remove(price: number): void {
    const idx = this.prices.indexOf(price);
    if (idx !== -1) this.prices.splice(idx, 1);
  }

  peekBest(): number | null {
    return this.prices[0] ?? null;
  }

  getOrderedPrices(): number[] {
    return [...this.prices];
  }

  clear(): void {
    this.prices = [];
  }
}

class BinaryHeapIndex implements IPriceIndex {
  private heap: number[] = [];
  private active = new Set<number>();

  constructor(private readonly dir: 'asc' | 'desc') {}

  private hasHigherPriority(a: number, b: number): boolean {
    return this.dir === 'desc' ? a > b : a < b;
  }

  insert(price: number): void {
    if (this.active.has(price)) return;
    this.active.add(price);
    this.heap.push(price);
    this.siftUp(this.heap.length - 1);
  }

  remove(price: number): void {
    if (!this.active.has(price)) return;
    this.active.delete(price);
    const idx = this.heap.indexOf(price);
    if (idx === -1) return;
    const last = this.heap.pop()!;
    if (idx < this.heap.length) {
      this.heap[idx] = last;
      this.siftUp(idx);
      this.siftDown(idx);
    }
  }

  peekBest(): number | null {
    return this.heap[0] ?? null;
  }

  getOrderedPrices(): number[] {
    return Array.from(this.active).sort((a, b) =>
      this.dir === 'desc' ? b - a : a - b,
    );
  }

  clear(): void {
    this.heap = [];
    this.active.clear();
  }

  private siftUp(idx: number): void {
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (this.hasHigherPriority(this.heap[idx], this.heap[parent])) {
        [this.heap[idx], this.heap[parent]] = [this.heap[parent], this.heap[idx]];
        idx = parent;
      } else {
        break;
      }
    }
  }

  private siftDown(idx: number): void {
    const n = this.heap.length;
    while (true) {
      let best = idx;
      const left = idx * 2 + 1;
      const right = left + 1;
      if (left < n && this.hasHigherPriority(this.heap[left], this.heap[best])) {
        best = left;
      }
      if (right < n && this.hasHigherPriority(this.heap[right], this.heap[best])) {
        best = right;
      }
      if (best === idx) break;
      [this.heap[idx], this.heap[best]] = [this.heap[best], this.heap[idx]];
      idx = best;
    }
  }
}

const RED = true;
const BLACK = false;

class RBNode {
  constructor(
    public price: number,
    public color: boolean = RED,
    public left: RBNode | null = null,
    public right: RBNode | null = null,
  ) {}
}

/**
 * Balanced Left-Leaning Red-Black Tree Price Level Index (O(log p) insert/delete/best).
 */
class RedBlackTreeIndex implements IPriceIndex {
  private root: RBNode | null = null;
  private bestCached: number | null = null;

  constructor(private readonly dir: 'asc' | 'desc') {}

  private isRed(node: RBNode | null): boolean {
    return node !== null && node.color === RED;
  }

  private rotateLeft(h: RBNode): RBNode {
    const x = h.right!;
    h.right = x.left;
    x.left = h;
    x.color = h.color;
    h.color = RED;
    return x;
  }

  private rotateRight(h: RBNode): RBNode {
    const x = h.left!;
    h.left = x.right;
    x.right = h;
    x.color = h.color;
    h.color = RED;
    return x;
  }

  private flipColors(h: RBNode): void {
    h.color = !h.color;
    if (h.left) h.left.color = !h.left.color;
    if (h.right) h.right.color = !h.right.color;
  }

  private balance(h: RBNode): RBNode {
    if (this.isRed(h.right) && !this.isRed(h.left)) h = this.rotateLeft(h);
    if (this.isRed(h.left) && this.isRed(h.left!.left)) h = this.rotateRight(h);
    if (this.isRed(h.left) && this.isRed(h.right)) this.flipColors(h);
    return h;
  }

  private moveRedLeft(h: RBNode): RBNode {
    this.flipColors(h);
    if (h.right && this.isRed(h.right.left)) {
      h.right = this.rotateRight(h.right);
      h = this.rotateLeft(h);
      this.flipColors(h);
    }
    return h;
  }

  private moveRedRight(h: RBNode): RBNode {
    this.flipColors(h);
    if (h.left && this.isRed(h.left.left)) {
      h = this.rotateRight(h);
      this.flipColors(h);
    }
    return h;
  }

  private minNode(h: RBNode): RBNode {
    let cur = h;
    while (cur.left) cur = cur.left;
    return cur;
  }

  private maxNode(h: RBNode): RBNode {
    let cur = h;
    while (cur.right) cur = cur.right;
    return cur;
  }

  private deleteMin(h: RBNode): RBNode | null {
    if (!h.left) return null;
    if (!this.isRed(h.left) && !this.isRed(h.left.left)) {
      h = this.moveRedLeft(h);
    }
    h.left = this.deleteMin(h.left!);
    return this.balance(h);
  }

  insert(price: number): void {
    this.root = this.insertNode(this.root, price);
    this.root.color = BLACK;
    this.refreshBest();
  }

  private insertNode(h: RBNode | null, price: number): RBNode {
    if (!h) return new RBNode(price, RED);
    if (price < h.price) h.left = this.insertNode(h.left, price);
    else if (price > h.price) h.right = this.insertNode(h.right, price);
    return this.balance(h);
  }

  remove(price: number): void {
    if (!this.contains(this.root, price)) return;
    if (this.root && !this.isRed(this.root.left) && !this.isRed(this.root.right)) {
      this.root.color = RED;
    }
    this.root = this.deleteNode(this.root, price);
    if (this.root) this.root.color = BLACK;
    this.refreshBest();
  }

  private contains(h: RBNode | null, price: number): boolean {
    let cur = h;
    while (cur) {
      if (price < cur.price) cur = cur.left;
      else if (price > cur.price) cur = cur.right;
      else return true;
    }
    return false;
  }

  private deleteNode(h: RBNode | null, price: number): RBNode | null {
    if (!h) return null;
    if (price < h.price) {
      if (h.left) {
        if (!this.isRed(h.left) && !this.isRed(h.left.left)) {
          h = this.moveRedLeft(h);
        }
        h.left = this.deleteNode(h.left, price);
      }
    } else {
      if (this.isRed(h.left)) h = this.rotateRight(h);
      if (price === h.price && !h.right) return null;
      if (h.right) {
        if (!this.isRed(h.right) && !this.isRed(h.right.left)) {
          h = this.moveRedRight(h);
        }
        if (price === h.price) {
          const minRight = this.minNode(h.right!);
          h.price = minRight.price;
          h.right = this.deleteMin(h.right!);
        } else {
          h.right = this.deleteNode(h.right, price);
        }
      }
    }
    return this.balance(h);
  }

  private refreshBest(): void {
    if (!this.root) {
      this.bestCached = null;
      return;
    }
    this.bestCached =
      this.dir === 'desc'
        ? this.maxNode(this.root).price
        : this.minNode(this.root).price;
  }

  peekBest(): number | null {
    return this.bestCached;
  }

  getOrderedPrices(): number[] {
    const out: number[] = [];
    const walk = (node: RBNode | null) => {
      if (!node) return;
      if (this.dir === 'desc') {
        walk(node.right);
        out.push(node.price);
        walk(node.left);
      } else {
        walk(node.left);
        out.push(node.price);
        walk(node.right);
      }
    };
    walk(this.root);
    return out;
  }

  clear(): void {
    this.root = null;
    this.bestCached = null;
  }
}

function createPriceIndex(type: PriceIndexType, dir: 'asc' | 'desc'): IPriceIndex {
  switch (type) {
    case 'RED_BLACK_TREE':
      return new RedBlackTreeIndex(dir);
    case 'BINARY_HEAP':
      return new BinaryHeapIndex(dir);
    case 'NAIVE_ARRAY':
      return new NaiveArrayIndex(dir);
    case 'BINARY_SEARCH_ARRAY':
    default:
      return new BinarySearchArrayIndex(dir);
  }
}

// ─────────────────────────────────────────────────────────────
// 3. MODULAR ORDER BOOK WITH HOT-SWAP MIGRATION (NR-08)
// ─────────────────────────────────────────────────────────────

export class ModularOrderBook extends OrderBook {
  private config: DataStructureConfig;
  private modBidsByPrice = new Map<number, IPriceQueue>();
  private modAsksByPrice = new Map<number, IPriceQueue>();
  private bidIndex: IPriceIndex;
  private askIndex: IPriceIndex;
  private modOrdersById = new Map<string, Order>();
  private modSize = 0;

  constructor(
    symbol: string = 'DEFAULT',
    config: DataStructureConfig = {
      priceIndex: 'BINARY_SEARCH_ARRAY',
      intraPriceQueue: 'ARRAY_SLICE',
    },
  ) {
    super(symbol);
    this.config = { ...config };
    this.bidIndex = createPriceIndex(this.config.priceIndex, 'desc');
    this.askIndex = createPriceIndex(this.config.priceIndex, 'asc');
  }

  public getConfig(): DataStructureConfig {
    return { ...this.config };
  }

  /**
   * Imports all existing orders from a legacy OrderBook instance into this ModularOrderBook.
   */
  public static fromOrderBook(
    source: OrderBook,
    config: DataStructureConfig,
  ): ModularOrderBook {
    const modular = new ModularOrderBook(source.symbol, config);
    const allOrders =
      source instanceof ModularOrderBook
        ? source.exportAllOrdersInPriorityOrder()
        : ModularOrderBook.extractOrdersFromOrderBook(source);
    for (const o of allOrders) {
      modular.addOrder({ ...o });
    }
    return modular;
  }

  private static extractOrdersFromOrderBook(book: OrderBook): Order[] {
    if (book instanceof ModularOrderBook) {
      return book.exportAllOrdersInPriorityOrder();
    }
    // Extract via getDepthLevels across all active levels
    const bidLevels = book.getDepthLevels('buy', 10_000);
    const askLevels = book.getDepthLevels('sell', 10_000);
    const out: Order[] = [];
    for (const lvl of bidLevels) {
      out.push(...book.getOrdersAtPrice('buy', lvl.price));
    }
    for (const lvl of askLevels) {
      out.push(...book.getOrdersAtPrice('sell', lvl.price));
    }
    return out;
  }

  public exportAllOrdersInPriorityOrder(): Order[] {
    const out: Order[] = [];
    for (const price of this.bidIndex.getOrderedPrices()) {
      const q = this.modBidsByPrice.get(price);
      if (q) out.push(...q.toArray());
    }
    for (const price of this.askIndex.getOrderedPrices()) {
      const q = this.modAsksByPrice.get(price);
      if (q) out.push(...q.toArray());
    }
    return out;
  }

  /**
   * Hot-swaps Price Level Index and/or Intra-Price Queue containers live,
   * preserving exact price-time FIFO queue rank with zero dropped orders.
   */
  public hotSwap(nextConfig: DataStructureConfig): HotSwapReport {
    const startNs = process.hrtime.bigint();
    const previous = { ...this.config };
    const snapshotOrders = this.exportAllOrdersInPriorityOrder();
    const beforeCount = snapshotOrders.length;

    this.config = { ...nextConfig };
    this.modBidsByPrice.clear();
    this.modAsksByPrice.clear();
    this.modOrdersById.clear();
    this.modSize = 0;
    this.bidIndex = createPriceIndex(this.config.priceIndex, 'desc');
    this.askIndex = createPriceIndex(this.config.priceIndex, 'asc');

    for (const o of snapshotOrders) {
      this.addOrder(o);
    }

    const durationUs = Number(
      (Number(process.hrtime.bigint() - startNs) / 1000).toFixed(2),
    );

    return {
      symbol: this.symbol,
      previous,
      current: { ...this.config },
      migratedOrders: this.modSize,
      droppedOrders: Math.max(0, beforeCount - this.modSize),
      durationUs,
    };
  }

  override clear(): void {
    this.modBidsByPrice.clear();
    this.modAsksByPrice.clear();
    this.bidIndex.clear();
    this.askIndex.clear();
    this.modOrdersById.clear();
    this.modSize = 0;
  }

  override addOrder(order: Order): void {
    this.modOrdersById.set(order.id, order);

    const priceMap =
      order.side === 'buy' ? this.modBidsByPrice : this.modAsksByPrice;
    const index = order.side === 'buy' ? this.bidIndex : this.askIndex;

    let queue = priceMap.get(order.price);
    if (!queue) {
      queue = createPriceQueue(this.config.intraPriceQueue);
      priceMap.set(order.price, queue);
      index.insert(order.price);
    }
    queue.enqueue(order);
    this.modSize++;
  }

  override removeOrder(orderId: string): Order | null {
    const order = this.modOrdersById.get(orderId);
    if (!order) return null;
    this.modOrdersById.delete(orderId);

    const priceMap =
      order.side === 'buy' ? this.modBidsByPrice : this.modAsksByPrice;
    const index = order.side === 'buy' ? this.bidIndex : this.askIndex;
    const queue = priceMap.get(order.price);

    if (queue) {
      queue.remove(order);
      if (queue.length === 0) {
        priceMap.delete(order.price);
        index.remove(order.price);
      }
    }

    this.modSize--;
    return order;
  }

  override getOrdersAtPrice(side: 'buy' | 'sell', price: number): Order[] {
    const priceMap = side === 'buy' ? this.modBidsByPrice : this.modAsksByPrice;
    return priceMap.get(price)?.toArray() ?? [];
  }

  override getBestBid(): Order | null {
    const bestPrice = this.bidIndex.peekBest();
    if (bestPrice === null) return null;
    return this.modBidsByPrice.get(bestPrice)?.peek() ?? null;
  }

  override getBestAsk(): Order | null {
    const bestPrice = this.askIndex.peekBest();
    if (bestPrice === null) return null;
    return this.modAsksByPrice.get(bestPrice)?.peek() ?? null;
  }

  override getTop10Bids(): Order[] {
    return this.collectTopN(this.bidIndex, this.modBidsByPrice, 10);
  }

  override getTop10Asks(): Order[] {
    return this.collectTopN(this.askIndex, this.modAsksByPrice, 10);
  }

  override getDepthLevels(
    side: 'buy' | 'sell',
    maxLevels: number = 10,
  ): DepthLevel[] {
    const index = side === 'buy' ? this.bidIndex : this.askIndex;
    const priceMap = side === 'buy' ? this.modBidsByPrice : this.modAsksByPrice;
    const levels = index.getOrderedPrices().slice(0, maxLevels);
    const result: DepthLevel[] = [];
    let cumulativeVolume = 0;

    for (const price of levels) {
      const orders = priceMap.get(price)?.toArray() ?? [];
      const quantity = orders.reduce((s, o) => s + o.quantity, 0);
      cumulativeVolume += quantity;
      result.push({
        price,
        quantity,
        orderCount: orders.length,
        cumulativeVolume,
      });
    }
    return result;
  }

  override getOrderBookImbalance(maxLevels: number = 5): OBIMetrics {
    const topBids = this.getDepthLevels('buy', maxLevels);
    const topAsks = this.getDepthLevels('sell', maxLevels);
    const bidVolumeTop5 = topBids.reduce((s, l) => s + l.quantity, 0);
    const askVolumeTop5 = topAsks.reduce((s, l) => s + l.quantity, 0);
    const denom = bidVolumeTop5 + askVolumeTop5;
    const obi =
      denom === 0 ? 0 : Number(((bidVolumeTop5 - askVolumeTop5) / denom).toFixed(4));

    return {
      symbol: this.symbol,
      obi,
      bidVolumeTop5,
      askVolumeTop5,
      levelsUsed: maxLevels,
      timestamp: Date.now(),
    };
  }

  override getSpread(): number | null {
    const bestBid = this.getBestBid();
    const bestAsk = this.getBestAsk();
    if (!bestBid || !bestAsk) return null;
    return Number((bestAsk.price - bestBid.price).toFixed(2));
  }

  override getMidPrice(): number | null {
    const bestBid = this.getBestBid();
    const bestAsk = this.getBestAsk();
    if (!bestBid || !bestAsk) return null;
    return Number(((bestAsk.price + bestBid.price) / 2).toFixed(2));
  }

  override getOrderById(orderId: string): Order | null {
    return this.modOrdersById.get(orderId) ?? null;
  }

  override get size(): number {
    return this.modSize;
  }

  private collectTopN(
    index: IPriceIndex,
    priceMap: Map<number, IPriceQueue>,
    n: number,
  ): Order[] {
    const result: Order[] = [];
    for (const price of index.getOrderedPrices()) {
      if (result.length >= n) break;
      const queue = priceMap.get(price);
      if (!queue) continue;
      for (const order of queue.toArray()) {
        result.push(order);
        if (result.length >= n) break;
      }
    }
    return result;
  }
}
