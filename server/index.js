import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const dataDir = path.join(rootDir, 'data');

if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

const configPath = path.join(dataDir, 'config.json');
const reportPath = path.join(dataDir, 'report.json');

const app = express();
app.use(express.json({ limit: '5mb' }));

function readJson(file, fallback) {
  try {
    if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf-8'));
  } catch (e) {}
  return fallback;
}
function writeJson(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf-8');
}

function normalizeSonarBase(url) {
  if (!url) return '';
  let value = url.trim().replace(/\/+$/, '');
  // If user pasted a dashboard/project URL, strip known Sonar UI paths.
  value = value.replace(/\/dashboard.*$/i, '').replace(/\/projects\/[^/]+.*$/i, '').replace(/\/project\/issues.*$/i, '');
  return value.replace(/\/+$/, '');
}

// GET config
app.get('/api/config', (req, res) => {
  const cfg = readJson(configPath, { projectPath: '', sonarUrl: '', projectKey: '', token: '' });
  res.json(cfg);
});

// POST config
app.post('/api/config', (req, res) => {
  const { projectPath, sonarUrl, projectKey, token } = req.body || {};
  const cfg = {
    projectPath: String(projectPath || '').trim(),
    sonarUrl: normalizeSonarBase(String(sonarUrl || '').trim()),
    projectKey: String(projectKey || '').trim(),
    token: String(token || '').trim(),
  };
  writeJson(configPath, cfg);
  res.json({ ok: true, config: cfg });
});

// GET stored report
app.get('/api/report', (req, res) => {
  const report = readJson(reportPath, null);
  res.json(report);
});

// POST fetch from Sonar
app.post('/api/fetch', async (req, res) => {
  const cfg = readJson(configPath, null);
  if (!cfg || !cfg.sonarUrl || !cfg.projectKey) {
    return res.status(400).json({ error: 'Missing sonarUrl or projectKey. Save config first.' });
  }
  try {
    const base = normalizeSonarBase(cfg.sonarUrl);
    const issues = [];
    let page = 1;
    const pageSize = 500;
    while (true) {
      const url = new URL(base + '/api/issues/search');
      url.searchParams.set('componentKeys', cfg.projectKey);
      url.searchParams.set('ps', String(pageSize));
      url.searchParams.set('p', String(page));
      url.searchParams.set('resolved', 'false');
      const headers = { 'Accept': 'application/json' };
      if (cfg.token) headers['Authorization'] = 'Basic ' + Buffer.from(cfg.token + ':').toString('base64');
      const r = await fetch(url.toString(), { headers });
      if (!r.ok) {
        const text = await r.text();
        const detail = text && text.trim() ? text : `HTTP ${r.status}`;
        return res.status(r.status).json({ error: `Sonar API error (${r.status}): ${detail}` });
      }
      const data = await r.json();
      const batch = data.issues || [];
      issues.push(...batch);
      const total = data.total || 0;
      if (issues.length >= total || batch.length === 0) break;
      page += 1;
      if (page > 20) break; // safety
    }
    const report = { fetchedAt: new Date().toISOString(), issues };
    writeJson(reportPath, report);
    res.json({ ok: true, count: issues.length, report });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

// Read file from projectPath
app.get('/api/file', (req, res) => {
  const cfg = readJson(configPath, null);
  const rel = req.query.path || '';
  if (!cfg || !cfg.projectPath) return res.status(400).json({ error: 'Project path not set in config.' });
  if (!rel) return res.status(400).json({ error: 'Missing path query param.' });
  // resolve safely
  const root = path.resolve(cfg.projectPath);
  const full = path.resolve(root, rel);
  if (!full.startsWith(root)) return res.status(403).json({ error: 'Path outside project path.' });
  try {
    if (!fs.existsSync(full)) return res.status(404).json({ error: 'File not found: ' + full });
    const content = fs.readFileSync(full, 'utf-8');
    res.json({ path: rel, fullPath: full, content });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

// Save file
app.post('/api/file', (req, res) => {
  const cfg = readJson(configPath, null);
  const { path: rel, content } = req.body || {};
  if (!cfg || !cfg.projectPath) return res.status(400).json({ error: 'Project path not set in config.' });
  if (!rel) return res.status(400).json({ error: 'Missing path.' });
  const root = path.resolve(cfg.projectPath);
  const full = path.resolve(root, rel);
  if (!full.startsWith(root)) return res.status(403).json({ error: 'Path outside project path.' });
  try {
    fs.writeFileSync(full, content, 'utf-8');
    res.json({ ok: true, path: rel });
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

// Serve built frontend in production
const distDir = path.join(rootDir, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req, res) => {
    if (req.path.startsWith('/api')) return res.status(404).json({ error: 'Not found' });
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log('Server running on http://localhost:' + PORT);
});
