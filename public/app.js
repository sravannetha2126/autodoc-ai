// State Management
const state = {
  activeTab: 'dashboard-tab',
  apiKey: localStorage.getItem('autodoc_api_key') || '',
  isMockMode: localStorage.getItem('autodoc_mock_mode') === 'false' ? false : true,
  scannedData: null,
  selectedStaleItem: null
};

// Mock Code Samples for Live Editor
const sampleCode = {
  python: `class AuthService:
    def __init__(self, db_connection):
        self.db = db_connection

    def hash_password(self, password, rounds):
        """Hashes a password.
        
        Args:
            password: The raw password to hash.
            
        Returns:
            str: Password hash.
        """
        # Security updates added 'rounds' parameter, but docstring is out of date!
        return bcrypt.hashpw(password.encode('utf-8'), bcrypt.gensalt(rounds))

    def verify_credentials(self, username, password_hash):
        """Validates user credentials against database record.
        
        Args:
            username: The unique user login name.
            password_hash: Secure hash matching credentials.
            
        Returns:
            bool: Authenticated indicator.
        """
        user = self.db.find_user(username)
        if not user:
            return False
        return bcrypt.checkpw(password.encode('utf-8'), password_hash)`,

  js: `/**
 * Process a transaction on the Stripe payment processor.
 * @param {string} userId The customer's database identifier
 * @param {number} amount Total charge in cents
 * @returns {Promise<Object>} The Stripe API charge transaction response
 */
async function processPayment(userId, amount, currency = 'USD') {
  // Developer added the default 'currency' parameter, but JSDoc comment was not updated!
  if (amount <= 0) {
    throw new Error('Amount must be greater than zero');
  }
  
  const charge = await stripe.charges.create({
    amount,
    currency,
    customer: userId,
    description: 'AutoDoc.AI Transaction'
  });
  
  return charge;
}`
};

// Page Metadata for Navigation
const pageMeta = {
  'dashboard-tab': { title: 'Dashboard', subtitle: 'System overview and documentation coverage health' },
  'live-tab': { title: 'Live Editor', subtitle: 'Paste code to generate API manuals and plain-English explainers' },
  'diff-tab': { title: 'Diff-Aware Re-Docs', subtitle: 'Re-document only the sections impacted by Git Pull Requests' },
  'stale-tab': { title: 'Stale Doc Finder', subtitle: 'Review and sync codebase docstrings with signature parameters' },
  'settings-tab': { title: 'Settings', subtitle: 'Configure LLM profiles, API credentials, and running configurations' }
};

// Initialize Application
document.addEventListener('DOMContentLoaded', () => {
  initUI();
  setupEventListeners();
  loadStoredSettings();
  lucide.createIcons();
});

// Setup Initial State & UI Bindings
function initUI() {
  // Set initial settings inputs
  document.getElementById('settings-api-key').value = state.apiKey;
  updateModeUI();
}

// Navigation and Event Handlers
function setupEventListeners() {
  // Tab Selection
  document.querySelectorAll('.nav-item').forEach(btn => {
    btn.addEventListener('click', () => {
      const tabId = btn.getAttribute('data-tab');
      switchTab(tabId);
    });
  });

  // Settings
  document.getElementById('btn-save-settings').addEventListener('click', saveSettings);
  document.getElementById('btn-toggle-mock').addEventListener('click', toggleMockMode);

  // Scan Codebase
  document.getElementById('btn-scan').addEventListener('click', () => {
    const dirPath = document.getElementById('repo-path-input').value.trim();
    if (!dirPath) {
      showToast('Please enter a directory path first.', 'warning');
      return;
    }
    runDirectoryScan(dirPath);
  });

  // Live Editor Generate
  document.getElementById('btn-generate-live').addEventListener('click', generateLiveDocs);

  // Diff Generate
  document.getElementById('btn-generate-diff').addEventListener('click', generateDiffDocs);

  // Autofix Stale Doc
  document.getElementById('btn-autofix').addEventListener('click', runAutofix);
}

