import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Bot,
  Boxes,
  ChevronDown,
  CircleHelp,
  Clock3,
  GitBranch,
  LayoutDashboard,
  Plus,
  Search,
  Settings2,
  Sparkles,
  X,
} from 'lucide-react';
import { api } from './api';
import type {
  AssistantSuggestionRequest,
  AssistantSuggestionResponse,
  AssistantTask,
  Experiment,
  ExperimentCreate,
  Run,
  WorkflowGraph,
} from './contracts';

const fmtDate = (value: string) =>
  new Date(value).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });

const STATUS_LABEL: Record<string, string> = {
  succeeded: 'Passed',
  running: 'Running',
  failed: 'Failed',
  queued: 'Queued',
};

const prettyKey = (key: string) => key.replace(/_/g, ' ');

type InfoKind = 'help' | 'settings' | 'workspace' | 'account';

const INFO: Record<InfoKind, { title: string; body: string[] }> = {
  help: {
    title: 'How DevFlowX works',
    body: [
      '1. Create an experiment: the question you want a model to answer.',
      '2. Run a local tuning sweep on synthetic data, or upload a CSV and choose its numeric target column.',
      '3. CSV mode classifies rows above the target median with six random-forest settings; compare measured F1 and accuracy in the chart.',
      '4. Follow the lineage: each successful trial saves a numbered model version. Uploaded CSV data stays on this machine.',
    ],
  },
  settings: {
    title: 'Settings',
    body: ['Workspace settings are coming in a future build. This prototype uses default preferences.'],
  },
  workspace: {
    title: 'Workspaces',
    body: ['Switching between workspaces is coming soon. You are in the personal workspace.'],
  },
  account: {
    title: 'Account',
    body: ['Account management and team roles are coming soon.'],
  },
};

