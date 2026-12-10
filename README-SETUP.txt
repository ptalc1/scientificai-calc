# Economics AI Solver — setup

## Included files
- `index.html`: mobile-friendly calculator and AI tutor.
- `worker.js`: Cloudflare Worker API proxy. It keeps your provider API key off the public website.

## Important
GitHub Pages only hosts static files. It cannot safely store an AI API key or run a private server. This project uses:
- GitHub Pages for the website (free static hosting).
- Cloudflare Workers for the API proxy (free tier may be sufficient for light use; check current limits).
- OpenRouter for AI access. Model/API usage may cost money; check the provider's current pricing and free model availability.

## 1. Configure the AI provider
1. Create an OpenRouter account and generate an API key.
2. In Cloudflare, create a Worker and paste the contents of `worker.js`.
3. In Worker Settings → Variables and Secrets, add:
   - Secret: `OPENROUTER_API_KEY` = your private OpenRouter key.
   - Variable: `AI_MODEL` = a model available to your OpenRouter account that supports image input, for example `openai/gpt-4o-mini`. You can change this to another supported vision model.
   - Variable: `ALLOWED_ORIGIN` = your exact GitHub Pages origin, for example `https://YOUR-USERNAME.github.io`. For a project site, the origin is still `https://YOUR-USERNAME.github.io`, not the `/repository` path.
   - Optional variable: `SITE_URL` = your website URL.
4. Deploy the Worker. Suppose its URL is `https://your-worker.workers.dev`.

## 2. Connect the website to your Worker
In `index.html`, find:
`fetch("/api/chat",`
Replace it with:
`fetch("https://your-worker.workers.dev/api/chat",`
Use your actual Worker URL. Save the file.

## 3. Publish on GitHub Pages
1. Create or open your GitHub repository.
2. Upload `index.html` to the repository root.
3. Enable Settings → Pages → Deploy from a branch → `main` → `/ (root)`.
4. Open the published GitHub Pages URL.

## Supported attachments
- Images: sent to the AI model (choose a model that supports vision).
- PDF: extracts selectable text from up to 30 pages in the browser.
- DOCX, TXT and CSV: extracts text in the browser.
- Scanned PDFs may have no selectable text; upload page images for OCR/visual reading instead.

## Security and accuracy
- Never paste your API key into `index.html`, GitHub, or a public repository.
- Add usage limits / rate limiting before sharing the website publicly. Otherwise other people may use your Worker and consume your API quota.
- AI can make mistakes. Verify important exam calculations, statistical conclusions and citations.
- This is a tutor, not a guarantee that every possible question will be answered correctly.