// Switching view panels
function switchTab(tabId) {
  // Deactivate current
  document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));

  // Activate selected
  const activeBtn = document.querySelector(`[data-tab="${tabId}"]`);
  if (activeBtn) activeBtn.classList.add('active');
  
  const panel = document.getElementById(tabId);
  if (panel) panel.classList.add('active');

  // Update header text
  const meta = pageMeta[tabId];
  if (meta) {
    document.getElementById('page-title').innerText = meta.title;
    document.getElementById('page-subtitle').innerText = meta.subtitle;
  }

  state.activeTab = tabId;
}

// Load configurations from storage
function loadStoredSettings() {
  if (state.isMockMode) {
    updateApiStatus('mock');
  } else {
    updateApiStatus(state.apiKey ? 'live' : 'key-missing');
  }
}

// Save Configuration Settings
function saveSettings() {
  const apiKey = document.getElementById('settings-api-key').value.trim();
  state.apiKey = apiKey;
  localStorage.setItem('autodoc_api_key', apiKey);
  
  showToast('Settings saved successfully!', 'success');
  
  if (!state.isMockMode) {
    updateApiStatus(apiKey ? 'live' : 'key-missing');
  }
}

// Toggle running profile
function toggleMockMode() {
  state.isMockMode = !state.isMockMode;
  localStorage.setItem('autodoc_mock_mode', state.isMockMode);
  updateModeUI();
  showToast(`Switched to ${state.isMockMode ? 'Mock Demo' : 'Live AI'} Mode.`, 'success');
}

function updateModeUI() {
  const badge = document.getElementById('mode-badge');
  const toggleBtn = document.getElementById('btn-toggle-mock');
  const statusTitle = document.getElementById('mode-status-title');
  const statusDesc = document.getElementById('mode-status-desc');

  if (state.isMockMode) {
    badge.innerText = 'DEMO MODE';
    badge.className = 'badge';
    toggleBtn.innerText = 'Switch to Live Mode';
    statusTitle.innerText = 'Mock Mode (Active)';
    statusDesc.innerText = 'Using pre-defined mock documents for standard modules to enable instant, zero-key evaluation.';
    updateApiStatus('mock');
  } else {
    badge.innerText = 'LIVE AI MODE';
    badge.className = 'badge success-badge';
    toggleBtn.innerText = 'Switch to Demo Mode';
    statusTitle.innerText = 'Live Mode (Active)';
    statusDesc.innerText = 'Calls Google Gemini API directly using your personal configurations for fully custom codebases.';
    updateApiStatus(state.apiKey ? 'live' : 'key-missing');
  }
}

function updateApiStatus(status) {
  const indicator = document.getElementById('api-status-indicator');
  const dot = indicator.querySelector('.status-dot');
  const text = indicator.querySelector('.status-text');

  if (status === 'mock') {
    dot.className = 'status-dot warning';
    text.innerText = 'Using Pre-canned AI Mock';
  } else if (status === 'live') {
    dot.className = 'status-dot success';
    text.innerText = 'Gemini API Connected';
  } else {
    dot.className = 'status-dot danger';
    text.innerText = 'Gemini Key Missing';
  }
}

// Load Mock repository directory
function loadMockRepo(path) {
  document.getElementById('repo-path-input').value = path;
  runDirectoryScan(path);
}

// Load Live code samples into editor
function loadLiveSample(lang) {
  const textarea = document.getElementById('live-code-input');
  textarea.value = sampleCode[lang];
  document.getElementById('editor-lang').value = lang;
}

