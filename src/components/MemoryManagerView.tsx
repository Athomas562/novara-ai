import React, { useMemo, useState } from 'react';
import { Edit2, Plus, Search, Trash2, X } from 'lucide-react';
import {
  BLUEPRINT_LIMITS,
  MemoryCategory,
  MemoryImportance,
  MemoryItem,
} from '../types/novara';
import { auth } from '../lib/firebase';
import {
  createMemoryItem,
  deleteMemoryItem,
  updateMemoryItem,
} from '../lib/firestoreService';

interface MemoryManagerViewProps {
  memories: MemoryItem[];
  onMemoriesChange: (next: MemoryItem[]) => void;
}

const CATEGORY_LABELS: Record<MemoryCategory, string> = {
  user: 'Mémoire utilisateur',
  technical: 'Mémoire technique',
  error: 'Mémoire des erreurs',
  conversational: 'Mémoire conversationnelle',
};

const IMPORTANCE_LABELS: Record<MemoryImportance, string> = {
  high: 'Haute',
  medium: 'Moyenne',
  low: 'Faible',
};

export function MemoryManagerView({ memories, onMemoriesChange }: MemoryManagerViewProps) {
  const [filterCategory, setFilterCategory] = useState<'all' | MemoryCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingMemory, setEditingMemory] = useState<MemoryItem | null>(null);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<MemoryCategory>('user');
  const [importance, setImportance] = useState<MemoryImportance>('medium');
  const [content, setContent] = useState('');
  const [correctionNote, setCorrectionNote] = useState('');
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return memories.filter((m) => {
      if (filterCategory !== 'all' && m.category !== filterCategory) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.content.toLowerCase().includes(q) ||
        m.correctionNote.toLowerCase().includes(q)
      );
    });
  }, [memories, filterCategory, searchQuery]);

  function openCreateModal() {
    setEditingMemory(null);
    setTitle('');
    setCategory('user');
    setImportance('medium');
    setContent('');
    setCorrectionNote('');
    setModalOpen(true);
  }

  function openEditModal(mem: MemoryItem) {
    setEditingMemory(mem);
    setTitle(mem.title);
    setCategory(mem.category);
    setImportance(mem.importance);
    setContent(mem.content);
    setCorrectionNote(mem.correctionNote);
    setModalOpen(true);
  }

  async function computeEmbedding(text: string): Promise<number[]> {
    const user = auth.currentUser;
    if (!user) return [];
    try {
      const token = await user.getIdToken();
      const resp = await fetch('/api/ai/embed', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Firebase-Auth': token,
        },
        body: JSON.stringify({ text }),
      });
      const ct = resp.headers.get('content-type') || '';
      if (!resp.ok || !ct.includes('application/json')) return [];
      const data = (await resp.json()) as { embedding?: number[] };
      return Array.isArray(data.embedding) ? data.embedding : [];
    } catch {
      return [];
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const user = auth.currentUser;
    if (!user || !title.trim() || !content.trim()) return;

    setSaving(true);
    try {
      const embedding = await computeEmbedding(`${title.trim()} ${content.trim()} ${correctionNote.trim()}`);

      if (editingMemory) {
        await updateMemoryItem(editingMemory.id, {
          title: title.trim(),
          category,
          importance,
          content: content.trim(),
          correctionNote: correctionNote.trim(),
          embedding,
        });
        onMemoriesChange(
          memories.map((m) =>
            m.id === editingMemory.id
              ? {
                  ...m,
                  title: title.trim(),
                  category,
                  importance,
                  content: content.trim(),
                  correctionNote: correctionNote.trim(),
                  embedding,
                  updatedAt: new Date(),
                }
              : m,
          ),
        );
      } else {
        const created = await createMemoryItem({
          userId: user.uid,
          category,
          title: title.trim(),
          content: content.trim(),
          correctionNote: correctionNote.trim(),
          importance,
          embedding,
        });
        onMemoriesChange([created, ...memories]);
      }
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    await deleteMemoryItem(id);
    onMemoriesChange(memories.filter((m) => m.id !== id));
  }

  return (
    <div className="h-full overflow-y-auto px-5 sm:px-8 py-7 bg-white dark:bg-[#06060A]">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-white tracking-tight">
              Mémoire persistante & RAG
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Consultez, modifiez ou supprimez les connaissances vectorisées utilisées par NOVARA lors de vos discussions.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 text-white text-sm font-medium transition-all whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Ajouter un souvenir
          </button>
        </div>

        {/* Category Filter Tabs & Search */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0D0E16] border border-slate-200 dark:border-white/[0.08]">
            {(['all', 'user', 'technical', 'error', 'conversational'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setFilterCategory(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  filterCategory === cat
                    ? 'bg-white dark:bg-violet-600 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {cat === 'all' ? `Toutes (${memories.length})` : CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher un souvenir..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D0E16] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
            />
          </div>
        </div>

        {/* Memory List */}
        {filtered.length === 0 ? (
          <div className="p-10 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0B0C13] text-center space-y-3">
            <p className="text-sm font-medium text-slate-900 dark:text-white">
              Aucun souvenir enregistré dans cette catégorie
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              NOVARA extrait automatiquement des souvenirs utiles pendant vos échanges, ou vous pouvez en ajouter manuellement ci-dessus.
            </p>
          </div>
        ) : (
          <div className="grid gap-3">
            {filtered.map((mem) => (
              <div
                key={mem.id}
                className="p-4 rounded-xl bg-slate-50 dark:bg-[#0B0C13] border border-slate-200 dark:border-white/[0.08] space-y-2.5"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <h3 className="font-medium text-sm text-slate-900 dark:text-white truncate">
                      {mem.title}
                    </h3>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      <span>{CATEGORY_LABELS[mem.category]}</span>
                      <span aria-hidden="true">·</span>
                      <span>Importance : {IMPORTANCE_LABELS[mem.importance]}</span>
                      <span aria-hidden="true">·</span>
                      <span>{mem.embedding.length > 0 ? `Vecteur ${mem.embedding.length}d` : 'Index lexical'}</span>
                      <span aria-hidden="true">·</span>
                      <span>Utilisé {mem.usageCount} fois</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditModal(mem)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-violet-500 hover:bg-violet-500/10 transition-colors"
                      title="Modifier ce souvenir"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(mem.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                      title="Supprimer ce souvenir"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                  {mem.content}
                </p>
                {mem.correctionNote && (
                  <p className="text-xs text-amber-600 dark:text-amber-300 pt-1 border-t border-slate-200 dark:border-white/[0.06]">
                    Règle apprise : {mem.correctionNote}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create / Edit Memory Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-lg w-full rounded-2xl bg-white dark:bg-[#0E1018] border border-slate-200 dark:border-white/10 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                {editingMemory ? 'Modifier le souvenir' : 'Nouveau souvenir persistant'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">Titre</label>
                <input
                  type="text"
                  required
                  maxLength={BLUEPRINT_LIMITS.MEMORY_TITLE_MAX}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex: Stack technique préférée"
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#08090F] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">Catégorie</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as MemoryCategory)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#08090F] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
                  >
                    <option value="user">Utilisateur</option>
                    <option value="technical">Technique</option>
                    <option value="error">Erreurs apprises</option>
                    <option value="conversational">Conversationnelle</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">Importance</label>
                  <select
                    value={importance}
                    onChange={(e) => setImportance(e.target.value as MemoryImportance)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#08090F] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
                  >
                    <option value="high">Haute</option>
                    <option value="medium">Moyenne</option>
                    <option value="low">Faible</option>
                  </select>
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">Contenu mémorisé</label>
                <textarea
                  rows={4}
                  required
                  maxLength={BLUEPRINT_LIMITS.MEMORY_CONTENT_MAX}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Information durable que NOVARA devra retrouver via RAG..."
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#08090F] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Note corrective (optionnel)
                </label>
                <input
                  type="text"
                  maxLength={BLUEPRINT_LIMITS.CORRECTION_NOTE_MAX}
                  value={correctionNote}
                  onChange={(e) => setCorrectionNote(e.target.value)}
                  placeholder="Règle précise à suivre pour éviter une erreur..."
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#08090F] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl text-xs font-medium bg-violet-600 hover:bg-violet-500 text-white disabled:opacity-50"
                >
                  {saving ? 'Vectorisation...' : 'Enregistrer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
