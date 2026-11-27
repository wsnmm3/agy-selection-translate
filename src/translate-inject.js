(function () {
  const VER = '0.2.0';
  if (typeof window.__ag_sel_translate_cleanup === 'function') {
    try {
      window.__ag_sel_translate_cleanup();
    } catch {}
  }

  const TR_ID = 'ag-translate-popover';
  const TR_PILL_ID = 'ag-translate-trigger-pill';
  let disposed = false;
  let trTimer = 0;
  let trSeq = 0;
  let trAbort = null;
  const trCache = new Map();

  function ensureTranslatePopover() {
    if (!document.body) return null;
    let pop = document.getElementById(TR_ID);
    if (!pop) {
      pop = document.createElement('div');
      pop.id = TR_ID;
      pop.setAttribute('data-ag-token-ui', '1');

      const head = document.createElement('div');
      head.className = 'ag-tr-head';

      const title = document.createElement('span');
      title.className = 'ag-tr-title';
      title.textContent = '译 · EN → 中文';

      const actions = document.createElement('span');
      actions.className = 'ag-tr-actions';

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'ag-tr-btn';
      copyBtn.textContent = '复制';
      copyBtn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const bodyEl = pop.querySelector('.ag-tr-body');
        const txt = bodyEl ? bodyEl.textContent || '' : '';
        if (txt && navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(txt).then(() => {
            copyBtn.textContent = '已复制';
            setTimeout(() => {
              if (!disposed) copyBtn.textContent = '复制';
            }, 1200);
          }).catch(() => {});
        }
      });

      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'ag-tr-btn';
      closeBtn.textContent = '×';
      closeBtn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        hideTranslatePopover();
      });

      actions.appendChild(copyBtn);
      actions.appendChild(closeBtn);
      head.appendChild(title);
      head.appendChild(actions);

      const body = document.createElement('div');
      body.className = 'ag-tr-body';

      pop.appendChild(head);
      pop.appendChild(body);
      document.body.appendChild(pop);
    }
    return pop;
  }

  function hideTranslatePopover() {
    if (trTimer) {
      clearTimeout(trTimer);
      trTimer = 0;
    }
    if (trAbort) {
      try { trAbort.abort(); } catch {}
      trAbort = null;
    }
    trSeq++;
    const pop = document.getElementById(TR_ID);
    if (pop) pop.removeAttribute('data-visible');
  }

  function positionTranslatePopover(pop, rect) {
    if (!pop || !rect) return;
    pop.style.left = '0px';
    pop.style.top = '0px';
    pop.setAttribute('data-visible', '1');
    const popRect = pop.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = rect.left + rect.width / 2 - popRect.width / 2;
    left = Math.max(12, Math.min(left, vw - popRect.width - 12));
    let top = rect.top - popRect.height - 8;
    if (top < 12) {
      top = Math.min(vh - popRect.height - 12, rect.bottom + 8);
    }
    pop.style.left = Math.round(left) + 'px';
    pop.style.top = Math.round(Math.max(12, top)) + 'px';
  }

  function shouldTranslateSelection(text) {
    if (!text || text.length < 2 || text.length > 12000) return false;
    const latin = (text.match(/[A-Za-z]/g) || []).length;
    if (latin < 2) return false;
    const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length;
    if (cjk > 0 && latin < 6) return false;
    return true;
  }

  function isIgnoredSelectionTarget(node) {
    const el = node && node.nodeType === 1 ? node : node && node.parentElement;
    if (!el || !el.closest) return false;
    return Boolean(
      el.closest('#' + TR_ID + ', [data-ag-token-ui="1"], [contenteditable="true"], textarea, input, .monaco-editor, .xterm')
    );
  }

  function splitTranslateChunks(text, maxLen) {
    if (text.length <= maxLen) return [text];
    const chunks = [];
    let rest = text;
    while (rest.length > maxLen) {
      let cut = rest.lastIndexOf('\n', maxLen);
      if (cut < maxLen * 0.4) cut = rest.lastIndexOf('. ', maxLen);
      if (cut < maxLen * 0.4) cut = rest.lastIndexOf(' ', maxLen);
      if (cut < maxLen * 0.3) cut = maxLen;
      chunks.push(rest.slice(0, cut + 1));
      rest = rest.slice(cut + 1);
    }
    if (rest.length > 0) chunks.push(rest);
    return chunks;
  }

  function fetchGoogleTranslateChunk(chunk, signal) {
    return fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=zh-CN&dt=t', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: 'q=' + encodeURIComponent(chunk),
      signal: signal
    })
      .then((res) => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then((data) => {
        const out = Array.isArray(data && data[0])
          ? data[0].map((seg) => (seg && seg[0] ? seg[0] : '')).join('')
          : '';
        if (!out) throw new Error('Empty result');
        return out;
      });
  }

  function fetchMyMemorySingle(chunk, signal) {
    return fetch(
      'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(chunk) + '&langpair=en|zh-CN',
      { signal: signal }
    )
      .then((res) => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then((data) => {
        const out = data && data.responseData && data.responseData.translatedText;
        if (!out) throw new Error('Empty result');
        return out;
      });
  }

  function fetchTranslateChunk(chunk, signal) {
    return fetchGoogleTranslateChunk(chunk, signal).catch((err) => {
      if (err && err.name === 'AbortError') throw err;
      const subChunks = splitTranslateChunks(chunk, 450);
      return Promise.all(subChunks.map((sc) => fetchMyMemorySingle(sc, signal))).then((parts) => parts.join(''));
    });
  }

  function getSelectionRect(range, ev) {
    let rect = range.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) {
      const rects = range.getClientRects();
      if (rects && rects.length > 0) rect = rects[0];
    }
    if ((!rect || (rect.width === 0 && rect.height === 0)) && ev && typeof ev.clientX === 'number') {
      rect = { left: ev.clientX, top: ev.clientY, width: 1, height: 1, bottom: ev.clientY + 1 };
    }
    return rect;
  }

  function hideTranslateTriggerPill() {
    const pill = document.getElementById(TR_PILL_ID);
    if (pill) pill.removeAttribute('data-visible');
  }

  function ensureTranslateTriggerPill() {
    if (!document.body) return null;
    let pill = document.getElementById(TR_PILL_ID);
    if (!pill) {
      pill = document.createElement('button');
      pill.type = 'button';
      pill.id = TR_PILL_ID;
      pill.setAttribute('data-ag-token-ui', '1');
      pill.textContent = '翻译';
      pill.addEventListener('mousedown', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
      });
      pill.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const raw = pill._trRaw || '';
        const rect = pill._trRect || null;
        hideTranslateTriggerPill();
        if (raw && rect) runSelectionTranslate(rect, raw);
      });
      document.body.appendChild(pill);
    }
    return pill;
  }

  function showTranslateTriggerPill(rect, raw) {
    const pill = ensureTranslateTriggerPill();
    if (!pill || !rect) return;
    pill._trRaw = raw;
    pill._trRect = {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
      bottom: rect.bottom
    };
    pill.style.left = '0px';
    pill.style.top = '0px';
    pill.setAttribute('data-visible', '1');
    const pr = pill.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = rect.left + rect.width / 2 - pr.width / 2;
    left = Math.max(12, Math.min(left, vw - pr.width - 12));
    let top = rect.top - pr.height - 6;
    if (top < 12) {
      top = Math.min(vh - pr.height - 12, rect.bottom + 6);
    }
    pill.style.left = Math.round(left) + 'px';
    pill.style.top = Math.round(Math.max(12, top)) + 'px';
  }

  function runSelectionTranslate(rect, raw) {
    if (disposed || !raw || !rect) return;
    const pop = ensureTranslatePopover();
    if (!pop) return;
    const bodyEl = pop.querySelector('.ag-tr-body');
    const titleEl = pop.querySelector('.ag-tr-title');
    if (titleEl) titleEl.textContent = '译 · EN → 中文';

    if (trCache.has(raw)) {
      pop.setAttribute('data-state', 'done');
      if (bodyEl) bodyEl.textContent = trCache.get(raw);
      positionTranslatePopover(pop, rect);
      return;
    }

    if (trAbort) {
      try { trAbort.abort(); } catch {}
    }
    const seq = ++trSeq;
    trAbort = typeof AbortController !== 'undefined' ? new AbortController() : null;

    pop.setAttribute('data-state', 'loading');
    if (bodyEl) bodyEl.textContent = '正在翻译…';
    positionTranslatePopover(pop, rect);

    const chunks = splitTranslateChunks(raw, 3500);
    const signal = trAbort ? trAbort.signal : undefined;

    Promise.all(chunks.map((c) => fetchTranslateChunk(c, signal)))
      .then((parts) => {
        if (disposed || seq !== trSeq) return;
        const translated = parts.join('');
        if (trCache.size >= 80) {
          const firstKey = trCache.keys().next().value;
          trCache.delete(firstKey);
        }
        trCache.set(raw, translated);
        pop.setAttribute('data-state', 'done');
        if (bodyEl) bodyEl.textContent = translated;
        positionTranslatePopover(pop, rect);
      })
      .catch((err) => {
        if (disposed || seq !== trSeq || (err && err.name === 'AbortError')) return;
        pop.setAttribute('data-state', 'error');
        if (bodyEl) bodyEl.textContent = '翻译失败：' + (err && err.message ? err.message : '网络异常');
        positionTranslatePopover(pop, rect);
      });
  }

  function handleSelectionTranslate(ev) {
    if (disposed) return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (isIgnoredSelectionTarget(range.commonAncestorContainer)) return;

    const raw = String(sel.toString() || '').trim();
    if (!shouldTranslateSelection(raw)) return;

    const rect = getSelectionRect(range, ev);
    if (!rect) return;

    showTranslateTriggerPill(rect, raw);
  }

  function onDocMouseUp(ev) {
    if (disposed) return;
    if (
      ev &&
      ev.target instanceof Element &&
      (ev.target.closest('#' + TR_ID) || ev.target.closest('#' + TR_PILL_ID))
    ) {
      return;
    }
    if (trTimer) clearTimeout(trTimer);
    trTimer = setTimeout(() => {
      trTimer = 0;
      handleSelectionTranslate(ev);
    }, 120);
  }

  function onDocMouseDown(ev) {
    if (disposed) return;
    if (
      ev &&
      ev.target instanceof Element &&
      (ev.target.closest('#' + TR_ID) || ev.target.closest('#' + TR_PILL_ID))
    ) {
      return;
    }
    hideTranslateTriggerPill();
    hideTranslatePopover();
  }

  function onDocKeyDown(ev) {
    if (disposed) return;
    if (ev && ev.key === 'Escape') {
      hideTranslateTriggerPill();
      hideTranslatePopover();
    }
  }

  document.addEventListener('mouseup', onDocMouseUp, true);
  document.addEventListener('mousedown', onDocMouseDown, true);
  document.addEventListener('keydown', onDocKeyDown, true);

  function cleanupAll() {
    if (disposed) return;
    disposed = true;
    document.removeEventListener('mouseup', onDocMouseUp, true);
    document.removeEventListener('mousedown', onDocMouseDown, true);
    document.removeEventListener('keydown', onDocKeyDown, true);
    hideTranslateTriggerPill();
    hideTranslatePopover();
    const pop = document.getElementById(TR_ID);
    if (pop) pop.remove();
    const trPill = document.getElementById(TR_PILL_ID);
    if (trPill) trPill.remove();
    if (window.__ag_sel_translate_ver === VER) {
      delete window.__ag_sel_translate_ver;
    }
  }

  window.__ag_sel_translate_ver = VER;
  window.__ag_sel_translate_cleanup = cleanupAll;
})();