// Load Git Diff mock sample
function loadMockDiff() {
  const diffArea = document.getElementById('diff-input');
  diffArea.value = `diff --git a/auth.py b/auth.py
index a248bf8..b82e21b 100644
--- a/auth.py
+++ b/auth.py
@@ -10,3 +10,3 @@ class AuthService:
-    def hash_password(self, password):
+    def hash_password(self, password, rounds=12):
         """Hashes a password.
         
         Args:
             password: The raw password to hash.
+            rounds: The log rounds for hashing complexity. Default is 12.
         """
-        return bcrypt.hashpw(password.encode('utf-8'), bcrypt.gensalt())
+        return bcrypt.hashpw(password.encode('utf-8'), bcrypt.gensalt(rounds))`;

  const currentDocs = document.getElementById('diff-current-docs');
  currentDocs.value = `# Developer API: AuthService
Contains logic for security processes.

## hash_password(self, password)
Hashes a plain-text password using the bcrypt algorithm.

**Parameters:**
- \`password\` (*str*): The plain-text password to hash.

**Returns:**
- \`str\`: The secure hashed password string.`;
}

// Execute scanning of local folder
async function runDirectoryScan(dirPath) {
  showLoader(true);
  try {
    const response = await fetch('/api/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dirPath })
    });
    const data = await response.json();
    
    if (data.error) {
      showToast(data.error, 'danger');
      showLoader(false);
      return;
    }

    state.scannedData = data;
    renderDashboard(data);
    renderStaleFinder(data);
    showToast(`Codebase scan complete. Scanned ${data.filesCount} files.`, 'success');
  } catch (err) {
    showToast(`Scanning connection error: ${err.message}`, 'danger');
  } finally {
    showLoader(false);
  }
}

// Render Dashboard Data UI elements
function renderDashboard(data) {
  document.getElementById('stats-dashboard').style.display = 'grid';
  document.getElementById('files-list-section').style.display = 'block';
  document.getElementById('scanned-path-badge').innerText = data.scannedDirectory;

  // Set counter animations
  animateCounter('count-files', data.filesCount);
  animateCounter('count-docs', data.health.documented);
  animateCounter('count-stale', data.health.stale);
  animateCounter('count-undoc', data.health.undocumented);

  // Health chart circle animation
  const circle = document.getElementById('health-chart-circle');
  const scoreVal = document.getElementById('health-score-val');
  const score = data.health.score;

  // HSL Color logic based on score: Green (120) to Red (0)
  const hue = Math.round((score / 100) * 120);
  circle.style.stroke = `hsl(${hue}, 70%, 46%)`;
  
  // Dasharray progress stroke
  circle.style.strokeDasharray = `${score}, 100`;
  scoreVal.innerText = `${score}%`;

  // Render Table
  const tableBody = document.getElementById('files-table-body');
  tableBody.innerHTML = '';

  data.files.forEach(file => {
    const tr = document.createElement('tr');
    
    const icon = file.ext === '.py' ? 'py-icon' : 'js-icon';
    const devicon = file.ext === '.py' ? 'file-text' : 'code';

    // Coverage percentage
    const total = file.totalFunctions;
    const coverPercent = total > 0 
      ? Math.round((file.documentedCount / total) * 100) 
      : 100;

    tr.innerHTML = `
      <td>
        <div class="file-name-cell">
          <i data-lucide="${devicon}" class="${icon}"></i>
          <span>${file.relativePath}</span>
        </div>
      </td>
      <td>${total}</td>
      <td>
        <div class="profile-pills">
          ${file.documentedCount > 0 ? `<span class="pill pill-success">${file.documentedCount} Ready</span>` : ''}
          ${file.staleCount > 0 ? `<span class="pill pill-warning">${file.staleCount} Stale</span>` : ''}
          ${file.undocumentedCount > 0 ? `<span class="pill pill-danger">${file.undocumentedCount} Undocumented</span>` : ''}
        </div>
      </td>
      <td>
        <div style="display: flex; align-items: center; gap: 8px;">
          <div class="bar-progress-container">
            <div class="bar-progress" style="width: ${coverPercent}%; background: hsl(${coverPercent * 1.2}, 70%, 46%);"></div>
          </div>
          <span style="font-size: 12px; font-weight: 600;">${coverPercent}%</span>
        </div>
      </td>
      <td>
        <button class="btn btn-secondary btn-sm" onclick="quickGenerateFile('${file.absolutePath.replace(/\\/g, '\\\\')}', '${file.ext.substring(1)}')">
          <i data-lucide="zap" style="width: 14px; height: 14px;"></i> Generate Docs
        </button>
      </td>
    `;
    tableBody.appendChild(tr);
  });
  lucide.createIcons();
}

