// The 2D / 3D switch shown in both Networks toolbars (tiny: keeps the 3D chunk out of the 2D graph).
import type { Dim } from '../net3d'

export default function DimSwitch({ dim, setDim }: { dim: Dim; setDim: (d: Dim) => void }) {
  return (
    <div className="seg" role="group" aria-label="2D or 3D">
      <button className={dim === '2d' ? 'on' : ''} aria-pressed={dim === '2d'} onClick={() => setDim('2d')}>2D</button>
      <button className={dim === '3d' ? 'on' : ''} aria-pressed={dim === '3d'} onClick={() => setDim('3d')} title="Three-dimensional view (height = overall risk)">3D</button>
    </div>
  )
}
