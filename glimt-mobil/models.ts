const catalog = [
  ["OpenAI", "GPT-5.4", "Sky"],
  ["Anthropic", "Claude Sonnet", "Sky"],
  ["Google", "Gemini 2.5 Flash", "Sky"],
  ["Groq", "Llama", "Sky"],
  ["Ollama", "Gemma 4", "Lokalt"],
  ["Strata", "Qwen 3", "Lokalt"],
  ["Splash", "Llama", "Lokalt"],
  ["oMLX", "Qwen", "Lokalt"],
  ["Neutrino", "Neutrino", "Lokalt"],
];
export const modelList = (enabled: string[]) => [
  { name: "Auto", provider: "Glimt", group: "Automatisk" },
  ...catalog
    .filter(([p]) => enabled.includes(p))
    .map(([provider, label, group]) => ({
      provider,
      group,
      name: provider + " · " + label,
    })),
];
