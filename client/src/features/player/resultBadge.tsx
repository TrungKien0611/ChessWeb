import { Badge } from '../../components/ui/Badge';
import type { Tone } from '../../components/ui/Badge';
import { vi } from '../../i18n/vi';
import type { Outcome as Result } from '../../api/games';

const tone: Record<Result, Tone> = { win: 'green', draw: 'gray', loss: 'red' };

export const ResultBadge = ({ result }: { result: Result }) => <Badge tone={tone[result]}>{vi.common.result[result]}</Badge>;

export const EloChange = ({ value }: { value: number }) => (
  <span className={`font-semibold ${value > 0 ? 'text-emerald-600' : value < 0 ? 'text-red-600' : 'text-stone-500'}`}>
    {value > 0 ? `+${value}` : value}
  </span>
);
