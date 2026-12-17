import type { Cell } from '../domain/reports';

function cellText(cell: Cell): string {
  if (cell === null || cell === undefined) return '';
  if (typeof cell === 'object') return cell.n.toFixed(2);
  return String(cell);
}

function escapeCell(value: string): string {
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export function toCsv(rows: Cell[][]): string {
  const lines = rows.map((row) => row.map((cell) => escapeCell(cellText(cell))).join(','));
  return `\uFEFF${lines.join('\r\n')}`;
}
