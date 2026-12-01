import type {
  ActiveOrder, FlightEvent, FlightEventKind, FlightFrame, FlightPlan, FlightResult,
  PodFrame, PodTimeline, Voyage,
} from '../../../shared/document';
import { add, sub } from '../../../shared/geometry';
import { clamp } from '../../../shared/time';
import { HULL_MASS, loadMass, shipMass } from '../../cargo';
import { portState } from '../../orbits';
import { settleDock } from '../../orders';
import { fuelFor, makeBurns } from '../lib/burns';
import { canDock } from '../lib/capture';
import {
  brakeTo, canCatch, coast, interceptBurn, POD_MASS, releaseRecoil,
} from '../lib/pod';
import {
  ARRIVAL_TAIL, FUEL_CAPACITY, POD_CAPACITY, POD_CATCH_DURATION, POD_LATEST_CATCH,
  REDIRECT_FRACTION, RESUME_COAST, STEP,
} from './constants';

interface Input {
  id: number;
  order: ActiveOrder;
  plan: FlightPlan;
  cargoIds: readonly string[];
  time: number;
  fuel: number;
}

export function simulateVoyage(input: Input): Voyage {
  return input.plan.pod.deploy ? simulatePodVoyage(input) : simulateStraightVoyage(input);
}

/** 从 start 到 end 之间按 STEP 取整的采样时刻，并保证 end 本身在列 */
function gridBetween(start: number, end: number): number[] {
  const times: number[] = [];
  for (let t = start + STEP; t < end - 1e-7; t += STEP) times.push(t);
  times.push(end);
  return times;
}

/** 无补给舱的标准直线转移航段（保留原始玩法） */
function simulateStraightVoyage({ id, order, plan, cargoIds, time, fuel }: Input): Voyage {
  const burns = makeBurns(order, plan, time);
  const launch = burns[0].time;
  const limit = launch + plan.coast + ARRIVAL_TAIL;
  let frame: FlightFrame = { time, ...portState(order.origin, time), fuel, mass: shipMass(cargoIds) };
  const frames = [frame];
  const events: FlightEvent[] = [];
  let result: FlightResult = 'missed';
  let reward = 0;

  for (let next = time; next <= limit + STEP; ) {
    const dt = next - frame.time;
    const state = next <= launch ? portState(order.origin, next)
      : { position: add(frame.position, { x: frame.velocity.x * dt, y: frame.velocity.y * dt }), velocity: frame.velocity };
    frame = { ...frame, ...state, time: next };
    const burn = burns.find(item => Math.abs(item.time - next) < 1e-7);
    if (burn) {
      const cost = fuelFor(burn, frame.mass);
      if (cost > frame.fuel + 1e-7) {
        result = 'outOfFuel';
        events.push({ time: next, kind: 'miss', label: '点火失败 · 燃料不足' });
        frames.push(frame);
        break;
      }
      frame = { ...frame, fuel: Math.max(0, frame.fuel - cost), velocity: add(frame.velocity, burn.delta) };
      events.push({ time: next, kind: burn === burns[0] ? 'launch' : 'burn', label: burn.label });
    }
    if (next > launch && canDock(frame, order.target)) {
      ({ result, reward } = settleDock(order, cargoIds, next));
      const delivered = result === 'delivered';
      if (delivered) frame = { ...frame, mass: Math.max(HULL_MASS, frame.mass - loadMass(order.cargoIds)) };
      events.push({ time: next, kind: 'dock', label: delivered ? '交会 · 已卸货' : '交会 · 未交付' });
      frames.push(frame);
      break;
    }
    if (next >= limit) {
      events.push({ time: next, kind: 'miss', label: '错过交会 · 拖船返航' });
      frames.push(frame);
      break;
    }
    frames.push(frame);
    const upcoming = burns.find(item => item.time > next + 1e-7);
    next = Math.min(next + STEP, upcoming?.time ?? Infinity, limit);
  }

  return { id, origin: order.origin, order, frames, events, result, reward };
}

