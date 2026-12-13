import { Cell, Pie, PieChart, ResponsiveContainer } from 'recharts'
import { tone } from './CategoryIcon'

export interface Slice {
  id: string
  name: string
  color: string
  value: number
}

const SIZE = 240

/** The list under the chart carries every name and figure, so colour is never the only cue. */
export function Donut({ slices, selected, onSelect, caption, amount }: {
  slices: Slice[]
  selected: string | null
  onSelect: (id: string) => void
  caption: string
  amount: string
}) {
  const data = slices.length ? slices : [{ id: 'empty', name: 'Nothing', color: 'var(--surface2)', value: 1 }]
  return (
    <div className="relative mx-auto" style={{ height: SIZE, maxWidth: SIZE }}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            nameKey="name"
            innerRadius="74%"
            outerRadius="100%"
            startAngle={90}
            endAngle={-270}
            stroke="var(--bg)"
            strokeWidth={data.length > 1 ? 3 : 0}
            isAnimationActive={false}
            onClick={(_, i) => slices[i] && onSelect(slices[i].id)}
          >
            {data.map((s) => (
              <Cell key={s.id} style={{ fill: slices.length ? tone(s.color) : s.color }} opacity={selected && selected !== s.id ? 0.3 : 1} cursor={slices.length ? 'pointer' : 'default'} />
            ))}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      <div aria-live="polite" className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-9 text-center">
        <span className="line-clamp-2 text-sm text-muted">{caption}</span>
        <span className={`font-display ${amount.length > 10 ? 'text-3xl' : 'text-4xl'}`}>{amount}</span>
      </div>
    </div>
  )
}
