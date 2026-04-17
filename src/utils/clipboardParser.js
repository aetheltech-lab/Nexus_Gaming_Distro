/**
 * clipboardParser.js
 * Intelligence logic to extract entity data from raw text.
 */

export const parseIntel = (text) => {
    if (!text) return null;

    const lines = text.split('\n').map(l => l.trim()).filter(l => l);
    if (lines.length === 0) return null;

    // 1. EXTRACT EMAILS
    // Regex looks for anything@anything.domain
    const emailRegex = /([a-zA-Z0-9._-]+@[a-zA-Z0-9._-]+\.[a-zA-Z0-9._-]+)/gi;
    const emailMatch = text.match(emailRegex);
    const email = emailMatch ? emailMatch[0] : "";

    // 2. IDENTIFY COMPANY NAME
    // Usually the first line of a Google Maps copy is the Name.
    const companyName = lines[0];

    // 3. IDENTIFY INDUSTRY (Keywords)
    // We look at the first few lines for clues.
    const rawTextLower = text.toLowerCase();
    let industry = "General Business";
    if (rawTextLower.includes("hotel") || rawTextLower.includes("resort") || rawTextLower.includes("suite")) industry = "Hospitality";
    else if (rawTextLower.includes("factory") || rawTextLower.includes("industry") || rawTextLower.includes("manufacturing")) industry = "Industrial";
    else if (rawTextLower.includes("construction") || rawTextLower.includes("developer")) industry = "Construction";
    else if (rawTextLower.includes("warehouse") || rawTextLower.includes("logistics")) industry = "Logistics";

    // 4. IDENTIFY LOCATION
    // Google Maps usually puts the address on a line containing a number and street name.
    // Heuristic: Ignore lines with "Star" (ratings) or "Reviews". 
    // Take the first remaining line after the name.
    let location = "Athens Area";
    for (let i = 1; i < lines.length; i++) {
        const line = lines[i];
        // Skip ratings (e.g., "4.5 stars") or phone numbers (only digits/spaces)
        if (line.includes('★') || line.match(/^[0-9+\s-]{7,}$/)) continue;
        
        // If it has letters and numbers, it's likely the address
        if (line.match(/\d/) && line.match(/[a-zA-Z]/)) {
            location = line;
            break;
        }
    }

    return {
        id: Date.now(),
        CompanyName: companyName,
        ContactName: "Manager", // Default placeholder
        Email: email,
        Location: location,
        Industry: industry
    };
};