/** 带无动力补给舱的航程：分出 → 折回重逢取油 → 再交付 */
function simulatePodVoyage({ id, order, plan, cargoIds, time, fuel }: Input): Voyage {
  const cfg = plan.pod;
  const burns = makeBurns(order, plan, time);
  const launch = burns[0].time;
  const releaseTime = launch + cfg.deployDelay;
  const catchTime = releaseTime + POD_CATCH_DURATION;
  const redirectTime = releaseTime + POD_CATCH_DURATION * REDIRECT_FRACTION;
  const arrival = catchTime + RESUME_COAST;

  const events: FlightEvent[] = [];
  const frames: FlightFrame[] = [];
  const podFrames: PodFrame[] = [];
  let result: FlightResult = 'stranded';
  let reward = 0;
  let now = time;
  let fuelLeft = fuel;
  let ship = { ...portState(order.origin, time), mass: shipMass(cargoIds) };
  let pod: { position: FlightFrame['position']; velocity: FlightFrame['velocity']; mass: number } | null = null;
  let reserve = 0;
  let caught = false;
  let transferred = 0;

  const podSnapshot = (): PodFrame | undefined =>
    pod ? { time: now, position: pod.position, velocity: pod.velocity, fuel: reserve } : undefined;
  const pushFrame = () => frames.push({
    time: now, position: ship.position, velocity: ship.velocity, mass: ship.mass, fuel: fuelLeft, pod: podSnapshot(),
  });

  const finish = (status: FlightResult, label: string): Voyage => {
    events.push({ time: now, kind: 'miss', label });
    pushFrame();
    const timeline: PodTimeline = {
      releaseTime, reserve: cfg.reserve, push: cfg.push, angle: cfg.angle,
      frames: podFrames, caught, catchTime: caught ? catchTime : null, transferred,
    };
    return { id, origin: order.origin, order, frames, events, result: status, reward, pod: timeline };
  };

  /** 瞬时点火；燃料不足时返回 false，由调用点登记为最早失败机动 */
  const burn = (delta: FlightFrame['velocity'], label: string, kind: FlightEventKind = 'burn'): boolean => {
    const cost = fuelFor({ time: now, delta, label }, ship.mass);
    if (cost > fuelLeft + 1e-7) return false;
    fuelLeft = Math.max(0, fuelLeft - cost);
    ship = { ...ship, velocity: add(ship.velocity, delta) };
    events.push({ time: now, kind, label });
    pushFrame();
    return true;
  };

  /** 飞船与（可能存在的）补给舱一起无动力直线滑行到 end */
  const advance = (end: number) => {
    for (const t of gridBetween(now, end)) {
      const dt = t - now;
      now = t;
      ship = coast(ship, dt);
      if (pod) {
        pod = coast(pod, dt);
        podFrames.push({ time: now, position: pod.position, velocity: pod.velocity, fuel: reserve });
      }
      pushFrame();
    }
  };

  // 1) 在港等待，随港运动至发射窗口
  for (const t of gridBetween(now, launch)) {
    now = t;
    ship = { ...ship, ...portState(order.origin, now) };
    pushFrame();
  }
  if (!burn(burns[0].delta, burns[0].label, 'launch')) {
    return finish('outOfFuel', '发射点火失败 · 燃料不足');
  }

  // 2) 滑行到分出时刻并执行动量反冲
  advance(releaseTime);
  reserve = clamp(cfg.reserve, 0, Math.min(POD_CAPACITY, fuelLeft));
  if (reserve + 1e-7 < cfg.reserve) {
    return finish('outOfFuel', `分出失败 · 储备 ${cfg.reserve.toFixed(1)}u 超过可用 ${fuelLeft.toFixed(1)}u`);
  }
  fuelLeft = Math.max(0, fuelLeft - reserve);
  const recoil = releaseRecoil(ship, cfg);
  ship = { ...ship, velocity: recoil.shipVelocity };
  pod = { position: ship.position, velocity: recoil.podVelocity, mass: POD_MASS };
  events.push({
    time: now, kind: 'release',
    label: `分出补给舱 · 储油 ${reserve.toFixed(1)}u · 反冲 ${cfg.push.toFixed(1)}`,
  });
  podFrames.push({ time: now, position: pod.position, velocity: pod.velocity, fuel: reserve });
  pushFrame();

  // 3) 无动力滑行到折回点火时刻；若重逢窗口过晚，注定接不回来
  if (catchTime > launch + POD_LATEST_CATCH) {
    advance(launch + POD_LATEST_CATCH);
    return finish('stranded', '重逢窗口过晚 · 补给舱飘出作业半径，接不回来');
  }
  advance(redirectTime);

  // 4) 折回截击点火：让飞船在 catchTime 恰好抵达舱的预测位置
  const podAtCatch = coast(pod, catchTime - now);
  const redirect = interceptBurn(ship, podAtCatch.position, catchTime - now);
  if (!burn(redirect, '折回点火 · 截击补给舱')) {
    return finish('outOfFuel', '折回点火失败 · 主船余油不足，赶不上补给舱');
  }
  advance(catchTime);

  // 5) 重逢制动：把相对速度压到捕获门限内（只花主船自己的油）
  const brake = brakeTo(pod.velocity, ship.velocity);
  if (!burn(brake, '重逢制动 · 匹配舱体速度')) {
    return finish('outOfFuel', '重逢制动失败 · 余油不足，无法安全对接取油');
  }
  if (!canCatch(ship, pod)) {
    return finish('stranded', '重逢失败 · 位置或相对速度未达对接门限');
  }
  caught = true;
  transferred = Math.min(reserve, FUEL_CAPACITY - fuelLeft);
  fuelLeft = Math.min(FUEL_CAPACITY, fuelLeft + reserve);
  events.push({
    time: now, kind: 'rendezvous',
    label: `重逢对接 · 一次抽取储备 ${transferred.toFixed(1)}u`,
  });
  pod = null;
  pushFrame();

  // 6) 再交付航段：截击目标港并入港制动
  const targetAtArrival = portState(order.target, arrival);
  const inject = interceptBurn(ship, targetAtArrival.position, RESUME_COAST);
  if (!burn(inject, '再交付点火 · 截击目标港')) {
    return finish('outOfFuel', '再交付点火失败 · 取油后仍无力赶往目的港');
  }
  advance(arrival);
  const arrivalBurn = sub(targetAtArrival.velocity, ship.velocity);
  if (!burn(arrivalBurn, '入港制动 · 匹配港口速度')) {
    return finish('outOfFuel', '入港制动失败 · 无法减速进港');
  }
  if (!canDock({ ...ship, time: now }, order.target)) {
    return finish('missed', '错过交会 · 未进入目的港捕获门限');
  }

  ({ result, reward } = settleDock(order, cargoIds, now));
  const delivered = result === 'delivered';
  if (delivered) ship = { ...ship, mass: Math.max(HULL_MASS, ship.mass - loadMass(order.cargoIds)) };
  events.push({ time: now, kind: 'dock', label: delivered ? '交会 · 已卸货' : '交会 · 未交付' });
  pushFrame();
  const timeline: PodTimeline = {
    releaseTime, reserve: cfg.reserve, push: cfg.push, angle: cfg.angle,
    frames: podFrames, caught, catchTime, transferred,
  };
  return { id, origin: order.origin, order, frames, events, result, reward, pod: timeline };
}
