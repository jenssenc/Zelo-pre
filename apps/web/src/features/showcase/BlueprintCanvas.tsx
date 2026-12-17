import { useEffect, useRef, useState } from 'react';
import { Graph } from '@antv/g6';
import { Minus, Plus, Scan } from 'lucide-react';
import { LoadingStage } from '@preview/ui/loading';
import { type BlueprintView } from './blueprint-model';
import { useShowcaseText } from './showcase-locale';

/** Reuses G6's canvas, edge routing and pan/zoom; content owns semantic layout. */
export default function BlueprintCanvas({
  view,
  selected,
  onSelect,
}: {
  view: BlueprintView;
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef({ selected, onSelect });
  const refresh = useRef<() => void>(() => {});
  const command = useRef<(kind: string) => void>(() => {});
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const text = useShowcaseText();
  useEffect(() => {
    latest.current = { selected, onSelect };
    refresh.current();
  }, [selected, onSelect]);
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let disposed = false;
    let chain = Promise.resolve();
    const graph = new Graph({
      container: element,
      animation: false,
      autoResize: false,
      padding: [36, 28, 65, 28],
      zoomRange: [0.2, 2.5],
      behaviors: ['drag-canvas'],
      node: {
        type: 'rect',
        style: {
          size: [236, 78],
          radius: 18,
          lineWidth: 1,
          ports: (['top', 'bottom', 'left', 'right'] as const).map((key) => ({ key, placement: key })),
          portR: 0,
          labelPlacement: 'center',
          labelFontSize: 17,
          labelFontWeight: 500,
          labelLineHeight: 22,
          labelWordWrap: true,
          labelMaxWidth: 216,
          labelMaxLines: 2,
          labelPointerEvents: 'none',
        },
      },
      edge: {
        type: 'polyline',
        style: {
          radius: 12,
          endArrow: true,
          endArrowSize: 5,
          lineWidth: 1.15,
          labelFontSize: 12,
          labelAutoRotate: false,
          labelBackground: true,
          labelPadding: [3, 5],
          labelWordWrap: true,
          labelMaxWidth: 110,
          labelMaxLines: 2,
        },
      },
    });
    const enqueue = (fn: () => Promise<void>) => {
      chain = chain
        .then(async () => {
          if (!disposed) await fn();
        })
        .catch((reason) => {
          if (!disposed) setError(reason instanceof Error ? reason.message : String(reason));
        });
    };
    const paint = async () => {
      const styles = getComputedStyle(element);
      // Resolve modern theme colors to sRGB for G6's canvas color parser.
      const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const color = (token: string, fallback: string) => {
        if (!context) return fallback;
        context.clearRect(0, 0, 1, 1);
        context.fillStyle = fallback;
        context.fillStyle = styles.getPropertyValue(token).trim() || fallback;
        context.fillRect(0, 0, 1, 1);
        const [red, green, blue, alpha] = context.getImageData(0, 0, 1, 1).data;
        return `rgba(${red},${green},${blue},${alpha / 255})`;
      };
      const foreground = color('--foreground', '#242831');
      const surface = color('--surface', '#fff');
      const border = color('--border', '#d4d4d8');
      const active = latest.current.selected;
      const linked = new Set([active]);
      view.edges
        .filter((e) => e.from === active || e.to === active)
        .forEach((e) => {
          linked.add(e.from);
          linked.add(e.to);
        });
      graph.setData({
        nodes: view.nodes.map((n) => ({
          id: n.id,
          style: {
            x: n.x,
            y: n.y,
            labelText: n.diagramLabel ?? n.title,
            labelFill: foreground,
            fill: color('--surface-muted', '#f6f6f6'),
            stroke: n.id === active ? foreground : border,
            lineWidth: n.id === active ? 2 : 1,
            opacity: active && !linked.has(n.id) ? 0.65 : 1,
            cursor: 'pointer',
            labelFontFamily: styles.fontFamily,
          },
        })),
        edges: view.edges.map((e) => ({
          id: e.id,
          source: e.from,
          target: e.to,
          style: {
            // G6's global style overrides datum style, so route choice belongs here.
            router:
              e.waypoints ||
              view.nodes.some(
                (n) =>
                  n.id === e.from && view.nodes.some((t) => t.id === e.to && (n.x === t.x || n.y === t.y)),
              )
                ? false
                : { type: 'shortest-path', offset: 24, gridSize: 12, enableObstacleAvoidance: true },
            controlPoints: e.waypoints ?? [],
            sourcePort: e.fromPort,
            targetPort: e.toPort,
            // Keep the overview quiet; a selected module reveals its relationship labels.
            labelText: active && (e.from === active || e.to === active) ? e.label : '',
            stroke: color('--text-muted', '#8b8b8b'),
            labelFill: foreground,
            labelBackgroundFill: surface,
            labelFontFamily: styles.fontFamily,
            lineDash: e.kind === 'policy' ? [4, 4] : undefined,
            opacity: active && e.from !== active && e.to !== active ? 0.2 : 1,
          },
        })),
      });
      if (!graph.rendered) {
        await graph.render();
        await graph.fitView();
        setReady(true);
      } else await graph.draw();
    };
    refresh.current = () => enqueue(paint);
    command.current = (kind) =>
      enqueue(async () => {
        if (kind === 'fit') await graph.fitView();
        else if (kind === '+' || kind === '-') await graph.zoomBy(kind === '+' ? 1.2 : 1 / 1.2, false);
        else
          await graph.translateBy(
            [
              kind === 'ArrowLeft' ? 60 : kind === 'ArrowRight' ? -60 : 0,
              kind === 'ArrowUp' ? 60 : kind === 'ArrowDown' ? -60 : 0,
            ],
            false,
          );
      });
    graph.on('node:click', (event) => {
      const target = 'target' in event ? event.target : null;
      if (target && 'id' in target) latest.current.onSelect(String(target.id));
    });
    const resize = new ResizeObserver(() =>
      enqueue(async () => {
        if (!element.clientWidth || !element.clientHeight) return;
        graph.resize(element.clientWidth, element.clientHeight);
        if (graph.rendered) await graph.fitView();
      }),
    );
    resize.observe(element);
    const theme = new MutationObserver(() => refresh.current());
    theme.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-theme', 'style'],
    });
    const site = element.closest('.preview-showcase');
    if (site) theme.observe(site, { attributes: true, attributeFilter: ['data-theme', 'style'] });
    graph.resize(element.clientWidth || 900, element.clientHeight || 580);
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        command.current(event.deltaY < 0 ? '+' : '-');
      }
    };
    element.addEventListener('wheel', wheel, { passive: false });
    refresh.current();
    return () => {
      disposed = true;
      element.removeEventListener('wheel', wheel);
      resize.disconnect();
      theme.disconnect();
      refresh.current = () => {};
      command.current = () => {};
      void chain.finally(() => graph.destroy());
    };
  }, [view, text]);
  return (
    <div className="blueprint-canvas-wrap">
      <div
        ref={host}
        className="blueprint-canvas"
        role="img"
        aria-label={`${view.title} · ${text('交互架构图')}`}
        tabIndex={0}
        onKeyDown={(event) => {
          if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '-', 'Home'].includes(event.key)) {
            event.preventDefault();
            command.current(event.key === 'Home' ? 'fit' : event.key);
          }
        }}
      />
      {!ready && !error && (
        <div className="blueprint-loading">
          <LoadingStage label={text('加载架构图…')} />
        </div>
      )}
      {error && (
        <p className="blueprint-canvas-error" role="alert">
          {text('图形加载失败，可阅读下方架构说明。')}
          {error}
        </p>
      )}
      <div className="diagram-controls" role="toolbar" aria-label={text('画布缩放控制')}>
        <button
          type="button"
          className="diagram-control-btn"
          aria-label={text('缩小')}
          onClick={() => command.current('-')}
        >
          <Minus size={16} />
        </button>
        <button
          type="button"
          className="diagram-control-btn"
          aria-label={text('适应窗口')}
          onClick={() => command.current('fit')}
        >
          <Scan size={16} />
        </button>
        <button
          type="button"
          className="diagram-control-btn"
          aria-label={text('放大')}
          onClick={() => command.current('+')}
        >
          <Plus size={16} />
        </button>
      </div>
    </div>
  );
}