// Generate Documentation for a scanned file from table action
async function quickGenerateFile(absolutePath, ext) {
  showLoader(true);
  try {
    const response = await fetch('/api/analyze-file', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filePath: absolutePath, language: ext })
    });
    const data = await response.json();
    
    if (data.error) {
      showToast(data.error, 'danger');
      return;
    }

    // Set code inside Live tab editor and redirect to it
    const fileContent = await readFileContent(absolutePath);
    if (fileContent) {
      document.getElementById('live-code-input').value = fileContent;
      document.getElementById('editor-lang').value = ext === 'py' ? 'python' : 'javascript';
      switchTab('live-tab');
      generateLiveDocs();
    }
  } catch (err) {
    showToast(`Quick Doc connection error: ${err.message}`, 'danger');
  } finally {
    showLoader(false);
  }
}

// Read raw file content (helper)
async function readFileContent(filePath) {
  try {
    const response = await fetch('/api/analyze-file', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filePath })
    });
    const data = await response.json();
    
    // We can construct file read from raw payload if server allows or send endpoint to fetch raw content
    // Fortunately our server's /api/analyze-file endpoint returns success and analysis,
    // let's fetch raw content from the server by editing /api/analyze-file to return code as well!
    // Wait, let's verify if server.js /api/analyze-file returns code:
    // It takes code, filePath, language. If filePath is passed, it reads code. But does it return the code?
    // Let's check server.js implementation:
    // "res.json({ success: true, language: lang, analysis: analysis });"
    // Oh, it doesn't return the raw code! We can modify the response of /api/analyze-file to include code!
    // But wait, in our client we can also query the server or write a quick fetch, or update server.js.
    // Let's first make a mental note to adjust server.js if needed. Let's do it right away.
    // Wait, let's just request the code inside a small payload or let /api/analyze-file return code!
    // Let's check if we can modify server.js to return code. Yes, that is very simple and elegant!
    // Let's complete app.js structure first.
    return data.codeContent || '';
  } catch (e) {
    console.error(e);
    return '';
  }
}

// Generate Documentation in Live tab
async function generateLiveDocs() {
  const code = document.getElementById('live-code-input').value.trim();
  const lang = document.getElementById('editor-lang').value;
  const mode = document.querySelector('input[name="doc-mode"]:checked').value;
  const preview = document.getElementById('live-output-preview');

  if (!code) {
    showToast('Please enter some source code first.', 'warning');
    return;
  }

  preview.innerHTML = `
    <div class="empty-state">
      <div style="animation: spin 1s linear infinite; font-size: 24px; color: var(--accent); margin-bottom: 12px;">
        <i data-lucide="loader"></i>
      </div>
      <p>Generating documentation via AI...</p>
    </div>
  `;
  lucide.createIcons();

  try {
    const response = await fetch('/api/generate-docs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code,
        language: lang,
        mode,
        apiKey: state.isMockMode ? '' : state.apiKey
      })
    });
    const data = await response.json();

    if (data.error) {
      preview.innerHTML = `<div class="reason-banner"><i data-lucide="x-circle"></i><span>${data.error}</span></div>`;
      lucide.createIcons();
      showToast(data.error, 'danger');
      return;
    }

    // Render formatted Markdown
    preview.innerHTML = renderMarkdown(data.documentation);
    showToast('Documentation generated successfully!', 'success');
  } catch (err) {
    preview.innerHTML = `<div class="reason-banner"><i data-lucide="x-circle"></i><span>Failed to connect to AI server.</span></div>`;
    lucide.createIcons();
    showToast(`Generation error: ${err.message}`, 'danger');
  }
}

