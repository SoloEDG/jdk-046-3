import { Rocket, SlidersHorizontal, WandSparkles } from 'lucide-react';
import type { ActiveOrder, FlightPlan, Voyage } from '../../../shared/document';
import { round } from '../../../shared/geometry';
import { formatTime } from '../../../shared/time';
import { RESULT_LABEL } from '../../orders';
import { POD_CAPACITY, POD_LATEST_CATCH } from '../model/constants';
import { RangeField } from './RangeField';

interface Props {
  order: ActiveOrder | null;
  plan: FlightPlan;
  forecast: Voyage | null;
  locked: boolean;
  onPlan: (plan: FlightPlan) => void;
  onSuggest: () => void;
  onLaunch: () => void;
}

export function PlanPanel({ order, plan, forecast, locked, onPlan, onSuggest, onLaunch }: Props) {
  const first = forecast?.frames[0];
  const final = forecast?.frames.at(-1);
  const dock = forecast?.events.find(event => event.kind === 'dock');
  const cost = first && final ? first.fuel - final.fuel : 0;
  const canLaunch = Boolean(order && forecast && !locked);
  const pod = plan.pod;
  const firstFailure = forecast?.events.find(event => event.kind === 'miss') ?? null;
  const setPod = (patch: Partial<typeof pod>) => onPlan({ ...plan, pod: { ...pod, ...patch } });
  const reserveLimit = Math.min(POD_CAPACITY, first?.fuel ?? POD_CAPACITY);

  return <section className="panel plan-panel">
    <div className="panel-head"><h2><SlidersHorizontal size={16} /> 飞船机动</h2>
      <button disabled={!order || locked} onClick={onSuggest}><WandSparkles size={14} /> 推荐方案</button>
    </div>
    <div className="panel-body">
      <fieldset disabled={!order || locked}>
        <div className="range-grid">
          <RangeField label="等待发射" value={plan.wait} min={0} max={70} step={.5} onChange={wait => onPlan({ ...plan, wait })} />
          <RangeField label="转移时长" value={plan.coast} min={12} max={98} step={.5} onChange={coast => onPlan({ ...plan, coast })} />
          <RangeField label="X 轴修正" value={plan.correction.x} min={-1} max={1} step={.1}
            onChange={x => onPlan({ ...plan, correction: { ...plan.correction, x } })} />
          <RangeField label="Y 轴修正" value={plan.correction.y} min={-1} max={1} step={.1}
            onChange={y => onPlan({ ...plan, correction: { ...plan.correction, y } })} />
        </div>
        <label className="check"><input type="checkbox" checked={plan.guidedBrake}
          onChange={event => onPlan({ ...plan, guidedBrake: event.currentTarget.checked })} /> 交会制动</label>
      </fieldset>

      <div className="pod-block">
        <div className="pod-toggle">
          <label className="check"><input type="checkbox" checked={pod.deploy} disabled={!order || locked}
            onChange={event => setPod({ deploy: event.currentTarget.checked })} /> 分出无动力补给舱</label>
          <span className="meta">重逢窗口 ≤ 发射后 {POD_LATEST_CATCH}</span>
        </div>
        {pod.deploy && <fieldset className="pod-fields" disabled={!order || locked}>
          <div className="range-grid">
            <RangeField label="分出时刻（发射后）" value={pod.deployDelay} min={2} max={44} step={.5}
              onChange={deployDelay => setPod({ deployDelay })} />
            <RangeField label={`分出油量（≤${round(reserveLimit)}u）`} value={pod.reserve} min={0} max={reserveLimit} step={1}
              onChange={reserve => setPod({ reserve })} />
            <RangeField label="释放冲量" value={pod.push} min={0} max={3.2} step={.1}
              onChange={push => setPod({ push })} />
            <RangeField label="释放方向 °" value={pod.angle} min={-180} max={180} step={5}
              onChange={angle => setPod({ angle })} />
          </div>
        </fieldset>}
      </div>

      {forecast && pod.deploy && firstFailure && <div className="forecast-warn" role="alert">
        <span>最早失败机动 · {formatTime(firstFailure.time)}</span>
        <strong>{firstFailure.label}</strong>
      </div>}

      <div className="launch">
        <div aria-live="polite" className="launch-metric">
          <strong>{forecast ? round(cost) + ' u' : '—'}</strong>
          <span>{forecast ? '预计净耗油 · ' + (dock ? formatTime(dock.time) + ' · ' : '') + RESULT_LABEL[forecast.result] : '接单后生成航迹'}</span>
        </div>
        <button className="primary" disabled={!canLaunch} onClick={onLaunch}><Rocket size={17} /> 执行航程</button>
      </div>
    </div>
  </section>;
}
