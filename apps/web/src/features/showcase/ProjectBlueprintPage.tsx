import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronRight, Maximize2, X } from 'lucide-react';
import { LoadingStage } from '@preview/ui/loading';
import { SiteButton } from '@preview/ui';
import { MarkdownReader } from '@/features/docs/MarkdownReader';
import { FullscreenPreview, type PreviewBounds } from './FullscreenPreview';
import { useProjectGuides } from './project-guide-query';
import { parseBlueprint, type Blueprint } from './blueprint-model';
import { useShowcaseText } from './showcase-locale';
import './project-diagram-preview.css';
import './project-blueprint.css';

const BlueprintCanvas = lazy(() => import('./BlueprintCanvas'));
const Prose = ({ body }: { body: string }) => <MarkdownReader source={body} loading={false} layout="site" />;

function BlueprintReader({ data, title }: { data: Blueprint; title: string }) {
  const text = useShowcaseText();
  const location = useLocation();
  const navigate = useNavigate();
  const view = data.diagram;
  const selected = view.nodes.find((node) => node.id === new URLSearchParams(location.search).get('node'));
  const [expanded, setExpanded] = useState(false);
  const [bounds, setBounds] = useState<PreviewBounds | null>(null);
  const workspace = useRef<HTMLDivElement>(null);
  const fullscreenButton = useRef<HTMLButtonElement>(null);
  const focusFrame = useRef<number | undefined>(undefined);
  const inspector = useRef<HTMLElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const selectionRequested = useRef(false);
  const select = (id?: string) => {
    if (id) {
      returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      selectionRequested.current = true;
    }
    const next = new URLSearchParams(location.search);
    next.delete('view');
    if (id) next.set('node', id);
    else next.delete('node');
    navigate(`${location.pathname}${next.size ? `?${next}` : ''}`, { preventScrollReset: true });
  };
  useEffect(() => {
    if (selected && selectionRequested.current) {
      inspector.current?.focus({ preventScroll: true });
      if (!expanded) inspector.current?.scrollIntoView({ block: 'start' });
    }
    selectionRequested.current = false;
  }, [selected, expanded]);
  useEffect(() => () => cancelAnimationFrame(focusFrame.current ?? 0), []);
  const close = () => {
    select();
    const target = returnFocus.current;
    if (target?.isConnected) target.focus({ preventScroll: true });
    else workspace.current?.querySelector<HTMLElement>('[role="img"]')?.focus({ preventScroll: true });
  };
  return (
    <>
      <header className="docs_header__0YD_z">
        <div className="docs_headerCopy__ZDQWU">
          <div className="docs_titleRow__nNp4A">
            <h1>{title}</h1>
          </div>
          <p>{data.intro}</p>
        </div>
      </header>
      <div className="blueprint-tools">
        <p>{view.summary}</p>
        <SiteButton
          ref={fullscreenButton}
          variant="secondary"
          size="sm"
          onClick={() => {
            const rect = workspace.current?.getBoundingClientRect();
            if (rect)
              setBounds({
                top: rect.top,
                left: rect.left,
                width: rect.width,
                height: rect.height,
                borderRadius: 14,
              });
            setExpanded(true);
          }}
        >
          <Maximize2 size={16} />
          {text('全屏')}
        </SiteButton>
      </div>
      <div
        ref={workspace}
        className="project-diagram-preview blueprint-workspace"
        data-expanded={expanded || undefined}
        data-preserve-language
      >
        <div className="blueprint-primary">
          <Suspense fallback={<LoadingStage label={text('加载架构图…')} />}>
            <BlueprintCanvas view={view} selected={selected?.id ?? null} onSelect={select} />
          </Suspense>
          <div className="blueprint-legend">
            <span>
              <i />
              {text('数据与服务通道')}
            </span>
            <span>
              <i className="is-policy" />
              {text('授权与订阅配置')}
            </span>
          </div>
        </div>
        {selected && (
          <aside ref={inspector} className="blueprint-inspector" tabIndex={-1} aria-label={text('模块说明')}>
            <div className="blueprint-detail-heading">
              <h2>{selected.title}</h2>
              <SiteButton variant="ghost" size="sm" aria-label={text('关闭详情')} onClick={close}>
                <X size={17} />
              </SiteButton>
            </div>
            <p className="blueprint-detail-summary">{selected.summary}</p>
            <Prose body={selected.body} />
            <details className="blueprint-evidence">
              <summary>{text('对应依据')}</summary>
              {selected.sources.map((id) => {
                const source = data.sources.find((item) => item.id === id)!;
                return (
                  <section key={id}>
                    <h3>{source.title}</h3>
                    <Prose body={source.body} />
                  </section>
                );
              })}
            </details>
          </aside>
        )}
      </div>
      <FullscreenPreview
        open={expanded}
        mobile={false}
        onOpenChange={setExpanded}
        nativeRef={workspace}
        title={title}
        initialBounds={bounds}
        onExitComplete={() => {
          setBounds(null);
          // Restore focus after the shared dialog has returned the retained canvas mount.
          focusFrame.current = requestAnimationFrame(() =>
            fullscreenButton.current?.focus({ preventScroll: true }),
          );
        }}
      />
      <section className="blueprint-explanation" aria-label={text('架构说明')}>
        <h2>{text('架构说明')}</h2>
        {view.notes.map((note) => (
          <section key={note.title}>
            <h3>{note.title}</h3>
            <Prose body={note.body} />
          </section>
        ))}
        <details className="blueprint-module-notes">
          <summary>{text('按模块查看说明')}</summary>
          <div className="blueprint-module-links">
            {view.nodes.map((node) => (
              <SiteButton
                key={node.id}
                variant="ghost"
                size="sm"
                aria-pressed={selected?.id === node.id}
                onClick={() => select(node.id)}
              >
                {node.title}
              </SiteButton>
            ))}
          </div>
        </details>
      </section>
    </>
  );
}