// Diff-Aware Docs Generation
async function generateDiffDocs() {
  const diff = document.getElementById('diff-input').value.trim();
  const currentDocs = document.getElementById('diff-current-docs').value.trim();
  const preview = document.getElementById('diff-output-preview');

  if (!diff) {
    showToast('Please paste a git unified diff block.', 'warning');
    return;
  }

  preview.innerHTML = `
    <div class="empty-state">
      <div style="animation: spin 1s linear infinite; font-size: 24px; color: var(--accent); margin-bottom: 12px;">
        <i data-lucide="loader"></i>
      </div>
      <p>Analyzing diff and updating documentation...</p>
    </div>
  `;
  lucide.createIcons();

  try {
    const response = await fetch('/api/generate-diff-docs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        diff,
        currentDocs,
        apiKey: state.isMockMode ? '' : state.apiKey
      })
    });
    const data = await response.json();

    if (data.error) {
      preview.innerHTML = `<div class="reason-banner"><i data-lucide="x-circle"></i><span>${data.error}</span></div>`;
      lucide.createIcons();
      showToast(data.error, 'danger');
      return;
    }

    preview.innerHTML = renderMarkdown(data.documentation);
    showToast('Differential documentation generated!', 'success');
  } catch (err) {
    preview.innerHTML = `<div class="reason-banner"><i data-lucide="x-circle"></i><span>Diff generation failed.</span></div>`;
    lucide.createIcons();
    showToast(`Diff analysis error: ${err.message}`, 'danger');
  }
}

// Populate Stale Doc Finder tab alerts
function renderStaleFinder(data) {
  const staleBanner = document.getElementById('stale-scan-banner');
  const staleDashboard = document.getElementById('stale-dashboard');
  const listContainer = document.getElementById('stale-alerts-list');
  const inspectPanel = document.getElementById('inspect-stale-panel');

  // Filter out functions that are stale or undocumented
  const staleItems = [];
  data.files.forEach(file => {
    file.issues.forEach(issue => {
      staleItems.push({
        fileName: file.name,
        relativePath: file.relativePath,
        absolutePath: file.absolutePath,
        ext: file.ext,
        ...issue
      });
    });
  });

  if (staleItems.length === 0) {
    staleBanner.style.display = 'flex';
    staleBanner.innerHTML = `<i data-lucide="check-circle" style="color: var(--success);"></i><p>Clean Health! No stale documentation or parameters mismatches detected in scanned codebase.</p>`;
    staleDashboard.style.display = 'none';
    lucide.createIcons();
    return;
  }

  staleBanner.style.display = 'none';
  staleDashboard.style.display = 'grid';
  listContainer.innerHTML = '';
  inspectPanel.style.display = 'none';

  staleItems.forEach((item, index) => {
    const div = document.createElement('div');
    div.className = `stale-alert-item`;
    div.setAttribute('data-index', index);
    
    const icon = item.status === 'stale' ? 'alert-triangle' : 'alert-circle';
    const iconColor = item.status === 'stale' ? 'color: var(--warning);' : 'color: var(--danger);';
    
    div.innerHTML = `
      <i data-lucide="${icon}" class="alert-item-icon" style="${iconColor}"></i>
      <div class="alert-item-body">
        <div class="alert-item-header">
          <h4>${item.name}()</h4>
          <span class="pill ${item.status === 'stale' ? 'pill-warning' : 'pill-danger'}">${item.status}</span>
        </div>
        <p class="alert-item-desc">${item.mismatchReason || 'This function has no docstring or JSDoc comments.'}</p>
        <div class="alert-item-meta">
          <span>${item.relativePath}</span> • <span>Line ${item.line}</span>
        </div>
      </div>
    `;

    div.addEventListener('click', () => {
      document.querySelectorAll('.stale-alert-item').forEach(el => el.classList.remove('selected'));
      div.classList.add('selected');
      inspectStaleItem(item);
    });

    listContainer.appendChild(div);
  });
  lucide.createIcons();
}

