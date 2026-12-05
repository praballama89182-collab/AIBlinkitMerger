export interface GridCopyStyleMeta {
  bold?: boolean;
  align?: 'left' | 'center' | 'right';
  bg?: string;
  color?: string;
}

export interface GridCopyCell {
  text: string;
  meta?: GridCopyStyleMeta;
}

/**
 * Removes decorative UI icons/prefixes/arrows/emojis (e.g. 📍, 🏙️, 🌐, ▸, •, ↳, →, ★)
 * so copied keywords, campaign names, product names, and region labels paste
 * cleanly into any Excel or spreadsheet without UI symbols.
 */
export function stripUiSigns(raw: string): string {
  if (!raw) return '';
  let s = raw
    // Remove leading/trailing variation selectors & zero-width joiners
    .replace(/[\uFE0E\uFE0F\u200D]/g, '')
    // Remove all Unicode emojis / pictographs anywhere in decorative prefixes/suffixes
    .replace(/\p{Extended_Pictographic}/gu, '')
    // Remove common UI symbols, bullets, arrows, box-drawing, checkmarks, geometric shapes
    .replace(/[📍🏙🌐↳▸▾►◀◄•●▪◦├└│┃─━→←↑↓↔↕★☆✓✔✕✖✗✘⚠⚡🔥🎯📦🛒🚀🔸🔹]/gu, ' ')
    // Collapse extra whitespace created by stripped symbols
    .replace(/\s+/g, ' ')
    .trim();

  // Strip stray leading non-word punctuation/signs (keep negative/positive sign when attached to a number, or quotes/brackets if none)
  if (!/^[+-]?\d/.test(s) && !/^₹\d/.test(s)) {
    s = s.replace(/^[•·\-–—+*~=|#>:]+\s*/g, '').replace(/\s*[•·↑↓→←]+$/g, '').trim();
  }
  return s;
}

export function stripUiSignsMultiline(raw: string): string {
  if (!raw) return '';
  return raw
    .split(/\r?\n/)
    .map((line) =>
      line
        .split('\t')
        .map((part) => stripUiSigns(part))
        .join('\t')
    )
    .join('\r\n');
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildExcelHtmlTable(
  rows: Array<Array<GridCopyCell | null>>,
  headerRowCount = 0
): string {
  const trs = rows
    .map((cols, rIdx) => {
      const isHeader = rIdx < headerRowCount;
      const tag = isHeader ? 'th' : 'td';
      const cells = cols
        .map((cell) => {
          const cleanText = cell ? stripUiSigns(cell.text) : '';
          if (!cell) {
            return `<${tag} style="border:1px solid #cbd5e1;padding:6px 10px;font-family:Arial,Helvetica,sans-serif;font-size:10pt;"></${tag}>`;
          }
          const align = cell.meta?.align ?? 'center';
          const weight = cell.meta?.bold || isHeader ? '700' : '400';
          const bg = cell.meta?.bg ?? (isHeader ? '#eff6ff' : '#ffffff');
          const color = cell.meta?.color ?? (isHeader ? '#1e3a8a' : '#0f172a');
          return `<${tag} style="border:1px solid #cbd5e1;padding:6px 10px;font-family:Arial,Helvetica,sans-serif;font-size:10pt;font-weight:${weight};text-align:${align};background-color:${bg};color:${color};white-space:nowrap;">${escapeHtml(
            cleanText
          )}</${tag}>`;
        })
        .join('');
      return `<tr>${cells}</tr>`;
    })
    .join('');

  return `<html><head><meta charset="utf-8"></head><body><!--StartFragment--><table border="1" cellspacing="0" cellpadding="4" style="border-collapse:collapse;font-family:Arial,Helvetica,sans-serif;font-size:10pt;"><tbody>${trs}</tbody></table><!--EndFragment--></body></html>`;
}

export function buildExcelTsv(rows: Array<Array<GridCopyCell | null>>): string {
  return rows
    .map((cols) =>
      cols
        .map((cell) => {
          if (!cell) return '';
          const cleaned = stripUiSigns(cell.text).replace(/\r?\n|\t/g, ' ');
          return cleaned;
        })
        .join('\t')
    )
    .join('\r\n');
}

function fallbackCopyPlainTextarea(text: string): boolean {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', 'true');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.top = '0';
    document.body.appendChild(ta);
    ta.focus({ preventScroll: true });
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

/**
 * Fallback that copies an off-screen HTML <table> via execCommand('copy'),
 * which writes BOTH text/html and tabular text/plain into the system clipboard
 * even in restricted iframe contexts where navigator.clipboard.write is blocked.
 */
function fallbackCopyHtmlTableElement(htmlTable: string): boolean {
  try {
    const host = document.createElement('div');
    host.contentEditable = 'true';
    host.style.position = 'fixed';
    host.style.left = '-9999px';
    host.style.top = '0';
    host.style.opacity = '0';
    host.style.pointerEvents = 'none';
    host.innerHTML = htmlTable;
    document.body.appendChild(host);
    host.focus({ preventScroll: true });

    const range = document.createRange();
    range.selectNodeContents(host);
    const sel = window.getSelection();
    if (!sel) {
      document.body.removeChild(host);
      return false;
    }
    sel.removeAllRanges();
    sel.addRange(range);

    const ok = document.execCommand('copy');
    sel.removeAllRanges();
    document.body.removeChild(host);
    return ok;
  } catch {
    return false;
  }
}

export async function copyTextSafe(text: string): Promise<boolean> {
  const cleaned = stripUiSignsMultiline(text);
  if (fallbackCopyPlainTextarea(cleaned)) {
    return true;
  }
  if (typeof window !== 'undefined' && window.navigator?.clipboard?.writeText) {
    try {
      await window.navigator.clipboard.writeText(cleaned);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export async function copyGridToExcel(
  rows: Array<Array<GridCopyCell | null>>,
  headerRowCount = 0
): Promise<boolean> {
  if (rows.length === 0) return false;
  const tsv = buildExcelTsv(rows);

  // Single cell copy: plain clean string without extra HTML wrapper/newlines
  if (rows.length === 1 && rows[0].length === 1 && headerRowCount === 0) {
    if (fallbackCopyPlainTextarea(tsv)) {
      return true;
    }
    if (typeof window !== 'undefined' && window.navigator?.clipboard?.writeText) {
      try {
        await window.navigator.clipboard.writeText(tsv);
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  const html = buildExcelHtmlTable(rows, headerRowCount);

  if (fallbackCopyHtmlTableElement(html)) {
    return true;
  }
  if (fallbackCopyPlainTextarea(tsv)) {
    return true;
  }

  if (
    typeof window !== 'undefined' &&
    window.navigator?.clipboard?.write &&
    typeof ClipboardItem !== 'undefined'
  ) {
    try {
      await window.navigator.clipboard.write([
        new ClipboardItem({
          'text/plain': new Blob([tsv], { type: 'text/plain' }),
          'text/html': new Blob([html], { type: 'text/html' }),
        }),
      ]);
      return true;
    } catch {
      return false;
    }
  }

  return false;
}
