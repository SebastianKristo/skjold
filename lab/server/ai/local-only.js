// Serveradministratoren aktiverer dette per container. Ingen brukerinnstilling kan åpne skyreserve.
export const localAiOnly = (env = process.env) => env.SKJOLD_LOCAL_AI_ONLY === '1';

const externalAiKeys = new Set(['openaiKey', 'geminiKey', 'geminiKeys', 'logoGeminiKey', 'groqKey', 'openrouterKey', 'roboflowKey', 'elevenlabsKey', 'azureSpeechKey']);
export const blockExternalAiKey = key => localAiOnly() && externalAiKeys.has(key);