// Display selected stale item detail for autofixing
async function inspectStaleItem(item) {
  state.selectedStaleItem = item;
  const panel = document.getElementById('inspect-stale-panel');
  panel.style.display = 'flex';

  document.getElementById('inspect-func-name').innerText = `${item.name}()`;
  document.getElementById('inspect-func-file').innerText = item.relativePath;
  document.getElementById('inspect-func-line').innerText = item.line;
  document.getElementById('inspect-func-reason').innerText = item.mismatchReason || 'No inline documentation comments present.';

  // Show status badge
  const pill = panel.querySelector('.pill');
  if (item.status === 'stale') {
    pill.innerText = 'Mismatch Flagged';
    pill.className = 'pill pill-warning';
  } else {
    pill.innerText = 'Undocumented';
    pill.className = 'pill pill-danger';
  }

  // Load implementation lines
  try {
    const response = await fetch('/api/analyze-file', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filePath: item.absolutePath, language: item.ext.substring(1) })
    });
    const data = await response.json();
    
    // Extract block around the function
    const code = data.codeContent || '';
    const lines = code.split('\n');
    const start = Math.max(0, item.line - 6);
    const end = Math.min(lines.length, item.line + 10);
    const codeSnippet = lines.slice(start, end).join('\n');

    document.getElementById('inspect-code-block').innerText = codeSnippet;
  } catch (err) {
    document.getElementById('inspect-code-block').innerText = `Error loading code context: ${err.message}`;
  }
}

// Run AI docstring Autofix back to codebase file
async function runAutofix() {
  const item = state.selectedStaleItem;
  if (!item) return;

  const btn = document.getElementById('btn-autofix');
  const oldText = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = `<i data-lucide="loader" style="animation: spin 1s linear infinite;"></i> Processing Autofix...`;
  lucide.createIcons();

  try {
    const response = await fetch('/api/autofix-doc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filePath: item.absolutePath,
        functionName: item.name,
        mismatchReason: item.mismatchReason,
        apiKey: state.isMockMode ? '' : state.apiKey
      })
    });
    const data = await response.json();

    if (data.error) {
      showToast(data.error, 'danger');
      return;
    }

    showToast(`Autofix successfully applied to ${item.fileName}!`, 'success');
    
    // Re-run directory scan to sync state
    const repoPath = document.getElementById('repo-path-input').value.trim();
    if (repoPath) {
      await runDirectoryScan(repoPath);
    }
  } catch (err) {
    showToast(`Autofix error: ${err.message}`, 'danger');
  } finally {
    btn.disabled = false;
    btn.innerHTML = oldText;
    lucide.createIcons();
  }
}

