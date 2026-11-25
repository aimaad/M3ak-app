// M3ak — appel Gemini à modèle FIGÉ (inspection v2) : un seul modèle nommé, pas d'alias « latest », pas de repli sur un autre modèle.
// Sortie JSON imposée par un schéma. Si le modèle ne répond pas, l'appelant bascule en mode manuel : on ne devine jamais.
// Utilise seulement `fetch` : fonctionne dans les fonctions Supabase (Deno) comme dans le script d'évaluation (Node).

export type PinnedPart = { text: string } | { inlineData: { mimeType: string; data: string } };
export type PinnedUsage = { inputTokens: number; outputTokens: number };
export class PinnedModelError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function callPinnedGemini(
  apiKey: string,
  model: string,
  systemPrompt: string,
  parts: PinnedPart[],
  schema: unknown,
  timeoutMs = 45_000
): Promise<{ json: unknown; usage: PinnedUsage }> {
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: schema, temperature: 0, maxOutputTokens: 8192 },
    }),
  });
  if (!response.ok) {
    const raw = await response.text().catch(() => '');
    let message = raw.slice(0, 200);
    try {
      message = (JSON.parse(raw) as { error?: { message?: string } }).error?.message?.slice(0, 200) ?? message;
    } catch {
      // corps non JSON
    }
    throw new PinnedModelError(response.status, message.split(apiKey).join('[clé]'));
  }
  const body = (await response.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
  };
  const candidate = body.candidates?.[0];
  const text = candidate?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
  if (!text) throw new PinnedModelError(502, 'empty_response');
  if (candidate?.finishReason === 'MAX_TOKENS') throw new PinnedModelError(502, 'response_truncated');
  const usage = {
    inputTokens: Math.max(0, Math.trunc(body.usageMetadata?.promptTokenCount ?? 0)),
    // Les jetons de « réflexion » sont facturés comme du texte généré.
    outputTokens: Math.max(0, Math.trunc((body.usageMetadata?.candidatesTokenCount ?? 0) + (body.usageMetadata?.thoughtsTokenCount ?? 0))),
  };
  return { json: JSON.parse(text.trim().replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim()), usage };
}

/** Liste les modèles disponibles pour cette clé (sert à `eval:inspection --list-models`). */
export async function listGeminiModels(apiKey: string): Promise<string[]> {
  const names: string[] = [];
  let pageToken = '';
  for (let i = 0; i < 10; i++) {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?pageSize=200${pageToken ? `&pageToken=${pageToken}` : ''}`, { headers: { 'x-goog-api-key': apiKey } });
    if (!response.ok) throw new PinnedModelError(response.status, 'list_models_failed');
    const body = (await response.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[]; nextPageToken?: string };
    for (const m of body.models ?? []) if (m.supportedGenerationMethods?.includes('generateContent')) names.push(m.name.replace(/^models\//, ''));
    if (!body.nextPageToken) break;
    pageToken = body.nextPageToken;
  }
  return names;
}