/** All business content is fetched through the existing project guide ACL. */
export function ProjectBlueprintPage({ projectId }: { projectId: string }) {
  const text = useShowcaseText();
  const query = useProjectGuides(projectId);
  const catalog = query.isError ? undefined : query.data;
  const guide = catalog?.guides.find((g) => g.id === 'platform-design');
  const restricted = catalog?.restrictedGuideIds.includes('platform-design');
  const parsed = useMemo(() => {
    if (!guide) return {};
    try {
      return { data: parseBlueprint(guide.markdown) };
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
  }, [guide]);
  const title = guide?.title ?? text('平台设计');
  useEffect(() => {
    document.title = `${title} · Zelo pre`;
  }, [title]);
  return (
    <main className="page_content__xGn__ blueprint-page" data-preserve-language>
      <nav className="docs_breadcrumb__JFHCC" aria-label={text('知识图谱')}>
        <span>{text('知识图谱')}</span>
        <ChevronRight size={13} />
        <span>{title}</span>
      </nav>
      {query.isPending ? (
        <LoadingStage label={text('读取项目指南…')} />
      ) : query.isError ? (
        <div role="alert">
          <p>{text('项目指南读取失败')}</p>
          <p>{query.error.message}</p>
          <SiteButton variant="secondary" onClick={() => void query.refetch()}>
            {text('重试')}
          </SiteButton>
        </div>
      ) : restricted && !guide ? (
        <p role="alert">{text('此指南需要项目授权。')}</p>
      ) : !guide ? (
        <p role="status">{text('此项目尚未发布这篇指南。')}</p>
      ) : parsed.error ? (
        <p role="alert">{parsed.error}</p>
      ) : parsed.data ? (
        <BlueprintReader key={`${projectId}/${catalog?.contentRevision}`} data={parsed.data} title={title} />
      ) : null}
    </main>
  );
}
