let count = 0;
let pageLoads = 0;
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

export function beginPageLoad(): void {
  pageLoads += 1;
  emit();
}

export function endPageLoad(): void {
  pageLoads = Math.max(0, pageLoads - 1);
  emit();
}

export function pageLoadCount(): number {
  return pageLoads;
}

export function showApiLoader(pending: number, visiblePageLoads: number): boolean {
  return pending > 0 && visiblePageLoads === 0;
}

export function subscribePending(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
