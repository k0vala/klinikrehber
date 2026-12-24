// KlinikRehber — güvenli, bağımlılıksız markdown oluşturucu (LLM metni önce kaçırılır)

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function inline(text) {
  let s = escapeHtml(text);
  // inline code -> geçici yer tutucu (içinde bold/citation işlenmesin)
  const codes = [];
  s = s.replace(/`([^`]+)`/g, (_, c) => {
    codes.push(c);
    return `\u0000CODE${codes.length - 1}\u0000`;
  });
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_, label, url) => {
    return `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  });
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
  // kaynak atıfları: [1] veya [1, 2]
  s = s.replace(/\[(\d+(?:\s*[,;]\s*\d+)*)\]/g, (_, nums) => {
    return nums
      .split(/[,;]/)
      .map((n) => {
        const num = n.trim();
        return `<button type="button" class="cite" data-action="cite" data-n="${num}" title="Kaynağı gör: [${num}]">[${num}]</button>`;
      })
      .join('');
  });
  s = s.replace(/\u0000CODE(\d+)\u0000/g, (_, i) => `<code>${codes[Number(i)] || ''}</code>`);
  return s;
}

export function renderMarkdown(md) {
  const src = String(md ?? '').replace(/\r\n/g, '\n').trim();
  if (!src) return '';
  const lines = src.split('\n');
  const out = [];
  let para = [];
  let listType = null;
  let listItems = [];

  const flushPara = () => {
    if (para.length) {
      out.push(`<p>${inline(para.join(' '))}</p>`);
      para = [];
    }
  };
  const flushList = () => {
    if (listType && listItems.length) {
      out.push(`<${listType}>${listItems.map((li) => `<li>${inline(li)}</li>`).join('')}</${listType}>`);
    }
    listType = null;
    listItems = [];
  };

  for (let raw of lines) {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim()) {
      flushPara();
      flushList();
      continue;
    }
    const h = line.match(/^\s{0,3}(#{1,6})\s+(.*)$/);
    if (h) {
      flushPara();
      flushList();
      const level = Math.min(4, Math.max(2, h[1].length + 1));
      out.push(`<h${level} class="md-heading">${inline(h[2])}</h${level}>`);
      continue;
    }
    if (/^\s*([-*•])\s+/.test(line)) {
      flushPara();
      const item = line.replace(/^\s*([-*•])\s+/, '');
      if (listType && listType !== 'ul') flushList();
      listType = 'ul';
      listItems.push(item);
      continue;
    }
    const ol = line.match(/^\s*(\d+)[.)]\s+(.*)$/);
    if (ol) {
      flushPara();
      if (listType && listType !== 'ol') flushList();
      listType = 'ol';
      listItems.push(ol[2]);
      continue;
    }
    if (/^\s*>\s?/.test(line)) {
      flushPara();
      flushList();
      out.push(`<blockquote>${inline(line.replace(/^\s*>\s?/, ''))}</blockquote>`);
      continue;
    }
    if (/^\s*([-*_]){3,}\s*$/.test(line)) {
      flushPara();
      flushList();
      out.push('<hr>');
      continue;
    }
    if (listType) {
      // liste maddesinin devam satırı
      listItems[listItems.length - 1] += ' ' + line.trim();
      continue;
    }
    para.push(line.trim());
  }
  flushPara();
  flushList();
  return out.join('\n');
}

export function stripMarkdown(md) {
  return String(md ?? '')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*[-*•]\s+/gm, '')
    .trim();
}
