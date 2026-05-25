const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const dotenv = require('dotenv');
const { parsePython, parseJS, scanDirectory, callGemini, mockDocs } = require('./doc_agent');

// Load environment variables if available
dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
// Serve static frontend files from 'public' folder
app.use(express.static(path.join(__dirname, 'public')));

// Root route redirects to dashboard
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

/**
 * API: Scan Local Codebase Directory
 * POST /api/scan
 * Body: { dirPath }
 */
app.post('/api/scan', (req, res) => {
  const { dirPath } = req.body;
  if (!dirPath) {
    return res.status(400).json({ error: 'Directory path is required.' });
  }

  // Support absolute paths
  let targetPath = path.resolve(dirPath);
  if (!fs.existsSync(targetPath)) {
    // If not found, check if it is relative to workspace root
    const relativeCheck = path.join(__dirname, dirPath);
    if (fs.existsSync(relativeCheck)) {
      targetPath = relativeCheck;
    } else {
      return res.status(404).json({ error: `Directory not found: ${dirPath}` });
    }
  }

  try {
    const files = scanDirectory(targetPath);
    
    // Perform high-level scan of files to compute codebase health score
    let totalFuncs = 0;
    let documentedFuncs = 0;
    let staleFuncs = 0;
    let undocumentedFuncs = 0;
    const fileAnalysisSummary = [];

    for (const file of files) {
      const content = fs.readFileSync(file.absolutePath, 'utf8');
      let analysis = [];
      if (file.ext === '.py') {
        analysis = parsePython(content);
      } else if (['.js', '.ts'].includes(file.ext)) {
        analysis = parseJS(content);
      }
      
      const functions = analysis.filter(item => item.type === 'function');
      totalFuncs += functions.length;
      
      const doc = functions.filter(f => f.status === 'documented').length;
      const stale = functions.filter(f => f.status === 'stale').length;
      const undoc = functions.filter(f => f.status === 'undocumented').length;

      documentedFuncs += doc;
      staleFuncs += stale;
      undocumentedFuncs += undoc;

      fileAnalysisSummary.push({
        name: file.name,
        relativePath: file.relativePath,
        absolutePath: file.absolutePath,
        ext: file.ext,
        totalFunctions: functions.length,
        documentedCount: doc,
        staleCount: stale,
        undocumentedCount: undoc,
        issues: functions.filter(f => f.status !== 'documented')
      });
    }

    const healthScore = totalFuncs > 0 
      ? Math.round((documentedFuncs / totalFuncs) * 100) 
      : 100;

    res.json({
      success: true,
      scannedDirectory: targetPath,
      filesCount: files.length,
      health: {
        score: healthScore,
        totalFunctions: totalFuncs,
        documented: documentedFuncs,
        stale: staleFuncs,
        undocumented: undocumentedFuncs
      },
      files: fileAnalysisSummary
    });
  } catch (error) {
    res.status(500).json({ error: `Failed to scan directory: ${error.message}` });
  }
});

/**
 * API: Analyze Single File Content or Path
 * POST /api/analyze-file
 * Body: { code, filePath, language }
 */
app.post('/api/analyze-file', (req, res) => {
  let { code, filePath, language } = req.body;

  if (filePath && !code) {
    try {
      if (fs.existsSync(filePath)) {
        code = fs.readFileSync(filePath, 'utf8');
        if (!language) {
          language = path.extname(filePath).substring(1);
        }
      } else {
        return res.status(404).json({ error: 'File path not found.' });
      }
    } catch (e) {
      return res.status(500).json({ error: `Failed to read file: ${e.message}` });
    }
  }

  if (!code) {
    return res.status(400).json({ error: 'Code content or file path is required.' });
  }

  // Detect language from extension or simple heuristics if missing
  const lang = (language || 'js').toLowerCase();
  let analysis = [];

  if (lang === 'py' || lang === 'python') {
    analysis = parsePython(code);
  } else {
    analysis = parseJS(code);
  }

  res.json({
    success: true,
    language: lang,
    analysis: analysis,
    codeContent: code
  });
});

/**
 * API: Generate Technical or Plain English Documentation
 * POST /api/generate-docs
 * Body: { code, language, mode, apiKey }
 */
