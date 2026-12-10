# Local Ollama setup

The app uses LangChain’s **OpenAI-compatible** client (`ChatOpenAI`, `OpenAIEmbeddings`) pointed at Ollama’s `/v1` API. No OpenAI account is required when `LLM_BASE_URL` targets Ollama.

## 1. Install and start Ollama

- Install from [ollama.com](https://ollama.com).
- Ensure the daemon is running (menu bar app on macOS, or `ollama serve`).

## 2. Pull models

Chat (answers) and embeddings (ingest + search) use **different** model names:

```bash
ollama pull llama3.2
ollama pull nomic-embed-text
```

You can substitute other chat models (`qwen2.5:7b`, `mistral`, etc.) by changing `LLM_MODEL` in `.env`. Smaller models may struggle with **JSON-shaped** answers; prefer capable instruction-tuned models for `/ask`.

## 3. Configure `.env`

```env
LLM_API_KEY=ollama
LLM_BASE_URL=http://127.0.0.1:11434/v1
LLM_MODEL=llama3.2
EMBEDDING_MODEL=nomic-embed-text
```

`LLM_API_KEY` must be **non-empty**; Ollama ignores the value—`ollama` is a common placeholder.

Quick check:

```bash
curl http://127.0.0.1:11434/v1/models
```

## 4. Ingest and run (local Node)

```bash
docker compose up -d qdrant
npm run ingest
# If you changed embedding model or dimension:
npm run ingest -- --recreate-collection
npm run build && npm start
```

## 5. Docker Compose + Ollama on the host

Containers cannot use `127.0.0.1` for the host machine. Use:

```env
LLM_BASE_URL=http://host.docker.internal:11434/v1
```

Copy [`.env.docker.example`](../.env.docker.example) → `.env`, start Ollama on the host, then:

```bash
docker compose up --build -d
docker compose --profile ingest run --rm ingest
```

Compose adds `host.docker.internal` for the `app` and `ingest` services.

## 6. Switching models

Embedding **vector size** depends on the model (e.g. `nomic-embed-text` → 768). After changing `EMBEDDING_MODEL`, re-ingest with:

```bash
npm run ingest -- --recreate-collection
```

## 7. Using OpenAI instead

In `.env`, set `LLM_API_KEY` to your API key, `LLM_BASE_URL=https://api.openai.com/v1`, and OpenAI model names for `LLM_MODEL` / `EMBEDDING_MODEL`. See [`.env.example`](../.env.example).