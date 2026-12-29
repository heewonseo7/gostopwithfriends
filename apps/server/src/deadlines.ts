// The transport owns a single timer. Keep exactly one mutable entry per waiting
// session or room, even when a game is paused, resumed or rescheduled repeatedly.
export class Deadlines<Key> {
  private readonly heap: { key: Key; at: number }[] = [];
  private readonly index = new Map<Key, number>();

  first() {
    return this.heap[0];
  }

  set(key: Key, at: number | null) {
    const i = this.index.get(key);
    if (at === null) {
      if (i === undefined) return;
      this.index.delete(key);
      const last = this.heap.pop()!;
      if (i === this.heap.length) return;
      this.heap[i] = last;
      this.index.set(last.key, i);
      this.reorder(i);
    } else if (i === undefined) {
      this.index.set(key, this.heap.length);
      this.reorder(this.heap.push({ key, at }) - 1);
    } else if (this.heap[i]!.at !== at) {
      this.heap[i]!.at = at;
      this.reorder(i);
    }
  }

  private swap(a: number, b: number) {
    const x = this.heap[a]!,
      y = this.heap[b]!;
    this.heap[a] = y;
    this.heap[b] = x;
    this.index.set(x.key, b);
    this.index.set(y.key, a);
  }

  private reorder(i: number) {
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.heap[parent]!.at <= this.heap[i]!.at) break;
      this.swap(i, parent);
      i = parent;
    }
    while (2 * i + 1 < this.heap.length) {
      const left = 2 * i + 1,
        right = left + 1;
      const smaller =
        right < this.heap.length && this.heap[right]!.at < this.heap[left]!.at ? right : left;
      if (this.heap[i]!.at <= this.heap[smaller]!.at) break;
      this.swap(i, smaller);
      i = smaller;
    }
  }
}
