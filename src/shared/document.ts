import type { Vec } from './geometry';

export type PortId = 'dawn' | 'jade' | 'ember';

export interface Contract {
  id: string;
  title: string;
  origin: PortId;
  target: PortId;
  cargoIds: readonly string[];
  duration: number;
  reward: number;
}

export interface ActiveOrder extends Contract {
  deadline: number;
}

/** 无动力补给舱的分出安排：分出时刻、分出油量、释放冲量与释放方向 */
export interface PodPlan {
  deploy: boolean;
  /** 分出时刻，相对发射点火后的偏移量 */
  deployDelay: number;
  /** 分给补给舱的储备油量（重逢前冻结，不得动用） */
  reserve: number;
  /** 释放冲量大小，即分离瞬间舱相对主船的速度 */
  push: number;
  /** 释放方向（惯性系角度，度） */
  angle: number;
}

export interface FlightPlan {
  wait: number;
  coast: number;
  correction: Vec;
  guidedBrake: boolean;
  pod: PodPlan;
}

export interface Burn {
  time: number;
  delta: Vec;
  label: string;
}

export interface PodFrame {
  time: number;
  position: Vec;
  velocity: Vec;
  /** 舱内储备：重逢前恒为分出量，对接抽走后归零 */
  fuel: number;
}

export interface FlightFrame {
  time: number;
  position: Vec;
  velocity: Vec;
  fuel: number;
  mass: number;
  /** 分出后至重逢前，该时刻补给舱的状态 */
  pod?: PodFrame;
}

export type FlightEventKind = 'launch' | 'burn' | 'dock' | 'miss' | 'release' | 'rendezvous';

export interface FlightEvent {
  time: number;
  kind: FlightEventKind;
  label: string;
}

export type FlightResult = 'delivered' | 'late' | 'missed' | 'outOfFuel' | 'incomplete' | 'stranded';

export interface PodTimeline {
  releaseTime: number;
  reserve: number;
  push: number;
  angle: number;
  /** 舱从分出到重逢的无动力滑行采样 */
  frames: readonly PodFrame[];
  caught: boolean;
  catchTime: number | null;
  /** 实际抽回主船的油量（仅对接成功时非零，且只抽一次） */
  transferred: number;
}

export interface Voyage {
  id: number;
  origin: PortId;
  order: ActiveOrder;
  frames: readonly FlightFrame[];
  events: readonly FlightEvent[];
  result: FlightResult;
  reward: number;
  pod?: PodTimeline;
}

export interface Ship {
  port: PortId;
  fuel: number;
}
