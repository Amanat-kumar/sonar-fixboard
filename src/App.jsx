import { useEffect, useMemo, useRef, useState } from 'react';

function getFilePath(issue, projectKey) {
  const comp = issue.component || '';
  if (projectKey && comp.startsWith(projectKey + ':')) return comp.slice(projectKey.length + 1);
  const idx = comp.indexOf(':');
  return idx >= 0 ? comp.slice(idx + 1) : comp;
}

export default function App() {
  const [config, setConfig] = useState({ projectPath: '', sonarUrl: '', projectKey: '', token: '' });
  const [report, setReport] = useState(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState(null); // { issue, filePath, line }
  const [fileContent, setFileContent] = useState('');
  const [fileLoading, setFileLoading] = useState(false);
  const [fileError, setFileError] = useState('');
  const [saveStatus, setSaveStatus] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const textareaRef = useRef(null);
  const gutterRef = useRef(null);

  useEffect(() => {
    (async () => {
      try {
        const [cfgRes, repRes] = await Promise.all([fetch('/api/config'), fetch('/api/report')]);
        if (cfgRes.ok) setConfig(await cfgRes.json());
        if (repRes.ok) {
          const r = await repRes.json();
          if (r) setReport(r);
        }
      } catch (e) {
        setError(String(e));
      }
    })();
  }, []);

  const issues = useMemo(() => {
    const list = report?.issues || [];
    return list.map((issue) => {
      const filePath = getFilePath(issue, config.projectKey);
      const line = issue.line || issue.textRange?.startLine || '';
      const fix = issue.quickFixAvailable ? 'Quick fix available' : (issue.rule || '');
      return { ...issue, _filePath: filePath, _line: line, _fix: fix };
    });
  }, [report, config.projectKey]);

  async function saveConfig() {
    setError(''); setStatus('Saving config...');
    try {
      const res = await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save config');
      setConfig(data.config);
      setStatus('Config saved.');
    } catch (e) {
      setError(String(e.message || e));
      setStatus('');
    }
  }

  async function fetchReport() {
    setError(''); setStatus('Fetching from Sonar...');
    setLoading(true);
    try {
      // save config first so server uses latest
      await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config),
      });
      const res = await fetch('/api/fetch', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Fetch failed');
      setReport(data.report);
      setStatus(`Fetched ${data.count} issues at ${new Date(data.report.fetchedAt).toLocaleString()}.`);
    } catch (e) {
      setError(String(e.message || e));
      setStatus('');
    } finally {
      setLoading(false);
    }
  }

  async function openIssue(issue) {
    const filePath = issue._filePath;
    const line = issue._line || 1;
    setSelected({ issue, filePath, line });
    setFileError(''); setSaveStatus(''); setCopyStatus(''); setFileLoading(true);
    try {
      const res = await fetch('/api/file?path=' + encodeURIComponent(filePath));
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load file');
      setFileContent(data.content);
      setTimeout(() => jumpToLine(line, data.content), 0);
    } catch (e) {
      setFileContent('');
      setFileError(String(e.message || e));
    } finally {
      setFileLoading(false);
    }
  }

  function jumpToLine(line, content) {
    const ta = textareaRef.current;
    if (!ta) return;
    const text = content ?? fileContent;
    const lines = text.split('\n');
    const target = Math.max(1, Number(line) || 1);
    let idx = 0;
    for (let i = 0; i < target - 1 && i < lines.length; i++) idx += lines[i].length + 1;
    ta.focus();
    ta.setSelectionRange(idx, idx + (lines[target - 1]?.length || 0));
    // approximate scroll
    const lineHeight = 20;
    ta.scrollTop = Math.max(0, (target - 5) * lineHeight);
  }

  function syncScroll() {
    if (gutterRef.current && textareaRef.current) {
      gutterRef.current.scrollTop = textareaRef.current.scrollTop;
    }
  }

  async function copyFilePath() {
    if (!selected) return;
    try {
      await navigator.clipboard.writeText(selected.filePath);
      setCopyStatus('Copied.');
    } catch (e) {
      setCopyStatus('Copy failed.');
    }
  }

  async function saveFile() {
    if (!selected) return;
    setSaveStatus('Saving...'); setFileError('');
    try {
      const res = await fetch('/api/file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: selected.filePath, content: fileContent }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Save failed');
      setSaveStatus('Saved.');
    } catch (e) {
      setFileError(String(e.message || e));
      setSaveStatus('');
    }
  }

  return (
    <div style={{ padding: 16, maxWidth: 1400, margin: '0 auto' }}>
      <h1 style={{ margin: '0 0 12px' }}>Sonar Issues Viewer</h1>

      <div style={{ background: '#fff', border: '1px solid #ccc', padding: 12, marginBottom: 12 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '160px 1fr', gap: 8, alignItems: 'center' }}>
          <label>Project Path</label>
          <input value={config.projectPath} onChange={e => setConfig({ ...config, projectPath: e.target.value })} placeholder="/path/to/project" />
          <label>Sonar URL</label>
          <input value={config.sonarUrl} onChange={e => setConfig({ ...config, sonarUrl: e.target.value })} placeholder="https://sonar.example.com" />
          <label>Project Key</label>
          <input value={config.projectKey} onChange={e => setConfig({ ...config, projectKey: e.target.value })} placeholder="my-project-key" />
          <label>Token (optional)</label>
          <input value={config.token} onChange={e => setConfig({ ...config, token: e.target.value })} placeholder="Sonar token" type="password" />
        </div>
        <div style={{ marginTop: 10, display: 'flex', gap: 8 }}>
          <button onClick={saveConfig}>Save Config</button>
          <button onClick={fetchReport} disabled={loading}>{loading ? 'Fetching...' : 'Fetch / Refresh Report'}</button>
          {report?.fetchedAt && <span style={{ color: '#555', alignSelf: 'center' }}>Last fetched: {new Date(report.fetchedAt).toLocaleString()}</span>}
        </div>
        {status && <div style={{ marginTop: 8, color: 'green' }}>{status}</div>}
        {error && <div style={{ marginTop: 8, color: 'red' }}>{error}</div>}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: selected ? '1fr 1fr' : '1fr', gap: 12, alignItems: 'stretch', height: selected ? 'calc(100vh - 260px)' : 'auto' }}>
        <div style={{ background: '#fff', border: '1px solid #ccc', padding: 12, overflow: 'auto', minHeight: 0 }}>
          <h2 style={{ margin: '0 0 8px', fontSize: 18 }}>Issues ({issues.length})</h2>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
            <thead>
              <tr>
                <th style={th}>Issue</th>
                <th style={th}>File</th>
                <th style={th}>Line</th>
                <th style={th}>Fix</th>
              </tr>
            </thead>
            <tbody>
              {issues.map((issue, i) => (
                <tr key={issue.key || i} onClick={() => openIssue(issue)} style={{ cursor: 'pointer', background: selected?.issue?.key === issue.key ? '#eef' : undefined }}>
                  <td style={td}>
                    <div><strong>{issue.severity || ''}</strong> {issue.message}</div>
                    <div style={{ color: '#666', fontSize: 12 }}>{issue.rule}</div>
                  </td>
                  <td style={td}><code style={{ fontSize: 12 }}>{issue._filePath}</code></td>
                  <td style={td}>{issue._line}</td>
                  <td style={td}>{issue._fix}</td>
                </tr>
              ))}
              {issues.length === 0 && (
                <tr><td style={td} colSpan={4}>No issues loaded. Save config and click Fetch / Refresh Report.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        {selected && (
          <div style={{ background: '#fff', border: '1px solid #ccc', padding: 12, overflow: 'auto', minHeight: 0 }}>
            <h2 style={{ margin: '0 0 8px', fontSize: 18 }}>File Editor</h2>
            <div style={{ marginBottom: 8, fontSize: 13 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <strong>File:</strong> <code>{selected.filePath}</code>
                <button onClick={copyFilePath} style={{ padding: '2px 8px' }}>Copy Path</button>
                {copyStatus && <span style={{ color: 'green' }}>{copyStatus}</span>}
              </div>
              <div><strong>Line:</strong> {selected.line}</div>
              <div><strong>Issue:</strong> {selected.issue.message}</div>
            </div>
            {fileLoading && <div>Loading file...</div>}
            {fileError && <div style={{ color: 'red', marginBottom: 8 }}>{fileError}</div>}
            <div style={{ display: 'flex', border: '1px solid #aaa', height: 420 }}>
              <pre
                ref={gutterRef}
                aria-hidden="true"
                style={{
                  margin: 0,
                  padding: '8px 6px',
                  width: 56,
                  textAlign: 'right',
                  overflow: 'hidden',
                  fontFamily: 'monospace',
                  fontSize: 13,
                  lineHeight: '20px',
                  background: '#f7f7f7',
                  color: '#666',
                  borderRight: '1px solid #ddd',
                  userSelect: 'none',
                }}
              >
                {fileContent.split('\n').map((_, i) => String(i + 1)).join('\n')}
              </pre>
              <textarea
                ref={textareaRef}
                value={fileContent}
                onChange={e => setFileContent(e.target.value)}
                onScroll={syncScroll}
                spellCheck={false}
                wrap="off"
                style={{
                  flex: 1,
                  height: '100%',
                  fontFamily: 'monospace',
                  fontSize: 13,
                  lineHeight: '20px',
                  border: 'none',
                  outline: 'none',
                  padding: 8,
                  resize: 'none',
                }}
              />
            </div>
            <div style={{ marginTop: 8, display: 'flex', gap: 8, alignItems: 'center' }}>
              <button onClick={saveFile} disabled={fileLoading}>Save File</button>
              <button onClick={() => jumpToLine(selected.line)}>Jump to Issue Line</button>
              <button onClick={() => { setSelected(null); setFileContent(''); setFileError(''); setSaveStatus(''); setCopyStatus(''); }}>Close</button>
              {saveStatus && <span style={{ color: 'green' }}>{saveStatus}</span>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const th = { textAlign: 'left', borderBottom: '1px solid #ccc', padding: '6px 4px', background: '#fafafa', position: 'sticky', top: 0 };
const td = { borderBottom: '1px solid #eee', padding: '6px 4px', verticalAlign: 'top' };
