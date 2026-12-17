import {
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import { Eye, Maximize2, Minus, Plus, Scan, ZoomIn } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { siteMotionTokens } from '@preview/ui';
import type { ProjectDiagramGuideId } from '../../../../../packages/platform-contracts/src/project-guides';
import { MarkdownReader } from '@/features/docs/MarkdownReader';
import { FullscreenPreview, type PreviewBounds } from './FullscreenPreview';
import { parseArchitectureDiagram } from './architecture-diagram-parser';
import { parseMermaidMindMap } from './mind-map-parser';
import { ProjectArchitectureDiagram } from './ProjectArchitectureDiagram';
import { ProjectMindMap } from './ProjectMindMap';
import { useShowcaseText } from './showcase-locale';
import './project-diagram-preview.css';

type DiagramViews<T extends string = ProjectDiagramGuideId> = {
  views: { id: T; label: string }[];
  activeView?: T;
  onViewChange?: (id: T) => void;
};

const IMG_MIN_SCALE = 0.7;
const IMG_MAX_SCALE = 2.4;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function DiagramImageStage({
  imageUrl,
  title,
  initialScale,
  onZoomedChange,
}: {
  imageUrl: string;
  title: string;
  initialScale: number;
  onZoomedChange: (next: boolean) => void;
}) {
  const text = useShowcaseText();
  const [scale, setScale] = useState(initialScale);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<{ startX: number; startY: number; originX: number; originY: number } | null>(null);

  const resetView = () => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
    onZoomedChange(false);
  };

  const stepZoom = (delta: number) => {
    setScale((prev) => {
      const next = clamp(Number((prev + delta).toFixed(2)), IMG_MIN_SCALE, IMG_MAX_SCALE);
      if (next <= 1) setOffset({ x: 0, y: 0 });
      return next;
    });
  };

  const handleWheel = (event: ReactWheelEvent<HTMLDivElement>) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    stepZoom(event.deltaY < 0 ? 0.18 : -0.18);
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || scale <= 1) return;
    if ((event.target as HTMLElement).closest('button')) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
    dragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      originX: offset.x,
      originY: offset.y,
    };
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    setOffset({
      x: Math.round(dragRef.current.originX + (event.clientX - dragRef.current.startX)),
      y: Math.round(dragRef.current.originY + (event.clientY - dragRef.current.startY)),
    });
  };

  const endDrag = () => {
    dragRef.current = null;
    setDragging(false);
  };

  return (
    <div
      className="diagram-stage diagram-image-stage"
      data-pannable={scale > 1 || undefined}
      data-dragging={dragging || undefined}
    >
      <div
        className="diagram-viewport diagram-image-viewport"
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onDoubleClick={() => {
          if (scale > 1.05) resetView();
          else setScale(1.55);
        }}
      >
        <div
          className="project-diagram-image"
          style={{
            transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
          }}
        >
          <img src={imageUrl} alt={title} draggable={false} />
        </div>
      </div>

      <div className="diagram-controls" role="toolbar" aria-label={text('画布缩放控制')}>
        <button
          type="button"
          className="diagram-control-btn"
          aria-label={text('缩小')}
          title={text('缩小')}
          disabled={scale <= IMG_MIN_SCALE}
          onClick={() => stepZoom(-0.2)}
        >
          <Minus size={14} aria-hidden="true" />
        </button>
        <button type="button" className="diagram-control-zoom" title={text('适应窗口')} onClick={resetView}>
          {Math.round(scale * 100)}%
        </button>
        <button
          type="button"
          className="diagram-control-btn"
          aria-label={text('放大')}
          title={text('放大')}
          disabled={scale >= IMG_MAX_SCALE}
          onClick={() => stepZoom(0.2)}
        >
          <Plus size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="diagram-control-btn"
          aria-label={text('适应窗口')}
          title={text('适应窗口')}
          onClick={resetView}
        >
          <Scan size={14} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/** Keep view navigation available even when the selected guide has no preview. */
export function ProjectDiagramTabs<T extends string>({
  views,
  activeView,
  onViewChange,
  panelId = 'diagram-panel',
  idPrefix = 'diagram',
}: DiagramViews<T> & { panelId?: string; idPrefix?: string }) {
  const text = useShowcaseText();
  const reduced = useReducedMotion();
  return (
    <div
      className="docs_viewTabs__swfjS diagram-view-tabs"
      role="tablist"
      aria-label={text('架构视图')}
      onKeyDown={(event) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
        const current = buttons.indexOf(event.target as HTMLButtonElement);
        const next =
          event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? buttons.length - 1
              : (current + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length;
        buttons[next]?.click();
        buttons[next]?.focus();
      }}
    >
      {views.map((view, index) => (
        <button
          key={view.id}
          id={`${idPrefix}-tab-${view.id}`}
          type="button"
          role="tab"
          aria-selected={view.id === activeView}
          aria-controls={panelId}
          tabIndex={
            view.id === activeView || (index === 0 && !views.some((item) => item.id === activeView)) ? 0 : -1
          }
          onClick={() => {
            if (view.id !== activeView) onViewChange?.(view.id);
          }}
        >
          <span>{view.label}</span>
          {view.id === activeView && (
            <motion.i
              layoutId={`${idPrefix}-tab`}
              className="docs_viewIndicator__NIPRK"
              transition={reduced ? { duration: 0 } : siteMotionTokens.spring.snappy}
            />
          )}
        </button>
      ))}
    </div>
  );
}

export function ProjectDiagramPreview({
  title,
  views,
  activeView,
  onViewChange,
  ...preview
}: {
  title: string;
} & Partial<DiagramViews> &
  ({ source: string } | { imageUrl: string })) {
  const text = useShowcaseText();
  const diagram = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [bounds, setBounds] = useState<PreviewBounds | null>(null);
  const [zoomed, setZoomed] = useState(false);

  const architectureDiagram = useMemo(
    () => ('source' in preview ? parseArchitectureDiagram(preview.source) : null),
    [preview],
  );
  const mindMap = useMemo(
    () => ('source' in preview && !architectureDiagram ? parseMermaidMindMap(preview.source) : null),
    [architectureDiagram, preview],
  );

  function openFullscreen() {
    const element = diagram.current;
    if (!element) return;
    const { top, left, width, height } = element.getBoundingClientRect();
    setBounds({
      top,
      left,
      width,
      height,
      borderRadius: Number.parseFloat(getComputedStyle(element).borderTopLeftRadius) || 14,
    });
    setExpanded(true);
  }

  return (
    <section id="diagram-preview" className="docs_previewSection__Zbh1s" aria-label={text('预览')}>
      <div className="docs_viewBar__TMird">
        {views?.length ? (
          <ProjectDiagramTabs views={views} activeView={activeView} onViewChange={onViewChange} />
        ) : (
          <span className="requirement-graph-preview-label">
            <Eye size={14} aria-hidden="true" />
            {text('预览')}
          </span>
        )}
        <div className="docs_viewTools___VpV2">
          <div className="preview-shell_tools___wPkm">
            <button
              className="preview-shell_expand__fXEJp"
              type="button"
              aria-label={text('放大预览')}
              title={text('全屏')}
              onClick={openFullscreen}
            >
              <Maximize2 size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
      <div style={{ minHeight: bounds?.height }}>
        <div
          ref={diagram}
          id="diagram-panel"
          className={`project-diagram-preview${architectureDiagram ? ' is-architecture' : mindMap ? ' is-mindmap' : 'imageUrl' in preview ? ' is-image' : ' is-mermaid'}`}
          data-zoomed={zoomed || undefined}
          role={activeView ? 'tabpanel' : 'region'}
          aria-label={activeView ? undefined : title}
          aria-labelledby={activeView ? `diagram-tab-${activeView}` : undefined}
          tabIndex={0}
          data-preserve-language
        >
          {'imageUrl' in preview ? (
            <DiagramImageStage
              key={`${preview.imageUrl}:${zoomed ? 'zoomed' : 'fit'}`}
              imageUrl={preview.imageUrl}
              title={title}
              initialScale={zoomed ? 1.55 : 1}
              onZoomedChange={setZoomed}
            />
          ) : architectureDiagram ? (
            <ProjectArchitectureDiagram data={architectureDiagram} expanded={expanded} />
          ) : mindMap ? (
            <ProjectMindMap data={mindMap} expanded={expanded} />
          ) : (
            <div className="project-diagram-mermaid-fallback">
              <MarkdownReader source={preview.source} loading={false} layout="site" />
            </div>
          )}
        </div>
      </div>
      <FullscreenPreview
        open={expanded}
        onOpenChange={setExpanded}
        title={title}
        mobile={false}
        nativeRef={diagram}
        initialBounds={bounds}
        toolbar={
          'imageUrl' in preview ? (
            <button
              type="button"
              className="preview-shell_expand__fXEJp"
              aria-label={text(zoomed ? '适应窗口' : '放大图面')}
              title={text(zoomed ? '适应窗口' : '放大图面')}
              onClick={() => setZoomed(!zoomed)}
            >
              {zoomed ? <Scan size={16} aria-hidden="true" /> : <ZoomIn size={16} aria-hidden="true" />}
            </button>
          ) : undefined
        }
        onExitComplete={() => {
          setBounds(null);
          setZoomed(false);
        }}
      />
    </section>
  );
}
