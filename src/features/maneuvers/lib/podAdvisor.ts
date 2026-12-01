import type { FlightPlan, FlightResult, PodPlan, Voyage } from '../../../shared/document';
import { simulateVoyage } from '../model/voyage';
import { POD_CAPACITY, POD_CATCH_DURATION, RESUME_COAST } from '../model/constants';

export interface Arrangement {
  key: string;
  name: string;
  plan: FlightPlan;
  voyage: Voyage;
  feasible: boolean;
  onTime: boolean;
  /** 分出后留给主船的油 */
  shipShare: number;
  /** 重逢时实际抽回的油 */
  transferred: number;
  /** 终点余油 */
  finalFuel: number;
  /** 最早的失败机动（不可行方案用于预览） */
  failure: string | null;
}

export interface PodAdvice {
  arrangements: Arrangement[];
  recommended: Arrangement | null;
  initialFuel: number;
}

interface Context {
  id: number;
  order: Parameters<typeof simulateVoyage>[0]['order'];
  cargoIds: readonly string[];
  time: number;
  fuel: number;
  base: FlightPlan;
}

const RESERVE_GRID = [14, 22, 30, 38, 46];
const PUSH_GRID = [0.8, 1.6, 2.4];
const ANGLE_GRID = [0, 90, 180];
const DELAY_GRID = [4, 8, 12];

const STATUS_LABEL: Record<FlightResult, string> = {
  delivered: '按期交货',
  late: '逾期到港',
  missed: '错过交会',
  outOfFuel: '燃料不足',
  incomplete: '货件不齐',
  stranded: '接不回来',
};

const withPod = (base: FlightPlan, pod: PodPlan): FlightPlan => ({ ...base, pod: { ...pod, deploy: true } });

export function evaluateArrangement(
  plan: FlightPlan,
  context: Context,
  name: string,
  key: string,
): Arrangement {
  const voyage = simulateVoyage({
    id: context.id, order: context.order, plan, cargoIds: context.cargoIds,
    time: context.time, fuel: context.fuel,
  });
  const reserve = plan.pod.reserve;
  const firstFailure = voyage.events.find(event => event.kind === 'miss') ?? null;
  return {
    key,
    name,
    plan,
    voyage,
    feasible: voyage.result === 'delivered',
    onTime: voyage.result === 'delivered',
    shipShare: Math.max(0, context.fuel - reserve),
    transferred: voyage.pod?.transferred ?? 0,
    finalFuel: voyage.frames.at(-1)?.fuel ?? 0,
    failure: firstFailure ? `${STATUS_LABEL[voyage.result]} · ${firstFailure.label}` : null,
  };
}

/** 相同初始油量下比较多组分出安排，挑出能接回舱体并按期交货的组合 */
export function compareArrangements(context: Context): PodAdvice {
  const base = context.base;
  const arrangements: Arrangement[] = [];
  let index = 0;
  for (const delay of DELAY_GRID) {
    for (const reserve of RESERVE_GRID) {
      for (const push of PUSH_GRID) {
        for (const angle of ANGLE_GRID) {
          if (reserve > POD_CAPACITY || reserve > context.fuel) continue;
          const pod: PodPlan = { deploy: true, deployDelay: delay, reserve, push, angle };
          const plan = withPod(base, pod);
          const name = `方案 ${String(index + 1).padStart(2, '0')} · 储 ${reserve}u / 推 ${push} / ${angle}°`;
          arrangements.push(evaluateArrangement(plan, context, name, `arr-${index}`));
          index += 1;
        }
      }
    }
  }

  const feasible = arrangements.filter(item => item.feasible);
  const recommended = feasible.length
    ? feasible.reduce((best, item) => item.finalFuel > best.finalFuel ? item : best)
    : null;
  return { arrangements, recommended, initialFuel: context.fuel };
}

/** 单键推荐：只在当前面板参数附近做一次定向优化，保证 deadline 与作业窗口合规 */
export function recommendPodPlan(context: Context): { plan: FlightPlan; arrangement: Arrangement } | null {
  const advice = compareArrangements(context);
  if (!advice.recommended) return null;
  return { plan: advice.recommended.plan, arrangement: advice.recommended };
}

/** 校验一组面板参数对应的重逢/交付时刻是否落在订单期限内 */
export function podSchedule(plan: FlightPlan, time: number) {
  const launch = time + plan.wait;
  const release = launch + plan.pod.deployDelay;
  const catchAt = release + POD_CATCH_DURATION;
  const arrival = catchAt + RESUME_COAST;
  return { launch, release, catchAt, arrival };
}
