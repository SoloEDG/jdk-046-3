import type { PodPlan } from '../../../shared/document';
import type { Vec } from '../../../shared/geometry';
import { add, length, scale, sub } from '../../../shared/geometry';
import { POD_CAPTURE_RADIUS, POD_CAPTURE_SPEED, POD_DRY_MASS } from '../model/constants';

export interface Body {
  position: Vec;
  velocity: Vec;
  mass: number;
}

/** 燃料在本世界里不计质量，补给舱质量即干重 */
export const POD_MASS = POD_DRY_MASS;

const toRadians = (degrees: number) => degrees * Math.PI / 180;

export function releaseDirection(pod: PodPlan): Vec {
  const angle = toRadians(pod.angle);
  return { x: Math.cos(angle), y: Math.sin(angle) };
}

/**
 * 分出瞬间的动量守恒反冲。
 * 舱相对整体获得 w = push·n，则
 *   主船 Δv = -(m舱/M)·w，舱 Δv = +(m船/M)·w，M = m船 + m舱。
 */
export function releaseRecoil(ship: Body, pod: PodPlan): { shipVelocity: Vec; podVelocity: Vec; kick: Vec } {
  const kick = scale(releaseDirection(pod), pod.push);
  const total = ship.mass + POD_MASS;
  const shipVelocity = add(ship.velocity, scale(kick, -POD_MASS / total));
  const podVelocity = add(ship.velocity, scale(kick, ship.mass / total));
  return { shipVelocity, podVelocity, kick };
}

/** 无动力直线滑行：t1 时刻的位置/速度 */
export function coast(body: Body, duration: number): Body {
  return { ...body, position: add(body.position, scale(body.velocity, duration)), velocity: body.velocity };
}

/** 让飞船在 t1 恰好抵达目标位置所需的瞬时点火 Δv（相对当前速度） */
export function interceptBurn(from: Body, targetPosition: Vec, duration: number): Vec {
  const requiredVelocity = scale(sub(targetPosition, from.position), 1 / duration);
  return sub(requiredVelocity, from.velocity);
}

/** 把飞船速度制动到与补给舱一致所需的 Δv */
export function brakeTo(podVelocity: Vec, shipVelocity: Vec): Vec {
  return sub(podVelocity, shipVelocity);
}

export function podProximity(ship: Body, pod: Body) {
  return {
    distance: length(sub(ship.position, pod.position)),
    relativeSpeed: length(sub(ship.velocity, pod.velocity)),
  };
}

/** 取油对接条件：位置进入捕获半径，且当前相对速度已在容忍范围内 */
export function canCatch(ship: Body, pod: Body) {
  const { distance, relativeSpeed } = podProximity(ship, pod);
  return distance <= POD_CAPTURE_RADIUS && relativeSpeed <= POD_CAPTURE_SPEED;
}
