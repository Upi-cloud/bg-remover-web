import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  Eraser,
  Eye,
  ImagePlus,
  Layers,
  Paintbrush,
  Pipette,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  SplitSquareHorizontal,
  Undo2,
  Upload,
} from 'lucide-react';
import CompareSlider from './components/CompareSlider.jsx';
import {
  applyChromaKey,
  createSampleImageBlob,
  detectCornerColor,
  formatBytes,
  loadImage,
  renderCompositeCanvas,
} from './utils/imageProcessing.js';

const PRESET_COLORS = [
  '#ffffff',
  '#f1f5f9',
  '#0f172a',
  '#0f766e',
  '#0e7490',
  '#b45309',
];

const MAX_UNDO_STEPS = 12;

export default function App() {
  // Source image state
  const [sourceFile, setSourceFile] = useState(null);
  const [sourceUrl, setSourceUrl] = useState('');
  const [sourceImg, setSourceImg] = useState(null);
  const [isSample, setIsSample] = useState(false);

  // Removal mode: 'ai' | 'chroma'
  const [mode, setMode] = useState('chroma');
  const [chromaColor, setChromaColor] = useState('#dff2ef');
  const [chromaTolerance, setChromaTolerance] = useState(28);
  const [chromaSoftness, setChromaSoftness] = useState(14);

  // Processing status
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressText, setProgressText] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [aiReadyNotice, setAiReadyNotice] = useState('');

  // Cutout canvas + preview URL
  const cutoutCanvasRef = useRef(null);
  const previewCanvasRef = useRef(null);
  const undoStackRef = useRef([]);
  const [canUndo, setCanUndo] = useState(false);
  const [cutoutVersion, setCutoutVersion] = useState(0);
  const [compareUrl, setCompareUrl] = useState('');

  // Interactive tool state: 'view' | 'compare' | 'erase' | 'restore'
  const [activeTool, setActiveTool] = useState('view');
  const [brushSize, setBrushSize] = useState(32);
  const [cursorPos, setCursorPos] = useState({ x: 0, y: 0, visible: false });
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef(null);

  // Background replacement
  const [bgType, setBgType] = useState('transparent'); // 'transparent' | 'color' | 'image'
  const [bgColor, setBgColor] = useState('#ffffff');
  const [bgImage, setBgImage] = useState(null);
  const [bgImageUrl, setBgImageUrl] = useState('');

  // Export settings
  const [outputFormat, setOutputFormat] = useState('image/png');
  const [quality, setQuality] = useState(0.92);

  // Drag & drop UI state
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef(null);
  const bgFileInputRef = useRef(null);

  // Cleanup object URLs on unmount
  useEffect(() => {
    return () => {
      if (sourceUrl) URL.revokeObjectURL(sourceUrl);
      if (bgImageUrl) URL.revokeObjectURL(bgImageUrl);
    };
  }, [sourceUrl, bgImageUrl]);

  // Helper to sync cutoutCanvasRef to visible previewCanvasRef & compare URL
  const syncPreview = useCallback(() => {
    const cutout = cutoutCanvasRef.current;
    const preview = previewCanvasRef.current;
    if (!cutout) return;

    if (preview) {
      if (preview.width !== cutout.width || preview.height !== cutout.height) {
        preview.width = cutout.width;
        preview.height = cutout.height;
      }
      const ctx = preview.getContext('2d');
      ctx.clearRect(0, 0, preview.width, preview.height);
      ctx.drawImage(cutout, 0, 0);
    }

    setCutoutVersion((v) => v + 1);
  }, []);

  // Update compare image data URL when entering compare mode or cutout updates
  useEffect(() => {
    if (activeTool !== 'compare' || !cutoutCanvasRef.current) return;
    const url = cutoutCanvasRef.current.toDataURL('image/png');
    setCompareUrl(url);
  }, [activeTool, cutoutVersion]);

  // Push snapshot to undo stack
  const pushUndoSnapshot = useCallback(() => {
    const cutout = cutoutCanvasRef.current;
    if (!cutout) return;
    const copy = document.createElement('canvas');
    copy.width = cutout.width;
    copy.height = cutout.height;
    copy.getContext('2d').drawImage(cutout, 0, 0);
    undoStackRef.current.push(copy);
    if (undoStackRef.current.length > MAX_UNDO_STEPS) {
      undoStackRef.current.shift();
    }
    setCanUndo(undoStackRef.current.length > 0);
  }, []);

  const handleUndo = useCallback(() => {
    const prev = undoStackRef.current.pop();
    if (!prev || !cutoutCanvasRef.current) return;
    const ctx = cutoutCanvasRef.current.getContext('2d');
    ctx.clearRect(0, 0, cutoutCanvasRef.current.width, cutoutCanvasRef.current.height);
    ctx.drawImage(prev, 0, 0);
    setCanUndo(undoStackRef.current.length > 0);
    syncPreview();
  }, [syncPreview]);

  // Re-run preview sync when switching back from compare mode to canvas view
  useEffect(() => {
    if (activeTool !== 'compare' && cutoutCanvasRef.current) {
      requestAnimationFrame(() => syncPreview());
    }
  }, [activeTool, syncPreview]);

  // Run chroma key whenever image or chroma sliders change while in chroma mode
  useEffect(() => {
    if (!sourceImg || mode !== 'chroma') return;
    const resultCanvas = applyChromaKey(sourceImg, chromaColor, chromaTolerance, chromaSoftness);
    cutoutCanvasRef.current = resultCanvas;
    undoStackRef.current = [];
    setCanUndo(false);
    syncPreview();
  }, [sourceImg, mode, chromaColor, chromaTolerance, chromaSoftness, syncPreview]);

  // Handle AI background removal
  const runAiRemoval = useCallback(
    async (fileToProcess) => {
      const targetFile = fileToProcess || sourceFile;
      if (!targetFile) return;

      setIsProcessing(true);
      setErrorMessage('');
      setAiReadyNotice('');
      setProgress(5);
      setProgressText('Memuat model AI lokal...');

      try {
        const { removeBackground } = await import('@imgly/background-removal');
        const blob = await removeBackground(targetFile, {
          progress: (key, current, total) => {
            if (total > 0) {
              const pct = Math.min(98, Math.round((current / total) * 100));
              setProgress(pct);
              if (key.includes('fetch')) {
                setProgressText(`Mengunduh model AI (${pct}%)...`);
              } else {
                setProgressText(`Memproses gambar di browser (${pct}%)...`);
              }
            }
          },
        });

        const url = URL.createObjectURL(blob);
        const img = await loadImage(url);
        URL.revokeObjectURL(url);

        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        canvas.getContext('2d').drawImage(img, 0, 0);

        cutoutCanvasRef.current = canvas;
        undoStackRef.current = [];
        setCanUndo(false);
        setMode('ai');
        setProgress(100);
        setProgressText('Selesai.');
        setAiReadyNotice('Background berhasil dihapus menggunakan model AI lokal.');
        syncPreview();
      } catch (err) {
        setErrorMessage(
          `Model AI gagal dijalankan di browser ini (${err?.message || 'error tidak diketahui'}). Anda tetap dapat menggunakan Mode Warna Cepat.`,
        );
      } finally {
        setIsProcessing(false);
      }
    },
    [sourceFile, syncPreview],
  );

  // Load any uploaded/pasted/sample image file
  const handleSelectFile = useCallback(
    async (file, options = { sample: false, autoMode: 'chroma' }) => {
      if (!file) return;
      if (!file.type.startsWith('image/')) {
        setErrorMessage('File yang dipilih bukan gambar. Gunakan PNG, JPG, atau WEBP.');
        return;
      }

      setErrorMessage('');
      setAiReadyNotice('');
      setActiveTool('view');

      if (sourceUrl) URL.revokeObjectURL(sourceUrl);
      const nextUrl = URL.createObjectURL(file);

      try {
        const img = await loadImage(nextUrl);
        const detectedHex = detectCornerColor(img);

        setSourceFile(file);
        setSourceUrl(nextUrl);
        setSourceImg(img);
        setIsSample(Boolean(options.sample));
        setChromaColor(detectedHex);
        setMode(options.autoMode || 'chroma');

        const initialCanvas = applyChromaKey(img, detectedHex, 28, 14);
        cutoutCanvasRef.current = initialCanvas;
        undoStackRef.current = [];
        setCanUndo(false);
        syncPreview();
      } catch (err) {
        URL.revokeObjectURL(nextUrl);
        setErrorMessage(err.message);
      }
    },
    [sourceUrl, syncPreview],
  );

  const handleLoadSample = useCallback(async () => {
    const blob = await createSampleImageBlob();
    const file = new File([blob], 'contoh-produk.png', { type: 'image/png' });
    handleSelectFile(file, { sample: true, autoMode: 'chroma' });
  }, [handleSelectFile]);

  const handleBackgroundFile = useCallback(
    async (file) => {
      if (!file || !file.type.startsWith('image/')) return;
      if (bgImageUrl) URL.revokeObjectURL(bgImageUrl);
      const nextUrl = URL.createObjectURL(file);
      try {
        const img = await loadImage(nextUrl);
        setBgImageUrl(nextUrl);
        setBgImage(img);
        setBgType('image');
      } catch {
        URL.revokeObjectURL(nextUrl);
        setErrorMessage('Gagal memuat gambar latar pengganti.');
      }
    },
    [bgImageUrl],
  );

  // Keyboard shortcuts: Ctrl+V to paste image, Ctrl+Z to undo brush
  useEffect(() => {
    const onPaste = (e) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            handleSelectFile(file, { sample: false, autoMode: mode });
            break;
          }
        }
      }
    };

    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (undoStackRef.current.length > 0) {
          e.preventDefault();
          handleUndo();
        }
      }
    };

    window.addEventListener('paste', onPaste);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [handleSelectFile, handleUndo, mode]);

  // Brush stroke helpers on canvas
  const getCanvasPoint = (e) => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
      scale: scaleX,
    };
  };

  const paintStroke = (from, to) => {
    const cutout = cutoutCanvasRef.current;
    const preview = previewCanvasRef.current;
    if (!cutout || !preview || !sourceImg) return;

    const ctx = cutout.getContext('2d');
    const radius = (brushSize * (to.scale || 1)) / 2;

    const steps = Math.max(
      1,
      Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / Math.max(1, radius * 0.35)),
    );

    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const x = from.x + (to.x - from.x) * t;
      const y = from.y + (to.y - from.y) * t;

      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.closePath();

      if (activeTool === 'erase') {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.fill();
      } else if (activeTool === 'restore') {
        ctx.clip();
        ctx.globalCompositeOperation = 'source-over';
        ctx.drawImage(sourceImg, 0, 0, cutout.width, cutout.height);
      }
      ctx.restore();
    }

    const pCtx = preview.getContext('2d');
    pCtx.clearRect(0, 0, preview.width, preview.height);
    pCtx.drawImage(cutout, 0, 0);
  };

  const handlePointerDown = (e) => {
    if (activeTool !== 'erase' && activeTool !== 'restore') return;
    const pt = getCanvasPoint(e);
    if (!pt) return;
    pushUndoSnapshot();
    isDrawingRef.current = true;
    lastPointRef.current = pt;
    paintStroke(pt, pt);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e) => {
    if (activeTool === 'erase' || activeTool === 'restore') {
      setCursorPos({ x: e.clientX, y: e.clientY, visible: true });
    }
    if (!isDrawingRef.current) return;
    const pt = getCanvasPoint(e);
    if (!pt || !lastPointRef.current) return;
    paintStroke(lastPointRef.current, pt);
    lastPointRef.current = pt;
  };

  const handlePointerUp = () => {
    if (isDrawingRef.current) {
      isDrawingRef.current = false;
      lastPointRef.current = null;
      setCutoutVersion((v) => v + 1);
    }
  };

  const handlePointerLeave = () => {
    setCursorPos((prev) => ({ ...prev, visible: false }));
  };

  // Download result
  const handleDownload = () => {
    const cutout = cutoutCanvasRef.current;
    if (!cutout) return;

    const finalCanvas = renderCompositeCanvas({
      cutoutCanvas: cutout,
      bgType,
      bgColor,
      bgImage,
      outputFormat,
    });

    const extMap = {
      'image/png': 'png',
      'image/webp': 'webp',
      'image/jpeg': 'jpg',
    };
    const ext = extMap[outputFormat] || 'png';
    const baseName = sourceFile?.name?.replace(/\.[^.]+$/, '') || 'gambar';

    finalCanvas.toBlob(
      (blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${baseName}-tanpa-bg.${ext}`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
      outputFormat,
      outputFormat === 'image/png' ? undefined : quality,
    );
  };

  const handleReset = () => {
    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    setSourceFile(null);
    setSourceUrl('');
    setSourceImg(null);
    setIsSample(false);
    setErrorMessage('');
    setAiReadyNotice('');
    setActiveTool('view');
    cutoutCanvasRef.current = null;
    undoStackRef.current = [];
    setCanUndo(false);
  };

  const bgPreviewProps = useMemo(() => {
    if (bgType === 'color') {
      return { className: '', style: { backgroundColor: bgColor } };
    }
    if (bgType === 'image' && bgImageUrl) {
      return {
        className: '',
        style: {
          backgroundImage: `url(${bgImageUrl})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        },
      };
    }
    return { className: 'checkerboard', style: {} };
  }, [bgType, bgColor, bgImageUrl]);

  return (
    <>
      <a href="#main-workspace" className="skip-link">
        Lompat ke ruang kerja
      </a>

      <header className="site-header">
        <div className="header-inner">
          <a href="#top" className="brand-mark" aria-label="Penghapus Latar Beranda">
            <span className="brand-icon" aria-hidden="true">
              <Layers size={16} strokeWidth={2} />
            </span>
            <span>Penghapus Latar</span>
          </a>

          <nav className="header-nav" aria-label="Navigasi utama">
            <span className="privacy-badge">
              <ShieldCheck size={14} strokeWidth={2} aria-hidden="true" />
              100% Lokal di Browser
            </span>
            {sourceImg && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={15} strokeWidth={2} aria-hidden="true" />
                Ganti Foto
              </button>
            )}
          </nav>
        </div>
      </header>

      <main id="main-workspace" className="main-content">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="file-input-hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleSelectFile(file, { sample: false, autoMode: mode });
            e.target.value = '';
          }}
        />
        <input
          ref={bgFileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="file-input-hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleBackgroundFile(file);
            e.target.value = '';
          }}
        />

        <section className="intro-section" id="top">
          <div className="intro-copy">
            <h1>Hapus background foto langsung di browser</h1>
            <p>
              Pilih mode warna cepat untuk latar polos atau model AI lokal untuk objek kompleks.
              File gambar diproses di perangkat Anda dan tidak pernah dikirim ke server.
            </p>
          </div>
          {!sourceImg && (
            <div className="intro-actions">
              <button type="button" className="btn btn-secondary" onClick={handleLoadSample}>
                Coba Gambar Contoh
              </button>
            </div>
          )}
        </section>

        <section className="workspace-section" aria-label="Ruang kerja penghapus background">
          {errorMessage && (
            <div className="inline-alert" role="alert" style={{ marginBottom: '1rem' }}>
              <AlertCircle size={16} strokeWidth={2} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{errorMessage}</span>
            </div>
          )}

          {!sourceImg ? (
            <div className="dropzone-card">
              <div
                className={`dropzone ${isDragging ? 'is-dragging' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) handleSelectFile(file, { sample: false, autoMode: 'chroma' });
                }}
              >
                <div className="dropzone-icon" aria-hidden="true">
                  <ImagePlus size={24} strokeWidth={1.8} />
                </div>
                <h2>Tarik &amp; lepas gambar di sini</h2>
                <p className="dropzone-hint">
                  Mendukung format PNG, JPG, dan WEBP. Anda juga dapat menempel gambar langsung
                  dari clipboard dengan <kbd>Ctrl+V</kbd>.
                </p>
                <div className="dropzone-buttons">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload size={16} strokeWidth={2} aria-hidden="true" />
                    Pilih Gambar
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={handleLoadSample}>
                    Gunakan Contoh Produk
                  </button>
                </div>
                <p className="sample-caption" data-sample="true">
                  Gambar contoh dibuat secara lokal di kanvas untuk pengujian cepat.
                </p>
              </div>
            </div>
          ) : (
            <div className="studio-grid">
              {/* Left: Canvas Preview Panel */}
              <div className="canvas-panel">
                <div className="canvas-toolbar">
                  <div className="toolbar-group" role="group" aria-label="Alat pratinjau">
                    <button
                      type="button"
                      className={`btn btn-ghost ${activeTool === 'view' ? 'btn-active' : ''}`}
                      onClick={() => setActiveTool('view')}
                    >
                      <Eye size={15} strokeWidth={2} aria-hidden="true" />
                      Pratinjau
                    </button>
                    <button
                      type="button"
                      className={`btn btn-ghost ${activeTool === 'compare' ? 'btn-active' : ''}`}
                      onClick={() => setActiveTool('compare')}
                    >
                      <SplitSquareHorizontal size={15} strokeWidth={2} aria-hidden="true" />
                      Bandingkan
                    </button>
                    <button
                      type="button"
                      className={`btn btn-ghost ${activeTool === 'erase' ? 'btn-active' : ''}`}
                      onClick={() => setActiveTool('erase')}
                    >
                      <Eraser size={15} strokeWidth={2} aria-hidden="true" />
                      Hapus
                    </button>
                    <button
                      type="button"
                      className={`btn btn-ghost ${activeTool === 'restore' ? 'btn-active' : ''}`}
                      onClick={() => setActiveTool('restore')}
                    >
                      <Paintbrush size={15} strokeWidth={2} aria-hidden="true" />
                      Pulihkan
                    </button>
                  </div>

                  <div className="toolbar-group">
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      onClick={handleUndo}
                      disabled={!canUndo}
                      aria-label="Urungkan goresan kuas terakhir"
                      title="Urungkan (Ctrl+Z)"
                    >
                      <Undo2 size={16} strokeWidth={2} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      onClick={handleReset}
                      aria-label="Mulai ulang dengan gambar baru"
                      title="Gambar baru"
                    >
                      <RotateCcw size={16} strokeWidth={2} />
                    </button>
                  </div>
                </div>

                <div className="canvas-stage">
                  {isProcessing && (
                    <div className="processing-overlay" role="status" aria-live="polite">
                      <Sparkles size={24} strokeWidth={1.8} color="#0f766e" aria-hidden="true" />
                      <p style={{ fontWeight: 500 }}>{progressText}</p>
                      <div className="progress-track">
                        <div className="progress-fill" style={{ width: `${progress}%` }} />
                      </div>
                      <p style={{ fontSize: '0.8rem', color: '#475569' }}>
                        Pemrosesan pertama kali akan mengunduh model AI ke cache browser.
                      </p>
                    </div>
                  )}

                  {activeTool === 'compare' && compareUrl ? (
                    <CompareSlider
                      beforeUrl={sourceUrl}
                      afterUrl={compareUrl}
                      bgStyle={bgPreviewProps}
                    />
                  ) : (
                    <div
                      className={`preview-frame ${bgPreviewProps.className} ${
                        activeTool === 'erase' || activeTool === 'restore'
                          ? 'is-brush-active'
                          : ''
                      }`}
                      style={bgPreviewProps.style}
                    >
                      <canvas
                        ref={previewCanvasRef}
                        aria-label="Kanvas hasil penghapusan background"
                        onPointerDown={handlePointerDown}
                        onPointerMove={handlePointerMove}
                        onPointerUp={handlePointerUp}
                        onPointerCancel={handlePointerUp}
                        onPointerLeave={handlePointerLeave}
                      />
                    </div>
                  )}

                  {cursorPos.visible && (activeTool === 'erase' || activeTool === 'restore') && (
                    <div
                      className="brush-cursor"
                      style={{
                        left: cursorPos.x,
                        top: cursorPos.y,
                        width: brushSize,
                        height: brushSize,
                      }}
                    />
                  )}
                </div>

                <div className="canvas-meta">
                  <span>
                    {sourceFile?.name}{' '}
                    {isSample ? '· Data contoh' : ''}
                  </span>
                  <span>
                    {sourceImg.naturalWidth} × {sourceImg.naturalHeight} px ·{' '}
                    {formatBytes(sourceFile?.size)}
                  </span>
                </div>
              </div>

              {/* Right: Control Sidebar */}
              <aside className="controls-panel" aria-label="Pengaturan penghapus background">
                <div className="control-group">
                  <span className="control-title">Metode Hapus</span>
                  <div className="segmented" role="group" aria-label="Pilih metode penghapusan">
                    <button
                      type="button"
                      className={mode === 'chroma' ? 'is-selected' : ''}
                      onClick={() => setMode('chroma')}
                      aria-pressed={mode === 'chroma'}
                    >
                      Warna Cepat
                    </button>
                    <button
                      type="button"
                      className={mode === 'ai' ? 'is-selected' : ''}
                      onClick={() => runAiRemoval()}
                      disabled={isProcessing}
                      aria-pressed={mode === 'ai'}
                    >
                      AI Lokal
                    </button>
                  </div>

                  {mode === 'chroma' ? (
                    <>
                      <div className="field-row" style={{ marginTop: '0.25rem' }}>
                        <label htmlFor="chroma-color">Warna Latar</label>
                        <div className="color-input-row">
                          <button
                            type="button"
                            className="btn btn-ghost"
                            style={{ padding: '0.25rem 0.45rem', fontSize: '0.78rem' }}
                            onClick={() => setChromaColor(detectCornerColor(sourceImg))}
                          >
                            <Pipette size={13} strokeWidth={2} aria-hidden="true" />
                            Auto
                          </button>
                          <input
                            id="chroma-color"
                            type="color"
                            className="color-picker"
                            value={chromaColor}
                            onChange={(e) => setChromaColor(e.target.value)}
                          />
                        </div>
                      </div>

                      <div>
                        <div className="field-row">
                          <label htmlFor="tolerance-range">Toleransi Warna</label>
                          <span className="field-value">{chromaTolerance}%</span>
                        </div>
                        <input
                          id="tolerance-range"
                          type="range"
                          min="1"
                          max="100"
                          value={chromaTolerance}
                          onChange={(e) => setChromaTolerance(Number(e.target.value))}
                        />
                      </div>

                      <div>
                        <div className="field-row">
                          <label htmlFor="softness-range">Haluskan Tepi</label>
                          <span className="field-value">{chromaSoftness}%</span>
                        </div>
                        <input
                          id="softness-range"
                          type="range"
                          min="0"
                          max="50"
                          value={chromaSoftness}
                          onChange={(e) => setChromaSoftness(Number(e.target.value))}
                        />
                      </div>
                    </>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                      {aiReadyNotice && (
                        <p style={{ fontSize: '0.82rem', color: '#0f766e', fontWeight: 500 }}>
                          {aiReadyNotice}
                        </p>
                      )}
                      <button
                        type="button"
                        className="btn btn-secondary btn-full"
                        onClick={() => runAiRemoval()}
                        disabled={isProcessing}
                      >
                        <Sparkles size={15} strokeWidth={2} aria-hidden="true" />
                        Proses Ulang dengan AI
                      </button>
                    </div>
                  )}
                </div>

                {(activeTool === 'erase' || activeTool === 'restore') && (
                  <div className="control-group">
                    <span className="control-title">
                      Kuas {activeTool === 'erase' ? 'Hapus' : 'Pulihkan'}
                    </span>
                    <div>
                      <div className="field-row">
                        <label htmlFor="brush-size">Ukuran Kuas</label>
                        <span className="field-value">{brushSize} px</span>
                      </div>
                      <input
                        id="brush-size"
                        type="range"
                        min="8"
                        max="120"
                        value={brushSize}
                        onChange={(e) => setBrushSize(Number(e.target.value))}
                      />
                    </div>
                  </div>
                )}

                <div className="control-group">
                  <span className="control-title">Latar Pengganti</span>
                  <div className="segmented" style={{ gridTemplateColumns: '1fr 1fr 1fr' }}>
                    <button
                      type="button"
                      className={bgType === 'transparent' ? 'is-selected' : ''}
                      onClick={() => setBgType('transparent')}
                    >
                      Transparan
                    </button>
                    <button
                      type="button"
                      className={bgType === 'color' ? 'is-selected' : ''}
                      onClick={() => setBgType('color')}
                    >
                      Warna
                    </button>
                    <button
                      type="button"
                      className={bgType === 'image' ? 'is-selected' : ''}
                      onClick={() => bgFileInputRef.current?.click()}
                    >
                      Foto
                    </button>
                  </div>

                  {bgType === 'color' && (
                    <>
                      <div className="swatch-grid">
                        {PRESET_COLORS.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            className={`swatch-btn ${bgColor === hex ? 'is-selected' : ''}`}
                            style={{ backgroundColor: hex }}
                            onClick={() => setBgColor(hex)}
                            aria-label={`Pilih warna latar ${hex}`}
                          />
                        ))}
                      </div>
                      <div className="field-row">
                        <label htmlFor="custom-bg-color">Warna Kustom</label>
                        <input
                          id="custom-bg-color"
                          type="color"
                          className="color-picker"
                          value={bgColor}
                          onChange={(e) => setBgColor(e.target.value)}
                        />
                      </div>
                    </>
                  )}
                </div>

                <div className="control-group">
                  <span className="control-title">Unduh Hasil</span>
                  <div className="field-row">
                    <label htmlFor="export-format">Format</label>
                    <select
                      id="export-format"
                      className="format-select"
                      style={{ width: 'auto' }}
                      value={outputFormat}
                      onChange={(e) => setOutputFormat(e.target.value)}
                    >
                      <option value="image/png">PNG (Transparan)</option>
                      <option value="image/webp">WEBP</option>
                      <option value="image/jpeg">JPG</option>
                    </select>
                  </div>

                  {outputFormat !== 'image/png' && (
                    <div>
                      <div className="field-row">
                        <label htmlFor="export-quality">Kualitas</label>
                        <span className="field-value">{Math.round(quality * 100)}%</span>
                      </div>
                      <input
                        id="export-quality"
                        type="range"
                        min="0.5"
                        max="1"
                        step="0.02"
                        value={quality}
                        onChange={(e) => setQuality(Number(e.target.value))}
                      />
                    </div>
                  )}

                  {outputFormat === 'image/jpeg' && bgType === 'transparent' && (
                    <div className="inline-alert is-warning">
                      <span>JPG tidak mendukung transparansi; latar otomatis diisi putih.</span>
                    </div>
                  )}

                  <button
                    type="button"
                    className="btn btn-primary btn-full"
                    onClick={handleDownload}
                    disabled={isProcessing}
                  >
                    <Download size={16} strokeWidth={2} aria-hidden="true" />
                    Unduh Gambar
                  </button>
                </div>
              </aside>
            </div>
          )}
        </section>

        <section className="info-strip" aria-label="Catatan privasi dan pintasan keyboard">
          <div className="info-inner">
            <div>
              <h2 style={{ fontSize: '1.15rem', fontWeight: 600 }}>Catatan Teknis</h2>
              <ul className="info-list">
                <li>
                  <ShieldCheck size={16} strokeWidth={2} color="#0f766e" style={{ flexShrink: 0, marginTop: 3 }} aria-hidden="true" />
                  <span>
                    Seluruh pemrosesan dilakukan di browser menggunakan Canvas API dan WebAssembly
                    (<code>@imgly/background-removal</code>). Tidak ada server backend.
                  </span>
                </li>
                <li>
                  <Sparkles size={16} strokeWidth={2} color="#0f766e" style={{ flexShrink: 0, marginTop: 3 }} aria-hidden="true" />
                  <span>
                    Mode <strong>Warna Cepat</strong> berjalan instan untuk foto studio berlatar
                    polos. Gunakan <strong>AI Lokal</strong> untuk rambut, produk kompleks, atau
                    latar ramai.
                  </span>
                </li>
              </ul>
            </div>

            <div>
              <h2 style={{ fontSize: '1.15rem', fontWeight: 600 }}>Pintasan Keyboard</h2>
              <table className="shortcut-table">
                <thead>
                  <tr>
                    <th>Tombol</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>
                      <kbd>Ctrl+V</kbd>
                    </td>
                    <td>Tempel gambar dari clipboard</td>
                  </tr>
                  <tr>
                    <td>
                      <kbd>Ctrl+Z</kbd>
                    </td>
                    <td>Urungkan goresan kuas terakhir</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="footer-inner">
          <span>Penghapus Latar — Proyek open-source siap unggah ke GitHub (Lisensi MIT).</span>
          <span>Berjalan 100% di sisi klien tanpa API key.</span>
        </div>
      </footer>
    </>
  );
}
