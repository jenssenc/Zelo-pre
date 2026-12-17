import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { ProjectBlueprintPage } from './ProjectBlueprintPage';
import { parseBlueprint, type Blueprint } from './blueprint-model';

const state = vi.hoisted(() => ({ markdown: '', restricted: false, error: false }));
vi.mock('./project-guide-query', () => ({
  useProjectGuides: () => ({
    isError: state.error,
    error: new Error('network failed'),
    refetch: vi.fn(),
    data: {
      projectName: 'Example',
      contentRevision: 'one',
      guides: state.restricted
        ? []
        : [{ id: 'platform-design', title: 'Example platform', markdown: state.markdown }],
      restrictedGuideIds: state.restricted ? ['platform-design'] : [],
    },
  }),
}));
vi.mock('./showcase-locale', () => ({ useShowcaseText: () => (s: string) => s }));
vi.mock('@/features/docs/MarkdownReader', () => ({
  MarkdownReader: ({ source }: { source: string }) => <div>{source}</div>,
}));
vi.mock('./FullscreenPreview', () => ({ FullscreenPreview: () => null }));
vi.mock('./BlueprintCanvas', () => ({ default: () => <div>Canvas</div> }));
function model(): Blueprint {
  const node = (id: string) => ({
    id,
    title: id === 'device' ? 'Device' : 'Application',
    summary: 'Node summary',
    body: `Details of ${id}`,
    x: 100,
    y: 100,
    progress: 'extend' as const,
    basis: 'proposal' as const,
    sources: ['meeting'],
  });
  return {
    schemaVersion: 1,
    intro: 'Intro',
    sources: [{ id: 'meeting', title: 'Meeting reference', body: 'Evidence excerpt' }],
    diagram: {
      id: 'overview',
      title: 'Overview',
      summary: 'Select a module',
      nodes: [node('device'), node('application')],
      edges: [
        {
          id: 'flow',
          from: 'device',
          to: 'application',
          kind: 'data',
          label: 'Authorized delivery',
          basis: 'proposal',
        },
      ],
      notes: [{ title: 'Data boundary', body: 'Applications own their business data.' }],
    },
  };
}
const encode = (value: unknown) => `\`\`\`architecture-explorer\n${JSON.stringify(value)}\n\`\`\``;
const originalScroll = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView');
beforeEach(() => {
  // jsdom does not implement viewport scrolling; selection still exercises real focus and URL state.
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() });
  state.markdown = encode(model());
  state.restricted = false;
  state.error = false;
});
afterEach(cleanup);
afterAll(() => {
  if (originalScroll) Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', originalScroll);
  else Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
});
function Route() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <button onClick={() => navigate(-1)}>Back</button>
      <output aria-label="Current route">{location.search}</output>
      <ProjectBlueprintPage projectId="example" />
    </>
  );
}
function mount(url = '/docs/projects/example/platform-design') {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Route />
    </MemoryRouter>,
  );
}
it('shows one diagram and explanations, with module selection and URL history', () => {
  mount();
  expect(screen.queryByRole('tab')).not.toBeInTheDocument();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(screen.getByLabelText('架构说明')).toHaveTextContent('Applications own their business data.');
  fireEvent.click(screen.getByText('按模块查看说明'));
  fireEvent.click(screen.getByRole('button', { name: 'Device' }));
  expect(screen.getByLabelText('模块说明')).toHaveTextContent('Details of device');
  expect(screen.getByRole('status', { name: 'Current route' })).toHaveTextContent('node=device');
  expect(screen.getByText('Meeting reference')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Application' }));
  expect(screen.getByLabelText('模块说明')).toHaveTextContent('Details of application');
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByLabelText('模块说明')).toHaveTextContent('Details of device');
  fireEvent.click(screen.getByRole('button', { name: '关闭详情' }));
  expect(screen.queryByLabelText('模块说明')).not.toBeInTheDocument();
});
it('keeps denied, network-failed and malformed content states distinct', () => {
  state.restricted = true;
  const page = mount();
  expect(screen.getByRole('alert')).toHaveTextContent('此指南需要项目授权');
  expect(screen.queryByText('Intro')).not.toBeInTheDocument();
  state.error = true;
  page.rerender(
    <MemoryRouter>
      <ProjectBlueprintPage projectId="example" />
    </MemoryRouter>,
  );
  expect(screen.getByRole('alert')).toHaveTextContent('项目指南读取失败');
  state.error = false;
  state.restricted = false;
  state.markdown = 'bad';
  page.rerender(
    <MemoryRouter>
      <ProjectBlueprintPage projectId="example" />
    </MemoryRouter>,
  );
  expect(screen.getByRole('alert')).toHaveTextContent('架构资料格式不正确');
});
it('ignores retired views and keeps direct module links usable', () => {
  mount('/docs/projects/example/platform-design?view=roadmap&node=device');
  expect(screen.getByLabelText('模块说明')).toHaveTextContent('Device');
  expect(screen.queryByRole('tab')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Application' }));
  expect(screen.getByRole('status', { name: 'Current route' })).toHaveTextContent('?node=application');
  expect(screen.getByRole('status', { name: 'Current route' })).not.toHaveTextContent('view=');
});
it('rejects dangling references, duplicate identities and non-finite coordinates', () => {
  expect(parseBlueprint(encode(model())).diagram.nodes).toHaveLength(2);
  const dangling = model();
  dangling.diagram.edges[0].to = 'missing';
  expect(() => parseBlueprint(encode(dangling))).toThrow('端点');
  const source = model();
  source.diagram.nodes[0].sources = ['unknown'];
  expect(() => parseBlueprint(encode(source))).toThrow('依据');
  const duplicate = model();
  duplicate.diagram.nodes.push(duplicate.diagram.nodes[0]);
  expect(() => parseBlueprint(encode(duplicate))).toThrow('重复');
  const coordinates = model();
  coordinates.diagram.nodes[0].x = Infinity;
  expect(() => parseBlueprint(encode(coordinates))).toThrow('模块');
  const waypoints = model();
  waypoints.diagram.edges[0].waypoints = [[NaN, 0]];
  expect(() => parseBlueprint(encode(waypoints))).toThrow('控制点');
});
