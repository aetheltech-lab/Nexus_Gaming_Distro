const fs = require('fs');
const path = require('path');
const { app } = require('electron');

function getVaultPath() {
  const vaultPath = path.join(app.getPath('documents'), 'NEXUS AI SAVES');
  if (!fs.existsSync(vaultPath)) fs.mkdirSync(vaultPath, { recursive: true });
  return path.join(vaultPath, 'vector_memory.json');
}

// ⚡ CORE MATHEMATICS: Cosine Similarity Engine
function cosineSimilarity(vecA, vecB) {
  if (!Array.isArray(vecA) || !Array.isArray(vecB) || vecA.length !== vecB.length) return 0;
  let dotProduct = 0.0;
  let normA = 0.0;
  let normB = 0.0;
  for (let i = 0; i < vecA.length; i++) {
    dotProduct += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

// ⚡ EMBEDDING ENGINE: Translates text into high-dimensional vectors
async function getEmbedding(text, apiKey) {
  if (!apiKey) throw new Error('API Key missing for Vector Memory.');

  const candidateModels = ['gemini-embedding-001', 'text-embedding-004'];
  let lastError = 'Embedding generation failed.';

  for (const modelId of candidateModels) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:embedContent`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': String(apiKey).trim()
      },
      body: JSON.stringify({
        model: `models/${modelId}`,
        content: { parts: [{ text: String(text || '') }] }
      })
    });

    const data = await response.json();
    if (!data.error && data.embedding?.values) {
      return data.embedding.values;
    }
    lastError = data.error?.message || `HTTP ${response.status}`;
  }
  throw new Error(lastError);
}

// ⚡ WRITE TO MEMORY
async function remember(concept, apiKey) {
  try {
    const memoryFile = getVaultPath();
    const vector = await getEmbedding(concept, apiKey);

    let memories = [];
    if (fs.existsSync(memoryFile)) {
      memories = JSON.parse(fs.readFileSync(memoryFile, 'utf8'));
      if (!Array.isArray(memories)) memories = [];
    }

    memories.push({
      id: Date.now().toString(),
      timestamp: new Date().toISOString(),
      text: String(concept || ''),
      vector
    });

    fs.writeFileSync(memoryFile, JSON.stringify(memories, null, 2), 'utf8');
    return { success: true, message: 'Memory successfully vectorized and stored.' };
  } catch (error) {
    console.error('[MEMORY_CORE_ERROR]', error);
    return { success: false, error: error.message };
  }
}

function readMemories() {
  try {
    const memoryFile = getVaultPath();
    if (!fs.existsSync(memoryFile)) return [];
    const parsed = JSON.parse(fs.readFileSync(memoryFile, 'utf8'));
    if (!Array.isArray(parsed)) return [];
    return parsed.map(({ id, timestamp, text }) => ({ id, timestamp, text }));
  } catch (error) {
    console.error('[MEMORY_CORE_READ_ERROR]', error);
    return [];
  }
}

function deleteMemory(id) {
  try {
    const memoryFile = getVaultPath();
    if (!fs.existsSync(memoryFile)) return { success: true, memories: [] };
    let parsed = JSON.parse(fs.readFileSync(memoryFile, 'utf8'));
    if (!Array.isArray(parsed)) parsed = [];
    parsed = parsed.filter((m) => String(m.id) !== String(id));
    fs.writeFileSync(memoryFile, JSON.stringify(parsed, null, 2), 'utf8');
    return {
      success: true,
      memories: parsed.map(({ id: mId, timestamp, text }) => ({ id: mId, timestamp, text }))
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

// ⚡ SEARCH MEMORY (RAG)
async function searchSemanticMemory(query, apiKey, topK = 3) {
  try {
    const memoryFile = getVaultPath();
    if (!fs.existsSync(memoryFile)) return 'Memory vault is currently empty.';

    const memories = JSON.parse(fs.readFileSync(memoryFile, 'utf8'));
    if (!Array.isArray(memories) || memories.length === 0) return 'Memory vault is currently empty.';

    const queryVector = await getEmbedding(query, apiKey);

    const scoredMemories = memories.map((mem) => ({
      text: mem.text,
      timestamp: mem.timestamp,
      score: cosineSimilarity(queryVector, mem.vector)
    }));

    scoredMemories.sort((a, b) => b.score - a.score);
    const relevant = scoredMemories.filter((m) => m.score > 0.4).slice(0, topK);

    if (relevant.length === 0) return `No relevant memories found for "${query}".`;

    const results = relevant
      .map((m) => `[${new Date(m.timestamp).toLocaleDateString()}] ${m.text}`)
      .join('\n');
    return `Relevant semantic memories retrieved:\n${results}`;
  } catch (error) {
    console.error('[MEMORY_CORE_ERROR]', error);
    return `System failed to search memory: ${error.message}`;
  }
}

function init() {
  console.log('[MEMORY_CORE] Vector System Initialized.');
}
function getSystemContext() {
  return 'Vector Memory Subsystem: ONLINE';
}
function updateIdentity() {}

module.exports = {
  init,
  remember,
  readMemories,
  deleteMemory,
  searchSemanticMemory,
  getSystemContext,
  updateIdentity
};
