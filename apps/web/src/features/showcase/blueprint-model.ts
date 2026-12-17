/** Content-owned architecture descriptions. This model is separate from the
 * requirement graph: proposed design edges never become explicit PRD facts. */
export const progressLabels = { existing: '已有', extend: '本次补齐', planned: '后续规划' } as const;
export const basisLabels = {
  confirmed: '用户确认',
  meeting: '会议明确',
  direction: '会议方向',
  proposal: '设计建议',
  pending: '待确认',
  document: '现有资料',
} as const;
export type BlueprintProgress = keyof typeof progressLabels;
export type BlueprintBasis = keyof typeof basisLabels;
export interface BlueprintNote {
  title: string;
  body: string;
}
export interface BlueprintSource extends BlueprintNote {
  id: string;
}
export interface BlueprintNode extends BlueprintNote {
  id: string;
  summary: string;
  progress: BlueprintProgress;
  basis: BlueprintBasis;
  sources: string[];
  x: number;
  y: number;
  diagramLabel?: string;
}
export interface BlueprintEdge {
  id: string;
  from: string;
  to: string;
  label: string;
  kind: 'data' | 'policy';
  basis: BlueprintBasis;
  waypoints?: [number, number][];
  fromPort?: 'top' | 'bottom' | 'left' | 'right';
  toPort?: 'top' | 'bottom' | 'left' | 'right';
}
export interface BlueprintView {
  id: string;
  title: string;
  summary: string;
  nodes: BlueprintNode[];
  edges: BlueprintEdge[];
  notes: BlueprintNote[];
}
export interface Blueprint {
  schemaVersion: 1;
  intro: string;
  diagram: BlueprintView;
  sources: BlueprintSource[];
}

const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= 30000;
const id = (v: unknown): v is string => typeof v === 'string' && /^[a-z][a-z0-9-]{0,79}$/.test(v);
const list = (v: unknown, max: number): v is unknown[] => Array.isArray(v) && v.length <= max;
const note = (v: unknown): v is BlueprintNote => record(v) && text(v.title) && text(v.body);
const unique = (items: string[]) => new Set(items).size === items.length;
const known = (object: object, key: unknown) => typeof key === 'string' && Object.hasOwn(object, key);

export function parseBlueprint(source: string): Blueprint {
  const fence = /^```architecture-explorer\r?\n([\s\S]*?)\r?\n```\s*$/.exec(source.trim());
  if (!fence) throw new Error('架构资料格式不正确');
  let value: unknown;
  try {
    value = JSON.parse(fence[1]);
  } catch {
    throw new Error('架构资料无法解析');
  }
  if (
    !record(value) ||
    value.schemaVersion !== 1 ||
    !text(value.intro) ||
    !list(value.sources, 40) ||
    !value.sources.every((s) => note(s) && record(s) && id(s.id)) ||
    !record(value.diagram)
  )
    throw new Error('架构资料内容不完整');
  const sources = value.sources as BlueprintSource[];
  const sourceIds = new Set(sources.map((s) => s.id));
  if (sourceIds.size !== sources.length) throw new Error('架构依据标识重复');
  for (const view of [value.diagram]) {
    if (
      !record(view) ||
      !id(view.id) ||
      !text(view.title) ||
      !text(view.summary) ||
      !list(view.nodes, 60) ||
      !list(view.edges, 150) ||
      !list(view.notes, 30) ||
      !view.notes.every(note)
    )
      throw new Error('架构视图内容不完整');
    for (const n of view.nodes) {
      if (
        !record(n) ||
        !id(n.id) ||
        !note(n) ||
        (n.diagramLabel !== undefined && (!text(n.diagramLabel) || n.diagramLabel.length > 100)) ||
        !text(n.summary) ||
        !known(progressLabels, n.progress) ||
        !known(basisLabels, n.basis) ||
        !list(n.sources, 15) ||
        !n.sources.every((s) => typeof s === 'string' && sourceIds.has(s)) ||
        ![n.x, n.y].every((v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 10000)
      ) {
        throw new Error('架构模块或依据引用无效');
      }
    }
    const nodes = view.nodes as BlueprintNode[];
    const ids = new Set(nodes.map((n) => n.id));
    if (ids.size !== nodes.length) throw new Error('架构模块标识重复');
    for (const e of view.edges) {
      if (
        !record(e) ||
        !id(e.id) ||
        !text(e.from) ||
        !ids.has(e.from) ||
        !text(e.to) ||
        !ids.has(e.to) ||
        !text(e.label) ||
        !['data', 'policy'].includes(String(e.kind)) ||
        !known(basisLabels, e.basis) ||
        [e.fromPort, e.toPort].some(
          (p) => p !== undefined && !['top', 'bottom', 'left', 'right'].includes(String(p)),
        )
      ) {
        throw new Error('架构连线或端点无效');
      }
      if (
        e.waypoints !== undefined &&
        (!list(e.waypoints, 12) ||
          !e.waypoints.every(
            (p) =>
              Array.isArray(p) &&
              p.length === 2 &&
              p.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 10000),
          ))
      ) {
        throw new Error('架构连线控制点无效');
      }
    }
    if (!unique((view.edges as BlueprintEdge[]).map((e) => e.id))) throw new Error('架构连线标识重复');
  }
  return value as unknown as Blueprint;
}
