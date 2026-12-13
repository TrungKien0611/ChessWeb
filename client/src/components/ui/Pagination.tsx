import { Button } from './Button';

interface Labels {
  prev: string;
  next: string;
  page: (p: number, total: number) => string;
  total: (n: number) => string;
}

interface Props {
  page: number;
  totalPages: number;
  total: number;
  labels: Labels;
  onPage: (p: number) => void;
}

export function Pagination({ page, totalPages, total, labels, onPage }: Props) {
  return (
    <div className="mt-4 flex items-center justify-between gap-3 text-sm text-stone-600">
      <span>{labels.total(total)}</span>
      <div className="flex items-center gap-3">
        <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          {labels.prev}
        </Button>
        <span>{labels.page(page, Math.max(totalPages, 1))}</span>
        <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>
          {labels.next}
        </Button>
      </div>
    </div>
  );
}
