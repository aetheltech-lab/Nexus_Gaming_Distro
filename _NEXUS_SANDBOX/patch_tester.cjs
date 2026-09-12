const fs = require('fs');

function applyIncrementalPatch(filepath, searchBlock, replaceBlock) {
    let content;
    try {
        content = fs.readFileSync(filepath, 'utf8');
    } catch (err) {
        throw new Error(`Failed to read file: ${err.message}`);
    }

    const occurrences = content.split(searchBlock).length - 1;

    if (occurrences === 0) {
        throw new Error(`Patch failed: Search block not found in ${filepath}`);
    } else if (occurrences > 1) {
        throw new Error(`Patch failed: Ambiguous search block. Found ${occurrences} instances in ${filepath}`);
    }

    const newContent = content.replace(searchBlock, replaceBlock);
    
    try {
        fs.writeFileSync(filepath, newContent, 'utf8');
        console.log(`Successfully patched ${filepath}`);
    } catch (err) {
        throw new Error(`Failed to write file: ${err.message}`);
    }
}

// Test harness for Step 2
const dummyFile = '_NEXUS_SANDBOX/dummy_test.txt';
fs.writeFileSync(dummyFile, 'line1\n[TARGET_BLOCK]\nline3', 'utf8');

try {
    applyIncrementalPatch(dummyFile, '[TARGET_BLOCK]', 'line2_patched');
    console.log('Incremental patch test passed successfully.');
} catch (e) {
    console.error(`Status: FAIL - ${e.message}`);
    process.exit(1);
}
