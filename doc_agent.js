const fs = require('fs');
const path = require('path');
const https = require('https');

// Helper to make HTTPS requests (used for calling Gemini API)
function makeHttpRequest(url, method, headers, postData) {
  return new Promise((resolve, reject) => {
    const parsedUrl = new URL(url);
    const options = {
      hostname: parsedUrl.hostname,
      port: parsedUrl.port || 443,
      path: parsedUrl.pathname + parsedUrl.search,
      method: method,
      headers: headers
    };

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => {
        data += chunk;
      });
      res.on('end', () => {
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          body: data
        });
      });
    });

    req.on('error', (err) => {
      reject(err);
    });

    if (postData) {
      req.write(postData);
    }
    req.end();
  });
}

/**
 * Parses Python files to extract structural elements (classes, functions),
 * docstrings, and match signatures.
 */
function parsePython(content) {
  const items = [];
  const lines = content.split(/\r?\n/);
  
  // Regexes
  const classRegex = /^\s*class\s+(\w+)(?:\(([^)]+)\))?:/i;
  const defRegex = /^(\s*)def\s+(\w+)\s*\(([^)]*)\)(?:\s*->\s*([^:]+))?:/i;

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    
    // Check class
    const classMatch = line.match(classRegex);
    if (classMatch) {
      const name = classMatch[1];
      const inherits = classMatch[2] ? classMatch[2].trim() : 'object';
      
      // Look for docstring immediately following
      let docstring = '';
      let nextLineIndex = i + 1;
      while (nextLineIndex < lines.length && lines[nextLineIndex].trim() === '') {
        nextLineIndex++;
      }
      
      if (nextLineIndex < lines.length) {
        const nextLine = lines[nextLineIndex].trim();
        if (nextLine.startsWith('"""') || nextLine.startsWith("'''")) {
          const quoteChar = nextLine.substring(0, 3);
          let docLines = [];
          let currentDocLine = lines[nextLineIndex];
          
          if (currentDocLine.includes(quoteChar) && currentDocLine.split(quoteChar).length - 1 >= 2) {
            // Single-line docstring
            const match = currentDocLine.match(new RegExp(`${quoteChar}([\\s\\S]*?)${quoteChar}`));
            docstring = match ? match[1].trim() : '';
          } else {
            // Multi-line docstring
            docLines.push(currentDocLine.replace(quoteChar, ''));
            let foundEnd = false;
            nextLineIndex++;
            while (nextLineIndex < lines.length) {
              const dl = lines[nextLineIndex];
              if (dl.includes(quoteChar)) {
                docLines.push(dl.substring(0, dl.indexOf(quoteChar)));
                foundEnd = true;
                break;
              } else {
                docLines.push(dl);
              }
              nextLineIndex++;
            }
            docstring = docLines.join('\n').trim();
          }
        }
      }

      items.push({
        type: 'class',
        name: name,
        extends: inherits,
        docstring: docstring,
        line: i + 1
      });
      i++;
      continue;
    }

    // Check function
    const defMatch = line.match(defRegex);
    if (defMatch) {
      const indent = defMatch[1];
      const name = defMatch[2];
      const rawParams = defMatch[3];
      const returnType = defMatch[4] ? defMatch[4].trim() : 'Any';
      
      // Parse parameters (ignoring self, cls, type annotations)
      const params = rawParams.split(',')
        .map(p => p.trim())
        .filter(p => p.length > 0 && p !== 'self' && p !== 'cls')
        .map(p => {
          // split by ':' for type annotation or '=' for default value
          const cleanName = p.split(':')[0].split('=')[0].trim();
          const hasDefault = p.includes('=');
          const typeMatch = p.split(':')[1];
          const type = typeMatch ? typeMatch.split('=')[0].trim() : 'Any';
          return { name: cleanName, type, hasDefault };
        });

      // Find docstring
      let docstring = '';
      let nextLineIndex = i + 1;
      while (nextLineIndex < lines.length && lines[nextLineIndex].trim() === '') {
        nextLineIndex++;
      }
      
      if (nextLineIndex < lines.length) {
        const nextLine = lines[nextLineIndex].trim();
        if (nextLine.startsWith('"""') || nextLine.startsWith("'''")) {
          const quoteChar = nextLine.substring(0, 3);
          let docLines = [];
          let currentDocLine = lines[nextLineIndex];
          
          if (currentDocLine.includes(quoteChar) && currentDocLine.split(quoteChar).length - 1 >= 2) {
            const match = currentDocLine.match(new RegExp(`${quoteChar}([\\s\\S]*?)${quoteChar}`));
            docstring = match ? match[1].trim() : '';
          } else {
            docLines.push(currentDocLine.replace(quoteChar, ''));
            let foundEnd = false;
            nextLineIndex++;
            while (nextLineIndex < lines.length) {
              const dl = lines[nextLineIndex];
              if (dl.includes(quoteChar)) {
                docLines.push(dl.substring(0, dl.indexOf(quoteChar)));
                foundEnd = true;
                break;
              } else {
                docLines.push(dl);
              }
              nextLineIndex++;
            }
            docstring = docLines.join('\n').trim();
          }
        }
      }

      // Check if docstring lists the arguments
      let status = 'documented';
      let mismatchReason = '';
      const docParams = [];
      
      if (!docstring) {
        status = 'undocumented';
      } else {
        // Extract parameter references from docstring
        // Matches Sphinx (:param name:), Google (Args:\n  name:), or Numpy formats
        const docLines = docstring.split('\n');
        
        // Google / Sphinx patterns
        for (const dl of docLines) {
          const sphinxMatch = dl.match(/:param\s+(\w+):/);
          if (sphinxMatch) {
            docParams.push(sphinxMatch[1]);
          } else {
            const googleMatch = dl.match(/^\s*(\w+)\s*\([^)]*\)\s*:/) || dl.match(/^\s*(\w+)\s*:/);
            // Verify it's not a generic word like 'Returns', 'Raises', etc.
            if (googleMatch) {
              const word = googleMatch[1].trim();
              const lowerWord = word.toLowerCase();
              const skipWords = ['returns', 'raises', 'yields', 'note', 'warning', 'example', 'args', 'parameters'];
              if (!skipWords.includes(lowerWord)) {
                docParams.push(word);
              }
            }
          }
        }

        // Compare actual params with documented params
        if (params.length > 0) {
          if (docParams.length === 0) {
            status = 'stale';
            mismatchReason = 'Parameters are not documented in the docstring.';
          } else {
            const missingInDoc = params.filter(p => !docParams.includes(p.name));
            const extraInDoc = docParams.filter(dp => !params.some(p => p.name === dp));
            
            if (missingInDoc.length > 0 || extraInDoc.length > 0) {
              status = 'stale';
              mismatchReason = [];
              if (missingInDoc.length > 0) {
                mismatchReason.push(`Missing documentation for parameter(s): ${missingInDoc.map(p => `'${p.name}'`).join(', ')}`);
              }
              if (extraInDoc.length > 0) {
                mismatchReason.push(`Documented parameter(s) do not exist in signature: ${extraInDoc.map(p => `'${p}'`).join(', ')}`);
              }
              mismatchReason = mismatchReason.join('; ');
            }
          }
        }
      }

      items.push({
        type: 'function',
        name: name,
        params: params,
        returnType: returnType,
        docstring: docstring,
        status: status,
        mismatchReason: mismatchReason,
        line: i + 1
      });
    }

    i++;
  }

  return items;
}

