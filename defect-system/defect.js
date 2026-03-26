/*
  defect.js
  - Lightweight defect annotation system that attaches to images marked with `data-defect-report="true"`.
  - Works offline, requires no external dependencies, and does not change existing HTML structure.
  
  Usage:
    <link rel="stylesheet" href="defect-system/defect.css">
    <script src="defect-system/defect.js"></script>

  For each image you want to annotate, add:
    <img src="..." data-defect-report="true">
*/

(function () {
  const STORAGE_KEY = 'defectReports_v1';
  const DEFAULT_TOAST_DURATION = 2800;

  const state = {
    images: new Map(),
    popup: null,
    toastContainer: null,
    exportButton: null,
  };

  /**
   * Safe string key for storage (based on image source or explicit id).
   */
  function deriveImageId(img) {
    // Prefer a custom id if provided explicitly
    if (img.dataset.defectReportId) {
      return String(img.dataset.defectReportId);
    }

    if (img.id) {
      return `img:${img.id}`;
    }

    // Use the currentSrc (responsive images) or fallback to src.
    return `img:${img.currentSrc || img.src}`;
  }

  function loadStorage() {
    try {
      const str = localStorage.getItem(STORAGE_KEY);
      if (!str) return {};
      return JSON.parse(str) || {};
    } catch (error) {
      console.warn('Defect system: could not read localStorage', error);
      return {};
    }
  }

  function saveStorage(data) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (error) {
      console.warn('Defect system: could not save to localStorage', error);
    }
  }

  function toast(message) {
    if (!state.toastContainer) {
      state.toastContainer = document.createElement('div');
      state.toastContainer.className = 'defect-toast-container';
      document.body.appendChild(state.toastContainer);
    }

    const toast = document.createElement('div');
    toast.className = 'defect-toast';
    toast.textContent = message;
    state.toastContainer.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(10px)';
      setTimeout(() => toast.remove(), 320);
    }, DEFAULT_TOAST_DURATION);
  }

  function createExportButton() {
    if (state.exportButton) return;

    const btn = document.createElement('button');
    btn.className = 'defect-export-button';
    btn.type = 'button';
    btn.innerText = 'Export defect report';
    btn.addEventListener('click', () => {
      const all = loadStorage();
      const payload = Object.values(all).flat();
      if (!payload.length) {
        toast('Nenhum defeito registrado para exportar.');
        return;
      }

      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      const now = new Date();
      const timestamp = now
        .toISOString()
        .replace(/[:.]/g, '-')
        .replace('T', '_')
        .replace('Z', '');
      link.download = `defect-report_${timestamp}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      toast('Exportado com sucesso!');
    });

    document.body.appendChild(btn);
    state.exportButton = btn;
  }

  function createPopup(options) {
    destroyPopup();

    const { x, y, defect, onSave, onDelete, onCancel } = options;

    const popup = document.createElement('div');
    popup.className = 'defect-popup';

    const title = document.createElement('h4');
    title.textContent = defect ? 'Editar defeito' : 'Novo defeito';
    popup.appendChild(title);

    const textarea = document.createElement('textarea');
    textarea.value = (defect && defect.description) || '';
    textarea.placeholder = 'Descreva o defeito...';
    popup.appendChild(textarea);

    const actions = document.createElement('div');
    actions.className = 'defect-actions';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.textContent = 'Cancelar';
    cancelBtn.addEventListener('click', () => {
      destroyPopup();
      onCancel && onCancel();
    });
    actions.appendChild(cancelBtn);

    if (defect) {
      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'danger';
      deleteBtn.textContent = 'Excluir';
      deleteBtn.addEventListener('click', () => {
        onDelete && onDelete(defect);
        destroyPopup();
      });
      actions.appendChild(deleteBtn);
    }

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'primary';
    saveBtn.textContent = defect ? 'Salvar' : 'Adicionar';
    saveBtn.addEventListener('click', () => {
      const description = textarea.value.trim();
      if (!description) {
        textarea.focus();
        return;
      }
      onSave && onSave(description);
      destroyPopup();
    });
    actions.appendChild(saveBtn);

    popup.appendChild(actions);

    document.body.appendChild(popup);
    positionPopup(popup, x, y);
    textarea.focus();

    state.popup = popup;
  }

  function positionPopup(popup, x, y) {
    const padding = 12;
    const { innerWidth: winW, innerHeight: winH } = window;

    let left = x + 16;
    let top = y + 16;

    // Ensure popup stays inside viewport
    const rect = popup.getBoundingClientRect();
    if (left + rect.width + padding > winW) {
      left = Math.max(padding, x - rect.width - 16);
    }
    if (top + rect.height + padding > winH) {
      top = Math.max(padding, y - rect.height - 16);
    }

    popup.style.left = `${left}px`;
    popup.style.top = `${top}px`;
  }

  function destroyPopup() {
    if (!state.popup) return;
    state.popup.remove();
    state.popup = null;
  }

  function createMarkerElement(defect, imageMeta) {
    const marker = document.createElement('div');
    marker.className = 'defect-marker';
    marker.dataset.defectId = defect.uid;
    marker.title = defect.description;

    const updatePosition = () => {
      const { width, height } = imageMeta.img.getBoundingClientRect();
      const left = (defect.x / 100) * width;
      const top = (defect.y / 100) * height;
      marker.style.left = `${left}px`;
      marker.style.top = `${top}px`;
    };

    updatePosition();

    marker.addEventListener('click', (event) => {
      event.stopPropagation();
      const rect = imageMeta.img.getBoundingClientRect();
      const clickX = rect.left + (defect.x / 100) * rect.width;
      const clickY = rect.top + (defect.y / 100) * rect.height;

      createPopup({
        x: clickX,
        y: clickY,
        defect,
        onSave: (description) => {
          defect.description = description;
          marker.title = description;
          saveDefect(imageMeta, defect);
          toast('Defeito atualizado.');
        },
        onDelete: () => {
          removeDefect(imageMeta, defect.uid);
          toast('Defeito removido.');
        },
      });
    });

    imageMeta.overlay.appendChild(marker);
    imageMeta.markers.set(defect.uid, { element: marker, updatePosition });
  }

  function ensureImageContainerPositioned(img) {
    const parent = img.parentElement;
    if (!parent) return;
    const style = window.getComputedStyle(parent);
    if (style.position === 'static') {
      parent.style.position = 'relative';
    }
  }

  function createOverlayForImage(img) {
    const overlay = document.createElement('div');
    overlay.className = 'defect-overlay';
    overlay.style.pointerEvents = 'none';
    overlay.setAttribute('aria-hidden', 'true');
    img.parentElement.insertBefore(overlay, img.nextSibling);
    return overlay;
  }

  function computeClickPosition(event, img) {
    const rect = img.getBoundingClientRect();
    const isTouch = event.type.startsWith('touch');
    const clientX = isTouch ? event.changedTouches[0].clientX : event.clientX;
    const clientY = isTouch ? event.changedTouches[0].clientY : event.clientY;
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const pctX = (x / rect.width) * 100;
    const pctY = (y / rect.height) * 100;
    return {
      px: pctX < 0 ? 0 : pctX > 100 ? 100 : pctX,
      py: pctY < 0 ? 0 : pctY > 100 ? 100 : pctY,
      cx: clientX,
      cy: clientY,
    };
  }

  function createDefect(imageMeta, x, y, description) {
    const defect = {
      uid: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2),
      image_id: imageMeta.imageId,
      x: parseFloat(x.toFixed(6)),
      y: parseFloat(y.toFixed(6)),
      description: description.trim(),
      date: new Date().toISOString(),
    };
    const all = loadStorage();
    const bucket = all[imageMeta.imageId] || [];
    bucket.push(defect);
    all[imageMeta.imageId] = bucket;
    saveStorage(all);
    createMarkerElement(defect, imageMeta);
    toast('Defeito adicionado.');
  }

  function saveDefect(imageMeta, defect) {
    const all = loadStorage();
    const bucket = all[imageMeta.imageId] || [];
    const idx = bucket.findIndex((d) => d.uid === defect.uid);
    if (idx !== -1) {
      bucket[idx] = defect;
      all[imageMeta.imageId] = bucket;
      saveStorage(all);
    }
  }

  function removeDefect(imageMeta, defectId) {
    const all = loadStorage();
    const bucket = all[imageMeta.imageId] || [];
    const filtered = bucket.filter((d) => d.uid !== defectId);
    all[imageMeta.imageId] = filtered;
    saveStorage(all);

    const markerMeta = imageMeta.markers.get(defectId);
    if (markerMeta) {
      markerMeta.element.remove();
      imageMeta.markers.delete(defectId);
    }
  }

  function syncMarkersToImage(imageMeta) {
    const rect = imageMeta.img.getBoundingClientRect();
    const scaleX = rect.width / imageMeta.imageNaturalWidth;
    const scaleY = rect.height / imageMeta.imageNaturalHeight;

    imageMeta.markers.forEach((meta) => meta.updatePosition());
  }

  function attachToImage(img) {
    const imageId = deriveImageId(img);
    const cached = state.images.get(imageId);
    if (cached) return;

    ensureImageContainerPositioned(img);

    const overlay = createOverlayForImage(img);

    const imageMeta = {
      img,
      imageId,
      overlay,
      markers: new Map(),
      imageNaturalWidth: img.naturalWidth || img.width,
      imageNaturalHeight: img.naturalHeight || img.height,
      resizeObserver: null,
    };

    state.images.set(imageId, imageMeta);

    const onImageClick = (event) => {
      // Ignore if this is a click on a marker itself.
      if (event.target !== img) return;

      const { px, py, cx, cy } = computeClickPosition(event, img);
      createPopup({
        x: cx,
        y: cy,
        onSave: (description) => createDefect(imageMeta, px, py, description),
        onCancel: () => {},
      });
    };

    const onTouchEnd = (event) => {
      if (!event.changedTouches || !event.changedTouches.length) return;
      if (event.target !== img) return;
      event.preventDefault();
      const { px, py, cx, cy } = computeClickPosition(event, img);
      createPopup({
        x: cx,
        y: cy,
        onSave: (description) => createDefect(imageMeta, px, py, description),
        onCancel: () => {},
      });
    };

    img.addEventListener('click', onImageClick);
    img.addEventListener('touchend', onTouchEnd, { passive: false });

    const loadSaved = () => {
      const all = loadStorage();
      const bucket = all[imageMeta.imageId] || [];
      if (!bucket.length) return;
      bucket.forEach((defect) => {
        createMarkerElement(defect, imageMeta);
      });
    };

    const updateOverlayPosition = () => {
      const rect = img.getBoundingClientRect();
      overlay.style.width = `${rect.width}px`;
      overlay.style.height = `${rect.height}px`;
      overlay.style.top = `${img.offsetTop}px`;
      overlay.style.left = `${img.offsetLeft}px`;

      syncMarkersToImage(imageMeta);
    };

    // ResizeObserver to keep overlay in sync with image
    if ('ResizeObserver' in window) {
      imageMeta.resizeObserver = new ResizeObserver(updateOverlayPosition);
      imageMeta.resizeObserver.observe(img);
    } else {
      window.addEventListener('resize', updateOverlayPosition);
    }

    // When image loads (including cached), update positions.
    if (img.complete) {
      updateOverlayPosition();
      loadSaved();
    } else {
      img.addEventListener('load', () => {
        imageMeta.imageNaturalWidth = img.naturalWidth;
        imageMeta.imageNaturalHeight = img.naturalHeight;
        updateOverlayPosition();
        loadSaved();
      });
    }

    // Keep popups closed if user clicks elsewhere
    window.addEventListener('click', (event) => {
      if (!state.popup) return;
      if (state.popup.contains(event.target)) return;
      destroyPopup();
    });

    // Reposition popup after scroll so it stays aligned.
    window.addEventListener('scroll', () => {
      if (!state.popup) return;
      // Reposition it by simply hiding; user can reopen.
      destroyPopup();
    });
  }

  function init() {
    document.querySelectorAll('img[data-defect-report="true"]').forEach((img) => {
      attachToImage(img);
    });

    createExportButton();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
