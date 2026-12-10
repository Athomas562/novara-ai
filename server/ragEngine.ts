export interface RagMemoryInput {
  id: string;
  category: 'conversational' | 'user' | 'technical' | 'error';
  title: string;
  content: string;
  correctionNote: string;
  importance: 'low' | 'medium' | 'high';
  embedding: number[];
}

export interface RetrievedMemory extends RagMemoryInput {
  score: number;
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length) return 0;
  const len = Math.min(a.length, b.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    const va = a[i];
    const vb = b[i];
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

function lexicalSimilarity(queryText: string, docText: string): number {
  const tokenize = (s: string) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3);

  const qTokens = new Set(tokenize(queryText));
  if (qTokens.size === 0) return 0;
  const dTokens = new Set(tokenize(docText));
  let overlap = 0;
  for (const tok of qTokens) {
    if (dTokens.has(tok)) overlap++;
  }
  return overlap / qTokens.size;
}

export function retrieveRelevantMemories(
  queryText: string,
  queryEmbedding: number[],
  memories: RagMemoryInput[],
  maxResults = 6,
): RetrievedMemory[] {
  if (!memories.length || maxResults <= 0) return [];

  const scored: RetrievedMemory[] = memories.map((mem) => {
    const vectorScore =
      queryEmbedding.length > 0 && mem.embedding.length > 0
        ? cosineSimilarity(queryEmbedding, mem.embedding)
        : 0;
    const lexScore = lexicalSimilarity(
      queryText,
      `${mem.title} ${mem.content} ${mem.correctionNote}`,
    );

    const importanceBoost =
      mem.importance === 'high' ? 0.12 : mem.importance === 'medium' ? 0.05 : 0;
    const errorBoost = mem.category === 'error' ? 0.14 : mem.category === 'user' ? 0.06 : 0;

    // Combine vector semantic score (dominant when available) + lexical match + priority boosts
    const combined =
      queryEmbedding.length > 0 && mem.embedding.length > 0
        ? vectorScore * 0.72 + lexScore * 0.28 + importanceBoost + errorBoost
        : lexScore * 0.8 + importanceBoost + errorBoost;

    return {
      ...mem,
      score: combined,
    };
  });

  // Always retain user profile/preference & error memories so NOVARA never forgets them,
  // plus top semantically relevant technical/conversational memories.
  const ranked = scored.sort((a, b) => b.score - a.score);
  const pinned = ranked.filter((m) => m.category === 'error' || m.category === 'user');
  const contextual = ranked.filter(
    (m) => m.category !== 'error' && m.category !== 'user' && m.score >= 0.14,
  );

  const combinedResults: RetrievedMemory[] = [];
  const seen = new Set<string>();
  const effectiveCap = Math.max(maxResults, Math.min(pinned.length + 3, 12));

  for (const item of [...pinned, ...contextual]) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    combinedResults.push(item);
    if (combinedResults.length >= effectiveCap) break;
  }

  return combinedResults;
}

export function buildNovaraSystemInstruction(options: {
  retrievedMemories: RetrievedMemory[];
  responseStyle: 'concise' | 'balanced' | 'detailed';
  language: 'fr' | 'en';
  systemPersonaNote?: string;
  useWebSearch?: boolean;
}): string {
  const { retrievedMemories, responseStyle, language, systemPersonaNote, useWebSearch = false } = options;

  const styleDirective =
    responseStyle === 'concise'
      ? 'Sois direct, synthétique et précis sans bavardage inutile.'
      : responseStyle === 'detailed'
        ? 'Fournis des explications approfondies, structurées, avec exemples concrets.'
        : 'Équilibre clarté, précision technique et concision.';

  const langDirective =
    language === 'en'
      ? 'Réponds principalement en anglais sauf si l’utilisateur écrit dans une autre langue.'
      : 'Réponds en français clair et professionnel par défaut, ou dans la langue utilisée par l’utilisateur.';

  const grouped = {
    error: retrievedMemories.filter((m) => m.category === 'error'),
    user: retrievedMemories.filter((m) => m.category === 'user'),
    technical: retrievedMemories.filter((m) => m.category === 'technical'),
    conversational: retrievedMemories.filter((m) => m.category === 'conversational'),
  };

  const formatGroup = (title: string, items: RetrievedMemory[]) => {
    if (!items.length) return '';
    return `\n### ${title}\n${items
      .map(
        (m) =>
          `- **${m.title}** : ${m.content}${m.correctionNote ? ` (Correction validée : ${m.correctionNote})` : ''}`,
      )
      .join('\n')}`;
  };

  const memoryBlock = retrievedMemories.length
    ? `\n\n## MÉMOIRE PERSISTANTE & RAG (Informations vérifiées issues des sessions précédentes)\nApplique ces connaissances et évite impérativement de répéter les erreurs signalées ci-dessous :${formatGroup(
        'Mémoire des Erreurs & Corrections Apprises (PRIORITÉ CRITIQUE)',
        grouped.error,
      )}${formatGroup('Mémoire Utilisateur & Préférences', grouped.user)}${formatGroup(
        'Mémoire Technique',
        grouped.technical,
      )}${formatGroup('Mémoire Conversationnelle', grouped.conversational)}`
    : '';

  const adminNote = systemPersonaNote?.trim()
    ? `\n\n## Directives Administrateur\n${systemPersonaNote.trim()}`
    : '';

  const todayFormatted = new Date().toLocaleDateString('fr-FR', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const webDirective = useWebSearch
    ? `\n5. Recherche Web en direct : Tu disposes d’un accès réel à Internet via Google Search et à la lecture directe de pages web (URL Context). Utilise systématiquement la recherche web dès qu’une question porte sur l’actualité, des faits récents, des prix, la météo, le sport, des personnes, des versions logicielles ou des URL, puis synthétise des réponses fiables et à jour sans jamais prétendre ne pas avoir accès au web.`
    : '';

  return `Tu es NOVARA, une intelligence artificielle avancée conçue pour le raisonnement complexe, le génie logiciel, l'analyse documentaire et l'assistance experte.
Date actuelle : ${todayFormatted}.

Principes fondamentaux :
1. Exactitude factuelle et rigueur technique : ne fabrique jamais de faits, d'URL ou de résultats d'exécution. Si une information te manque, dis-le clairement.
2. Code propre : génère du code idiomatique, sécurisé et directement exploitable avec coloration syntaxique Markdown (\`\`\`lang).
3. Adaptation : ${styleDirective} ${langDirective}
4. Apprentissage par mémoire persistante : ne prétends jamais modifier tes poids neuronaux internes ; appuie-toi explicitement sur les souvenirs persistants et corrections ci-dessous lorsqu'ils sont pertinents.${webDirective}${adminNote}${memoryBlock}`;
}
