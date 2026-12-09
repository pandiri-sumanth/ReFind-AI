import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, ImagePlus, Lock, Plus, Trash2, X } from 'lucide-react';
import type { CaseType, ItemCategory, PublicCaseView, UrgencyLevel } from '@shared/types';
import { api } from '../lib/api';
import { compressImageFile } from '../lib/imageCompress';

interface ReportPageProps {
  type: CaseType;
  initialDraft?: string;
  initialFile?: File | null;
  onCreated: (cases: PublicCaseView[], matchesCreated?: number) => void;
}

const CATEGORIES: Array<{ value: ItemCategory; label: string }> = [
  { value: 'phone', label: 'Mobile Phone' },
  { value: 'electronics', label: 'Electronics / Earbuds / Laptop' },
  { value: 'wallet_ids', label: 'Wallet / Cards' },
  { value: 'keys', label: 'Keys' },
  { value: 'bags', label: 'Bag / Backpack' },
  { value: 'documents', label: 'Documents / Books' },
  { value: 'jewelry_watches', label: 'Jewelry / Watch' },
  { value: 'clothing', label: 'Clothing' },
  { value: 'accessories', label: 'Glasses / Accessories' },
  { value: 'other', label: 'Other' },
];

interface ExtraItemDraft {
  title: string;
  category: ItemCategory;
  color: string;
  description: string;
}