function App() {
  const [experiments, setExperiments] = useState<Experiment[]>([]);
  const [graph, setGraph] = useState<WorkflowGraph>({ nodes: [], edges: [] });
  const [selectedId, setSelectedId] = useState('');
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [showAssistant, setShowAssistant] = useState(false);
  const [assistantBusy, setAssistantBusy] = useState(false);
  const [assistantError, setAssistantError] = useState('');
  const [assistantResult, setAssistantResult] = useState<AssistantSuggestionResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [activeNav, setActiveNav] = useState<'overview' | 'models' | 'graph'>('overview');
  const [infoPanel, setInfoPanel] = useState<InfoKind | null>(null);
  const [showAllRuns, setShowAllRuns] = useState(false);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvTarget, setCsvTarget] = useState('track_popularity');

  const refresh = useCallback(async () => {
    try {
      const [items, nextGraph] = await Promise.all([
        api.experiments(),
        api.graph(),
      ]);

      setExperiments(items);
      setGraph(nextGraph);
      setSelectedId((current) =>
        current && items.some((item) => item.id === current)
          ? current
          : items[0]?.id ?? '',
      );
      setError('');
    } catch (err) {
      setError(
        err instanceof TypeError
          ?'Cannot reach the DevFlowX API. Check your backend and try again.'
          : err instanceof Error
            ? err.message
            : 'Could not reach the DevFlowX API',
      );
    } finally { 
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const selected = experiments.find((item) => item.id === selectedId);
  const filtered = experiments.filter((experiment) =>
    `${experiment.name} ${experiment.task} ${experiment.dataset}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  const runs = useMemo(
    () =>
      [...(selected?.runs ?? [])].sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      ),
    [selected],
  );
  const newest = runs[0];
  const scoredRuns = runs.filter((run) => run.metrics.f1 !== undefined);
  const meanF1 = scoredRuns.length
    ? scoredRuns.reduce((sum, run) => sum + (run.metrics.f1 ?? 0), 0) / scoredRuns.length
    : 0;

  const nodes = useMemo(() => {
    if (!selected) return graph.nodes.slice(0, 9);
    const ids = new Set([
      selected.id,
      ...selected.runs.map((run) => run.id),
      ...selected.model_versions.map((model) => model.id),
    ]);
    const scoped = graph.nodes.filter((node) => ids.has(node.id));
    const pool = scoped.length ? scoped : graph.nodes;
    const ofKind = (kind: string) => pool.filter((node) => node.kind === kind);
    return [
      ...ofKind('experiment').slice(0, 1),
      ...ofKind('run').slice(-4),
      ...ofKind('model').slice(-4),
    ];
  }, [graph, selected]);

  // Count the rows needed by each node type so no graph nodes share a position.
  const graphRowCount = useMemo(() => {
    const counts: Record<'experiment' | 'run' | 'model', number> = {
      experiment: 0,
      run: 0,
      model: 0,
    };

    nodes.forEach((node) => {
      counts[node.kind] += 1;
    });

    return Math.max(1, ...Object.values(counts));
  }, [nodes]);

  // The canvas grows vertically when a node type has more than two records.
  const graphHeight = Math.max(178, 70 + graphRowCount * 64);

  const graphPositions = useMemo(() => {
    const columns = { experiment: 0.12, run: 0.44, model: 0.76 } as const;
    const rowIndex: Record<string, number> = {};

    return new Map<string, { x: number; y: number }>(
      nodes.map((node) => {
        const row = rowIndex[node.kind] ?? 0;
        rowIndex[node.kind] = row + 1;

        return [node.id, {
          x: columns[node.kind] * 1000,
          y: 36 + row * 64,
        }] as const;
      }),
    );
  }, [nodes]);

  function goTo(target: 'overview' | 'models' | 'graph') {
    setActiveNav(target);
    if (target === 'overview') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    document
      .getElementById(target === 'models' ? 'model-lineage' : 'workflow-graph')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function createExperiment(payload: ExperimentCreate) {
    setBusy(true);
    try {
      const created = await api.createExperiment(payload);
      await refresh();
      setSelectedId(created.id);
      setShowCreate(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create experiment');
    } finally {
      setBusy(false);
    }
  }

  async function tuneLocalModel() {
    if (!selected) return;

    setBusy(true);
    try {
      await api.tuneLocalModel(selected.id);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create run');
    } finally {
      setBusy(false);
    }
  }

  async function tuneUploadedCsv() {
    if (!selected || !csvFile || !csvTarget.trim()) return;
    setBusy(true);
    setError('');
    try {
      await api.tuneCsv(selected.id, csvFile, csvTarget.trim());
      setCsvFile(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not train from CSV');
    } finally {
      setBusy(false);
    }
  }

  async function requestAssistantSuggestion(payload: AssistantSuggestionRequest) {
    setAssistantBusy(true);
    setAssistantError('');
    setAssistantResult(null);
    try {
      setAssistantResult(await api.assistantSuggest(payload));
    } catch (err) {
      setAssistantError(err instanceof Error ? err.message : 'Could not generate a suggestion');
    } finally {
      setAssistantBusy(false);
    }
  }

  function openAssistant() {
    setAssistantError('');
    setAssistantResult(null);
    setShowAssistant(true);
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark"><Activity size={18} /></div>
          <div>
            <strong>devflow<span>x</span></strong>
            <small>ML WORKSPACE</small>
          </div>
        </div>

        <button className="workspace-switch" onClick={() => setInfoPanel('workspace')}>
          <div className="workspace-avatar">N</div>
          <div>
            <b>Northstar Labs</b>
            <small>Personal workspace</small>
          </div>
          <ChevronDown size={15} />
        </button>

        <div className="nav-label">WORKSPACE</div>
        <nav>
          <button className={`nav-item ${activeNav === 'overview' ? 'active' : ''}`} onClick={() => goTo('overview')}>
            <LayoutDashboard size={17} /> Overview
            <span className="nav-count">{experiments.length}</span>
          </button>
          <button className={`nav-item ${activeNav === 'models' ? 'active' : ''}`} onClick={() => goTo('models')}>
            <Boxes size={17} /> Models
            <span className="nav-count">
              {experiments.reduce((count, experiment) => count + experiment.model_versions.length, 0)}
            </span>
          </button>
          <button className={`nav-item ${activeNav === 'graph' ? 'active' : ''}`} onClick={() => goTo('graph')}>
            <GitBranch size={17} /> Version graph
          </button>
        </nav>

        <div className="sidebar-section">
          <div className="section-title">
            <span>EXPERIMENTS</span>
            <button
              className="icon-button"
              onClick={() => setShowCreate(true)}
              aria-label="Create experiment"
            >
              <Plus size={15} />
            </button>
          </div>

          <label className="search-box">
            <Search size={14} />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Find experiment..."
            />
          </label>

          <div className="experiment-nav">
            {filtered.map((experiment) => (
              <button
                key={experiment.id}
                className={`experiment-link ${selectedId === experiment.id ? 'selected' : ''}`}
                onClick={() => setSelectedId(experiment.id)}
              >
                <span className="status-dot" />
                <span className="experiment-link-text">{experiment.name}</span>
                <span className="run-count">{experiment.runs.length}</span>
              </button>
            ))}
            {!filtered.length && <p className="sidebar-empty">No matching experiments</p>}
          </div>
        </div>

        <div className="sidebar-bottom">
          <button className="nav-item" onClick={() => setInfoPanel('settings')}><Settings2 size={17} /> Settings</button>
          <button className="nav-item" onClick={() => setInfoPanel('help')}><CircleHelp size={17} /> Help &amp; docs</button>
          <button className="user-card" onClick={() => setInfoPanel('account')}>
            <div className="user-avatar">JD</div>
            <div>
              <b>Jordan Davis</b>
              <small>ML Engineer</small>
            </div>
            <ChevronDown size={15} />
          </button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumbs">
            <span>Workspace</span>
            <span className="crumb-slash">/</span>
            <b>{selected?.name ?? 'Overview'}</b>
          </div>
          <div className="top-actions">
            <span
              className={`connection ${error ? 'disconnected' : ''}`}
              title={error || 'The API is responding'}
              aria-live="polite"
            >
              <i /> {error ? 'API disconnected' : 'API connected'}
            </span>
            <button className="avatar-stack" title="Team workspace">
              <span>JD</span><span>AK</span><span>+3</span>
            </button>
            <button className="top-help" aria-label="Help" onClick={() => setInfoPanel('help')}>
              <CircleHelp size={17} />
            </button>
          </div>
        </header>

        <div className="content">
          {error && (
            <div className="error-banner" role="alert">
              <span>{error}</span>
              <button onClick={() => void refresh()}>Retry</button>
            </div>
          )}

          <div className="page-heading">
            <div>
              <div className="eyebrow">
                <span className="status-dot" /> EXPERIMENT WORKSPACE
                <span className="eyebrow-line" />
              </div>
              <h1>{selected?.name ?? 'Your ML workspace'}</h1>
              <p>
                {selected?.description || 'Track iterations, compare runs, and follow model lineage in one place.'}
              </p>
            </div>
            <div className="heading-actions">
              <button className="button secondary" onClick={tuneLocalModel} disabled={!selected || busy}>
                <Sparkles size={15} /> {busy ? 'Training sweep…' : 'Tune synthetic model'}
              </button>
              <button className="button primary" onClick={() => setShowCreate(true)} disabled={busy}>
                <Plus size={16} /> New experiment
              </button>
            </div>
          </div>

          <section className="csv-training" aria-label="Train from a CSV dataset">
            <label>
              <span>CSV dataset</span>
              <input key={csvFile?.name ?? 'csv-empty'} type="file" accept=".csv,text/csv" onChange={(event) => setCsvFile(event.target.files?.[0] ?? null)} />
            </label>
            <label className="csv-target">
              <span>Numeric target column</span>
              <input value={csvTarget} onChange={(event) => setCsvTarget(event.target.value)} placeholder="track_popularity" />
            </label>
            <button className="button secondary" onClick={() => void tuneUploadedCsv()} disabled={!selected || !csvFile || !csvTarget.trim() || busy}>
              <Activity size={15} /> {busy ? 'Training…' : 'Train CSV sweep'}
            </button>
            <p>Six local models classify values above the target median. CSV stays on this machine (max 10 MB).</p>
          </section>

          <section className="stat-grid">
            <article className="stat-card" title="Each experiment is one question you are trying to answer with a model">
              <div className="stat-head">
                <span>EXPERIMENTS</span>
                <span className="stat-icon"><Boxes size={16} /></span>
              </div>
              <div className="stat-value">{experiments.length.toString().padStart(2, '0')}</div>
              <div className="stat-foot">
                <span className="positive"><ArrowUpRight size={14} /> Active workspace</span>
                <span>Across all projects</span>
              </div>
            </article>

            <article className="stat-card" title="Every successful run saves a new, numbered version of the model">
              <div className="stat-head">
                <span>MODEL VERSIONS</span>
                <span className="stat-icon violet"><GitBranch size={16} /></span>
              </div>
              <div className="stat-value">
                {experiments.reduce((count, experiment) => count + experiment.model_versions.length, 0).toString().padStart(2, '0')}
              </div>
              <div className="stat-foot">
                <span className="neutral"><Activity size={13} /> {selected?.model_versions.length ?? 0} in selection</span>
                <span>Tracked lineage</span>
              </div>
            </article>

            <article className="stat-card" title="F1 balances precision and recall. Closer to 1.00 is better.">
              <div className="stat-head">
                <span>AVG. F1 SCORE</span>
                <span className="stat-icon amber"><Sparkles size={16} /></span>
              </div>
              <div className="stat-value">
                {meanF1 ? meanF1.toFixed(2) : '—'}
                <small>{meanF1 ? '/ 1.00' : ''}</small>
              </div>
              <div className="stat-foot">
                <span className="positive">
                  <ArrowUpRight size={14} /> Latest: {newest?.metrics.f1?.toFixed(2) ?? '—'}
                </span>
                <span>Higher is better</span>
              </div>
            </article>

            <article className="stat-card" title="When this experiment was last changed">
              <div className="stat-head">
                <span>LAST ACTIVITY</span>
                <span className="stat-icon blue"><Clock3 size={16} /></span>
              </div>
              <div className="stat-value date-value">{selected ? fmtDate(selected.updated_at) : '—'}</div>
              <div className="stat-foot">
                <span className="neutral"><ArrowDownRight size={13} /> {runs.length} recorded runs</span>
                <span>Recorded activity</span>
              </div>
            </article>
          </section>

          <div className="section-heading">
            <div>
              <h2>Experiment overview</h2>
              <p>Recent iterations and model lineage for the selected experiment.</p>
            </div>
            <button className="text-button" onClick={() => void refresh()}>
              Refresh data <ArrowUpRight size={14} />
            </button>
          </div>

          <section className="dashboard-grid">
            <article className="panel runs-panel">
              <div className="panel-heading">
                <div>
                  <h3>Recent runs</h3>
                  <p>Training history and evaluation metrics</p>
                </div>
                <button className="quiet-button" onClick={() => setShowAllRuns((v) => !v)}>{showAllRuns ? 'Show fewer' : 'All runs'} <ArrowUpRight size={13} /></button>
              </div>

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>RUN</th><th>STATUS</th><th>F1 SCORE</th><th>ACCURACY</th><th>SETTINGS</th><th>DATE</th>
                    </tr>
                  </thead>
                  <tbody>
                    {runs.slice(0, showAllRuns ? runs.length : 5).map((run, index) => (
                      <tr key={run.id}>
                        <td><span className="run-id" title={`ID: ${run.id}`}><i /> Run #{runs.length - index}</span></td>
                        <td><span className={`pill ${run.status}`}>{STATUS_LABEL[run.status] ?? run.status}</span></td>
                        <td className="metric-cell">
                          {run.metrics.f1?.toFixed(2) ?? '—'}
                          {run.metrics.f1 !== undefined && (
                            <span className="f1-bar"><i style={{ width: `${Math.round(run.metrics.f1 * 100)}%` }} /></span>
                          )}
                        </td>
                        <td>{run.metrics.accuracy?.toFixed(2) ?? '—'}</td>
                        <td>
                          <span className="param-chip">
                            {Object.entries(run.parameters)
                              .slice(0, 2)
                              .map(([key, value]) => `${prettyKey(key)} ${value}`)
                              .join(' · ') || '—'}
                          </span>
                        </td>
                        <td className="date-cell">{fmtDate(run.created_at)}</td>
                      </tr>
                    ))}
                    {!runs.length && (
                      <tr>
                        <td colSpan={6} className="empty-state">
                         {loading ? 'Loading...' : 'No runs yet. Run a local synthetic-data sweep to record measured trials.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <HyperparameterChart runs={runs} />

              <div className="panel-footer">
                <span>Showing {showAllRuns ? runs.length : Math.min(runs.length, 5)} of {runs.length} runs</span>
                <span><i className="legend-dot" /> Seeded scores are examples; new trials train on synthetic data</span>
              </div>
            </article>

            <article className="panel lineage-panel" id="model-lineage" style={{ scrollMarginTop: 24 }}>
              <div className="panel-heading">
                <div>
                  <h3>Model lineage</h3>
                  <p>Version history across experiments</p>
                </div>
                <button className="more-button" aria-label="More model lineage options">···</button>
              </div>

              <div className="lineage-wrap">
                <div className="lineage-rail" />
                {(selected?.model_versions ?? []).slice(-4).map((model, index) => (
                  <div className="lineage-item" key={model.id}>
                    <div className={`lineage-node ${index === (selected?.model_versions.length ?? 1) - 1 ? 'latest' : ''}`}>
                      <Boxes size={14} />
                    </div>
                    <div className="lineage-card">
                      <div className="lineage-top">
                        <b>{model.name}</b>
                        <span className="version-tag">v{model.version}</span>
                        {index === (selected?.model_versions.length ?? 1) - 1 && (
                          <span className="latest-tag">LATEST</span>
                        )}
                      </div>
                      <div className="lineage-metrics">
                        <span>F1 <b>{model.metrics.f1?.toFixed(2) ?? '—'}</b></span>
                        <span>ACC <b>{model.metrics.accuracy?.toFixed(2) ?? '—'}</b></span>
                        <span>{fmtDate(model.created_at)}</span>
                      </div>
                    </div>
                  </div>
                ))}
                {!selected?.model_versions.length && (
                  <div className="lineage-empty">
                    Model versions appear here when a run records a model name.
                  </div>
                )}
              </div>

              <div className="panel-footer">
                <span className="legend-line" />
                <span>Model version progression</span>
                <span className="graph-count"><GitBranch size={13} /> {graph.edges.length} relationships</span>
              </div>
            </article>
          </section>

          <section className="assistant-banner">
            <div className="assistant-icon"><Bot size={20} /><span /></div>
            <div className="assistant-copy">
              <div className="assistant-label"><Sparkles size={13} /> DEVFLOW ASSISTANT <span>PREVIEW</span></div>
              <b>Turn your next experiment into a faster iteration.</b>
              <p>Get a starter ML snippet or an error explanation. Suggestions are never run automatically.</p>
            </div>
            <button className="button assistant-button" onClick={openAssistant}>
              <Sparkles size={15} /> Open assistant
            </button>
            <div className="assistant-orbit orbit-one" />
            <div className="assistant-orbit orbit-two" />
          </section>

          <section className="graph-strip" id="workflow-graph" style={{ scrollMarginTop: 24 }}>
            <div className="graph-strip-head">
              <div>
                <div className="graph-eyebrow"><GitBranch size={14} /> WORKFLOW GRAPH</div>
                <h2>Follow every experiment change</h2>
                <p>Relationships across experiment, run, and model version records.</p>
              </div>
              <span className="local-badge"><i /> WORKFLOW GRAPH</span>
            </div>

            <div className="graph-canvas" style={{ height: `${graphHeight}px` }}>
              <div className="graph-grid-bg" />
              {nodes.map((node) => {
                const position = graphPositions.get(node.id);
                if (!position) return null;

                return (
                  <div
                    className={`graph-node node-${node.kind}`}
                    key={node.id}
                    style={{ left: `${position.x / 10}%`, top: `${position.y - 13}px` }}
                  >
                    <div className="graph-node-icon">
                      {node.kind === 'experiment' ? <Activity size={14} /> : <Boxes size={14} />}
                    </div>
                    <div>
                      <b>{node.label}</b>
                      <small>{node.kind} · {node.detail}</small>
                    </div>
                  </div>
                );
              })}
              <svg
                className="graph-lines"
                viewBox={`0 0 1000 ${graphHeight}`}
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                {graph.edges.map((edge) => {
                  const from = graphPositions.get(edge.source);
                  const to = graphPositions.get(edge.target);
                  if (!from || !to) return null;

                  return (
                    <path
                      key={`${edge.source}-${edge.target}-${edge.relation}`}
                      d={`M${from.x + 160} ${from.y} C${from.x + 210} ${from.y} ${to.x - 20} ${to.y} ${to.x - 6} ${to.y}`}
                    />
                  );
                })}
              </svg>
              {!nodes.length && (
                <div className="graph-empty">Create an experiment to build its workflow graph.</div>
              )}
            </div>

            <div className="graph-footer">
              <span><i className="key-dot exp-key" /> Experiment</span>
              <span><i className="key-dot model-key" /> Model version</span>
              <span><i className="key-dot run-key" /> Run</span>
              <span className="graph-footer-count">
                {graph.nodes.length} nodes <b>·</b> {graph.edges.length} edges
              </span>
            </div>
          </section>

          <footer className="page-footer">
            <span>DEVFLOWX <b>·</b> ML DEVELOPMENT WORKSPACE</span>
            <span>
              Prototype build <b>0.1.0</b> <i />
              {error ? 'API connection issue' : 'API connected'}
            </span>
          </footer>
        </div>
      </main>

      {infoPanel && <InfoModal info={INFO[infoPanel]} onClose={() => setInfoPanel(null)} />}

      {showCreate && (
        <CreateExperimentModal
          busy={busy}
          onClose={() => setShowCreate(false)}
          onSubmit={createExperiment}
        />
      )}

      {showAssistant && (
        <AssistantModal
          busy={assistantBusy}
          error={assistantError}
          result={assistantResult}
          onClose={() => setShowAssistant(false)}
          onSubmit={requestAssistantSuggestion}
        />
      )}
    </div>
  );
}

function CreateExperimentModal({
  busy,
  onClose,
  onSubmit,
}: {
  busy: boolean;
  onClose: () => void;
  onSubmit: (value: ExperimentCreate) => void;
}) {
  const [name, setName] = useState('');
  const [task, setTask] = useState('Binary classification');
  const [dataset, setDataset] = useState('');
  const [description, setDescription] = useState('');

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <form
        className="modal"
        onSubmit={(event) => {
          event.preventDefault();
          void onSubmit({ name, task, dataset, description, parameters: {} });
        }}
      >
        <div className="modal-head">
          <div>
            <span className="eyebrow">NEW WORKSPACE ITEM</span>
            <h2>Create experiment</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <label>
          Experiment name
          <input
            required
            maxLength={120}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Churn model v2"
          />
        </label>
        <label>
          ML task
          <input required maxLength={160} value={task} onChange={(event) => setTask(event.target.value)} />
        </label>
        <label>
          Dataset reference
          <input
            required
            maxLength={240}
            value={dataset}
            onChange={(event) => setDataset(event.target.value)}
            placeholder="Dataset name or URI"
          />
        </label>
        <label>
          Description
          <textarea
            maxLength={1000}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="What are you trying to learn?"
          />
        </label>

        <div className="modal-actions">
          <button type="button" className="button secondary" onClick={onClose}>Cancel</button>
          <button className="button primary" disabled={busy}>
            <Plus size={15} /> Create experiment
          </button>
        </div>
      </form>
    </div>
  );
}

function AssistantModal({
  busy,
  error,
  result,
  onClose,
  onSubmit,
}: {
  busy: boolean;
  error: string;
  result: AssistantSuggestionResponse | null;
  onClose: () => void;
  onSubmit: (value: AssistantSuggestionRequest) => Promise<void>;
}) {
  const [task, setTask] = useState<AssistantTask>('starter_code');
  const [language, setLanguage] = useState('Python');
  const [framework, setFramework] = useState('scikit-learn');
  const [problem, setProblem] = useState('Train a binary classifier and report F1 and accuracy');
  const [errorMessage, setErrorMessage] = useState('');
  const [context, setContext] = useState('');

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <form
        className="modal assistant-modal"
        role="dialog"
        aria-modal="true"
        aria-label="ML code assistant"
        onSubmit={(event) => {
          event.preventDefault();
          const payload: AssistantSuggestionRequest = {
            task, language, framework, problem, context,
            ...(task === 'error_explanation' ? { error_message: errorMessage } : {}),
          };
          void onSubmit(payload);
        }}
      >
        <div className="modal-head">
          <div>
            <span className="eyebrow"><Sparkles size={13} /> DEVFLOW ASSISTANT</span>
            <h2>ML code assistant</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="assistant-task-toggle" role="group" aria-label="Suggestion type">
          <button type="button" aria-pressed={task === 'starter_code'} onClick={() => setTask('starter_code')}>
            Starter code
          </button>
          <button type="button" aria-pressed={task === 'error_explanation'} onClick={() => setTask('error_explanation')}>
            Explain an error
          </button>
        </div>

        <div className="assistant-form-row">
          <label>
            Language
            <input maxLength={48} value={language} onChange={(event) => setLanguage(event.target.value)} required />
          </label>
          <label>
            Framework or library
            <input maxLength={80} value={framework} onChange={(event) => setFramework(event.target.value)} placeholder="Optional" />
          </label>
        </div>
        <label>
          {task === 'starter_code' ? 'Describe the ML task' : 'What were you trying to do?'}
          <textarea
            required
            maxLength={1600}
            value={problem}
            onChange={(event) => setProblem(event.target.value)}
            placeholder="Describe the model task or the step that failed"
          />
        </label>
        {task === 'error_explanation' && (
          <label>
            Error message
            <textarea
              required
              maxLength={2000}
              value={errorMessage}
              onChange={(event) => setErrorMessage(event.target.value)}
              placeholder="Paste the relevant error text"
            />
          </label>
        )}
        <label>
          Optional context
          <textarea
            maxLength={2400}
            value={context}
            onChange={(event) => setContext(event.target.value)}
            placeholder="Relevant model details or a short code excerpt"
          />
        </label>

        <p className="assistant-disclosure">
          Local mock mode returns a sample without calling Google. When Gemini is configured,
          the language, framework, task description, error, and context you enter are sent to
          Google. Don’t include secrets or private data.
        </p>
        {error && <p className="assistant-error" role="alert">{error}</p>}
        {result && (
          <section className="assistant-result" aria-live="polite">
            <div className="assistant-result-meta">
              <b>{result.provider === 'gemini' ? 'GEMINI SUGGESTION' : 'MOCK EXAMPLE'}</b>
              <span>{result.model}</span>
            </div>
            <pre>{result.suggestion}</pre>
            <p>{result.review_note}</p>
          </section>
        )}

        <div className="modal-actions">
          <button type="button" className="button secondary" onClick={onClose}>Close</button>
          <button className="button primary" disabled={busy || !problem.trim() || (task === 'error_explanation' && !errorMessage.trim())}>
            <Sparkles size={15} /> {busy ? 'Generating…' : 'Generate suggestion'}
          </button>
        </div>
      </form>
    </div>
  );
}

function HyperparameterChart({ runs }: { runs: Run[] }) {
  const parameterOptions = useMemo(() => {
    const valuesByKey = new Map<string, Set<number>>();
    runs.forEach((run) => {
      if (run.metrics.f1 === undefined || !Number.isFinite(run.metrics.f1)) return;
      Object.entries(run.parameters).forEach(([key, value]) => {
        if (typeof value !== 'number' || !Number.isFinite(value)) return;
        const values = valuesByKey.get(key) ?? new Set<number>();
        values.add(value);
        valuesByKey.set(key, values);
      });
    });
    return [...valuesByKey.entries()]
      .filter(([, values]) => values.size > 1)
      .map(([key]) => key)
      .sort((a, b) => a.localeCompare(b));
  }, [runs]);
  const [requestedParameter, setRequestedParameter] = useState('');
  const parameter = parameterOptions.includes(requestedParameter)
    ? requestedParameter
    : parameterOptions[0] ?? '';
  const points = useMemo(() => runs
    .map((run, index) => ({
      run,
      runNumber: runs.length - index,
      x: Number(run.parameters[parameter]),
      y: run.metrics.f1,
    }))
    .filter((point) => parameter && point.x > 0 && Number.isFinite(point.x) && point.y !== undefined && Number.isFinite(point.y))
    .sort((a, b) => a.x - b.x), [runs, parameter]);

  if (!parameter || points.length < 2) {
    return (
      <section className="hyperparameter-chart" aria-label="Hyperparameter comparison">
        <div className="chart-heading"><h4>Hyperparameter comparison</h4></div>
        <p className="chart-empty">Record at least two scored runs with different numeric settings to compare F1.</p>
      </section>
    );
  }

  const width = 520;
  const height = 220;
  const plot = { left: 54, top: 16, width: 444, height: 154 };
  const logs = points.map((point) => Math.log10(point.x));
  let minLog = Math.min(...logs);
  let maxLog = Math.max(...logs);
  const padding = Math.max((maxLog - minLog) * 0.08, 0.04);
  minLog -= padding;
  maxLog += padding;
  const xScale = (value: number) => plot.left + ((Math.log10(value) - minLog) / (maxLog - minLog)) * plot.width;
  const yScale = (value: number) => plot.top + (1 - value) * plot.height;
  const path = points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${xScale(point.x).toFixed(1)} ${yScale(point.y!).toFixed(1)}`).join(' ');
  const xTicks = [0, 0.5, 1].map((fraction) => 10 ** (minLog + (maxLog - minLog) * fraction));
  const formatRate = (value: number) => Number(value.toPrecision(2)).toString();

  return (
    <section className="hyperparameter-chart" aria-label="Hyperparameter comparison">
      <div className="chart-heading">
        <div>
          <h4>Hyperparameter comparison</h4>
          <p>F1 by numeric setting · logarithmic x-axis</p>
        </div>
        <label className="chart-select-label">
          <span>Setting</span>
          <select value={parameter} onChange={(event) => setRequestedParameter(event.target.value)}>
            {parameterOptions.map((option) => <option key={option} value={option}>{prettyKey(option)}</option>)}
          </select>
        </label>
      </div>
      <svg className="hyperparameter-svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`F1 score by ${prettyKey(parameter)} on a logarithmic scale`}>
        {[0, 0.5, 1].map((tick) => (
          <g key={tick}>
            <line x1={plot.left} x2={plot.left + plot.width} y1={yScale(tick)} y2={yScale(tick)} className="chart-grid-line" />
            <text x={plot.left - 12} y={yScale(tick) + 4} textAnchor="end" className="chart-axis-text">{tick.toFixed(1)}</text>
          </g>
        ))}
        <line x1={plot.left} x2={plot.left + plot.width} y1={plot.top + plot.height} y2={plot.top + plot.height} className="chart-axis-line" />
        <path d={path} className="chart-data-line" />
        {points.map((point) => (
          <circle key={point.run.id} cx={xScale(point.x)} cy={yScale(point.y!)} r="5" className="chart-data-point">
            <title>{`Run #${point.runNumber} · ${prettyKey(parameter)} ${point.x} · F1 ${point.y!.toFixed(2)}`}</title>
          </circle>
        ))}
        {xTicks.map((tick, index) => (
          <g key={`${tick}-${index}`}>
            <line x1={plot.left + index * plot.width / 2} x2={plot.left + index * plot.width / 2} y1={plot.top + plot.height} y2={plot.top + plot.height + 4} className="chart-axis-line" />
            <text x={plot.left + index * plot.width / 2} y={plot.top + plot.height + 20} textAnchor="middle" className="chart-axis-text">{formatRate(tick)}</text>
          </g>
        ))}
        <text x={plot.left + plot.width / 2} y={height - 5} textAnchor="middle" className="chart-axis-title">{prettyKey(parameter)}</text>
        <text x="12" y={plot.top + plot.height / 2} textAnchor="middle" className="chart-axis-title" transform={`rotate(-90 12 ${plot.top + plot.height / 2})`}>F1</text>
      </svg>
      <div className="chart-note">Only runs with a recorded F1 score and positive numeric values are shown.</div>
    </section>
  );
}

function InfoModal({ info, onClose }: { info: { title: string; body: string[] }; onClose: () => void }) {
  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-label={info.title}>
        <div className="modal-head">
          <h2>{info.title}</h2>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        {info.body.map((line) => (
          <p className="info-line" key={line}>{line}</p>
        ))}
        <div className="modal-actions">
          <button className="button primary" onClick={onClose}>Got it</button>
        </div>
      </div>
    </div>
  );
}

export default App;
