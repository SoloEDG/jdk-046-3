import type { FlightEvent } from '../../../shared/document';
import { formatTime } from '../../../shared/time';

const KIND_CLASS: Record<FlightEvent['kind'], string> = {
  launch: 'event launch',
  burn: 'event burn',
  dock: 'event dock',
  miss: 'event miss',
  release: 'event release',
  rendezvous: 'event rendezvous',
};

export function FlightEvents({ events, time, onSeek }: {
  events: readonly FlightEvent[]; time: number; onSeek: (time: number) => void;
}) {
  return <div className="event-list">
    {events.map((event, index) => <button className={KIND_CLASS[event.kind] + (Math.abs(time - event.time) < .05 ? ' selected' : '')}
      key={index} onClick={() => onSeek(event.time)}><span>{formatTime(event.time)}</span>{event.label}</button>)}
  </div>;
}
