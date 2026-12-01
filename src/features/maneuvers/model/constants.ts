import type { FlightPlan, PodPlan } from '../../../shared/document';
import { vec } from '../../../shared/geometry';

export const FUEL_CAPACITY = 95;
export const STEP = 2;
export const ARRIVAL_TAIL = 12;

/** 补给舱自身干重（含舱结构，不含携带的油） */
export const POD_DRY_MASS = 3;
/** 补给舱储油罐容量 */
export const POD_CAPACITY = 60;
/** 重逢对接：位置捕获半径与相对速度上限（独立于港口参数） */
export const POD_CAPTURE_RADIUS = 5;
export const POD_CAPTURE_SPEED = 2.6;
/** 分出后留给重逢机动的最晚时刻（相对发射），超过即判定接不回来 */
export const POD_LATEST_CATCH = 64;
/** 分出 → 重逢的固定作业时长 */
export const POD_CATCH_DURATION = 24;
/** 折回点火时刻在重逢窗口中的占比（0~1） */
export const REDIRECT_FRACTION = 0.4;
/** 重逢后重新截击目标港的固定滑行时长 */
export const RESUME_COAST = 26;

export const INITIAL_POD: PodPlan = {
  deploy: false, deployDelay: 6, reserve: 26, push: 1.6, angle: 90,
};

export const INITIAL_PLAN: FlightPlan = {
  wait: 10, coast: 38, correction: vec(0, 0), guidedBrake: true, pod: INITIAL_POD,
};
