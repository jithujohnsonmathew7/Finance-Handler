let count = 0;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

export function beginRequest(): void {
  count += 1;
  emit();
}

export function endRequest(): void {
  count = Math.max(0, count - 1);
  emit();
}

export function pendingCount(): number {
  return count;
}

export function subscribePending(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
