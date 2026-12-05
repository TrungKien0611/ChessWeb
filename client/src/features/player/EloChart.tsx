import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { vi } from '../../i18n/vi';
import { eloHistory } from '../../mocks/data';

export function EloChart({ current }: { current: number }) {
  const data = eloHistory(current);
  return (
    <ResponsiveContainer width="100%" height={340}>
      <AreaChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
        <defs>
          <linearGradient id="eloFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#334d3b" stopOpacity={0.25} />
            <stop offset="100%" stopColor="#334d3b" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="#e7e5e4" strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: '#78716c', fontSize: 12 }} />
        <YAxis
          domain={[(min: number) => Math.floor((min - 10) / 20) * 20, (max: number) => Math.ceil((max + 10) / 20) * 20]}
          allowDecimals={false}
          tickLine={false}
          axisLine={false}
          width={48}
          tick={{ fill: '#78716c', fontSize: 12 }}
        />
        <Tooltip
          formatter={(value) => [value, vi.dashboard.eloChart.tooltip]}
          contentStyle={{ borderRadius: 12, border: '1px solid #e7e5e4', fontSize: 13 }}
        />
        <Area type="monotone" dataKey="elo" stroke="#334d3b" strokeWidth={2.5} fill="url(#eloFill)" dot={false} activeDot={{ r: 5 }} />
      </AreaChart>
    </ResponsiveContainer>
  );
}