/**
 * Parses JavaScript/TypeScript files to extract structural elements (classes, functions),
 * JSDocs, and match signatures.
 */
function parseJS(content) {
  const items = [];
  const lines = content.split(/\r?\n/);
  
  // We can scan lines and match blocks
  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();

    // Check if line contains a standard function, arrow function or class method, and if it has a preceding JSDoc comment
    let isJSDocStart = false;
    let jsdocLines = [];
    let jsdocStartLine = i;
    
    // Look backward or check if we are reading a comment block
    if (line.startsWith('/**')) {
      isJSDocStart = true;
      jsdocStartLine = i;
      let j = i;
      while (j < lines.length) {
        const jl = lines[j].trim();
        jsdocLines.push(lines[j]);
        if (jl.endsWith('*/')) {
          i = j + 1; // move main index past jsdoc
          break;
        }
        j++;
      }
    }

    if (i >= lines.length) break;

    const codeLine = lines[i].trim();
    const nextLine = lines[i];

    // Functions/Method patterns
    const classMatch = codeLine.match(/class\s+(\w+)(?:\s+extends\s+(\w+))?/);
    const standardFnMatch = codeLine.match(/(?:async\s+)?function\s+(\w+)\s*\(([^)]*)\)/);
    const arrowFnMatch = codeLine.match(/(?:export\s+)?(?:const|let|var)\s+(\w+)\s*=\s*(?:async\s*)?\(([^)]*)\)\s*=>/);
    const methodMatch = codeLine.match(/^(\w+)\s*\(([^)]*)\)\s*\{/) || codeLine.match(/^(?:async\s+)(\w+)\s*\(([^)]*)\)\s*\{/);

    const docstring = isJSDocStart ? jsdocLines.join('\n') : '';

    if (classMatch) {
      const name = classMatch[1];
      const extendsClass = classMatch[2] || 'none';
      items.push({
        type: 'class',
        name: name,
        extends: extendsClass,
        docstring: docstring,
        line: jsdocStartLine + 1
      });
    } else if (standardFnMatch || arrowFnMatch || methodMatch) {
      const match = standardFnMatch || arrowFnMatch || methodMatch;
      const name = match[1];
      const rawParams = match[2];
      
      // Filter out empty params
      const params = rawParams.split(',')
        .map(p => p.trim())
        .filter(p => p.length > 0)
        .map(p => {
          // Extract TS type if present (e.g. param: string)
          const parts = p.split(':');
          const cleanName = parts[0].split('=')[0].trim();
          const hasDefault = p.includes('=');
          const type = parts[1] ? parts[1].split('=')[0].trim() : 'any';
          return { name: cleanName, type, hasDefault };
        });

      let status = 'documented';
      let mismatchReason = '';
      const docParams = [];

      if (!docstring) {
        status = 'undocumented';
      } else {
        // Parse @param {type} paramName description
        const docLines = docstring.split('\n');
        for (const dl of docLines) {
          const paramMatch = dl.match(/@param\s+(?:\{[^}]+\}\s+)?(\w+)/) || dl.match(/@param\s+(\w+)/);
          if (paramMatch) {
            docParams.push(paramMatch[1]);
          }
        }

        if (params.length > 0) {
          if (docParams.length === 0) {
            status = 'stale';
            mismatchReason = 'Parameters are not documented in the JSDoc block.';
          } else {
            const missingInDoc = params.filter(p => !docParams.includes(p.name));
            const extraInDoc = docParams.filter(dp => !params.some(p => p.name === dp));
            
            if (missingInDoc.length > 0 || extraInDoc.length > 0) {
              status = 'stale';
              mismatchReason = [];
              if (missingInDoc.length > 0) {
                mismatchReason.push(`Missing documentation for parameter(s): ${missingInDoc.map(p => `'${p.name}'`).join(', ')}`);
              }
              if (extraInDoc.length > 0) {
                mismatchReason.push(`Documented parameter(s) do not exist in signature: ${extraInDoc.map(p => `'${p}'`).join(', ')}`);
              }
              mismatchReason = mismatchReason.join('; ');
            }
          }
        }
      }

      items.push({
        type: 'function',
        name: name,
        params: params,
        returnType: 'any',
        docstring: docstring,
        status: status,
        mismatchReason: mismatchReason,
        line: isJSDocStart ? jsdocStartLine + 1 : i + 1
      });
    }

    i++;
  }

  return items;
}

