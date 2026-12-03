export const parseJson = (v) => { try { return JSON.parse(v || "{}"); } catch { return {}; } };
export const parseArr = (v) => { try { const a = JSON.parse(v || "[]"); return Array.isArray(a) ? a : []; } catch { return []; } };
