export interface PipelineSnapshot<TNode = unknown, TEdge = unknown, TGroup = unknown> {
  nodes: TNode[];
  edges: TEdge[];
  groups: TGroup[];
  selectedNodeId: string | null;
}

/**
 * Memento: хранит неизменяемый снимок состояния пайплайна.
 */
export class PipelineMemento<TNode = unknown, TEdge = unknown, TGroup = unknown> {
  private readonly snapshot: PipelineSnapshot<TNode, TEdge, TGroup>;
  readonly createdAt: number;

  constructor(snapshot: PipelineSnapshot<TNode, TEdge, TGroup>) {
    this.snapshot = structuredClone(snapshot);
    this.createdAt = Date.now();
  }

  getState(): PipelineSnapshot<TNode, TEdge, TGroup> {
    return structuredClone(this.snapshot);
  }
}

/**
 * Caretaker: управляет стеками undo/redo (past и future) без доступа к деталям снимка.
 */
export class PipelineHistoryCaretaker<
  TNode = unknown,
  TEdge = unknown,
  TGroup = unknown,
> {
  private past: PipelineMemento<TNode, TEdge, TGroup>[] = [];
  private future: PipelineMemento<TNode, TEdge, TGroup>[] = [];
  private readonly maxSize: number;

  constructor(maxSize = 50) {
    this.maxSize = Math.max(1, maxSize);
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  save(memento: PipelineMemento<TNode, TEdge, TGroup>): void {
    this.past.push(memento);
    if (this.past.length > this.maxSize) {
      this.past.shift();
    }
    this.future = [];
  }

  undo(
    current: PipelineMemento<TNode, TEdge, TGroup>,
  ): PipelineMemento<TNode, TEdge, TGroup> | null {
    const previous = this.past.pop();
    if (!previous) {
      return null;
    }
    this.future.push(current);
    return previous;
  }

  redo(
    current: PipelineMemento<TNode, TEdge, TGroup>,
  ): PipelineMemento<TNode, TEdge, TGroup> | null {
    const next = this.future.pop();
    if (!next) {
      return null;
    }
    this.past.push(current);
    return next;
  }

  clear(): void {
    this.past = [];
    this.future = [];
  }
}