// Utility: Markdown simple client renderer
function renderMarkdown(md) {
  if (!md) return '';
  let html = md;

  // Escape HTML characters to protect against XSS
  html = html
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  // Pre blocks (```lang ... ```)
  const preRegex = /&lt;!--\s*slide\s*--&gt;/g; // Ignore slides
  const codeBlockRegex = /&lt;!--.*?--&gt;/g; 

  // Format code blocks
  html = html.replace(/```(\w*)\n([\s\S]*?)```/g, (match, lang, code) => {
    return `<pre><code class="language-${lang}">${code.trim()}</code></pre>`;
  });

  // Inline code (`code`)
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');

  // Headings
  html = html.replace(/^# (.*?)$/gm, '<h1>$1</h1>');
  html = html.replace(/^## (.*?)$/gm, '<h2>$1</h2>');
  html = html.replace(/^### (.*?)$/gm, '<h3>$1</h3>');
  html = html.replace(/^#### (.*?)$/gm, '<h4>$1</h4>');

  // Bold (**bold**)
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

  // Horizontal Rule
  html = html.replace(/^---$/gm, '<hr>');

  // Unordered list
  html = html.replace(/^\s*-\s+(.*?)$/gm, '<li>$1</li>');
  // Wrap list tags
  html = html.replace(/(<li>[\s\S]*?<\/li>)/g, (match) => {
    return `<ul>${match}</ul>`;
  });
  // Clean adjacent lists
  html = html.replace(/<\/ul>\s*<ul>/g, '');

  // Line breaks for remaining text
  html = html.replace(/^(?!<h|<li|<ul|<ol|<pre|<hr|<\/?code)(.*?)$/gm, '<p>$1</p>');
  html = html.replace(/<p><\/p>/g, '');

  return html;
}

// Utility: Export functionalities
function exportDocs(format) {
  const content = document.getElementById('live-output-preview').innerText;
  if (!content || content.startsWith('Generated docs will be')) {
    showToast('No generated documentation to export.', 'warning');
    return;
  }
  
  if (format === 'markdown') {
    downloadBlob(content, 'api_documentation.md', 'text/markdown');
  } else if (format === 'html') {
    const rawHtml = document.getElementById('live-output-preview').innerHTML;
    const styledHtml = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Exported Documentation</title>
        <style>
          body { font-family: sans-serif; line-height: 1.6; color: #333; max-width: 800px; margin: 40px auto; padding: 0 20px; }
          pre { background: #f4f4f4; padding: 15px; border-radius: 5px; overflow-x: auto; }
          code { font-family: monospace; background: #eee; padding: 2px 4px; border-radius: 3px; }
          h1, h2, h3 { border-bottom: 1px solid #ddd; padding-bottom: 8px; }
          table { width: 100%; border-collapse: collapse; margin-top: 15px; }
          th, td { padding: 10px; border: 1px solid #ddd; text-align: left; }
          th { background: #f9f9f9; }
        </style>
      </head>
      <body>
        ${rawHtml}
      </body>
      </html>
    `;
    downloadBlob(styledHtml, 'api_documentation.html', 'text/html');
  }
}

function exportDiffDocs() {
  const content = document.getElementById('diff-output-preview').innerText;
  if (!content || content.startsWith('Analyze Git changes')) {
    showToast('No generated diff-docs to export.', 'warning');
    return;
  }
  downloadBlob(content, 'diff_documentation_updates.md', 'text/markdown');
}

function downloadBlob(content, filename, contentType) {
  const blob = new Blob([content], { type: contentType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// Utility: password visibility toggle
window.togglePasswordVisibility = function(inputId) {
  const input = document.getElementById(inputId);
  const icon = document.getElementById(`${inputId}-eye`);
  if (input.type === 'password') {
    input.type = 'text';
    icon.setAttribute('data-lucide', 'eye-off');
  } else {
    input.type = 'password';
    icon.setAttribute('data-lucide', 'eye');
  }
  lucide.createIcons();
};

// Utility: Toast notifications
function showToast(message, type = 'info') {
  const toast = document.getElementById('toast');
  const toastText = document.getElementById('toast-message');
  const toastIcon = document.getElementById('toast-icon');

  toastText.innerText = message;
  toast.className = `toast show toast-${type}`;

  const iconName = type === 'success' ? 'check-circle' : type === 'warning' ? 'alert-triangle' : type === 'danger' ? 'x-circle' : 'info';
  toastIcon.setAttribute('data-lucide', iconName);
  lucide.createIcons();

  setTimeout(() => {
    toast.classList.remove('show');
  }, 4000);
}

// Utility: animation counter helper
function animateCounter(id, targetVal) {
  const el = document.getElementById(id);
  let currentVal = 0;
  const step = Math.ceil(targetVal / 30) || 1;
  const timer = setInterval(() => {
    currentVal += step;
    if (currentVal >= targetVal) {
      el.innerText = targetVal;
      clearInterval(timer);
    } else {
      el.innerText = currentVal;
    }
  }, 20);
}

function showLoader(show) {
  const scanBtn = document.getElementById('btn-scan');
  if (show) {
    scanBtn.disabled = true;
    scanBtn.innerHTML = `<i data-lucide="loader" style="animation: spin 1s linear infinite;"></i> Scanning...`;
  } else {
    scanBtn.disabled = false;
    scanBtn.innerHTML = `<i data-lucide="search"></i> Scan Directory`;
  }
  lucide.createIcons();
}
