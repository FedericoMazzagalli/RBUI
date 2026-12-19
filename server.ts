import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {GoogleGenAI} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
]);

const EXTENSION_MIME_MAP: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.docx':
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx':
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx':
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.txt': 'text/plain',
};

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please check Settings > Secrets.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {headers: {'User-Agent': 'aistudio-build'}},
  });
}

function resolveMimeType(fileName: string, providedMime?: string): string {
  if (providedMime && ALLOWED_MIME_TYPES.has(providedMime)) {
    return providedMime;
  }
  const ext = path.extname(fileName || '').toLowerCase();
  return EXTENSION_MIME_MAP[ext] || '';
}

const translationCache = new Map<string, Record<string, string>>();

const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English',
  es: 'Spanish',
  fr: 'French',
  de: 'German',
  pt: 'Portuguese',
  it: 'Italian',
  zh: 'Simplified Chinese',
  ja: 'Japanese',
  ko: 'Korean',
  ar: 'Arabic',
  ru: 'Russian',
  hi: 'Hindi',
  fi: 'Finnish',
  sw: 'Swahili',
};

async function startServer() {
  const app = express();
  app.use(express.json({limit: '28mb'}));

  app.post('/api/translate', async (req, res) => {
    try {
      const {targetLang, items} = req.body as {
        targetLang?: string;
        items?: Record<string, string>;
      };

      if (!targetLang || !items || typeof items !== 'object') {
        res.status(400).json({error: 'Missing targetLang or items.'});
        return;
      }

      if (targetLang === 'en') {
        res.json({translations: items});
        return;
      }

      const langName = LANGUAGE_NAMES[targetLang] || targetLang;
      const entries = Object.entries(items).filter(
        ([, val]) => typeof val === 'string' && val.trim().length > 0,
      );
      if (entries.length === 0) {
        res.json({translations: {}});
        return;
      }

      let langCache = translationCache.get(targetLang);
      if (!langCache) {
        langCache = {};
        translationCache.set(targetLang, langCache);
      }

      const missing: Record<string, string> = {};
      const result: Record<string, string> = {};
      for (const [k, v] of entries) {
        const cacheKey = `${k}::${v}`;
        if (langCache[cacheKey]) {
          result[k] = langCache[cacheKey];
        } else {
          missing[k] = v;
        }
      }

      if (Object.keys(missing).length === 0) {
        res.json({translations: result});
        return;
      }

      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: `You are an expert literary game localizer. Translate every string value in the provided JSON object accurately and warmly into natural ${langName}. Preserve exact numbers, currency signs, and proper names (like RBUI, Clara Navarro, Mateo Ruiz, Elena Morales, etc.). Return a JSON object with the exact same keys.`,
        input: JSON.stringify(missing),
        response_format: {
          type: 'text',
          mime_type: 'application/json',
        },
        generation_config: {thinking_level: 'minimal'},
        store: false,
      });

      const raw = interaction.output_text?.trim() || '{}';
      const parsed = JSON.parse(raw) as Record<string, string>;
      for (const [k, origVal] of Object.entries(missing)) {
        const translated =
          typeof parsed[k] === 'string' && parsed[k].trim()
            ? parsed[k].trim()
            : origVal;
        result[k] = translated;
        langCache[`${k}::${origVal}`] = translated;
      }

      res.json({translations: result});
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Translation request failed.';
      console.error('[/api/translate] error:', message);
      res.status(500).json({error: message});
    }
  });

  app.post('/api/analyze-doc', async (req, res) => {
    try {
      const {fileName, mimeType, dataBase64, mode, question, language} =
        req.body as {
          fileName?: string;
          mimeType?: string;
          dataBase64?: string;
          mode?: 'summary' | 'extract' | 'qa';
          question?: string;
          language?: string;
        };

      const targetLanguage =
        (language && LANGUAGE_NAMES[language]) || 'English';

      if (!fileName || !dataBase64) {
        res.status(400).json({error: 'Missing document file or content.'});
        return;
      }

      const cleanMime = resolveMimeType(fileName, mimeType);
      if (!cleanMime) {
        res.status(400).json({
          error:
            'Unsupported file format. Please upload a PDF (.pdf), Word (.docx), Excel (.xlsx), or PowerPoint (.pptx) file.',
        });
        return;
      }

      // Rough base64 byte estimate guard (~18 MB raw)
      if (dataBase64.length > 25_000_000) {
        res
          .status(413)
          .json({error: 'File is too large. Please keep uploads under 18 MB.'});
        return;
      }

      const ai = getGeminiClient();

      if (mode === 'extract') {
        const interaction = await ai.interactions.create({
          model: 'gemini-helium',
          system_instruction: `You are a rigorous civic policy analyst reading an attached document for the RBUI citizen assembly. Extract only facts grounded strictly in the document. Respond in ${targetLanguage}. If a field is not present, state "Not specified" translated into ${targetLanguage}.`,
          input: [
            {
              type: 'document',
              mime_type: cleanMime,
              data: dataBase64,
            },
            {
              type: 'text',
              text: `Extract structured data from this document as JSON matching the schema. Write all text values in ${targetLanguage}.`,
            },
          ],
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                title: {type: 'string', description: 'Document title'},
                theme: {
                  type: 'string',
                  description: 'Primary topic or civic focus',
                },
                keyPoints: {
                  type: 'array',
                  items: {type: 'string'},
                  description: '4 to 6 concise grounded takeaways',
                },
                metrics: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      label: {type: 'string'},
                      value: {type: 'string'},
                    },
                    required: ['label', 'value'],
                  },
                  description: 'Key numbers, timelines, or percentages cited',
                },
                stakeholders: {
                  type: 'array',
                  items: {type: 'string'},
                  description: 'Groups, roles, or archetypes mentioned',
                },
                risks: {
                  type: 'array',
                  items: {type: 'string'},
                  description: 'Challenges, risks, or tensions identified',
                },
              },
              required: ['title', 'theme', 'keyPoints', 'metrics', 'stakeholders', 'risks'],
            },
          },
          store: false,
        });

        const rawJson = interaction.output_text?.trim() || '{}';
        try {
          const parsed = JSON.parse(rawJson);
          res.json({mode: 'extract', data: parsed});
        } catch {
          res.json({mode: 'extract', rawText: rawJson});
        }
        return;
      }

      const promptText =
        mode === 'qa'
          ? `Answer the following question grounded strictly in the attached document "${fileName}". Cite specific slides, pages, or figures when present. Write your answer in ${targetLanguage}. Question: ${String(question || '').trim()}`
          : `Summarize the attached document "${fileName}" for a community citizen assembly. Write the entire summary in ${targetLanguage}. Give: (1) a 2-sentence thesis, (2) 4–6 concise bullet takeaways grounded in exact figures or concepts from the file, and (3) one practical question citizens should debate. Keep it crisp, warm, and factual.`;

      if (mode === 'qa' && !String(question || '').trim()) {
        res.status(400).json({error: 'Please enter a question to ask.'});
        return;
      }

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: `You are a grounded civic policy archivist helping citizens understand attached PDF, Word, Excel, or PowerPoint files. Never fabricate claims absent from the document. Respond cleanly in plain prose or concise bullets in ${targetLanguage}.`,
        input: [
          {
            type: 'document',
            mime_type: cleanMime,
            data: dataBase64,
          },
          {
            type: 'text',
            text: promptText,
          },
        ],
        store: false,
      });

      const answer =
        interaction.output_text?.trim() ||
        'The document was processed, but no text output was returned.';

      res.json({mode: mode || 'summary', text: answer});
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Document analysis failed.';
      console.error('[/api/analyze-doc] error:', message);

      let status = 500;
      let userMessage = message;
      if (/API_KEY_INVALID|PERMISSION_DENIED|403|400/.test(message)) {
        status = 400;
        userMessage = `${message} Check your API key in Settings > Secrets.`;
      } else if (/RESOURCE_EXHAUSTED|429/.test(message)) {
        status = 429;
        userMessage =
          'Rate limit or quota reached. Please wait a moment or check Settings > Secrets.';
      }
      res.status(status).json({error: userMessage});
    }
  });

  if (!IS_PROD) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const transformed = await vite.transformRequest('/@vite/client');
        if (!transformed) {
          next();
          return;
        }
        const patched = transformed.code
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* WebSocket HMR disabled */',
          )
          .replace(
            /await wsTransport\.connect\(handlers\);/g,
            'return; /* WebSocket HMR disabled */',
          );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RBUI server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
