import React, { useRef, useState } from 'react';
import { FileSpreadsheet, Upload, X } from 'lucide-react';

interface FileUploadSlotProps {
  label: string;
  file: File | null;
  accept: string;
  onSelect: (files: File[]) => void;
  onClear: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const FileUploadSlot: React.FC<FileUploadSlotProps> = ({
  label,
  file,
  accept,
  onSelect,
  onClear,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  const handleFileList = (list: FileList | null) => {
    if (list && list.length > 0) {
      onSelect(Array.from(list));
    }
  };

  return (
    <div
      className={`rounded-xl border transition-colors p-3 flex flex-col justify-between gap-2.5 ${
        file
          ? 'bg-white border-emerald-200'
          : dragOver
            ? 'bg-emerald-50/50 border-[#0C831F]'
            : 'bg-white border-slate-200 hover:border-slate-300'
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        handleFileList(e.dataTransfer.files);
      }}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple
        style={{ display: 'none' }}
        onChange={(e) => {
          handleFileList(e.target.files);
          e.target.value = '';
        }}
      />

      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-700 whitespace-nowrap truncate">
          {label}
        </span>
        {file && (
          <button
            type="button"
            onClick={onClear}
            title="Remove file"
            aria-label={`Remove ${label}`}
            className="text-slate-400 hover:text-slate-700 bg-transparent border-0 p-1 rounded cursor-pointer flex items-center justify-center"
          >
            <X size={14} />
          </button>
        )}
      </div>

      {file ? (
        <div className="flex items-center gap-2.5 py-1.5 px-2.5 rounded-lg bg-slate-50 border border-slate-200">
          <FileSpreadsheet size={16} className="text-[#0C831F] shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-slate-900 truncate" title={file.name}>
              {file.name}
            </div>
            <div className="text-[11px] text-slate-500 tabular-nums">
              {formatBytes(file.size)}
            </div>
          </div>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 bg-transparent border-0 cursor-pointer whitespace-nowrap shrink-0"
          >
            Replace
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="w-full py-3.5 px-2 rounded-lg border border-dashed border-slate-300 bg-slate-50/70 hover:bg-slate-100/80 hover:border-slate-400 transition-colors cursor-pointer flex flex-col items-center justify-center gap-1.5 text-center"
        >
          <Upload size={16} className="text-slate-500" />
          <span className="text-xs font-medium text-slate-700">Drop or browse</span>
        </button>
      )}
    </div>
  );
};
