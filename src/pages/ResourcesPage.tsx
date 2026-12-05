import React, { useMemo, useState } from 'react';
import { Download, Eye, Plus, Search, Trash2, Upload } from 'lucide-react';
import { useUserCollection } from '../hooks/useUserCollection';
import { Modal } from '../components/Modal';
import { ProtectedImage } from '../components/ProtectedImage';
import { fetchAuthenticatedBlobUrl, uploadUserFile } from '../lib/api';
import type { ResourceItem } from '../types/nexoris';

const TYPES: ResourceItem['resourceType'][] = [
  'document',
  'pdf',
  'image',
  'video',
  'book',
  'article',
  'link',
  'note',
];

export const ResourcesPage: React.FC = () => {
  const { items: resources, createItem: createResource, updateItem: updateResource } =
    useUserCollection<ResourceItem>('resources', 300);

  const [filterType, setFilterType] = useState<'all' | ResourceItem['resourceType']>('all');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [previewItem, setPreviewItem] = useState<ResourceItem | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [resourceType, setResourceType] = useState<ResourceItem['resourceType']>('document');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Knowledge');
  const [tagsInput, setTagsInput] = useState('');
  const [externalUrl, setExternalUrl] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [uploadedMeta, setUploadedMeta] = useState<{
    filePath: string;
    fileName: string;
    mimeType: string;
    byteSize: number;
  } | null>(null);
  const [uploading, setUploading] = useState(false);

  const active = useMemo(
    () =>
      resources.filter((r) => {
        if (r.deletedAt) return false;
        if (filterType !== 'all' && r.resourceType !== filterType) return false;
        const q = search.trim().toLowerCase();
        if (!q) return true;
        return (
          r.title.toLowerCase().includes(q) ||
          r.category.toLowerCase().includes(q) ||
          r.tags.some((t) => t.toLowerCase().includes(q))
        );
      }),
    [resources, filterType, search],
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await createResource(
      {
        resourceType,
        title: title.trim(),
        category: category.trim() || 'General',
        tags: tagsInput
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        externalUrl: externalUrl.trim() || undefined,
        noteContent: noteContent.trim() || undefined,
        filePath: uploadedMeta?.filePath,
        fileName: uploadedMeta?.fileName,
        mimeType: uploadedMeta?.mimeType,
        byteSize: uploadedMeta?.byteSize,
      },
      { module: 'resources', action: 'created', summary: `Added resource: ${title.trim()}` },
    );
    setTitle('');
    setExternalUrl('');
    setNoteContent('');
    setTagsInput('');
    setUploadedMeta(null);
    setModalOpen(false);
  };

  const openPreview = async (item: ResourceItem) => {
    setPreviewItem(item);
    setPreviewUrl(null);
    if (item.filePath) {
      const url = await fetchAuthenticatedBlobUrl(item.filePath);
      setPreviewUrl(url);
    }
  };

  const downloadFile = async (item: ResourceItem) => {
    if (!item.filePath) return;
    const url = await fetchAuthenticatedBlobUrl(item.filePath);
    const a = document.createElement('a');
    a.href = url;
    a.download = item.fileName || item.title;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold">Resources & File Vault</h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Store PDFs, documents, images, videos, links, and reference notes with path-confined uploads.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Add Resource
        </button>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by title, category, or tag..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
          />
        </div>
        <select
          value={filterType}
          onChange={(e) => setFilterType(e.target.value as 'all' | ResourceItem['resourceType'])}
          className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
        >
          <option value="all">All Types</option>
          {TYPES.map((tp) => (
            <option key={tp} value={tp}>
              {tp.toUpperCase()}
            </option>
          ))}
        </select>
      </div>

      {active.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-sm text-slate-500">
          No resources saved yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {active.map((r) => (
            <div
              key={r.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
            >
              {r.resourceType === 'image' && r.filePath && (
                <ProtectedImage src={r.filePath} alt={r.title} className="w-full h-36 object-cover rounded-lg" />
              )}
              <div>
                <div className="text-xs text-slate-500 uppercase">
                  {r.resourceType} · {r.category}
                </div>
                <h3 className="text-sm font-semibold mt-0.5 truncate">{r.title}</h3>
                {r.tags.length > 0 && (
                  <div className="text-[11px] text-slate-500 mt-1">{r.tags.join(' · ')}</div>
                )}
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void openPreview(r)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Preview
                  </button>
                  {r.filePath && (
                    <button
                      type="button"
                      onClick={() => void downloadFile(r)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void updateResource(r.id, { deletedAt: new Date().toISOString() })
                  }
                  className="p-1 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add Resource">
        <form onSubmit={(e) => void handleSave(e)} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Type</label>
              <select
                value={resourceType}
                onChange={(e) => setResourceType(e.target.value as ResourceItem['resourceType'])}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                {TYPES.map((tp) => (
                  <option key={tp} value={tp}>
                    {tp.toUpperCase()}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Category</label>
              <input
                required
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Title</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Tags (comma separated)</label>
            <input
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>

          {resourceType === 'link' || resourceType === 'article' ? (
            <div>
              <label className="block text-xs font-medium mb-1">External URL</label>
              <input
                type="url"
                value={externalUrl}
                onChange={(e) => setExternalUrl(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
          ) : resourceType === 'note' ? (
            <div>
              <label className="block text-xs font-medium mb-1">Note Content</label>
              <textarea
                rows={4}
                value={noteContent}
                onChange={(e) => setNoteContent(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
          ) : (
            <label className="cursor-pointer inline-flex items-center gap-2 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700">
              <Upload className="w-3.5 h-3.5" />
              <span>
                {uploading
                  ? 'Uploading...'
                  : uploadedMeta
                    ? `Uploaded: ${uploadedMeta.fileName}`
                    : 'Upload File (Max 25 MB)'}
              </span>
              <input
                type="file"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  setUploading(true);
                  try {
                    const res = await uploadUserFile(f);
                    setUploadedMeta(res);
                  } finally {
                    setUploading(false);
                  }
                }}
              />
            </label>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white">
              Save Resource
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(previewItem)}
        onClose={() => {
          if (previewUrl) URL.revokeObjectURL(previewUrl);
          setPreviewUrl(null);
          setPreviewItem(null);
        }}
        title={previewItem?.title || 'Preview'}
        maxWidthClass="max-w-3xl"
      >
        {previewItem && (
          <div className="space-y-3">
            {previewItem.noteContent && (
              <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800 text-sm whitespace-pre-wrap">
                {previewItem.noteContent}
              </div>
            )}
            {previewItem.externalUrl && (
              <div className="text-xs break-all">
                URL:{' '}
                <a
                  href={previewItem.externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-indigo-600 hover:underline"
                >
                  {previewItem.externalUrl}
                </a>
              </div>
            )}
            {previewUrl && previewItem.mimeType?.startsWith('image/') && (
              <img src={previewUrl} alt={previewItem.title} className="max-h-[65vh] mx-auto rounded-lg" />
            )}
            {previewUrl && previewItem.mimeType?.startsWith('video/') && (
              <video src={previewUrl} controls className="w-full max-h-[65vh] rounded-lg" />
            )}
            {previewUrl && previewItem.mimeType === 'application/pdf' && (
              <iframe src={previewUrl} title={previewItem.title} className="w-full h-[65vh] rounded-lg border" />
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};
