import { History, Pause, Play, Rewind } from 'lucide-react';
import type { Voyage } from '../../../shared/document';
import { round } from '../../../shared/geometry';
import { formatTime } from '../../../shared/time';
import { sampleVoyage } from '../lib/sample';
import { startTime, endTime } from '../model/playback';
import { FlightEvents } from './FlightEvents';

interface Props {
  voyage: Voyage | null;
  cursor: number | null;
  playing: boolean;
  locked: boolean;
  onSeek: (time: number | null) => void;
  onPlay: () => void;
}

export function ReplayPanel({ voyage, cursor, playing, locked, onSeek, onPlay }: Props) {
  const time = cursor ?? (voyage ? endTime(voyage) : 0);
  const sample = voyage && sampleVoyage(voyage, time);
  const pod = voyage?.pod;
  const podReleased = !!pod && pod.frames.length > 0;
  return <section className="panel">
    <div className="panel-head"><h2><History size={16} /> 航程回放</h2><span className="meta">{voyage ? 'FL-' + String(voyage.id).padStart(3, '0') : '无记录'}</span></div>
    <div className="panel-body">
      {voyage && sample ? <>
        <div className="replay-controls">
          <button title="跳至起航" aria-label="跳至起航" disabled={locked} onClick={() => onSeek(startTime(voyage))}><Rewind size={15} /></button>
          <button title={playing ? '暂停回放' : '播放回放'} aria-label={playing ? '暂停回放' : '播放回放'} disabled={locked} onClick={onPlay}>
            {playing ? <Pause size={15} /> : <Play size={15} />}
          </button>
          <span className="numeric">{formatTime(time)}</span>
          <button className="return-live" disabled={cursor === null} onClick={() => onSeek(null)}>返回实时</button>
        </div>
        <input disabled={locked} type="range" min={startTime(voyage)} max={endTime(voyage)} step="any" value={time}
          aria-label="回放进度" onChange={event => onSeek(event.currentTarget.valueAsNumber)} />
        <div className="replay-stats"><span>燃料 <strong>{round(sample.fuel)} u</strong></span><span>船重 <strong>{round(sample.mass)} t</strong></span></div>
        {podReleased && pod && <div className="pod-replay">
          <div><span>分出</span><strong>{formatTime(pod.releaseTime)}</strong></div>
          <div><span>{pod.caught ? '重逢' : '未接回'}</span><strong>{pod.catchTime !== null ? formatTime(pod.catchTime) : '—'}</strong></div>
          <div><span>舱内储备（冻结）</span><strong>{round(pod.reserve)} u</strong></div>
          <div><span>抽回油量</span><strong>{round(pod.transferred)} u</strong></div>
        </div>}
        <fieldset disabled={locked}><FlightEvents events={voyage.events} time={time} onSeek={onSeek} /></fieldset>
      </> : <p className="empty">完成首趟航程后可回看航迹与点火记录。</p>}
    </div>
  </section>;
}
