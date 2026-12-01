import { FlaskConical, PackageOpen, Sparkles } from 'lucide-react';
import type { FlightPlan, Voyage } from '../../../shared/document';
import { round } from '../../../shared/geometry';
import { formatTime } from '../../../shared/time';
import type { Arrangement } from '../../maneuvers';
import { podSchedule } from '../../maneuvers';

interface Props {
  orderActive: boolean;
  plan: FlightPlan;
  forecast: Voyage | null;
  arrangements: Arrangement[];
  initialFuel: number;
  locked: boolean;
  onCompare: () => void;
  onRecommend: () => void;
  onApply: (plan: FlightPlan) => void;
}

export function PodPanel({
  orderActive, plan, forecast, arrangements, initialFuel, locked, onCompare, onRecommend, onApply,
}: Props) {
  const schedule = forecast ? podSchedule(plan, forecast.frames[0].time) : null;
  const pod = forecast?.pod;
  const firstFailure = forecast?.events.find(event => event.kind === 'miss') ?? null;
  const rows = arrangements.length ? arrangements : [];
  return <section className="panel pod-panel">
    <div className="panel-head">
      <h2><PackageOpen size={16} /> 补给舱调度</h2>
      <span className="meta">同一初始油量 {round(initialFuel)} u</span>
    </div>
    <div className="panel-body">
      <div className="pod-actions">
        <button disabled={!orderActive || locked} onClick={onCompare}><FlaskConical size={14} /> 比较多种安排</button>
        <button disabled={!orderActive || locked} onClick={onRecommend}><Sparkles size={14} /> 推荐可行组合</button>
      </div>

      {forecast && plan.pod.deploy && <div className="pod-schedule">
        <div><span>分出时刻</span><strong>{schedule ? formatTime(schedule.release) : '—'}</strong></div>
        <div><span>重逢窗口</span><strong>{schedule ? formatTime(schedule.catchAt) : '—'}</strong></div>
        <div><span>预计入港</span><strong>{schedule ? formatTime(schedule.arrival) : '—'}</strong></div>
        <div><span>抽出储备</span><strong>{pod ? round(pod.transferred) + ' u' : '0.0 u'}</strong></div>
      </div>}

      {forecast && plan.pod.deploy && firstFailure && <div className="pod-failure" role="alert">
        <span>最早失败机动 · {formatTime(firstFailure.time)}</span>
        <strong>{firstFailure.label}</strong>
      </div>}

      {rows.length > 0 && <div className="arrangement-list">
        <div className="arrangement-head">
          <span>安排（初始油 {round(initialFuel)}u）</span>
          <span>主船自留</span>
          <span>抽回</span>
          <span>终油</span>
          <span>判定</span>
        </div>
        {rows.map(item => <button key={item.key} type="button"
          className={'arrangement-row ' + (item.feasible ? 'feasible' : 'blocked')}
          disabled={locked} onClick={() => onApply(item.plan)}
          title={item.failure ?? item.name}>
          <span className="arrangement-name">{item.name}</span>
          <span className="numeric">{round(item.shipShare)}</span>
          <span className="numeric">{round(item.transferred)}</span>
          <span className="numeric">{round(item.finalFuel)}</span>
          <span className={item.feasible ? 'tag ok' : 'tag bad'}>{item.feasible ? '可交货' : (item.failure?.split(' · ')[0] ?? '失败')}</span>
        </button>)}
      </div>}

      {!rows.length && <p className="empty">接单后可生成多组分出安排，比较接回与按期交货的可行性。</p>}
    </div>
  </section>;
}
