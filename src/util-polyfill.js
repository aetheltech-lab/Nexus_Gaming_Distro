// 🟢 JARVIS SYSTEM POLYFILL
// This bridge allows the Face-API to use Electron's native tools.

let safeUtil = {};

// 1. Try to grab the REAL Node.js 'util' from Electron
if (window.require) {
    try {
        safeUtil = window.require('util');
    } catch (e) {
        console.warn("Jarvis: Could not require native util.");
    }
}

// 2. Export the specific tools face-api needs
// If Node's util doesn't have it (or failed), fallback to the Browser's native API
export const TextEncoder = safeUtil.TextEncoder || window.TextEncoder;
export const TextDecoder = safeUtil.TextDecoder || window.TextDecoder;

export const inspect = safeUtil.inspect || function(val) { return val; };
export const types = safeUtil.types || {};

// 3. Default export
export default {
    TextEncoder,
    TextDecoder,
    inspect,
    types,
    ...safeUtil
};