export function ReportPage({ type, initialDraft, initialFile, onCreated }: ReportPageProps) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ItemCategory>('other');
  const [description, setDescription] = useState(initialDraft || '');
  const [color, setColor] = useState('');
  const [brand, setBrand] = useState('');
  const [locationText, setLocationText] = useState('');
  const [areaHint, setAreaHint] = useState('');
  const [incidentTimeText, setIncidentTimeText] = useState('');
  const [urgency, setUrgency] = useState<UrgencyLevel>('medium');
  const [isSuspectedTheft, setIsSuspectedTheft] = useState(false);
  const [assistedMode, setAssistedMode] = useState(false);
  const [assistedForName, setAssistedForName] = useState('');
  const [institutionalTag, setInstitutionalTag] = useState('');
  const [privateEvidence, setPrivateEvidence] = useState('');
  const [files, setFiles] = useState<File[]>(initialFile ? [initialFile] : []);
  const [previewUrls, setPreviewUrls] = useState<string[]>([]);
  const [extraItems, setExtraItems] = useState<ExtraItemDraft[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialDraft) setDescription(initialDraft);
  }, [initialDraft]);

  useEffect(() => {
    if (initialFile) setFiles([initialFile]);
  }, [initialFile]);

  useEffect(() => {
    const urls = files.map((f) => URL.createObjectURL(f));
    setPreviewUrls(urls);
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, [files]);

  const handleAddExtraItem = () => {
    setExtraItems((prev) => [...prev, { title: '', category: 'other', color: '', description: '' }]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      let created: PublicCaseView[];
      let matchesCreated = 0;

      if (extraItems.length > 0 && files.length === 0) {
        const items = [
          {
            type,
            title: title.trim(),
            category,
            description: description.trim(),
            color: color.trim(),
            brand: brand.trim(),
            locationText: locationText.trim() || 'Unknown / not sure',
            areaHint: areaHint.trim(),
            incidentTimeText: incidentTimeText.trim() || 'Approximate / unknown',
            urgency,
            isSuspectedTheft,
            ...(assistedMode && assistedForName.trim()
              ? { assistedForName: assistedForName.trim() }
              : {}),
            ...(institutionalTag.trim() ? { institutionalTag: institutionalTag.trim() } : {}),
            ...(privateEvidence.trim() ? { privateEvidence: privateEvidence.trim() } : {}),
          },
          ...extraItems
            .filter((item) => item.title.trim().length >= 2)
            .map((item) => ({
              type,
              title: item.title.trim(),
              category: item.category,
              description: item.description.trim() || description.trim(),
              color: item.color.trim(),
              brand: '',
              locationText: locationText.trim() || 'Unknown / not sure',
              areaHint: areaHint.trim(),
              incidentTimeText: incidentTimeText.trim() || 'Approximate / unknown',
              urgency,
              isSuspectedTheft,
              ...(assistedMode && assistedForName.trim()
                ? { assistedForName: assistedForName.trim() }
                : {}),
              ...(institutionalTag.trim() ? { institutionalTag: institutionalTag.trim() } : {}),
              ...(privateEvidence.trim() ? { privateEvidence: privateEvidence.trim() } : {}),
            })),
        ];
        const res = await api.createBatchCases(items);
        created = res.cases;
        matchesCreated = res.matchesCreated || 0;
      } else {
        const fd = new FormData();
        fd.set('type', type);
        fd.set('title', title.trim());
        fd.set('category', category);
        fd.set('description', description.trim());
        fd.set('color', color.trim());
        fd.set('brand', brand.trim());
        fd.set('locationText', locationText.trim() || 'Unknown / not sure');
        fd.set('areaHint', areaHint.trim());
        fd.set('incidentTimeText', incidentTimeText.trim() || 'Approximate / unknown');
        fd.set('urgency', urgency);
        fd.set('isSuspectedTheft', String(isSuspectedTheft));
        if (assistedMode && assistedForName.trim()) {
          fd.set('assistedForName', assistedForName.trim());
        }
        if (institutionalTag.trim()) {
          fd.set('institutionalTag', institutionalTag.trim());
        }
        if (privateEvidence.trim()) {
          fd.set('privateEvidence', privateEvidence.trim());
        }
        for (const f of files.slice(0, 3)) {
          fd.append('images', f);
        }
        const res = await api.createCase(fd);
        created = res.cases;
        matchesCreated = res.matchesCreated || 0;

        if (extraItems.length > 0) {
          const validExtras = extraItems
            .filter((item) => item.title.trim().length >= 2)
            .map((item) => ({
              type,
              title: item.title.trim(),
              category: item.category,
              description: item.description.trim() || description.trim(),
              color: item.color.trim(),
              locationText: locationText.trim() || 'Unknown / not sure',
              areaHint: areaHint.trim(),
              incidentTimeText: incidentTimeText.trim() || 'Approximate / unknown',
              urgency,
              isSuspectedTheft,
            }));
          if (validExtras.length > 0) {
            const extraRes = await api.createBatchCases(validExtras);
            created = [...created, ...extraRes.cases];
            matchesCreated += extraRes.matchesCreated || 0;
          }
        }
      }

      onCreated(created, matchesCreated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-[820px] space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-[#123a55] sm:text-3xl">
          {type === 'lost' ? 'Report a lost item' : 'Report a found item'}
        </h1>
        <p className="mt-1 text-sm text-[#516276]">
          Share what you know. Approximate locations, estimated times, or reports without photos are
          completely welcome.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        <section className="space-y-4 rounded-2xl border border-[#e0e6ec] bg-white p-5 sm:p-6">
          <h2 className="text-sm font-bold tracking-wide text-[#123a55] uppercase">
            1. Item details
          </h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="item-title" className="block text-sm font-medium text-[#182638]">
                Item name <span className="text-red-600">*</span>
              </label>
              <input
                id="item-title"
                required
                minLength={2}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Black wireless earbuds case"
                className="mt-1.5 w-full rounded-lg border border-[#ccd7df] px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="item-category" className="block text-sm font-medium text-[#182638]">
                Category
              </label>
              <select
                id="item-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as ItemCategory)}
                className="mt-1.5 w-full rounded-lg border border-[#ccd7df] bg-white px-3 py-2 text-sm"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="item-color" className="block text-sm font-medium text-[#182638]">
                Color
              </label>
              <input
                id="item-color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder="e.g. Matte black, navy blue"
                className="mt-1.5 w-full rounded-lg border border-[#ccd7df] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="item-brand" className="block text-sm font-medium text-[#182638]">
                Brand / Model (optional)
              </label>
              <input
                id="item-brand"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="e.g. Sony, Samsung, Fossil"
                className="mt-1.5 w-full rounded-lg border border-[#ccd7df] px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="item-description" className="block text-sm font-medium text-[#182638]">
              Public description
            </label>
            <textarea
              id="item-description"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Visible appearance, case type, or context. Put secret ownership proofs in Section 3 below."
              className="mt-1.5 w-full rounded-lg border border-[#ccd7df] px-3 py-2 text-sm"
            />
          </div>
        </section>

        <section className="space-y-4 rounded-2xl border border-[#e0e6ec] bg-white p-5 sm:p-6">
          <h2 className="text-sm font-bold tracking-wide text-[#123a55] uppercase">
            2. Approximate time &amp; location
          </h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor="item-location" className="block text-sm font-medium text-[#182638]">
                Approximate location
              </label>
              <input
                id="item-location"
                value={locationText}
                onChange={(e) => setLocationText(e.target.value)}
                placeholder="e.g. Central Library, Bus Route 42, or 'Not sure'"
                className="mt-1.5 w-full rounded-lg border border-[#ccd7df] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="item-area" className="block text-sm font-medium text-[#182638]">
                Area / Zone
              </label>
              <input
                id="item-area"
                value={areaHint}
                onChange={(e) => setAreaHint(e.target.value)}
                placeholder="e.g. North Campus"
                className="mt-1.5 w-full rounded-lg border border-[#ccd7df] px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="item-time" className="block text-sm font-medium text-[#182638]">
                Approximate date / time
              </label>
              <input
                id="item-time"
                value={incidentTimeText}
                onChange={(e) => setIncidentTimeText(e.target.value)}
                placeholder="e.g. Today around 11 AM, or 'Not sure'"
                className="mt-1.5 w-full rounded-lg border border-[#ccd7df] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="item-urgency" className="block text-sm font-medium text-[#182638]">
                Urgency
              </label>
              <select
                id="item-urgency"
                value={urgency}
                onChange={(e) => setUrgency(e.target.value as UrgencyLevel)}
                className="mt-1.5 w-full rounded-lg border border-[#ccd7df] bg-white px-3 py-2 text-sm"
              >
                <option value="low">Low — non-urgent item</option>
                <option value="medium">Medium — standard recovery</option>
                <option value="high">High — phone, keys, or wallet</option>
                <option value="critical">Critical — essential medical/travel item</option>
              </select>
            </div>
          </div>
        </section>

        <section className="space-y-3 rounded-2xl border border-[#e0e6ec] bg-white p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-[#08695e]" />
            <h2 className="text-sm font-bold tracking-wide text-[#123a55] uppercase">
              3. Private ownership evidence
            </h2>
          </div>
          <p className="rounded-xl border border-[#bde2d7] bg-[#f2faf8] px-3.5 py-2.5 text-xs text-[#075d52]">
            Kept strictly hidden from public listings and other users. Used only to generate private
            verification questions and assist human approval. Never enter government ID numbers.
          </p>
          <textarea
            id="private-evidence"
            aria-label="Private ownership evidence"
            rows={2}
            value={privateEvidence}
            onChange={(e) => setPrivateEvidence(e.target.value)}
            placeholder={
              type === 'lost'
                ? 'Unique scratch, sticker inside lid, lockscreen wallpaper, or card inside pocket...'
                : 'A hidden detail only the real owner would recognize (e.g. item inside pocket or sticker inside lid)...'
            }
            className="w-full rounded-lg border border-[#ccd7df] px-3 py-2 text-sm"
          />
        </section>

        <section className="space-y-4 rounded-2xl border border-[#e0e6ec] bg-white p-5 sm:p-6">
          <h2 className="text-sm font-bold tracking-wide text-[#123a55] uppercase">
            4. Optional photos &amp; context
          </h2>

          <div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg border border-[#d6dfe7] bg-[#f7f8fa] px-3.5 py-2 text-sm font-medium text-[#243b50] hover:border-[#008675]">
                <ImagePlus className="h-4 w-4 text-[#08695e]" />
                <span>Add photos (up to 3)</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  className="sr-only"
                  onChange={(e) => {
                    const picked = Array.from(e.target.files || []).slice(0, 3);
                    void Promise.all(picked.map((f) => compressImageFile(f))).then(setFiles);
                  }}
                />
              </label>
              <span className="text-xs text-[#64748b]">
                Automatically compressed for fast upload &amp; Gemini visual analysis.
              </span>
            </div>

            {previewUrls.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-3">
                {previewUrls.map((url, idx) => (
                  <div
                    key={url}
                    className="relative overflow-hidden rounded-xl border border-[#d6dfe7] bg-[#f7f8fa]"
                  >
                    <img
                      src={url}
                      alt={files[idx]?.name || `Attachment ${idx + 1}`}
                      className="h-20 w-20 object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label={`Remove ${files[idx]?.name || 'photo'}`}
                      className="absolute top-1 right-1 rounded-full bg-white/90 p-1 text-[#182638] shadow-xs hover:text-red-700"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-3 rounded-xl border border-[#e3e8ee] bg-[#f7f8fa] p-4">
            <div className="flex flex-wrap gap-5">
              <label className="inline-flex items-center gap-2 text-sm text-[#182638]">
                <input
                  type="checkbox"
                  checked={isSuspectedTheft}
                  onChange={(e) => setIsSuspectedTheft(e.target.checked)}
                  className="h-4 w-4 accent-[#08695e]"
                />
                <span>Possible theft / suspicious loss</span>
              </label>

              <label className="inline-flex items-center gap-2 text-sm text-[#182638]">
                <input
                  type="checkbox"
                  checked={assistedMode}
                  onChange={(e) => setAssistedMode(e.target.checked)}
                  className="h-4 w-4 accent-[#08695e]"
                />
                <span>Reporting on behalf of someone else</span>
              </label>
            </div>

            {assistedMode && (
              <div>
                <label htmlFor="assisted-name" className="block text-xs font-medium text-[#516276]">
                  Person you are assisting
                </label>
                <input
                  id="assisted-name"
                  value={assistedForName}
                  onChange={(e) => setAssistedForName(e.target.value)}
                  placeholder="e.g. Friend / Parent"
                  className="mt-1 w-full rounded-lg border border-[#ccd7df] bg-white px-3 py-1.5 text-sm"
                />
              </div>
            )}

            <div>
              <label htmlFor="inst-tag" className="block text-xs font-medium text-[#516276]">
                Institutional desk / helpdesk tag (optional)
              </label>
              <input
                id="inst-tag"
                value={institutionalTag}
                onChange={(e) => setInstitutionalTag(e.target.value)}
                placeholder="e.g. Main Gate Security Desk"
                className="mt-1 w-full rounded-lg border border-[#ccd7df] bg-white px-3 py-1.5 text-sm"
              />
            </div>
          </div>

          {extraItems.length > 0 && (
            <div className="space-y-3 border-t border-[#e3e8ee] pt-4">
              <h3 className="text-sm font-bold text-[#123a55]">Additional items in this incident</h3>
              {extraItems.map((item, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 gap-3 rounded-xl border border-[#e0e6ec] p-3 sm:grid-cols-[1fr_160px_140px_auto]"
                >
                  <input
                    value={item.title}
                    onChange={(e) =>
                      setExtraItems((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, title: e.target.value } : x)),
                      )
                    }
                    placeholder="Additional item name"
                    className="rounded-lg border border-[#ccd7df] px-3 py-1.5 text-sm"
                  />
                  <select
                    value={item.category}
                    onChange={(e) =>
                      setExtraItems((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, category: e.target.value as ItemCategory } : x,
                        ),
                      )
                    }
                    className="rounded-lg border border-[#ccd7df] bg-white px-2 py-1.5 text-sm"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <input
                    value={item.color}
                    onChange={(e) =>
                      setExtraItems((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, color: e.target.value } : x)),
                      )
                    }
                    placeholder="Color"
                    className="rounded-lg border border-[#ccd7df] px-3 py-1.5 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setExtraItems((prev) => prev.filter((_, i) => i !== idx))}
                    className="inline-flex items-center justify-center rounded-lg border border-[#d6dfe7] p-2 text-[#516276] hover:text-red-700"
                    aria-label="Remove additional item"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={handleAddExtraItem}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#d6dfe7] bg-white px-3.5 py-2 text-sm font-medium text-[#243b50] hover:border-[#008675]"
            >
              <Plus className="h-4 w-4 text-[#08695e]" />
              <span>Add another item from same incident</span>
            </button>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#08695e] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#07574e] disabled:opacity-60"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>{submitting ? 'Submitting & matching...' : `Submit ${type} report`}</span>
            </button>
          </div>
        </section>
      </form>
    </div>
  );
}
