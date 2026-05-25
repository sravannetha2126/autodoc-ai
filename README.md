# AutoDoc.AI — Technical Documentation Generator for Developers

AutoDoc.AI is a powerful, developer-centric agentic assistant that automatically parses codebases, reviews inline documentation (JSDocs and Python docstrings), detects stale parameters, and generates multi-audience documentation. 

## 🌟 Key Features

1. **Codebase Scan & Health Indexing**: Scan directories to compute a documentation health score based on fully documented, stale, and undocumented methods.
2. **Stale Doc Finder**: Inspects documentation signatures against actual code definitions. Flags parameter mismatches, renaming, additions, or omissions.
3. **AI Autofix**: Generates updated, matching docstrings and automatically applies modifications back to your local files with one click.
4. **Live Code editor**: Paste any function or module to immediately generate structural Developer API manuals or Plain-English Business summaries.
5. **Diff-Aware Updates**: Paste git diff blocks from PR branches to generate document updates *only* for the affected files and lines.
6. **Multi-Format Export**: Download outputs as clean Markdown or standard styled HTML.
7. **Offline Demo Mode**: Features built-in mock datasets so the application runs immediately without requiring an API key.

---

## 🛠️ Tech Stack & Architecture

- **Backend**: Node.js & Express
- **Frontend**: Single-Page App built with HTML5, ES Modules (Vanilla JS), and modern glassmorphic/dark-mode CSS layout.
- **AI Engine**: Google Gemini API (model `gemini-2.5-flash` or `gemini-2.5-pro` for deep parsing) or fallback mock analyzer.

---

## 🚀 Getting Started

### 1. Installation

Install project dependencies:
```bash
npm install
```

### 2. Run the Application

Start the local dashboard server:
```bash
npm start
```
By default, the server runs on [http://localhost:3000](http://localhost:3000).

### 3. Usage & Configurations

1. **Demo Mode (Default)**: Upon opening the web dashboard, you can scan the pre-configured `./mock_repo` directory, load sample code blocks, or load a sample git diff block. The application will serve pre-canned mock documentation to demonstrate its full suite of capabilities.
2. **Live AI Mode**: Go to the **Settings** tab, toggle to "Live Mode", and paste your **Google Gemini API Key**. You can now scan real local directories, paste any custom codebase script, or run AI autofixes that write directly back to your local files!