app.post('/api/generate-docs', async (req, res) => {
  const { code, language, mode, apiKey } = req.body;

  if (!code) {
    return res.status(400).json({ error: 'Code content is required.' });
  }

  const lang = (language || 'javascript').toLowerCase();
  const docMode = mode || 'dev'; // 'dev' or 'plain'

  // Mock / Demo Mode Fallback
  if (!apiKey && !process.env.GEMINI_API_KEY) {
    // Check if code contains words like 'hash_password', 'bcrypt', 'AuthService' -> trigger Python mock
    // if payments/stripe -> trigger JS mock
    const hasAuth = code.includes('hash_password') || code.includes('AuthService') || code.includes('auth');
    const hasPayments = code.includes('processPayment') || code.includes('stripe') || code.includes('pay');
    
    if (hasAuth) {
      return res.json({
        success: true,
        documentation: mockDocs.python[docMode],
        mode: docMode,
        isMocked: true
      });
    } else if (hasPayments) {
      return res.json({
        success: true,
        documentation: mockDocs.js[docMode],
        mode: docMode,
        isMocked: true
      });
    }

    // Default Mock response
    const defaultMock = `# Documentation Summary (${lang})
    
## Overview
This code exports custom routines for general utility processing.

### Modules & Classes
- Matches default export configuration.

*Note: You are currently running in **Demo Mode** without a Gemini API Key. Paste the sample code files in the repository directory, or add a Gemini API Key in the Settings tab to generate live, precise docs for any custom code.*`;

    return res.json({
      success: true,
      documentation: defaultMock,
      mode: docMode,
      isMocked: true
    });
  }

  // Formulate Gemini Prompt
  let prompt = '';
  if (docMode === 'plain') {
    prompt = `You are a technical writer for non-engineers. Explain the following ${lang} code block in plain English.
- Describe what the code does, its main purpose, and its business rules.
- Avoid technical jargon (like stack, heap, AST, regex, etc.).
- Highlight why this logic is important for product teams.
- Keep the writing polished, highly structured in Markdown, and clear.
Here is the code:
\`\`\`${lang}
${code}
\`\`\`
`;
  } else {
    prompt = `You are a developer documentation assistant. Generate complete developer-facing API reference documentation in Markdown format for the following ${lang} code block.
- Format all classes and functions clearly with details on parameters (types, descriptions, defaults) and return values.
- Document any exceptions or errors thrown.
- Keep the design clean, with code blocks and parameters clearly separated.
Here is the code:
\`\`\`${lang}
${code}
\`\`\`
`;
  }

  try {
    const key = apiKey || process.env.GEMINI_API_KEY;
    const responseText = await callGemini(prompt, key);
    res.json({
      success: true,
      documentation: responseText,
      mode: docMode,
      isMocked: false
    });
  } catch (err) {
    res.status(500).json({ error: `AI Generation failed: ${err.message}` });
  }
});

/**
 * API: Parse Diff and list modified areas for documentation updates
 * POST /api/parse-diff
 * Body: { diff }
 */