/**
 * Scans local directory structures recursively, ignoring standard directories.
 */
function scanDirectory(dirPath) {
  const result = [];
  const ignores = ['node_modules', '.git', 'dist', 'build', '.gemini', 'package-lock.json'];

  function walk(currentDir) {
    if (!fs.existsSync(currentDir)) return;
    const files = fs.readdirSync(currentDir);
    for (const file of files) {
      if (ignores.includes(file)) continue;
      const fullPath = path.join(currentDir, file);
      const stat = fs.statSync(fullPath);
      if (stat.isDirectory()) {
        walk(fullPath);
      } else {
        const ext = path.extname(file).toLowerCase();
        if (['.js', '.ts', '.py'].includes(ext)) {
          result.push({
            name: file,
            relativePath: path.relative(dirPath, fullPath),
            absolutePath: fullPath,
            ext: ext
          });
        }
      }
    }
  }

  walk(dirPath);
  return result;
}

/**
 * Core call to Google Gemini API
 */
async function callGemini(prompt, apiKey) {
  // If no apiKey is set, return a rejection or prompt instructions.
  if (!apiKey) {
    throw new Error('Gemini API key is required. Please check your config or Settings tab.');
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;
  const payload = JSON.stringify({
    contents: [
      {
        parts: [
          {
            text: prompt
          }
        ]
      }
    ],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: "text/plain"
    }
  });

  const headers = {
    'Content-Type': 'application/json'
  };

  try {
    const response = await makeHttpRequest(url, 'POST', headers, payload);
    if (response.statusCode !== 200) {
      throw new Error(`Gemini API returned status ${response.statusCode}: ${response.body}`);
    }
    const json = JSON.parse(response.body);
    if (json.candidates && json.candidates[0] && json.candidates[0].content && json.candidates[0].content.parts[0]) {
      return json.candidates[0].content.parts[0].text;
    } else {
      throw new Error(`Invalid response structure from Gemini API: ${response.body}`);
    }
  } catch (error) {
    throw new Error(`Error communicating with Gemini API: ${error.message}`);
  }
}

