import { Chess } from '../vendor/chess.js';
import { BOARD_THEME_PRESETS } from './chessData.js';
import { ChessBoardController, createDefaultBoardTheme } from './boardRenderer.js';
import {
  ALL_PIECE_KEYS,
  PIECE_LABELS,
  PIECE_STYLE_DEFINITIONS,
  renderChessPieceHtml,
} from './pieceStyles.js';

function resizeImageFileToDataUrl(file, maxSize = 480, mime = 'image/webp') {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, maxSize / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(16, Math.round((img.width || maxSize) * scale));
        const h = Math.max(16, Math.round((img.height || maxSize) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas unavailable.');
        ctx.drawImage(img, 0, 0, w, h);
        const out = canvas.toDataURL(mime, 0.88);
        URL.revokeObjectURL(url);
        resolve(out);
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not decode uploaded image. Use PNG, JPEG, or WebP.'));
    };
    img.src = url;
  });
}

export function renderStudioWorkspace({
  containerEl,
  activeTheme,
  activePieceStyle,
  activeCustomPieces,
  savedThemes,
  savedPieceSets,
  escapeHtml,
  onThemeChange,
  onPieceChange,
  onSaveTheme,
  onDeleteTheme,
  onSavePieceSet,
  onDeletePieceSet,
}) {
  let workingTheme = { ...createDefaultBoardTheme(), ...(activeTheme || {}) };
  let workingPieceStyle = activePieceStyle || 'futuristic-chrome';
  let workingCustomPieces = { ...(activeCustomPieces || {}) };
  let cropTarget = 'board'; // 'board' | 'light' | 'dark'
  let previewBoardOrientation = 'w';
  let activeSubTab = 'board'; // 'board' | 'pieces'
  let loadedSourceImage = null;

  const getCropObj = () => {
    if (cropTarget === 'light') return (workingTheme.lightCrop ||= createDefaultBoardTheme().lightCrop);
    if (cropTarget === 'dark') return (workingTheme.darkCrop ||= createDefaultBoardTheme().darkCrop);
    return (workingTheme.boardCrop ||= createDefaultBoardTheme().boardCrop);
  };

  const getTargetDataUrl = () => {
    if (cropTarget === 'light') return workingTheme.lightSquareImageDataUrl || '';
    if (cropTarget === 'dark') return workingTheme.darkSquareImageDataUrl || '';
    return workingTheme.boardImageDataUrl || '';
  };

  const setTargetDataUrl = (url) => {
    if (cropTarget === 'light') workingTheme.lightSquareImageDataUrl = url;
    else if (cropTarget === 'dark') workingTheme.darkSquareImageDataUrl = url;
    else workingTheme.boardImageDataUrl = url;
  };

  let previewBoard = null;

  const refreshBoardPreview = () => {
    if (previewBoard) {
      previewBoard.setState({
        theme: workingTheme,
        pieceStyle: workingPieceStyle,
        customPieces: workingCustomPieces,
        orientation: previewBoardOrientation,
      });
    }
    onThemeChange(workingTheme);
    drawCropCanvas();
  };

  const drawCropCanvas = () => {
    const canvas = containerEl.querySelector('#studioCropCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Checkerboard background
    ctx.fillStyle = '#0c0d12';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#181a24';
    for (let y = 0; y < h; y += 20) {
      for (let x = 0; x < w; x += 20) {
        if (((x + y) / 20) % 2 === 0) ctx.fillRect(x, y, 20, 20);
      }
    }

    const src = getTargetDataUrl();
    const crop = getCropObj();

    if (src && (!loadedSourceImage || loadedSourceImage.datasetSrc !== src)) {
      const im = new Image();
      im.onload = () => {
        im.datasetSrc = src;
        loadedSourceImage = im;
        drawCropCanvas();
      };
      im.src = src;
      return;
    }

    if (src && loadedSourceImage) {
      ctx.save();
      ctx.filter = `brightness(${crop.brightness}%) contrast(${crop.contrast}%) saturate(${crop.saturate}%)`;
      ctx.globalAlpha = (crop.opacity ?? 88) / 100;

      // Irregular / uneven edge clip path
      const leftPx = (crop.cropLeft / 100) * w;
      const rightPx = w - (crop.cropRight / 100) * w;
      const topPx = (crop.cropTop / 100) * h;
      const botPx = h - (crop.cropBottom / 100) * h;

      ctx.beginPath();
      ctx.rect(leftPx, topPx, Math.max(8, rightPx - leftPx), Math.max(8, botPx - topPx));
      ctx.clip();

      ctx.translate(w / 2 + (crop.panX / 100) * w * 0.4, h / 2 + (crop.panY / 100) * h * 0.4);
      ctx.transform(1, Math.tan((crop.skewY * Math.PI) / 180), Math.tan((crop.skewX * Math.PI) / 180), 1, 0, 0);
      ctx.scale(crop.zoom, crop.zoom);

      const scaleBase =
        crop.fitMode === 'contain'
          ? Math.min(w / loadedSourceImage.width, h / loadedSourceImage.height)
          : Math.max(w / loadedSourceImage.width, h / loadedSourceImage.height);
      const dw = loadedSourceImage.width * scaleBase;
      const dh = loadedSourceImage.height * scaleBase;
      ctx.drawImage(loadedSourceImage, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();

      // Highlight uneven crop window outline in neon red
      ctx.strokeStyle = '#ff2446';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(leftPx + 1, topPx + 1, Math.max(6, rightPx - leftPx - 2), Math.max(6, botPx - topPx - 2));
      ctx.setLineDash([]);
    } else {
      ctx.fillStyle = '#9ca3b8';
      ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Upload PNG/JPG/WebP texture for this target', w / 2, h / 2 - 4);
      ctx.fillStyle = '#6b7280';
      ctx.font = '12px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Drag canvas to reposition · adjust uneven edges below', w / 2, h / 2 + 18);
    }
  };

  const render = () => {
    const crop = getCropObj();
    containerEl.innerHTML = `
      <div class="chess-studio-shell">
        <div class="studio-left-controls">
          <div class="studio-mode-tabs">
            <button type="button" class="tab-btn ${activeSubTab === 'board' ? 'is-active' : ''}" data-studio-tab="board">
              Chessboard Designer
            </button>
            <button type="button" class="tab-btn ${activeSubTab === 'pieces' ? 'is-active' : ''}" data-studio-tab="pieces">
              Custom Pieces Studio
            </button>
          </div>

          ${
            activeSubTab === 'board'
              ? `
            <div class="studio-block">
              <div class="studio-block-head">
                <h3>Preset Themes</h3>
              </div>
              <div class="studio-presets-grid">
                ${BOARD_THEME_PRESETS.map(
                  (p) => `
                  <button type="button" class="studio-preset-btn" data-preset-id="${escapeHtml(p.id)}">
                    <span class="studio-swatch-pair">
                      <i style="background:${escapeHtml(p.theme.lightSquare)}"></i>
                      <i style="background:${escapeHtml(p.theme.darkSquare)}"></i>
                    </span>
                    <span>${escapeHtml(p.name)}</span>
                  </button>`
                ).join('')}
              </div>
            </div>

            <div class="studio-block">
              <div class="studio-block-head">
                <h3>Unlimited Colors &amp; Board Finish</h3>
              </div>
              <div class="studio-colors-grid">
                <label class="studio-color-item"><span>Light Squares</span><input type="color" data-theme-color="lightSquare" value="${escapeHtml(workingTheme.lightSquare)}" /></label>
                <label class="studio-color-item"><span>Dark Squares</span><input type="color" data-theme-color="darkSquare" value="${escapeHtml(workingTheme.darkSquare)}" /></label>
                <label class="studio-color-item"><span>Border Chrome</span><input type="color" data-theme-color="borderColor" value="${escapeHtml(workingTheme.borderColor)}" /></label>
                <label class="studio-color-item"><span>Outer Frame</span><input type="color" data-theme-color="frameBg" value="${escapeHtml(workingTheme.frameBg)}" /></label>
                <label class="studio-color-item"><span>Last Move</span><input type="color" data-theme-color="highlightLastMove" value="${escapeHtml(workingTheme.highlightLastMove)}" /></label>
                <label class="studio-color-item"><span>Legal Dots</span><input type="color" data-theme-color="legalDotColor" value="${escapeHtml(workingTheme.legalDotColor)}" /></label>
              </div>
              <div class="studio-inline-opts">
                <label class="studio-field-inline">
                  <span>Surface Finish</span>
                  <select id="studioTexturePresetSelect">
                    <option value="carbon-chrome" ${workingTheme.boardTexturePreset === 'carbon-chrome' ? 'selected' : ''}>Carbon Chrome</option>
                    <option value="brushed-metal" ${workingTheme.boardTexturePreset === 'brushed-metal' ? 'selected' : ''}>Brushed Metallic</option>
                    <option value="warm-wood" ${workingTheme.boardTexturePreset === 'warm-wood' ? 'selected' : ''}>Wood Grain</option>
                    <option value="matte" ${workingTheme.boardTexturePreset === 'matte' ? 'selected' : ''}>Tournament Matte</option>
                  </select>
                </label>
                <label class="studio-check-inline">
                  <input type="checkbox" id="studioShowCoords" ${workingTheme.showCoords ? 'checked' : ''} />
                  <span>Show Coordinates</span>
                </label>
              </div>
            </div>

            <div class="studio-block">
              <div class="studio-block-head">
                <h3>Custom Image Texture &amp; Crop Editor</h3>
              </div>
              <div class="studio-target-tabs">
                <button type="button" class="tab-btn ${cropTarget === 'board' ? 'is-active' : ''}" data-crop-target="board">Full Board</button>
                <button type="button" class="tab-btn ${cropTarget === 'light' ? 'is-active' : ''}" data-crop-target="light">Light Squares</button>
                <button type="button" class="tab-btn ${cropTarget === 'dark' ? 'is-active' : ''}" data-crop-target="dark">Dark Squares</button>
              </div>

              <div class="studio-upload-row">
                <label for="studioImageUploadInput" class="btn-secondary file-trigger-btn">Upload Image</label>
                <input id="studioImageUploadInput" type="file" accept="image/png,image/jpeg,image/webp" class="sr-only" />
                <select id="studioFitModeSelect" aria-label="Image Fit Mode">
                  <option value="cover" ${crop.fitMode === 'cover' ? 'selected' : ''}>Cover Balanced</option>
                  <option value="contain" ${crop.fitMode === 'contain' ? 'selected' : ''}>Contain Fit</option>
                  <option value="tile" ${crop.fitMode === 'tile' ? 'selected' : ''}>Tiled Pattern</option>
                </select>
                <button type="button" class="btn-ghost" id="studioClearTargetImgBtn">Clear Image</button>
              </div>

              <div class="studio-crop-stage-wrap">
                <canvas id="studioCropCanvas" width="320" height="200" class="studio-crop-canvas"></canvas>
              </div>

              <div class="studio-sliders-grid">
                <label>Zoom <b>${crop.zoom.toFixed(2)}x</b><input type="range" min="0.5" max="3.5" step="0.05" data-crop-prop="zoom" value="${crop.zoom}" /></label>
                <label>Opacity <b>${crop.opacity}%</b><input type="range" min="10" max="100" step="1" data-crop-prop="opacity" value="${crop.opacity}" /></label>
                <label>Pan X <b>${crop.panX}%</b><input type="range" min="-100" max="100" step="1" data-crop-prop="panX" value="${crop.panX}" /></label>
                <label>Pan Y <b>${crop.panY}%</b><input type="range" min="-100" max="100" step="1" data-crop-prop="panY" value="${crop.panY}" /></label>
                <label>Crop Top <b>${crop.cropTop}%</b><input type="range" min="0" max="42" step="1" data-crop-prop="cropTop" value="${crop.cropTop}" /></label>
                <label>Crop Bottom <b>${crop.cropBottom}%</b><input type="range" min="0" max="42" step="1" data-crop-prop="cropBottom" value="${crop.cropBottom}" /></label>
                <label>Crop Left <b>${crop.cropLeft}%</b><input type="range" min="0" max="42" step="1" data-crop-prop="cropLeft" value="${crop.cropLeft}" /></label>
                <label>Crop Right <b>${crop.cropRight}%</b><input type="range" min="0" max="42" step="1" data-crop-prop="cropRight" value="${crop.cropRight}" /></label>
                <label>Uneven Skew X <b>${crop.skewX}°</b><input type="range" min="-20" max="20" step="1" data-crop-prop="skewX" value="${crop.skewX}" /></label>
                <label>Uneven Skew Y <b>${crop.skewY}°</b><input type="range" min="-20" max="20" step="1" data-crop-prop="skewY" value="${crop.skewY}" /></label>
                <label>Brightness <b>${crop.brightness}%</b><input type="range" min="35" max="190" step="1" data-crop-prop="brightness" value="${crop.brightness}" /></label>
                <label>Contrast <b>${crop.contrast}%</b><input type="range" min="35" max="190" step="1" data-crop-prop="contrast" value="${crop.contrast}" /></label>
                <label>Saturation <b>${crop.saturate}%</b><input type="range" min="0" max="210" step="1" data-crop-prop="saturate" value="${crop.saturate}" /></label>
              </div>
            </div>

            <div class="studio-block">
              <div class="studio-block-head">
                <h3>Save &amp; Switch Board Themes</h3>
              </div>
              <div class="inline-field-row">
                <input id="studioSaveThemeNameInput" type="text" maxlength="40" placeholder="Theme name (e.g. Neon Obsidian)" />
                <button type="button" class="btn-primary" id="studioSaveThemeBtn">Save Theme</button>
              </div>
              <div class="studio-saved-list" id="studioSavedThemesList">
                ${
                  savedThemes.length === 0
                    ? '<p class="studio-empty-note">No saved custom board themes yet.</p>'
                    : savedThemes
                        .map(
                          (t) => `
                        <div class="studio-saved-item">
                          <button type="button" class="studio-saved-load" data-load-theme-id="${escapeHtml(t.id)}">${escapeHtml(t.name)}</button>
                          <button type="button" class="btn-ghost studio-del-btn" data-del-theme-id="${escapeHtml(t.id)}">Delete</button>
                        </div>`
                        )
                        .join('')
                }
              </div>
            </div>
          `
              : `
            <div class="studio-block">
              <div class="studio-block-head">
                <h3>8 Built-In Chess Piece Styles</h3>
              </div>
              <div class="studio-piece-styles-grid">
                ${PIECE_STYLE_DEFINITIONS.map(
                  (st) => `
                  <button type="button" class="studio-piece-style-card ${workingPieceStyle === st.key ? 'is-selected' : ''}" data-piece-style="${escapeHtml(st.key)}">
                    <div class="studio-piece-mini-pair">
                      ${renderChessPieceHtml('wK', st.key, {}, escapeHtml)}
                      ${renderChessPieceHtml('bN', st.key, {}, escapeHtml)}
                    </div>
                    <div>
                      <strong>${escapeHtml(st.name)}</strong>
                      <small>${escapeHtml(st.subtitle)}</small>
                    </div>
                  </button>`
                ).join('')}
              </div>
            </div>

            <div class="studio-block">
              <div class="studio-block-head">
                <h3>Upload Individual Custom Piece Artwork</h3>
                <button type="button" class="btn-ghost" id="studioClearAllPiecesBtn">Clear Custom Images</button>
              </div>
              <p class="studio-helper-text">
                Customize any piece individually. Every uploaded image automatically keeps a crisp color ring and role letter badge (K/Q/R/B/N/P) so pieces stay recognizable during fast games.
              </p>
              <div class="studio-custom-pieces-grid">
                ${ALL_PIECE_KEYS.map(
                  (pk) => `
                  <div class="studio-custom-piece-slot">
                    <div class="studio-custom-piece-preview">
                      ${renderChessPieceHtml(pk, workingPieceStyle, workingCustomPieces, escapeHtml)}
                    </div>
                    <span class="studio-piece-label">${escapeHtml(PIECE_LABELS[pk])}</span>
                    <div class="studio-piece-slot-actions">
                      <label class="btn-secondary studio-mini-btn">
                        Upload
                        <input type="file" accept="image/png,image/jpeg,image/webp" class="sr-only" data-upload-piece="${pk}" />
                      </label>
                      ${
                        workingCustomPieces[pk]
                          ? `<button type="button" class="btn-ghost studio-mini-btn" data-clear-piece="${pk}">Reset</button>`
                          : ''
                      }
                    </div>
                  </div>`
                ).join('')}
              </div>
            </div>

            <div class="studio-block">
              <div class="studio-block-head">
                <h3>Save Piece Set</h3>
              </div>
              <div class="inline-field-row">
                <input id="studioSavePieceNameInput" type="text" maxlength="40" placeholder="Piece set name (e.g. Cyber Knights)" />
                <button type="button" class="btn-primary" id="studioSavePieceBtn">Save Set</button>
              </div>
              <div class="studio-saved-list">
                ${
                  savedPieceSets.length === 0
                    ? '<p class="studio-empty-note">No saved custom piece sets yet.</p>'
                    : savedPieceSets
                        .map(
                          (ps) => `
                        <div class="studio-saved-item">
                          <button type="button" class="studio-saved-load" data-load-pieceset-id="${escapeHtml(ps.id)}">${escapeHtml(ps.name)}</button>
                          <button type="button" class="btn-ghost studio-del-btn" data-del-pieceset-id="${escapeHtml(ps.id)}">Delete</button>
                        </div>`
                        )
                        .join('')
                }
              </div>
            </div>
          `
          }
        </div>

        <div class="studio-right-preview">
          <div class="studio-preview-bar">
            <h3>Live Interactive Board Preview</h3>
            <button type="button" class="btn-secondary" id="studioFlipPreviewBtn">Flip Board</button>
          </div>
          <div id="studioLiveBoardHost" class="studio-live-board-host"></div>
          <p class="studio-helper-text">Test piece movement, drag highlights, square alignment, and texture contrast directly on the board above.</p>
        </div>
      </div>
    `;

    const boardHost = containerEl.querySelector('#studioLiveBoardHost');
    const previewChess = new Chess();
    previewChess.move('e4');
    previewChess.move('c5');
    previewChess.move('Nf3');
    previewChess.move('d6');

    previewBoard = new ChessBoardController(boardHost, {
      fen: previewChess.fen(),
      orientation: previewBoardOrientation,
      interactive: true,
      theme: workingTheme,
      pieceStyle: workingPieceStyle,
      customPieces: workingCustomPieces,
      lastMove: { from: 'd7', to: 'd6' },
      escapeFn: escapeHtml,
      onMoveAttempt: ({ from, to, promotion }) => {
        try {
          const mv = previewChess.move({ from, to, promotion });
          previewBoard.setState({
            fen: previewChess.fen(),
            lastMove: { from: mv.from, to: mv.to },
            checkmateAnim: previewChess.isCheckmate(),
          });
        } catch {
          // Ignore illegal move in preview
        }
      },
    });

    drawCropCanvas();
    bindStudioEvents();
  };

  const bindStudioEvents = () => {
    containerEl.querySelectorAll('[data-studio-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeSubTab = btn.dataset.studioTab;
        render();
      });
    });

    containerEl.querySelector('#studioFlipPreviewBtn')?.addEventListener('click', () => {
      previewBoardOrientation = previewBoardOrientation === 'w' ? 'b' : 'w';
      refreshBoardPreview();
    });

    containerEl.querySelectorAll('[data-preset-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = BOARD_THEME_PRESETS.find((p) => p.id === btn.dataset.presetId);
        if (!preset) return;
        workingTheme = {
          ...workingTheme,
          ...preset.theme,
        };
        refreshBoardPreview();
        render();
      });
    });

    containerEl.querySelectorAll('[data-theme-color]').forEach((inp) => {
      inp.addEventListener('input', () => {
        workingTheme[inp.dataset.themeColor] = inp.value;
        refreshBoardPreview();
      });
    });

    containerEl.querySelector('#studioTexturePresetSelect')?.addEventListener('change', (e) => {
      workingTheme.boardTexturePreset = e.target.value;
      refreshBoardPreview();
    });

    containerEl.querySelector('#studioShowCoords')?.addEventListener('change', (e) => {
      workingTheme.showCoords = e.target.checked;
      refreshBoardPreview();
    });

    containerEl.querySelectorAll('[data-crop-target]').forEach((btn) => {
      btn.addEventListener('click', () => {
        cropTarget = btn.dataset.cropTarget;
        loadedSourceImage = null;
        render();
      });
    });

    containerEl.querySelector('#studioFitModeSelect')?.addEventListener('change', (e) => {
      getCropObj().fitMode = e.target.value;
      refreshBoardPreview();
    });

    containerEl.querySelector('#studioClearTargetImgBtn')?.addEventListener('click', () => {
      setTargetDataUrl('');
      loadedSourceImage = null;
      refreshBoardPreview();
      render();
    });

    containerEl.querySelector('#studioImageUploadInput')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const dataUrl = await resizeImageFileToDataUrl(file, cropTarget === 'board' ? 640 : 256, 'image/webp');
        setTargetDataUrl(dataUrl);
        loadedSourceImage = null;
        refreshBoardPreview();
        render();
      } catch (err) {
        console.warn(err);
      }
    });

    containerEl.querySelectorAll('[data-crop-prop]').forEach((slider) => {
      slider.addEventListener('input', () => {
        const prop = slider.dataset.cropProp;
        const val = Number(slider.value);
        getCropObj()[prop] = val;
        const b = slider.parentElement?.querySelector('b');
        if (b) {
          if (prop === 'zoom') b.textContent = `${val.toFixed(2)}x`;
          else if (prop.startsWith('skew')) b.textContent = `${val}°`;
          else b.textContent = `${val}%`;
        }
        refreshBoardPreview();
      });
    });

    // Drag pan directly on crop canvas
    const cropCanvas = containerEl.querySelector('#studioCropCanvas');
    if (cropCanvas) {
      let dragging = false;
      let lastX = 0;
      let lastY = 0;
      cropCanvas.addEventListener('pointerdown', (e) => {
        if (!getTargetDataUrl()) return;
        dragging = true;
        lastX = e.clientX;
        lastY = e.clientY;
        cropCanvas.setPointerCapture(e.pointerId);
      });
      cropCanvas.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const crop = getCropObj();
        crop.panX = Math.max(-100, Math.min(100, Math.round(crop.panX + (e.clientX - lastX) * 0.7)));
        crop.panY = Math.max(-100, Math.min(100, Math.round(crop.panY + (e.clientY - lastY) * 0.7)));
        lastX = e.clientX;
        lastY = e.clientY;
        refreshBoardPreview();
      });
      cropCanvas.addEventListener('pointerup', () => {
        dragging = false;
      });
    }

    containerEl.querySelector('#studioSaveThemeBtn')?.addEventListener('click', () => {
      const name = containerEl.querySelector('#studioSaveThemeNameInput')?.value.trim() || 'Custom Board Theme';
      onSaveTheme(name, workingTheme);
    });

    containerEl.querySelectorAll('[data-load-theme-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = savedThemes.find((t) => t.id === btn.dataset.loadThemeId);
        if (!found) return;
        workingTheme = { ...createDefaultBoardTheme(), ...found.theme };
        loadedSourceImage = null;
        refreshBoardPreview();
        render();
      });
    });

    containerEl.querySelectorAll('[data-del-theme-id]').forEach((btn) => {
      btn.addEventListener('click', () => onDeleteTheme(btn.dataset.delThemeId));
    });

    containerEl.querySelectorAll('[data-piece-style]').forEach((btn) => {
      btn.addEventListener('click', () => {
        workingPieceStyle = btn.dataset.pieceStyle;
        onPieceChange(workingPieceStyle, workingCustomPieces);
        render();
      });
    });

    containerEl.querySelectorAll('[data-upload-piece]').forEach((inp) => {
      inp.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          const dataUrl = await resizeImageFileToDataUrl(file, 160, 'image/webp');
          workingCustomPieces[inp.dataset.uploadPiece] = dataUrl;
          onPieceChange(workingPieceStyle, workingCustomPieces);
          render();
        } catch (err) {
          console.warn(err);
        }
      });
    });

    containerEl.querySelectorAll('[data-clear-piece]').forEach((btn) => {
      btn.addEventListener('click', () => {
        delete workingCustomPieces[btn.dataset.clearPiece];
        onPieceChange(workingPieceStyle, workingCustomPieces);
        render();
      });
    });

    containerEl.querySelector('#studioClearAllPiecesBtn')?.addEventListener('click', () => {
      workingCustomPieces = {};
      onPieceChange(workingPieceStyle, workingCustomPieces);
      render();
    });

    containerEl.querySelector('#studioSavePieceBtn')?.addEventListener('click', () => {
      const name = containerEl.querySelector('#studioSavePieceNameInput')?.value.trim() || 'Custom Piece Set';
      onSavePieceSet(name, workingPieceStyle, workingCustomPieces);
    });

    containerEl.querySelectorAll('[data-load-pieceset-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = savedPieceSets.find((ps) => ps.id === btn.dataset.loadPiecesetId);
        if (!found) return;
        workingPieceStyle = found.styleKey || 'futuristic-chrome';
        workingCustomPieces = { ...(found.customPieces || {}) };
        onPieceChange(workingPieceStyle, workingCustomPieces);
        render();
      });
    });

    containerEl.querySelectorAll('[data-del-pieceset-id]').forEach((btn) => {
      btn.addEventListener('click', () => onDeletePieceSet(btn.dataset.delPiecesetId));
    });
  };

  render();
}