app.post('/api/parse-diff', (req, res) => {
  const { diff } = req.body;
  if (!diff) {
    return res.status(400).json({ error: 'Diff content is required.' });
  }

  const lines = diff.split(/\r?\n/);
  const changedFiles = [];
  let currentFile = null;
  let currentChanges = [];

  for (const line of lines) {
    if (line.startsWith('diff --git')) {
      if (currentFile) {
        changedFiles.push({ file: currentFile, changes: currentChanges });
      }
      currentChanges = [];
      // Extract file name
      const parts = line.split(' ');
      currentFile = parts[parts.length - 1].replace(/^b\//, '');
    } else if (line.startsWith('+++ b/')) {
      // Alternate way to get name
      currentFile = line.substring(6);
    } else if (line.startsWith('+') && !line.startsWith('+++')) {
      const content = line.substring(1).trim();
      if (content) currentChanges.push({ type: 'added', content });
    } else if (line.startsWith('-') && !line.startsWith('---')) {
      const content = line.substring(1).trim();
      if (content) currentChanges.push({ type: 'removed', content });
    }
  }
  if (currentFile) {
    changedFiles.push({ file: currentFile, changes: currentChanges });
  }

  // Analyze each file's changes to find function references
  const result = changedFiles.map(cf => {
    // Search changes for function definitions
    const functionsAffected = [];
    const pythonDef = /(?:def\s+)(\w+)/;
    const jsDef = /(?:function\s+|const\s+|let\s+)(\w+)\s*=/;
    const jsMethod = /^(\w+)\s*\(/;

    cf.changes.forEach(c => {
      let match = c.content.match(pythonDef) || c.content.match(jsDef) || c.content.match(jsMethod);
      if (match) {
        const name = match[1];
        if (!['if', 'for', 'while', 'switch', 'catch', 'function'].includes(name) && !functionsAffected.includes(name)) {
          functionsAffected.push(name);
        }
      }
    });

    return {
      fileName: cf.file,
      affectedFunctions: functionsAffected,
      totalChanges: cf.changes.length
    };
  });

  res.json({
    success: true,
    files: result
  });
});

/**
 * API: Generate updated Documentation sections for changed parts (Diff-Aware Update)
 * POST /api/generate-diff-docs
 * Body: { diff, currentDocs, apiKey }
 */
app.post('/api/generate-diff-docs', async (req, res) => {
  const { diff, currentDocs, apiKey } = req.body;
  if (!diff) {
    return res.status(400).json({ error: 'Diff content is required.' });
  }

  if (!apiKey && !process.env.GEMINI_API_KEY) {
    // Return standard mock response for diffs
    const mockDiffDocs = `# API Reference & Updates (Diff-Aware generated)

We detected the following changes and updated the documentation index accordingly:

### Updates in \`auth.py\`
- Added \`rounds\` work factor configuration to \`hash_password\` function.
- Updated API reference for \`hash_password\` to list the new optional parameter.

---

### [UPDATED FUNCTION] \`hash_password(self, password: str, rounds: int = 12) -> str\`
Hashes a plain-text password using the bcrypt algorithm with a specified complexity work factor.

**Parameters:**
- \`password\` (*str*): The plain-text password to hash.
- \`rounds\` (*int*, default=12): The log rounds for hashing complexity. Higher is more secure but slower. *(Updated in this PR)*

**Returns:**
- \`str\`: The hashed password as a salt-prefixed secure string.`;

    return res.json({
      success: true,
      documentation: mockDiffDocs,
      isMocked: true
    });
  }

  const prompt = `You are a diff-aware documentation generator.
I have a Git diff representing changes in a codebase, along with the current documentation for that codebase.
Your goal is to output an updated Markdown documentation file. Only edit or add to the parts that changed in the diff, leaving the rest of the documentation structure intact. Highlight what changed.

Here is the Current Documentation:
"""
${currentDocs || "No existing documentation."}
"""

Here is the Git Diff:
"""
${diff}
"""

Generate the complete, updated documentation. Keep it polished and write directly in Markdown.
`;

  try {
    const key = apiKey || process.env.GEMINI_API_KEY;
    const responseText = await callGemini(prompt, key);
    res.json({
      success: true,
      documentation: responseText,
      isMocked: false
    });
  } catch (err) {
    res.status(500).json({ error: `AI Diff-Generation failed: ${err.message}` });
  }
});

/**
 * API: Autofix stale comments/JSDocs in source files
 * POST /api/autofix-doc
 * Body: { filePath, functionName, mismatchReason, apiKey }
 */
app.post('/api/autofix-doc', async (req, res) => {
  const { filePath, functionName, mismatchReason, apiKey } = req.body;
  if (!filePath || !fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'File path not found or invalid.' });
  }

  try {
    const content = fs.readFileSync(filePath, 'utf8');
    const ext = path.extname(filePath).toLowerCase();

    // Mock check
    if (!apiKey && !process.env.GEMINI_API_KEY) {
      // Perform a mock replacement in code for demo purposes
      let lines = content.split(/\r?\n/);
      let updated = false;

      if (ext === '.py' && functionName === 'hash_password') {
        const target = 'def hash_password(self, password):';
        const targetIndex = lines.findIndex(l => l.includes(target));
        if (targetIndex !== -1) {
          // If there is an existing docstring or comment under, replace it
          lines[targetIndex] = '    def hash_password(self, password, rounds=12):';
          const docstring = `        """Hashes a password with security rounds.
        
        Args:
            password: Plaintext password.
            rounds: Complexity factor. Defaults to 12.
            
        Returns:
            str: bcrypt encrypted hash.
        """`;
          // insert or replace docstring
          if (lines[targetIndex + 1] && lines[targetIndex + 1].includes('"""')) {
            // Find end of docstring
            let endIdx = targetIndex + 2;
            while (endIdx < lines.length && !lines[endIdx].includes('"""')) {
              endIdx++;
            }
            lines.splice(targetIndex + 1, endIdx - targetIndex, docstring);
          } else {
            lines.splice(targetIndex + 1, 0, docstring);
          }
          updated = true;
        }
      } else if (['.js', '.ts'].includes(ext) && functionName === 'processPayment') {
        // Mock replacement JS
        const targetIndex = lines.findIndex(l => l.includes('function processPayment'));
        if (targetIndex !== -1) {
          const newDoc = `/**
 * Process a transaction on the Stripe payment processor.
 * @param {string} userId The customer's database identifier
 * @param {number} amount Total charge in cents
 * @param {string} currency ISO currency code, defaults to 'USD'
 * @returns {Promise<Object>} The Stripe API charge transaction response
 */`;
          // remove preceding JSDoc if any
          let startIdx = targetIndex - 1;
          while (startIdx >= 0 && !lines[startIdx].includes('/**') && lines[startIdx].trim() !== '') {
            startIdx--;
          }
          if (startIdx >= 0 && lines[startIdx].includes('/**')) {
            lines.splice(startIdx, targetIndex - startIdx, newDoc);
          } else {
            lines.splice(targetIndex, 0, newDoc);
          }
          updated = true;
        }
      }

      if (updated) {
        const newCode = lines.join('\n');
        fs.writeFileSync(filePath, newCode, 'utf8');
        return res.json({
          success: true,
          message: `Successfully updated documentation for '${functionName}' in ${path.basename(filePath)}`,
          updatedCode: newCode,
          isMocked: true
        });
      }

      return res.status(400).json({ error: 'Could not auto-apply fix for the specified function in demo mode.' });
    }

    // AI Autofixer logic
    const prompt = `You are a documentation correction bot.
Here is the code of a file:
"""
${content}
"""

The function/method named "${functionName}" has a stale or mismatching documentation block.
Reason for mismatch: "${mismatchReason}"

Please generate the corrected function signature and its associated docstring/JSDoc block.
Make sure all arguments are documented correctly according to the actual code signature.
Your output must contain ONLY the corrected block of code (and its inline documentation comment). Keep the exact indentation. Do not add markdown wrappers around your code block, just output raw text.
`;

    const key = apiKey || process.env.GEMINI_API_KEY;
    const responseText = await callGemini(prompt, key);

    // Replace the code section in the file
    // To make this robust, we can split lines and locate the function declaration
    let lines = content.split(/\r?\n/);
    let targetIndex = -1;
    if (ext === '.py') {
      targetIndex = lines.findIndex(l => l.trim().startsWith(`def ${functionName}`));
    } else {
      targetIndex = lines.findIndex(l => l.includes(`function ${functionName}`) || l.includes(`${functionName} =`) || l.includes(`${functionName}(`));
    }

    if (targetIndex !== -1) {
      // Find and remove the existing docstring/JSDoc above (for JS) or below (for Python)
      if (ext === '.py') {
        let endIdx = targetIndex + 1;
        while (endIdx < lines.length && lines[endIdx].trim() === '') {
          endIdx++;
        }
        if (endIdx < lines.length && (lines[endIdx].trim().startsWith('"""') || lines[endIdx].trim().startsWith("'''"))) {
          const quote = lines[endIdx].trim().substring(0, 3);
          let endDoc = endIdx + 1;
          while (endDoc < lines.length && !lines[endDoc].includes(quote)) {
            endDoc++;
          }
          // Remove from targetIndex to endDoc
          lines.splice(targetIndex, endDoc - targetIndex + 1, responseText);
        } else {
          // No docstring found, replace just the definition line
          lines.splice(targetIndex, 1, responseText);
        }
      } else {
        // JS/TS: remove preceding comment
        let startComment = targetIndex - 1;
        while (startComment >= 0 && lines[startComment].trim() === '') {
          startComment--;
        }
        if (startComment >= 0 && lines[startComment].includes('*/')) {
          let j = startComment;
          while (j >= 0 && !lines[j].includes('/**')) {
            j--;
          }
          if (j >= 0) {
            // Remove from j to targetIndex
            // Let's replace this whole chunk with the AI response
            // We need to check if the response includes the function definition or just the JSDoc
            // If response includes the function, replace both
            lines.splice(j, targetIndex - j + 1, responseText);
          }
        } else {
          // No JSDoc found, replace function line
          lines.splice(targetIndex, 1, responseText);
        }
      }

      const updatedCode = lines.join('\n');
      fs.writeFileSync(filePath, updatedCode, 'utf8');

      res.json({
        success: true,
        message: `Successfully fixed inline documentation for '${functionName}'`,
        updatedCode: updatedCode,
        isMocked: false
      });
    } else {
      res.status(404).json({ error: `Could not locate function ${functionName} in file.` });
    }
  } catch (error) {
    res.status(500).json({ error: `Autofix failed: ${error.message}` });
  }
});

// Start server
app.listen(PORT, () => {
  console.log(`AutoDoc.AI server running on http://localhost:${PORT}`);
});