// Pre-canned mock docs for standard demos (to ensure "wow" effect instantly when offline or API key isn't provided)
const mockDocs = {
  python: {
    dev: `# API Reference: User Authentication System (\`auth.py\`)

This module provides comprehensive methods for managing user logins, secure password hashing, and active session tokens.

## Class: \`AuthService\`

The core service class containing security methods.

### Methods

#### \`hash_password(self, password: str, rounds: int = 12) -> str\`
Hashes a plain-text password using the bcrypt algorithm with a specified complexity work factor.

**Parameters:**
- \`password\` (*str*): The plain-text password to hash.
- \`rounds\` (*int*, default=12): The log rounds for hashing complexity. Higher is more secure but slower.

**Returns:**
- \`str\`: The hashed password as a salt-prefixed secure string.

---

#### \`verify_credentials(self, username: str, password_hash: str) -> bool\`
Validates user identity by checking database credentials.

**Parameters:**
- \`username\` (*str*): The unique username.
- \`password_hash\` (*str*): Database password hash.

**Returns:**
- \`bool\`: \`True\` if authentic, else \`False\`.`,
    
    plain: `# Plain-English Summary: Login Security Panel (\`auth.py\`)

## What this code does
This script acts as the digital security guard for user logins. Its primary purpose is to protect user accounts by securing their passwords and verifying their identity when logging in.

## Key Features explained
- **Password Shielding (Hashing)**: Instead of storing passwords in plain text, it locks them with a high-grade mathematical scrambling system (bcrypt). This makes it virtually impossible for attackers to read passwords even if they breach the database.
- **Identity Check (Verification)**: When a user logs in, it safely compares their newly entered password against the scrambled password on file.

## Why this matters for Product Teams
This logic guarantees compliance with security standards (OWASP) and ensures that we protect user privacy without slowing down the active system.`,

    staleFix: `def hash_password(self, password: str, rounds: int = 12) -> str:
    """Hashes a plain-text password using bcrypt.

    Args:
        password: The plain-text password to hash.
        rounds: The log rounds for hashing complexity. Default is 12.

    Returns:
        str: The hashed password string.
    """`
  },
  js: {
    dev: `# API Reference: Payment Processing Controller (\`payments.js\`)

Controller handling client checkouts, Stripe webhook captures, and email receipt triggers.

## Functions

#### \`processPayment(userId, amount, currency = 'USD')\`
Initiates a billing transaction on Stripe and records database logs.

**Parameters:**
- \`userId\` (*string*): The unique MongoDB ID of the user.
- \`amount\` (*number*): The total amount to charge in the lowest currency unit (e.g. cents).
- \`currency\` (*string*, default='USD'): ISO 3-letter currency code.

**Returns:**
- \`Promise<Object>\`: Checkout object containing transaction status and reference ID.`,

    plain: `# Plain-English Summary: Payments Hub (\`payments.js\`)

## What this code does
This code processes payments when users check out. It talks to Stripe, processes the credit card charges, handles logs, and triggers confirmation emails.

## Key Rules
- Charges must be positive numbers.
- Defaults to USD transaction routing.
- Automatically sends confirmation receipts to the purchaser's email.`,

    staleFix: `/**
 * Process a transaction on the Stripe payment processor.
 * @param {string} userId The customer's database identifier
 * @param {number} amount Total charge in cents
 * @param {string} currency ISO currency code, defaults to 'USD'
 * @returns {Promise<Object>} The Stripe API charge transaction response
 */
function processPayment(userId, amount, currency = 'USD') {`
  }
};

module.exports = {
  parsePython,
  parseJS,
  scanDirectory,
  callGemini,
  mockDocs
};
