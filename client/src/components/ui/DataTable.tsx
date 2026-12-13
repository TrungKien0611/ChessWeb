import type { ReactNode } from 'react';
import { vi } from '../../i18n/vi';

export interface Column<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  className?: string;
}

interface Props<T> {
  columns: Column<T>[];
  rows: T[];
  getKey: (row: T) => string | number;
  onRowClick?: (row: T) => void;
  rowClassName?: (row: T) => string;
}

export function DataTable<T>({ columns, rows, getKey, onRowClick, rowClassName }: Props<T>) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-paper shadow-sm">
      <table className="w-full min-w-max text-left text-sm">
        <thead>
          <tr className="border-b border-stone-200 text-xs uppercase tracking-wider text-stone-500">
            {columns.map((c) => (
              <th key={c.key} className={`px-4 py-3 font-semibold ${c.className ?? ''}`}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100">
          {rows.map((row) => (
            <tr key={getKey(row)} className={`hover:bg-stone-50/60 ${rowClassName?.(row) ?? ''}`} onClick={onRowClick && (() => onRowClick(row))}>
              {columns.map((c) => (
                <td key={c.key} className={`px-4 py-3 text-stone-800 ${c.className ?? ''}`}>
                  {c.render(row)}
                </td>
              ))}
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={columns.length} className="px-4 py-10 text-center text-stone-500">
                {vi.common.empty}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
