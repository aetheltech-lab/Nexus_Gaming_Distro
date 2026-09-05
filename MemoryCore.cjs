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
    let dotProduct = 0.0, normA = 0.0, normB = 0.0;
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
    if (!apiKey) throw new Error("API Key missing for Vector Memory.");
    
    // Updated to target the new SOTA gemini-embedding-2 engine
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-2:embedContent?key=${apiKey}`;
    
    const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            model: "models/gemini-embedding-2",
            content: { parts: [{ text: text }] }
        })
    });
    
    const data = await response.json();
    if (data.error) throw new Error(data.error.message);
    return data.embedding.values;
}

// ⚡ WRITE TO MEMORY
async function remember(concept, apiKey) {
    try {
        const memoryFile = getVaultPath();
        console.log(`[MEMORY_CORE] Vectorizing new memory: "${concept}"`);
        
        const vector = await getEmbedding(concept, apiKey);
        
        let memories = [];
        if (fs.existsSync(memoryFile)) {
            memories = JSON.parse(fs.readFileSync(memoryFile, 'utf8'));
        }
        
        memories.push({
            id: Date.now().toString(),
            timestamp: new Date().toISOString(),
            text: concept,
            vector: vector
        });
        
        fs.writeFileSync(memoryFile, JSON.stringify(memories, null, 2), 'utf8');
        return { success: true, message: "Memory successfully vectorized and stored." };
    } catch (error) {
        console.error("[MEMORY_CORE_ERROR]", error);
        return { success: false, error: error.message };
    }
}

// ⚡ SEARCH MEMORY (RAG)
async function searchSemanticMemory(query, apiKey, topK = 3) {
    try {
        const memoryFile = getVaultPath();
        if (!fs.existsSync(memoryFile)) return "Memory vault is currently empty.";
        
        const memories = JSON.parse(fs.readFileSync(memoryFile, 'utf8'));
        if (memories.length === 0) return "Memory vault is currently empty.";
        
        console.log(`[MEMORY_CORE] Searching Vector Space for: "${query}"`);
        const queryVector = await getEmbedding(query, apiKey);
        
        // Calculate mathematical distance for every memory
        const scoredMemories = memories.map(mem => ({
            text: mem.text,
            timestamp: mem.timestamp,
            score: cosineSimilarity(queryVector, mem.vector)
        }));
        
        // Sort descending by highest match
        scoredMemories.sort((a, b) => b.score - a.score);
        
        // Filter out bad matches (Score > 0.4 threshold)
        const relevant = scoredMemories.filter(m => m.score > 0.4).slice(0, topK);
        
        if (relevant.length === 0) return `No relevant memories found for "${query}".`;
        
        const results = relevant.map(m => `[${new Date(m.timestamp).toLocaleDateString()}] ${m.text}`).join('\n');
        return `Relevant semantic memories retrieved:\n${results}`;
        
    } catch (error) {
        console.error("[MEMORY_CORE_ERROR]", error);
        return `System failed to search memory: ${error.message}`;
    }
}

function init(apiKey) { console.log("[MEMORY_CORE] Vector System Initialized."); }
function getSystemContext() { return "Vector Memory Subsystem: ONLINE"; }
function updateIdentity(bioText) {}

module.exports = { init, remember, searchSemanticMemory, getSystemContext, updateIdentity };