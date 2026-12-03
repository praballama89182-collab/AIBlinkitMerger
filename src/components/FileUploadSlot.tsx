import React, { useRef, useState } from 'react';
import { FileSpreadsheet, Plus, Trash2, Upload, X } from 'lucide-react';

interface CompactUploadGroupProps {
  title: string;
  subtitle: string;
  accentColor: 'cobalt' | 'sky';
  slotPrefix: string;
  slots: Array<File | null>;
  accept: string;
  onAssignSlot: (slotIndex: number, files: File[]) => void;
  onBatchAssign: (files: File[]) => void;
  onClearSlot: (slotIndex: number) => void;
  onClearAll: () => void;
  batchInputRef?: React.RefObject<HTMLInputElement>;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const CompactUploadGroup: React.FC<CompactUploadGroupProps> = ({
  title,
  subtitle,
  accentColor,
  slotPrefix,
  slots,
  accept,
  onAssignSlot,
  onBatchAssign,
  onClearSlot,
  onClearAll,
  batchInputRef,
}) => {
  const internalBatchRef = useRef<HTMLInputElement>(null);
  const slotInputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const [groupDragOver, setGroupDragOver] = useState(false);
  const [hoverSlot, setHoverSlot] = useState<number | null>(null);

  const loadedCount = slots.filter((f) => f !== null).length;
  const triggerBatch = () => {
    if (batchInputRef?.current) {
      batchInputRef.current.click();
    } else {
      internalBatchRef.current?.click();
    }
  };

  return (
    <div
      className={`surface-panel p-4 transition-colors ${
        groupDragOver ? 'border-[#1D4ED8] bg-[#EFF6FF]/60' : ''
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        setGroupDragOver(true);
      }}
      onDragLeave={() => setGroupDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setGroupDragOver(false);
        setHoverSlot(null);
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          onBatchAssign(Array.from(e.dataTransfer.files));
        }
      }}
    >
      <input
        ref={batchInputRef ?? internalBatchRef}
        type="file"
        accept={accept}
        multiple
        style={{ display: 'none' }}
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onBatchAssign(Array.from(e.target.files));
          }
          e.target.value = '';
        }}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 border ${
              accentColor === 'cobalt'
                ? 'bg-[#1D4ED8] border-[#1E40AF] text-white'
                : 'bg-[#0284C7] border-[#0369A1] text-white'
            }`}
          >
            <FileSpreadsheet size={15} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-[#0F172A] m-0 truncate">{title}</h2>
              <span className="text-[11px] font-bold px-1.5 py-0.5 rounded bg-[#EFF6FF] text-[#1D4ED8] tabular-nums border border-[#BFDBFE] shrink-0">
                {loadedCount}/5
              </span>
            </div>
            <p className="text-[11.5px] text-slate-500 m-0 truncate">{subtitle}</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {loadedCount > 0 && (
            <button
              type="button"
              className="btn-secondary"
              style={{ minHeight: '30px', padding: '4px 9px', fontSize: '12px' }}
              onClick={onClearAll}
              title={`Clear all ${title}`}
            >
              <Trash2 size={13} />
              <span>Clear</span>
            </button>
          )}
          <button
            type="button"
            className={accentColor === 'cobalt' ? 'btn-primary' : 'btn-accent'}
            style={{ minHeight: '30px', padding: '4px 10px', fontSize: '12px' }}
            onClick={triggerBatch}
          >
            <Upload size={13} />
            <span>Add Files</span>
          </button>
        </div>
      </div>

      {/* 5 Compact Boxed File Slots */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {slots.map((file, i) => {
          const isOver = hoverSlot === i;
          return (
            <div
              key={`${slotPrefix}-${i}`}
              className={`relative rounded-lg border transition-colors min-h-[62px] flex flex-col justify-center ${
                file
                  ? 'bg-[#EFF6FF]/70 border-[#3B82F6]/45 hover:border-[#1D4ED8]'
                  : isOver
                    ? 'bg-[#E0F2FE] border-[#0284C7]'
                    : 'bg-[#F8FAFC] border-dashed border-slate-300 hover:border-[#60A5FA] hover:bg-white'
              }`}
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setHoverSlot(i);
              }}
              onDragLeave={(e) => {
                e.stopPropagation();
                setHoverSlot(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setHoverSlot(null);
                setGroupDragOver(false);
                if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                  onAssignSlot(i, Array.from(e.dataTransfer.files));
                }
              }}
            >
              <input
                ref={(el) => {
                  slotInputRefs.current[i] = el;
                }}
                type="file"
                accept={accept}
                multiple
                style={{ display: 'none' }}
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    onAssignSlot(i, Array.from(e.target.files));
                  }
                  e.target.value = '';
                }}
              />

              {file ? (
                <div className="p-2 pr-6 flex flex-col justify-between h-full gap-1">
                  <button
                    type="button"
                    onClick={() => slotInputRefs.current[i]?.click()}
                    className="text-left bg-transparent border-0 p-0 cursor-pointer min-w-0"
                    title={`Replace ${file.name}`}
                  >
                    <div className="text-[11px] font-bold text-[#1D4ED8] leading-tight">
                      {slotPrefix} {i + 1}
                    </div>
                    <div
                      className="text-[11.5px] font-semibold text-slate-900 truncate mt-0.5"
                      title={file.name}
                    >
                      {file.name}
                    </div>
                    <div className="text-[10.5px] text-slate-500 tabular-nums">
                      {formatBytes(file.size)}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onClearSlot(i);
                    }}
                    title={`Remove ${slotPrefix} ${i + 1}`}
                    aria-label={`Remove ${slotPrefix} ${i + 1}`}
                    className="absolute top-1.5 right-1.5 text-slate-400 hover:text-[#1E3A8A] bg-transparent border-0 p-0.5 rounded cursor-pointer"
                  >
                    <X size={13} />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => slotInputRefs.current[i]?.click()}
                  className="w-full h-full p-2 bg-transparent border-0 cursor-pointer flex flex-col items-center justify-center gap-1 text-center"
                >
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700">
                    <Plus size={12} className="text-[#0284C7]" />
                    {slotPrefix} {i + 1}
                  </span>
                  <span className="text-[10.5px] text-slate-500">Drop or click</span>
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
