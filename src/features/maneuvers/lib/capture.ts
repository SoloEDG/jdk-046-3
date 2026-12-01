import type { PortId } from '../../../shared/document';
import type { Vec } from '../../../shared/geometry';
import { length, sub } from '../../../shared/geometry';
import { port, portState } from '../../orbits';

interface Mover {
  time?: number;
  position: Vec;
  velocity: Vec;
  mass?: number;
}

export function proximity(frame: Mover, target: PortId, time = frame.time ?? 0) {
  const body = portState(target, time);
  return {
    distance: length(sub(frame.position, body.position)),
    relativeSpeed: length(sub(frame.velocity, body.velocity)),
  };
}

export function canDock(frame: Mover, target: PortId) {
  const station = port(target);
  const { distance, relativeSpeed } = proximity(frame, target);
  return distance <= station.captureRadius && relativeSpeed <= station.captureSpeed;
}
