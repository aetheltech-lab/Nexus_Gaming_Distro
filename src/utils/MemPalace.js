import { GoogleGenerativeAI } from '@google/generative-ai';

const DB_NAME = 'NexusMemPalaceDB';
const STORE_NAME = 'memories';

// 1. Initialize the Universal Local Vault (Works seamlessly on PC & Android)
const initDB = () => {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, 1);
        request.onerror = (e) => reject('Database error: ' + e.target.error);
        request.onupgradeneeded = (e) => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                db.createObjectStore(STORE_NAME, { keyPath: 'id' });
            }
        };
        request.onsuccess = (e) => resolve(e.target.result);
    });
};

// 2. Pure JavaScript Neural Math (Hardware agnostic - runs on CPU or GPU)
const cosineSimilarity = (vecA, vecB) => {
    let dotProduct = 0; let normA = 0; let normB = 0;
    for (let i = 0; i < vecA.length; i++) {
        dotProduct += vecA[i] * vecB[i];
        normA += vecA[i] * vecA[i];
        normB += vecB[i] * vecB[i];
    }
    return dotProduct === 0 ? 0 : dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
};

// 3. The Core Memory Engine
class MemPalaceEngine {
    constructor(apiKey) {
        this.genAI = new GoogleGenerativeAI(apiKey.trim());
        this.embeddingModel = this.genAI.getGenerativeModel({ model: "gemini-embedding-001" });
        this.fallbackEmbeddingModel = this.genAI.getGenerativeModel({ model: "text-embedding-004" });
    }

    async getAllMemories() {
        const db = await initDB();
        return new Promise((resolve, reject) => {
            const transaction = db.transaction([STORE_NAME], 'readonly');
            const store = transaction.objectStore(STORE_NAME);
            const request = store.getAll();
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    async embedText(text) {
        try {
            const result = await this.embeddingModel.embedContent(text);
            return result.embedding.values;
        } catch {
            const fallbackResult = await this.fallbackEmbeddingModel.embedContent(text);
            return fallbackResult.embedding.values;
        }
    }

    // Call this to permanently burn a memory into the vault
    async saveMemory(text, contextTags = []) {
        try {
            console.log(`[MEM_PALACE] Generating neural vector for new memory...`);
            const embedding = await this.embedText(text);
            
            const memory = {
                id: Date.now().toString(),
                text: text,
                tags: contextTags,
                embedding: embedding,
                timestamp: new Date().toISOString()
            };

            const db = await initDB();
            return new Promise((resolve, reject) => {
                const transaction = db.transaction([STORE_NAME], 'readwrite');
                const store = transaction.objectStore(STORE_NAME);
                const request = store.add(memory);
                request.onsuccess = () => {
                    console.log(`[MEM_PALACE] Memory successfully secured in local vault.`);
                    resolve(memory);
                };
                request.onerror = () => reject(request.error);
            });
        } catch (error) {
            console.error("[MEM_PALACE] Failed to save memory:", error);
        }
    }

    // Call this to surgically extract context based on a query
    async searchMemory(query, topK = 3) {
        try {
            console.log(`[MEM_PALACE] Searching Vector Space for: "${query}"`);
            const queryEmbedding = await this.embedText(query);
            const allMemories = await this.getAllMemories();

            if (allMemories.length === 0) {
                console.log(`[MEM_PALACE] Vault is currently empty.`);
                return [];
            }

            // Score all memories using Cosine Similarity
            const scored = allMemories.map(mem => ({
                ...mem,
                score: cosineSimilarity(queryEmbedding, mem.embedding)
            }));

            // Sort by highest relevance (closest to 1.0) and extract top results
            scored.sort((a, b) => b.score - a.score);
            const bestMatches = scored.slice(0, topK);
            
            console.log(`[MEM_PALACE] Extracted ${bestMatches.length} contextual anchors.`);
            return bestMatches;

        } catch (error) {
            console.error("[MEM_PALACE] Neural search failed:", error);
            return [];
        }
    }
}

export default MemPalaceEngine;