/* ═══════════════════════════════════════════════
   SKETCHORA v2 — Whiteboard Engine
   Vanilla JS · HTML5 Canvas · No dependencies
════════════════════════════════════════════════ */
'use strict';

/* ══════════════════════════════════════
   § 1. STATE
══════════════════════════════════════ */
const State = (() => {
  const CANVAS_BG_MAP = {
    dark:      '#0f1117',
    darkblue:  '#0d1b2a',
    white:     '#ffffff',
    grey:      '#6b6b6b',
    parchment: '#fdf6e3',
  };

  const data = {
    elements: [],
    selectedIds: new Set(),
    tool: 'select',
    style: {
      strokeColor: '#e2e8f0',
      fillColor:   'none',
      strokeWidth: 2,
      opacity:     1,
      roughness:   2,
      fontSize:    24,
    },
    camera:      { x: 0, y: 0, zoom: 1 },
    gridEnabled: false,
    gridSize:    20,
    snapToGrid:  false,
    undoStack:   [],
    redoStack:   [],
    isDirty:     false,
    canvasBg:    'dark',
  };

  function get()              { return data; }
  function getElements()      { return data.elements; }
  function getElementById(id) { return data.elements.find(e => e.id === id); }

  function getCanvasBgColor() { return CANVAS_BG_MAP[data.canvasBg] || '#0f1117'; }

  function addElement(el) { pushUndo(); data.elements.push(el); data.isDirty = true; updateStatus(); }
  function updateElement(id, props) { const el = getElementById(id); if (el) Object.assign(el, props); data.isDirty = true; }
  function removeElement(id)  { data.elements = data.elements.filter(e => e.id !== id); data.selectedIds.delete(id); data.isDirty = true; updateStatus(); }
  function removeSelected()   {
    pushUndo();
    data.selectedIds.forEach(id => { data.elements = data.elements.filter(e => e.id !== id); });
    data.selectedIds.clear(); data.isDirty = true; updateStatus();
  }

  function pushUndo() {
    data.undoStack.push(JSON.stringify(data.elements));
    if (data.undoStack.length > 60) data.undoStack.shift();
    data.redoStack = [];
  }
  function undo() {
    if (!data.undoStack.length) return;
    data.redoStack.push(JSON.stringify(data.elements));
    data.elements = JSON.parse(data.undoStack.pop());
    data.selectedIds.clear(); data.isDirty = true; updateStatus(); Renderer.render();
  }
  function redo() {
    if (!data.redoStack.length) return;
    data.undoStack.push(JSON.stringify(data.elements));
    data.elements = JSON.parse(data.redoStack.pop());
    data.selectedIds.clear(); data.isDirty = true; updateStatus(); Renderer.render();
  }

  function setCamera(x, y, zoom) {
    data.camera.x = x; data.camera.y = y;
    data.camera.zoom = Math.min(Math.max(zoom, 0.05), 12);
    document.getElementById('status-zoom').textContent = Math.round(data.camera.zoom * 100) + '%';
  }
  function updateStatus() {
    document.getElementById('status-elements').textContent =
      data.elements.length + ' element' + (data.elements.length !== 1 ? 's' : '');
  }
  function toJSON() {
    // strip _img cache before saving
    const safe = data.elements.map(el => { const c = {...el}; delete c._img; return c; });
    return JSON.stringify({ version: 2, elements: safe, camera: data.camera, canvasBg: data.canvasBg }, null, 2);
  }
  function fromJSON(json) {
    try {
      const p = JSON.parse(json);
      pushUndo();
      data.elements = p.elements || [];
      if (p.camera) Object.assign(data.camera, p.camera);
      if (p.canvasBg) data.canvasBg = p.canvasBg;
      data.selectedIds.clear(); updateStatus(); Renderer.render();
      toast('Drawing loaded!');
    } catch(e) { toast('Invalid file format.'); }
  }
  function autoSave() {
    if (data.isDirty) { localStorage.setItem('sketchora_v2', toJSON()); data.isDirty = false; }
  }
  function loadAutoSave() {
    const s = localStorage.getItem('sketchora_v2');
    if (s) { try { const p = JSON.parse(s); data.elements = p.elements || []; if (p.camera) Object.assign(data.camera, p.camera); if (p.canvasBg) data.canvasBg = p.canvasBg; updateStatus(); } catch(e) {} }
  }

  return { get, getElements, getElementById, getCanvasBgColor,
           addElement, updateElement, removeElement, removeSelected,
           pushUndo, undo, redo, setCamera, updateStatus, toJSON, fromJSON, autoSave, loadAutoSave };
})();

/* ══════════════════════════════════════
   § 2. UTILS
══════════════════════════════════════ */
const Utils = (() => {
  let _id = 1;
  function genId() { return 'el_' + (_id++) + '_' + Date.now(); }

  function screenToWorld(sx, sy) {
    const c = State.get().camera;
    return { x: (sx - c.x) / c.zoom, y: (sy - c.y) / c.zoom };
  }
  function worldToScreen(wx, wy) {
    const c = State.get().camera;
    return { x: wx * c.zoom + c.x, y: wy * c.zoom + c.y };
  }
  function snapGrid(v, s) { return Math.round(v / s) * s; }
  function dist(x1, y1, x2, y2) { return Math.sqrt((x2-x1)**2 + (y2-y1)**2); }
  function clamp(v, lo, hi) { return Math.min(Math.max(v, lo), hi); }
  function lerp(a, b, t) { return a + (b - a) * t; }

  function seededRandom(seed) {
    let s = seed;
    return function() { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  }
  function download(blob, name) {
    const url = URL.createObjectURL(blob); const a = document.createElement('a');
    a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url);
  }

  function getBoundingBox(el) {
    switch(el.type) {
      case 'rect': case 'ellipse': case 'diamond': case 'text':
      case 'image': case 'triangle': case 'star': case 'hexagon':
      case 'parallelogram': case 'cylinder':
        return { x: el.x, y: el.y, w: el.w, h: el.h };
      case 'line': case 'arrow':
        return { x: Math.min(el.x,el.x2), y: Math.min(el.y,el.y2), w: Math.abs(el.x2-el.x), h: Math.abs(el.y2-el.y) };
      case 'curve':
        return { x: Math.min(el.x,el.cx,el.x2), y: Math.min(el.y,el.cy,el.y2),
                 w: Math.max(el.x,el.cx,el.x2) - Math.min(el.x,el.cx,el.x2),
                 h: Math.max(el.y,el.cy,el.y2) - Math.min(el.y,el.cy,el.y2) };
      case 'freehand':
        if (!el.points||!el.points.length) return { x:el.x, y:el.y, w:1, h:1 };
        const xs = el.points.map(p=>p.x), ys = el.points.map(p=>p.y);
        const mx = Math.min(...xs), Mx = Math.max(...xs);
        const my = Math.min(...ys), My = Math.max(...ys);
        return { x:mx, y:my, w:Mx-mx, h:My-my };
      default:
        return { x: el.x||0, y: el.y||0, w: el.w||0, h: el.h||0 };
    }
  }

  // Get combined bounding box of multiple elements
  function getMultiBB(ids) {
    let minX=Infinity, minY=Infinity, maxX=-Infinity, maxY=-Infinity;
    ids.forEach(id => {
      const el = State.getElementById(id); if(!el) return;
      const bb = getBoundingBox(el);
      minX = Math.min(minX, bb.x); minY = Math.min(minY, bb.y);
      maxX = Math.max(maxX, bb.x+bb.w); maxY = Math.max(maxY, bb.y+bb.h);
    });
    return { x:minX, y:minY, w:maxX-minX, h:maxY-minY };
  }

  return { genId, screenToWorld, worldToScreen, snapGrid, dist, clamp, lerp,
           seededRandom, download, getBoundingBox, getMultiBB };
})();

/* ══════════════════════════════════════
   § 3. ROUGH DRAWING ENGINE
══════════════════════════════════════ */
const Rough = (() => {
  function jitter(v, amt, rng) { return v + (rng() - 0.5) * amt * 2; }

  function roughLine(ctx, x1, y1, x2, y2, roughness, rng) {
    if (roughness === 0) {
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); return;
    }
    const segs = Math.max(2, Math.floor(Utils.dist(x1,y1,x2,y2)/20));
    const j = roughness * 1.5;
    ctx.beginPath();
    ctx.moveTo(jitter(x1,j*.5,rng), jitter(y1,j*.5,rng));
    for (let i=1; i<segs; i++) {
      const t = i/segs;
      ctx.lineTo(jitter(Utils.lerp(x1,x2,t),j,rng), jitter(Utils.lerp(y1,y2,t),j,rng));
    }
    ctx.lineTo(jitter(x2,j*.5,rng), jitter(y2,j*.5,rng)); ctx.stroke();
  }

  function roughRect(ctx,x,y,w,h,roughness,rng) {
    roughLine(ctx,x,y,x+w,y,roughness,rng);
    roughLine(ctx,x+w,y,x+w,y+h,roughness,rng);
    roughLine(ctx,x+w,y+h,x,y+h,roughness,rng);
    roughLine(ctx,x,y+h,x,y,roughness,rng);
  }

  function roughEllipse(ctx,cx,cy,rx,ry,roughness,rng) {
    const segs = Math.max(20, Math.floor(Math.PI*(rx+ry)/8));
    const j = roughness * 1.5;
    ctx.beginPath();
    for (let i=0; i<=segs; i++) {
      const a = (i/segs)*Math.PI*2;
      const px = cx + Math.cos(a)*jitter(rx,j*.15,rng);
      const py = cy + Math.sin(a)*jitter(ry,j*.15,rng);
      const ox = jitter(0,j*(roughness>0?.8:0),rng);
      const oy = jitter(0,j*(roughness>0?.8:0),rng);
      i===0 ? ctx.moveTo(px+ox,py+oy) : ctx.lineTo(px+ox,py+oy);
    }
    ctx.closePath(); ctx.stroke();
  }

  function roughFill(ctx,x,y,w,h,fillColor,roughness,rng) {
    if (roughness < 2) return;
    ctx.save(); ctx.globalAlpha *= 0.5;
    ctx.strokeStyle = fillColor; ctx.lineWidth = 1.5;
    const gap = Math.max(4, 16-roughness);
    for (let yy=y; yy<y+h; yy+=gap) {
      const x1=jitter(x,roughness*.5,rng); const x2=jitter(x+w,roughness*.5,rng);
      ctx.beginPath(); ctx.moveTo(x1,jitter(yy,roughness*.3,rng)); ctx.lineTo(x2,jitter(yy,roughness*.3,rng)); ctx.stroke();
    }
    ctx.restore();
  }

  return { roughLine, roughRect, roughEllipse, roughFill };
})();

/* ══════════════════════════════════════
   § 4. RENDERER
══════════════════════════════════════ */
const Renderer = (() => {
  let canvas, ctx;
  let needsRedraw = true;
  const HANDLE_SIZE = 7;

  function init(c) { canvas = c; ctx = canvas.getContext('2d'); resize(); window.addEventListener('resize', resize); loop(); }
  function resize() { const a=document.getElementById('canvas-area'); canvas.width=a.clientWidth; canvas.height=a.clientHeight; needsRedraw=true; }
  function render() { needsRedraw = true; }
  function loop() { if (needsRedraw) { draw(); needsRedraw=false; } requestAnimationFrame(loop); }
  function getSize() { return { w: canvas.width, h: canvas.height }; }

  function draw() {
    const s = State.get();
    const cam = s.camera;

    // Background
    ctx.fillStyle = State.getCanvasBgColor();
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Grid
    if (s.gridEnabled) drawGrid(cam);

    ctx.save();
    ctx.translate(cam.x, cam.y);
    ctx.scale(cam.zoom, cam.zoom);

    // Elements
    const sorted = [...s.elements].sort((a,b) => (a.zIndex||0)-(b.zIndex||0));
    sorted.forEach(el => drawElement(el));

    // Single selection handles
    if (s.selectedIds.size === 1) {
      const el = State.getElementById([...s.selectedIds][0]);
      if (el) drawSelection(el);
    }

    // Multi-selection bounding box
    if (s.selectedIds.size > 1) {
      drawMultiSelection(s.selectedIds);
    }

    // Selection rect
    if (Tools.selectionRect) {
      const sr = Tools.selectionRect;
      ctx.save();
      ctx.strokeStyle='#6c63ff'; ctx.fillStyle='rgba(108,99,255,.08)';
      ctx.lineWidth=1/cam.zoom; ctx.setLineDash([4/cam.zoom,4/cam.zoom]);
      ctx.fillRect(sr.x,sr.y,sr.w,sr.h); ctx.strokeRect(sr.x,sr.y,sr.w,sr.h);
      ctx.setLineDash([]); ctx.restore();
    }

    // Lasso
    if (Tools.lassoPoints && Tools.lassoPoints.length > 1) {
      const pts = Tools.lassoPoints;
      ctx.save();
      ctx.strokeStyle='#6c63ff'; ctx.fillStyle='rgba(108,99,255,.07)';
      ctx.lineWidth=1.5/cam.zoom; ctx.setLineDash([5/cam.zoom,3/cam.zoom]);
      ctx.beginPath(); ctx.moveTo(pts[0].x,pts[0].y);
      pts.forEach(p=>ctx.lineTo(p.x,p.y)); ctx.closePath();
      ctx.fill(); ctx.stroke(); ctx.setLineDash([]); ctx.restore();
    }

    // Curve control point preview
    if (Tools.curveState && Tools.curveState.phase === 2) {
      const cs = Tools.curveState;
      ctx.save();
      ctx.strokeStyle='rgba(108,99,255,.5)'; ctx.lineWidth=1/cam.zoom;
      ctx.setLineDash([4/cam.zoom,4/cam.zoom]);
      ctx.beginPath(); ctx.moveTo(cs.x1,cs.y1); ctx.lineTo(cs.cx,cs.cy); ctx.lineTo(cs.x2,cs.y2); ctx.stroke();
      ctx.setLineDash([]);
      // control point dot
      ctx.fillStyle='#6c63ff';
      ctx.beginPath(); ctx.arc(cs.cx,cs.cy,4/cam.zoom,0,Math.PI*2); ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  function drawGrid(cam) {
    const gs = State.get().gridSize * cam.zoom;
    const ox = cam.x % gs, oy = cam.y % gs;
    const bg = State.getCanvasBgColor();
    // pick grid color based on canvas bg brightness
    const isLight = bg === '#ffffff' || bg === '#fdf6e3';
    ctx.save();
    ctx.strokeStyle = isLight ? 'rgba(0,0,0,.12)' : 'rgba(255,255,255,.08)';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    for (let x=ox; x<canvas.width; x+=gs) { ctx.moveTo(x,0); ctx.lineTo(x,canvas.height); }
    for (let y=oy; y<canvas.height; y+=gs) { ctx.moveTo(0,y); ctx.lineTo(canvas.width,y); }
    ctx.stroke(); ctx.restore();
  }

  function applyStyle(el) {
    ctx.globalAlpha = el.opacity !== undefined ? el.opacity : 1;
    ctx.strokeStyle = el.strokeColor || '#e2e8f0';
    ctx.lineWidth   = el.strokeWidth || 2;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.setLineDash([]);
  }

  function drawElement(el) {
    ctx.save(); applyStyle(el);
    if (el.rotation) {
      const bb = Utils.getBoundingBox(el);
      const cx = bb.x+bb.w/2, cy = bb.y+bb.h/2;
      ctx.translate(cx,cy); ctx.rotate(el.rotation*Math.PI/180); ctx.translate(-cx,-cy);
    }
    const rngFn = Utils.seededRandom(el._seed || 42);
    switch(el.type) {
      case 'rect':          drawRect(el, rngFn); break;
      case 'ellipse':       drawEllipse(el, rngFn); break;
      case 'diamond':       drawDiamond(el, rngFn); break;
      case 'triangle':      drawTriangle(el, rngFn); break;
      case 'star':          drawStar(el, rngFn); break;
      case 'hexagon':       drawHexagon(el, rngFn); break;
      case 'parallelogram': drawParallelogram(el, rngFn); break;
      case 'cylinder':      drawCylinder(el, rngFn); break;
      case 'line':          drawLine(el, rngFn); break;
      case 'arrow':         drawArrow(el, rngFn); break;
      case 'curve':         drawCurve(el); break;
      case 'freehand':      drawFreehand(el); break;
      case 'text':          drawText(el); break;
      case 'image':         drawImage(el); break;
    }
    ctx.restore();
  }

  // ── Shape draw functions ──
  function applyFill(el, rngFn, pathFn) {
    const { fillColor, roughness, opacity } = el;
    if (fillColor && fillColor !== 'none') {
      if (roughness >= 2) {
        const bb = Utils.getBoundingBox(el);
        Rough.roughFill(ctx, bb.x, bb.y, bb.w, bb.h, fillColor, roughness, rngFn);
      }
      ctx.fillStyle = fillColor;
      ctx.globalAlpha = (opacity||1) * (roughness>=2 ? 0.3 : 1);
      ctx.beginPath(); pathFn(); ctx.fill();
      ctx.globalAlpha = opacity||1;
    }
  }

  function drawRect(el, rng) {
    const { x,y,w,h,fillColor,roughness } = el;
    applyFill(el, rng, () => ctx.rect(x,y,w,h));
    Rough.roughRect(ctx,x,y,w,h,roughness||0,rng);
  }

  function drawEllipse(el, rng) {
    const { x,y,w,h,roughness } = el;
    const cx=x+w/2, cy=y+h/2, rx=Math.abs(w/2), ry=Math.abs(h/2);
    applyFill(el, rng, () => { ctx.ellipse(cx,cy,rx,ry,0,0,Math.PI*2); });
    Rough.roughEllipse(ctx,cx,cy,rx,ry,roughness||0,rng);
  }

  function drawDiamond(el, rng) {
    const { x,y,w,h,roughness } = el;
    const cx=x+w/2, cy=y+h/2;
    applyFill(el, rng, () => { ctx.moveTo(cx,y); ctx.lineTo(x+w,cy); ctx.lineTo(cx,y+h); ctx.lineTo(x,cy); ctx.closePath(); });
    Rough.roughLine(ctx,cx,y,x+w,cy,roughness,rng);
    Rough.roughLine(ctx,x+w,cy,cx,y+h,roughness,rng);
    Rough.roughLine(ctx,cx,y+h,x,cy,roughness,rng);
    Rough.roughLine(ctx,x,cy,cx,y,roughness,rng);
  }

  function drawTriangle(el, rng) {
    const { x,y,w,h,roughness } = el;
    const cx=x+w/2;
    applyFill(el, rng, () => { ctx.moveTo(cx,y); ctx.lineTo(x+w,y+h); ctx.lineTo(x,y+h); ctx.closePath(); });
    Rough.roughLine(ctx,cx,y,x+w,y+h,roughness,rng);
    Rough.roughLine(ctx,x+w,y+h,x,y+h,roughness,rng);
    Rough.roughLine(ctx,x,y+h,cx,y,roughness,rng);
  }

  function drawStar(el, rng) {
    const { x,y,w,h,roughness,fillColor,opacity } = el;
    const cx=x+w/2, cy=y+h/2, n=5;
    const outer=Math.min(w,h)/2, inner=outer*0.4;
    const pts = [];
    for (let i=0; i<n*2; i++) {
      const r = i%2===0 ? outer : inner;
      const a = (i/(n*2))*Math.PI*2 - Math.PI/2;
      pts.push({ x: cx+Math.cos(a)*r, y: cy+Math.sin(a)*r });
    }
    if (fillColor && fillColor !== 'none') {
      ctx.fillStyle = fillColor; ctx.globalAlpha = (opacity||1)*(roughness>=2?.3:1);
      ctx.beginPath(); pts.forEach((p,i)=>i===0?ctx.moveTo(p.x,p.y):ctx.lineTo(p.x,p.y)); ctx.closePath(); ctx.fill();
      ctx.globalAlpha = opacity||1;
    }
    for (let i=0; i<pts.length; i++) {
      const p1=pts[i], p2=pts[(i+1)%pts.length];
      Rough.roughLine(ctx,p1.x,p1.y,p2.x,p2.y,roughness,rng);
    }
  }

  function drawHexagon(el, rng) {
    const { x,y,w,h,roughness,fillColor,opacity } = el;
    const cx=x+w/2, cy=y+h/2, n=6;
    const r = Math.min(w,h)/2;
    const pts = [];
    for (let i=0; i<n; i++) {
      const a = (i/n)*Math.PI*2 - Math.PI/6;
      pts.push({ x: cx+Math.cos(a)*r*(w/Math.min(w,h)), y: cy+Math.sin(a)*r*(h/Math.min(w,h)) });
    }
    if (fillColor && fillColor !== 'none') {
      ctx.fillStyle=fillColor; ctx.globalAlpha=(opacity||1)*(roughness>=2?.3:1);
      ctx.beginPath(); pts.forEach((p,i)=>i===0?ctx.moveTo(p.x,p.y):ctx.lineTo(p.x,p.y)); ctx.closePath(); ctx.fill();
      ctx.globalAlpha=opacity||1;
    }
    for (let i=0; i<pts.length; i++) {
      const p1=pts[i], p2=pts[(i+1)%pts.length];
      Rough.roughLine(ctx,p1.x,p1.y,p2.x,p2.y,roughness,rng);
    }
  }

  function drawParallelogram(el, rng) {
    const { x,y,w,h,roughness } = el;
    const offset = w*0.2;
    const p1={x:x+offset,y}, p2={x:x+w,y}, p3={x:x+w-offset,y:y+h}, p4={x,y:y+h};
    applyFill(el, rng, () => { ctx.moveTo(p1.x,p1.y); ctx.lineTo(p2.x,p2.y); ctx.lineTo(p3.x,p3.y); ctx.lineTo(p4.x,p4.y); ctx.closePath(); });
    Rough.roughLine(ctx,p1.x,p1.y,p2.x,p2.y,roughness,rng);
    Rough.roughLine(ctx,p2.x,p2.y,p3.x,p3.y,roughness,rng);
    Rough.roughLine(ctx,p3.x,p3.y,p4.x,p4.y,roughness,rng);
    Rough.roughLine(ctx,p4.x,p4.y,p1.x,p1.y,roughness,rng);
  }

  function drawCylinder(el, rng) {
    const { x,y,w,h,roughness,fillColor,opacity } = el;
    const cx=x+w/2, ry=h*0.12;
    if (fillColor && fillColor !== 'none') {
      ctx.fillStyle=fillColor; ctx.globalAlpha=(opacity||1)*(roughness>=2?.3:1);
      ctx.beginPath(); ctx.rect(x,y+ry,w,h-ry*2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(cx,y+ry+h-ry*2,w/2,ry,0,0,Math.PI*2); ctx.fill();
      ctx.globalAlpha=opacity||1;
    }
    Rough.roughLine(ctx,x,y+ry,x,y+h-ry,roughness,rng);
    Rough.roughLine(ctx,x+w,y+ry,x+w,y+h-ry,roughness,rng);
    Rough.roughEllipse(ctx,cx,y+ry,w/2,ry,roughness,rng);
    Rough.roughEllipse(ctx,cx,y+h-ry,w/2,ry,roughness,rng);
  }

  function drawLine(el, rng) { Rough.roughLine(ctx,el.x,el.y,el.x2,el.y2,el.roughness||0,rng); }

  function drawArrow(el, rng) {
    const { x,y,x2,y2,roughness,strokeWidth,strokeColor,opacity } = el;
    Rough.roughLine(ctx,x,y,x2,y2,roughness||0,rng);
    const angle=Math.atan2(y2-y,x2-x), hl=Math.max(12,strokeWidth*5), sp=0.4;
    ctx.save();
    ctx.strokeStyle=strokeColor||'#e2e8f0'; ctx.lineWidth=strokeWidth||2;
    ctx.fillStyle=strokeColor||'#e2e8f0';
    ctx.beginPath(); ctx.moveTo(x2,y2);
    ctx.lineTo(x2-hl*Math.cos(angle-sp),y2-hl*Math.sin(angle-sp));
    ctx.lineTo(x2-hl*Math.cos(angle+sp),y2-hl*Math.sin(angle+sp));
    ctx.closePath(); ctx.fill(); ctx.restore();
  }

  function drawCurve(el) {
    if (el.cx === undefined) return;
    ctx.beginPath(); ctx.moveTo(el.x,el.y); ctx.quadraticCurveTo(el.cx,el.cy,el.x2,el.y2); ctx.stroke();
  }

  function drawFreehand(el) {
    if (!el.points || el.points.length < 2) return;
    ctx.beginPath(); ctx.moveTo(el.points[0].x,el.points[0].y);
    for (let i=1; i<el.points.length-1; i++) {
      const mx=(el.points[i].x+el.points[i+1].x)/2;
      const my=(el.points[i].y+el.points[i+1].y)/2;
      ctx.quadraticCurveTo(el.points[i].x,el.points[i].y,mx,my);
    }
    ctx.lineTo(el.points[el.points.length-1].x,el.points[el.points.length-1].y); ctx.stroke();
  }

  function drawText(el) {
    if (!el.text) return;
    const fs = el.fontSize||24;
    ctx.font=`${fs}px Caveat,cursive`;
    ctx.fillStyle=el.strokeColor||'#e2e8f0'; ctx.globalAlpha=el.opacity||1; ctx.textBaseline='top';
    const rng=Utils.seededRandom(el._seed||1);
    const lines=el.text.split('\n'); let yOff=0;
    lines.forEach(line => {
      let xOff=0;
      for (let i=0; i<line.length; i++) {
        const ch=line[i]; const jx=(rng()-.5)*1.2; const jy=(rng()-.5)*1.0;
        ctx.fillText(ch,el.x+xOff+jx,el.y+yOff+jy);
        xOff+=ctx.measureText(ch).width+(rng()-.5)*.6;
      }
      yOff+=fs*1.4;
    });
    if (!el._measuredW) {
      let maxW=0;
      lines.forEach(l=>{ maxW=Math.max(maxW,ctx.measureText(l).width); });
      el.w=Math.max(el.w||80,maxW+16); el.h=Math.max(el.h||40,lines.length*fs*1.4+10); el._measuredW=true;
    }
  }

  function drawImage(el) {
    if (!el._img) {
      if (!el.src) return;
      const img=new Image(); img.onload=()=>{el._img=img;render();}; img.src=el.src; return;
    }
    ctx.globalAlpha=el.opacity||1; ctx.drawImage(el._img,el.x,el.y,el.w,el.h);
  }

  // ── Selection ──
  function drawSelection(el) {
    const bb=Utils.getBoundingBox(el); const pad=6;
    ctx.save();
    if (el.rotation) {
      const cx=bb.x+bb.w/2, cy=bb.y+bb.h/2;
      ctx.translate(cx,cy); ctx.rotate(el.rotation*Math.PI/180); ctx.translate(-cx,-cy);
    }
    ctx.strokeStyle='#6c63ff'; ctx.lineWidth=1.5/State.get().camera.zoom;
    ctx.setLineDash([5/State.get().camera.zoom,3/State.get().camera.zoom]);
    ctx.strokeRect(bb.x-pad,bb.y-pad,bb.w+pad*2,bb.h+pad*2); ctx.setLineDash([]);
    const handles=getHandlePositions(bb,pad);
    handles.forEach(h=>{
      ctx.fillStyle='#fff'; ctx.strokeStyle='#6c63ff'; ctx.lineWidth=1.5/State.get().camera.zoom;
      const hs=HANDLE_SIZE/State.get().camera.zoom;
      ctx.fillRect(h.x-hs/2,h.y-hs/2,hs,hs); ctx.strokeRect(h.x-hs/2,h.y-hs/2,hs,hs);
    });
    const cx2=bb.x+bb.w/2, rotY=bb.y-pad-18/State.get().camera.zoom;
    ctx.strokeStyle='#6c63ff'; ctx.beginPath(); ctx.moveTo(cx2,bb.y-pad); ctx.lineTo(cx2,rotY); ctx.stroke();
    ctx.fillStyle='#6c63ff'; ctx.beginPath(); ctx.arc(cx2,rotY,4/State.get().camera.zoom,0,Math.PI*2); ctx.fill();
    ctx.restore();
  }

  function drawMultiSelection(ids) {
    const bb = Utils.getMultiBB(ids); const pad=8;
    ctx.save();
    ctx.strokeStyle='#6c63ff'; ctx.fillStyle='rgba(108,99,255,.05)';
    ctx.lineWidth=1.5/State.get().camera.zoom; ctx.setLineDash([6/State.get().camera.zoom,3/State.get().camera.zoom]);
    ctx.fillRect(bb.x-pad,bb.y-pad,bb.w+pad*2,bb.h+pad*2);
    ctx.strokeRect(bb.x-pad,bb.y-pad,bb.w+pad*2,bb.h+pad*2); ctx.setLineDash([]);
    // SE resize handle only for multi
    const hs=HANDLE_SIZE/State.get().camera.zoom;
    const hx=bb.x+bb.w+pad, hy=bb.y+bb.h+pad;
    ctx.fillStyle='#fff'; ctx.strokeStyle='#6c63ff'; ctx.lineWidth=1.5/State.get().camera.zoom;
    ctx.fillRect(hx-hs/2,hy-hs/2,hs,hs); ctx.strokeRect(hx-hs/2,hy-hs/2,hs,hs);
    ctx.restore();
  }

  function getHandlePositions(bb, pad) {
    const x=bb.x-pad, y=bb.y-pad, w=bb.w+pad*2, h=bb.h+pad*2;
    return [
      {x,y,cursor:'nw-resize',dir:'nw'},{x:x+w/2,y,cursor:'n-resize',dir:'n'},
      {x:x+w,y,cursor:'ne-resize',dir:'ne'},{x:x+w,y:y+h/2,cursor:'e-resize',dir:'e'},
      {x:x+w,y:y+h,cursor:'se-resize',dir:'se'},{x:x+w/2,y:y+h,cursor:'s-resize',dir:'s'},
      {x,y:y+h,cursor:'sw-resize',dir:'sw'},{x,y:y+h/2,cursor:'w-resize',dir:'w'},
    ];
  }

  function hitTestHandle(el, wx, wy) {
    const bb=Utils.getBoundingBox(el); const pad=6;
    const handles=getHandlePositions(bb,pad);
    const threshold=8/State.get().camera.zoom;
    for (const h of handles) {
      if (Math.abs(wx-h.x)<=threshold && Math.abs(wy-h.y)<=threshold) return h;
    }
    const cx=bb.x+bb.w/2, rotY=bb.y-pad-18/State.get().camera.zoom;
    if (Math.abs(wx-cx)<=threshold && Math.abs(wy-rotY)<=threshold) return {dir:'rotate',cursor:'grab'};
    return null;
  }

  // Hit test multi-selection SE handle
  function hitTestMultiHandle(ids, wx, wy) {
    const bb=Utils.getMultiBB(ids); const pad=8;
    const hx=bb.x+bb.w+pad, hy=bb.y+bb.h+pad;
    const threshold=10/State.get().camera.zoom;
    if (Math.abs(wx-hx)<=threshold && Math.abs(wy-hy)<=threshold) return {dir:'se',cursor:'se-resize'};
    return null;
  }

  function hitTestElement(el, wx, wy) {
    const bb=Utils.getBoundingBox(el); const pad=6;
    if (el.type==='line'||el.type==='arrow') {
      return Utils.dist(wx,wy,(el.x+el.x2)/2,(el.y+el.y2)/2)<20 || pointNearSegment(wx,wy,el.x,el.y,el.x2,el.y2,8);
    }
    if (el.type==='freehand') {
      if (!el.points) return false;
      return el.points.some((p,i)=>{ if(i===0)return false; return pointNearSegment(wx,wy,el.points[i-1].x,el.points[i-1].y,p.x,p.y,8); });
    }
    if (el.type==='curve') {
      return Utils.dist(wx,wy,(el.x+el.x2)/2,(el.y+el.y2)/2)<20;
    }
    return wx>=bb.x-pad && wx<=bb.x+bb.w+pad && wy>=bb.y-pad && wy<=bb.y+bb.h+pad;
  }

  function pointNearSegment(px,py,x1,y1,x2,y2,t) {
    const dx=x2-x1,dy=y2-y1,len2=dx*dx+dy*dy;
    if(len2===0) return Utils.dist(px,py,x1,y1)<t;
    const s=Math.max(0,Math.min(1,((px-x1)*dx+(py-y1)*dy)/len2));
    return Utils.dist(px,py,x1+s*dx,y1+s*dy)<t;
  }

  function getTopElementAt(wx, wy) {
    const els=State.getElements();
    for (let i=els.length-1; i>=0; i--) { if(hitTestElement(els[i],wx,wy)) return els[i]; }
    return null;
  }
  function getElementsInRect(rx,ry,rw,rh) {
    return State.getElements().filter(el=>{ const bb=Utils.getBoundingBox(el); return bb.x+bb.w>=rx && bb.x<=rx+rw && bb.y+bb.h>=ry && bb.y<=ry+rh; });
  }

  return { init, render, hitTestElement, hitTestHandle, hitTestMultiHandle,
           getTopElementAt, getElementsInRect, getSize, HANDLE_SIZE };
})();

/* ══════════════════════════════════════
   § 5. LASER POINTER (Canvas-based)
══════════════════════════════════════ */
const Laser = (() => {
  let lcanvas, lctx;
  let trail = []; // {x,y,t}
  const FADE_MS = 700;
  const MAX_R   = 8;

  function init() {
    lcanvas = document.createElement('canvas');
    lcanvas.id = 'laser-canvas';
    lcanvas.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:60;';
    document.getElementById('canvas-area').appendChild(lcanvas);
    lctx = lcanvas.getContext('2d');
    resize();
    window.addEventListener('resize', resize);
    loop();
  }
  function resize() {
    const a=document.getElementById('canvas-area');
    lcanvas.width=a.clientWidth; lcanvas.height=a.clientHeight;
  }
  function addPoint(sx, sy) {
    trail.push({ x: sx, y: sy, t: Date.now() });
    if (trail.length > 120) trail.shift();
  }
  function clear() { trail = []; }
  function loop() {
    requestAnimationFrame(loop);
    if (!trail.length) { lctx.clearRect(0,0,lcanvas.width,lcanvas.height); return; }
    const now = Date.now();
    trail = trail.filter(p => now - p.t < FADE_MS);
    lctx.clearRect(0,0,lcanvas.width,lcanvas.height);
    if (!trail.length) return;
    // Draw fading trail
    for (let i=1; i<trail.length; i++) {
      const p1=trail[i-1], p2=trail[i];
      const age2 = now - p2.t;
      const alpha = Math.max(0, 1 - age2/FADE_MS);
      const r = MAX_R * alpha;
      const grad = lctx.createRadialGradient(p2.x,p2.y,0,p2.x,p2.y,r*2+2);
      grad.addColorStop(0, `rgba(255,60,60,${alpha})`);
      grad.addColorStop(0.4, `rgba(255,100,60,${alpha*0.7})`);
      grad.addColorStop(1, 'rgba(255,60,60,0)');
      lctx.beginPath();
      lctx.lineWidth = r*2;
      lctx.strokeStyle = `rgba(255,80,60,${alpha*0.3})`;
      lctx.moveTo(p1.x,p1.y); lctx.lineTo(p2.x,p2.y); lctx.stroke();
      lctx.beginPath(); lctx.arc(p2.x,p2.y,r,0,Math.PI*2);
      lctx.fillStyle = grad; lctx.fill();
    }
    // Bright head
    const head = trail[trail.length-1];
    const hg = lctx.createRadialGradient(head.x,head.y,0,head.x,head.y,MAX_R*1.5);
    hg.addColorStop(0,'rgba(255,255,255,1)');
    hg.addColorStop(0.3,'rgba(255,80,60,1)');
    hg.addColorStop(1,'rgba(255,60,60,0)');
    lctx.beginPath(); lctx.arc(head.x,head.y,MAX_R*1.5,0,Math.PI*2);
    lctx.fillStyle=hg; lctx.fill();
    // glow ring
    lctx.beginPath(); lctx.arc(head.x,head.y,MAX_R*2.5,0,Math.PI*2);
    lctx.strokeStyle='rgba(255,60,60,0.4)'; lctx.lineWidth=2; lctx.stroke();
  }
  return { init, addPoint, clear };
})();

/* ══════════════════════════════════════
   § 6. TOOLS ENGINE
══════════════════════════════════════ */
const Tools = (() => {
  let canvas;
  let isDrawing=false, isPanning=false;
  let panStart=null, currentEl=null, drawStart=null;
  let dragStart=null, dragOffsets={};
  let resizeHandle=null, resizeStart=null, rotateStart=null;
  let multiResizeStart=null;
  let lassoPoints=null;
  let selectionRect=null, selectionStart=null;
  let curveState=null; // {phase:1|2, x1,y1,x2,y2,cx,cy}

  function init(c) {
    canvas=c;
    c.addEventListener('mousedown', onMouseDown);
    c.addEventListener('mousemove', onMouseMove);
    c.addEventListener('mouseup',   onMouseUp);
    c.addEventListener('dblclick',  onDblClick);
    c.addEventListener('wheel',     onWheel, { passive:false });
    c.addEventListener('contextmenu', onContextMenu);
    c.addEventListener('touchstart', onTouchStart, { passive:false });
    c.addEventListener('touchmove',  onTouchMove,  { passive:false });
    c.addEventListener('touchend',   onTouchEnd);
    window.addEventListener('keydown', onKeyDown);
  }

  // ── Mouse ──
  function onMouseDown(e) {
    if (e.button===1 || (e.button===0 && e.altKey)) { startPan(e.clientX,e.clientY); return; }
    if (e.button!==0) return;
    const s=State.get(); const pos=getPos(e); const wp=Utils.screenToWorld(pos.x,pos.y);

    if (s.tool==='pan')    { startPan(e.clientX,e.clientY); return; }
    if (s.tool==='select') { handleSelectDown(wp,e); }
    else if (s.tool==='lasso')  { startLasso(wp); }
    else if (s.tool==='eraser') { isDrawing=true; eraseAt._undoPushed=false; eraseAt(wp); }
    else if (s.tool==='laser')  { isDrawing=true; Laser.addPoint(pos.x,pos.y); }
    else if (s.tool==='text')   { openTextCreate(wp,pos); }
    else if (s.tool==='curve')  { handleCurveDown(wp); }
    else { startDraw(wp,e); }
  }

  function onMouseMove(e) {
    const pos=getPos(e); const wp=Utils.screenToWorld(pos.x,pos.y);
    document.getElementById('status-pos').textContent=`x:${Math.round(wp.x)}, y:${Math.round(wp.y)}`;

    if (isPanning) { pan(e.clientX,e.clientY); return; }

    const s=State.get();
    if (s.tool==='laser') { if(isDrawing) Laser.addPoint(pos.x,pos.y); return; }
    if (s.tool==='cursor-hide') { return; }

    if (!isDrawing) { updateCursor(wp); return; }

    if (s.tool==='select') handleSelectMove(wp,e);
    else if (s.tool==='lasso')  continueLasso(wp);
    else if (s.tool==='eraser') eraseAt(wp);
    else if (s.tool==='curve')  handleCurveMove(wp);
    else continueDraw(wp,e);
    Renderer.render();
  }

  function onMouseUp(e) {
    if (isPanning) { stopPan(); return; }
    const pos=getPos(e); const wp=Utils.screenToWorld(pos.x,pos.y);
    const s=State.get();

    if (s.tool==='laser') { isDrawing=false; setTimeout(()=>Laser.clear(),700); return; }
    if (!isDrawing && s.tool!=='curve') return;

    isDrawing=false; eraseAt._undoPushed=false;

    if (s.tool==='select')  handleSelectUp(wp);
    else if (s.tool==='lasso') finishLasso();
    else if (s.tool==='curve') { /* handled in down */ }
    else finishDraw(wp);

    currentEl=null; resizeHandle=null; selectionRect=null;
    multiResizeStart=null;
    Renderer.render();
  }

  function onDblClick(e) {
    const pos=getPos(e); const wp=Utils.screenToWorld(pos.x,pos.y);
    const s=State.get();
    if (s.tool==='select') {
      const el=Renderer.getTopElementAt(wp.x,wp.y);
      if (el && el.type==='text') { openTextEdit(el,pos); return; }
    }
  }

  function onWheel(e) {
    e.preventDefault();
    const pos=getPos(e); const cam=State.get().camera;
    const zf=e.deltaY<0?1.1:0.91;
    const nz=Utils.clamp(cam.zoom*zf,0.05,12);
    State.setCamera(pos.x-(pos.x-cam.x)*(nz/cam.zoom), pos.y-(pos.y-cam.y)*(nz/cam.zoom), nz);
    Renderer.render();
  }

  function onContextMenu(e) {
    e.preventDefault();
    const pos=getPos(e); const wp=Utils.screenToWorld(pos.x,pos.y);
    const el=Renderer.getTopElementAt(wp.x,wp.y);
    if (el) {
      if (!State.get().selectedIds.has(el.id)) { State.get().selectedIds.clear(); State.get().selectedIds.add(el.id); }
      showContextMenu(e.clientX,e.clientY); Renderer.render();
    }
  }

  // Touch
  let pinchStart=null;
  function onTouchStart(e) {
    e.preventDefault();
    if (e.touches.length===2) { pinchStart={dist:touchDist(e),zoom:State.get().camera.zoom,cx:(e.touches[0].clientX+e.touches[1].clientX)/2,cy:(e.touches[0].clientY+e.touches[1].clientY)/2}; return; }
    const t=e.touches[0]; onMouseDown({button:0,clientX:t.clientX,clientY:t.clientY,shiftKey:false});
  }
  function onTouchMove(e) {
    e.preventDefault();
    if (e.touches.length===2 && pinchStart) {
      const d=touchDist(e); const scale=d/pinchStart.dist;
      const nz=Utils.clamp(pinchStart.zoom*scale,0.05,12);
      const cam=State.get().camera;
      State.setCamera(pinchStart.cx-(pinchStart.cx-cam.x)*(nz/cam.zoom), pinchStart.cy-(pinchStart.cy-cam.y)*(nz/cam.zoom), nz);
      Renderer.render(); return;
    }
    const t=e.touches[0]; onMouseMove({clientX:t.clientX,clientY:t.clientY,shiftKey:false});
  }
  function onTouchEnd(e) { pinchStart=null; onMouseUp({button:0}); }
  function touchDist(e) { const dx=e.touches[0].clientX-e.touches[1].clientX, dy=e.touches[0].clientY-e.touches[1].clientY; return Math.sqrt(dx*dx+dy*dy); }

  // Keyboard
  function onKeyDown(e) {
    if (document.getElementById('text-input').style.display==='block') return;
    const ctrl=e.ctrlKey||e.metaKey;
    if (ctrl&&e.key==='z') { e.preventDefault(); State.undo(); }
    else if (ctrl&&(e.key==='y'||e.key==='Z')) { e.preventDefault(); State.redo(); }
    else if (ctrl&&e.key==='g') { e.preventDefault(); groupSelected(); }
    else if (ctrl&&e.key==='u') { e.preventDefault(); ungroupSelected(); }
    else if (ctrl&&e.key==='a') { e.preventDefault(); selectAll(); }
    else if (ctrl&&e.shiftKey&&(e.key==='Delete'||e.key==='Backspace')) { e.preventDefault(); clearAll(); }
    else if (e.key==='Delete'||e.key==='Backspace') { State.removeSelected(); Renderer.render(); }
    else if (e.key==='Escape') { State.get().selectedIds.clear(); curveState=null; Renderer.render(); }
    else if (!ctrl) {
      const k=e.key.toLowerCase();
      if (k==='v') setTool('select');
      else if (k==='r') setTool('rect');
      else if (k==='e') setTool('ellipse');
      else if (k==='d') setTool('diamond');
      else if (k==='l') setTool('line');
      else if (k==='a') setTool('arrow');
      else if (k==='c') setTool('curve');
      else if (k==='f') setTool('freehand');
      else if (k==='t') setTool('text');
      else if (k==='x') setTool('eraser');
      else if (k==='s') setTool('lasso');
      else if (k==='p') setTool('laser');
      else if (k==='h') setTool('pan');
      else if (k==='g') toggleGrid();
    }
    // Arrow nudge
    const sel=State.get().selectedIds;
    if (sel.size>0 && ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) {
      e.preventDefault();
      const d=e.shiftKey?10:1;
      const dx=e.key==='ArrowLeft'?-d:e.key==='ArrowRight'?d:0;
      const dy=e.key==='ArrowUp'?-d:e.key==='ArrowDown'?d:0;
      State.pushUndo();
      sel.forEach(id=>{ const el=State.getElementById(id); if(!el)return; el.x=(el.x||0)+dx; el.y=(el.y||0)+dy; if('x2'in el){el.x2+=dx;el.y2+=dy;} if(el.points)el.points=el.points.map(p=>({x:p.x+dx,y:p.y+dy})); if(el.cx!==undefined){el.cx+=dx;el.cy+=dy;} });
      Renderer.render();
    }
  }

  // ── Pan ──
  function startPan(cx,cy) { isPanning=true; panStart={cx,cy,camX:State.get().camera.x,camY:State.get().camera.y}; canvas.classList.add('tool-panning'); }
  function pan(cx,cy) { if(!panStart)return; State.setCamera(panStart.camX+(cx-panStart.cx),panStart.camY+(cy-panStart.cy),State.get().camera.zoom); Renderer.render(); }
  function stopPan() { isPanning=false; panStart=null; canvas.classList.remove('tool-panning'); }

  // ── Select ──
  function handleSelectDown(wp, e) {
    const s=State.get(); const selectedIds=s.selectedIds;

    // Multi-select resize?
    if (selectedIds.size>1) {
      const mh=Renderer.hitTestMultiHandle(selectedIds,wp.x,wp.y);
      if (mh) {
        isDrawing=true;
        const bb=Utils.getMultiBB(selectedIds);
        multiResizeStart={ handle:mh, bb:{ ...bb }, wx:wp.x, wy:wp.y,
          snaps: {} };
        selectedIds.forEach(id => {
          const el=State.getElementById(id); if(!el)return;
          const ebb=Utils.getBoundingBox(el);
          multiResizeStart.snaps[id]={
            rx:(ebb.x-bb.x)/bb.w, ry:(ebb.y-bb.y)/bb.h,
            rw:ebb.w/bb.w, rh:ebb.h/bb.h,
          };
        });
        State.pushUndo(); return;
      }
    }

    // Single element handle?
    for (const id of selectedIds) {
      const el=State.getElementById(id); if(!el) continue;
      const handle=Renderer.hitTestHandle(el,wp.x,wp.y);
      if (handle) {
        if (handle.dir==='rotate') {
          isDrawing=true; const bb=Utils.getBoundingBox(el);
          rotateStart={id,cx:bb.x+bb.w/2,cy:bb.y+bb.h/2,startRot:el.rotation||0}; currentEl=el; return;
        }
        isDrawing=true; resizeHandle=handle;
        resizeStart={id,handle,ox:el.x,oy:el.y,ow:el.w,oh:el.h,ox2:el.x2,oy2:el.y2,wx:wp.x,wy:wp.y}; currentEl=el;
        State.pushUndo(); return;
      }
    }

    const hit=Renderer.getTopElementAt(wp.x,wp.y);
    if (hit) {
      if (!e.shiftKey && !selectedIds.has(hit.id)) selectedIds.clear();
      selectedIds.add(hit.id); isDrawing=true; dragStart={wx:wp.x,wy:wp.y}; dragOffsets={};
      State.pushUndo();
      selectedIds.forEach(id=>{ const el=State.getElementById(id); if(!el)return; dragOffsets[id]={dx:el.x-wp.x,dy:el.y-wp.y,dx2:el.x2!==undefined?el.x2-wp.x:null,dy2:el.y2!==undefined?el.y2-wp.y:null,pts:el.points?el.points.map(p=>({dx:p.x-wp.x,dy:p.y-wp.y})):null,cx:el.cx!==undefined?el.cx-wp.x:null,cy:el.cy!==undefined?el.cy-wp.y:null}; });
    } else {
      if (!e.shiftKey) selectedIds.clear();
      isDrawing=true; selectionStart={x:wp.x,y:wp.y}; selectionRect={x:wp.x,y:wp.y,w:0,h:0};
    }
  }

  function handleSelectMove(wp, e) {
    const s=State.get();
    if (rotateStart) {
      const angle=Math.atan2(wp.y-rotateStart.cy,wp.x-rotateStart.cx);
      State.updateElement(rotateStart.id,{rotation:(angle*180/Math.PI+90+360)%360}); return;
    }
    // Multi resize
    if (multiResizeStart) {
      const mr=multiResizeStart; const ob=mr.bb;
      const dx=wp.x-mr.wx, dy=wp.y-mr.wy;
      const nw=Math.max(20,ob.w+dx), nh=Math.max(20,ob.h+dy);
      const scaleX=nw/ob.w, scaleY=nh/ob.h;
      s.selectedIds.forEach(id=>{
        const el=State.getElementById(id); const sn=mr.snaps[id]; if(!el||!sn)return;
        el.x=ob.x+sn.rx*nw; el.y=ob.y+sn.ry*nh;
        if(el.w!==undefined) el.w=Math.max(4,sn.rw*nw);
        if(el.h!==undefined) el.h=Math.max(4,sn.rh*nh);
      }); return;
    }
    if (resizeHandle&&resizeStart) {
      const el=State.getElementById(resizeStart.id); if(!el)return;
      const dx=wp.x-resizeStart.wx, dy=wp.y-resizeStart.wy;
      const dir=resizeHandle.dir;
      if (el.type==='line'||el.type==='arrow') {
        if (dir==='se'){el.x2=resizeStart.ox2+dx;el.y2=resizeStart.oy2+dy;}
        else{el.x=resizeStart.ox+dx;el.y=resizeStart.oy+dy;}
      } else {
        let nx=resizeStart.ox,ny=resizeStart.oy,nw=resizeStart.ow,nh=resizeStart.oh;
        if(dir.includes('e')) nw=Math.max(10,resizeStart.ow+dx);
        if(dir.includes('s')) nh=Math.max(10,resizeStart.oh+dy);
        if(dir.includes('w')){nx=resizeStart.ox+dx;nw=Math.max(10,resizeStart.ow-dx);}
        if(dir.includes('n')){ny=resizeStart.oy+dy;nh=Math.max(10,resizeStart.oh-dy);}
        if(e.shiftKey){const sq=Math.min(nw,nh);nw=sq;nh=sq;}
        Object.assign(el,{x:nx,y:ny,w:nw,h:nh});
      }
      return;
    }
    if (dragStart) {
      const snap=s.snapToGrid?s.gridSize:0;
      s.selectedIds.forEach(id=>{
        const el=State.getElementById(id); const off=dragOffsets[id]; if(!el||!off)return;
        let nx=wp.x+off.dx, ny=wp.y+off.dy;
        if(snap){nx=Utils.snapGrid(nx,snap);ny=Utils.snapGrid(ny,snap);}
        el.x=nx; el.y=ny;
        if(off.dx2!==null){el.x2=wp.x+off.dx2;el.y2=wp.y+off.dy2;}
        if(off.pts&&el.points) el.points=off.pts.map(p=>({x:wp.x+p.dx,y:wp.y+p.dy}));
        if(off.cx!==null&&el.cx!==undefined){el.cx=wp.x+off.cx;el.cy=wp.y+off.cy;}
      }); return;
    }
    if (selectionStart) {
      const x=Math.min(wp.x,selectionStart.x), y=Math.min(wp.y,selectionStart.y);
      selectionRect={x,y,w:Math.abs(wp.x-selectionStart.x),h:Math.abs(wp.y-selectionStart.y)};
    }
  }

  function handleSelectUp(wp) {
    rotateStart=null; resizeHandle=null; resizeStart=null; dragStart=null; dragOffsets={};
    if (selectionStart&&selectionRect&&(selectionRect.w>2||selectionRect.h>2)) {
      Renderer.getElementsInRect(selectionRect.x,selectionRect.y,selectionRect.w,selectionRect.h)
        .forEach(el=>State.get().selectedIds.add(el.id));
    }
    selectionStart=null; selectionRect=null;
  }

  // ── Lasso ──
  function startLasso(wp) { isDrawing=true; lassoPoints=[{x:wp.x,y:wp.y}]; State.get().selectedIds.clear(); }
  function continueLasso(wp) { if(lassoPoints) lassoPoints.push({x:wp.x,y:wp.y}); Renderer.render(); }
  function finishLasso() {
    if (!lassoPoints||lassoPoints.length<3){lassoPoints=null;isDrawing=false;Renderer.render();return;}
    State.getElements().forEach(el=>{
      const bb=Utils.getBoundingBox(el);
      if(pointInPoly(bb.x+bb.w/2,bb.y+bb.h/2,lassoPoints)) State.get().selectedIds.add(el.id);
    });
    lassoPoints=null; isDrawing=false; Renderer.render();
  }
  function pointInPoly(px,py,poly) {
    let inside=false;
    for(let i=0,j=poly.length-1;i<poly.length;j=i++){
      const xi=poly[i].x,yi=poly[i].y,xj=poly[j].x,yj=poly[j].y;
      if(((yi>py)!==(yj>py))&&(px<(xj-xi)*(py-yi)/(yj-yi)+xi)) inside=!inside;
    }
    return inside;
  }

  // ── Eraser ──
  function eraseAt(wp) {
    const el=Renderer.getTopElementAt(wp.x,wp.y);
    if(el){if(!eraseAt._undoPushed){State.pushUndo();eraseAt._undoPushed=true;} State.removeElement(el.id);Renderer.render();}
  }
  eraseAt._undoPushed=false;

  // ── Curve tool ──
  function handleCurveDown(wp) {
    if (!curveState) {
      // Phase 1: set start + end on mousedown, finalize on mouseup
      curveState={phase:1,x1:wp.x,y1:wp.y,x2:wp.x,y2:wp.y,cx:(wp.x),cy:(wp.y)};
      isDrawing=true;
    } else if (curveState.phase===2) {
      // set control point
      curveState.cx=wp.x; curveState.cy=wp.y;
      // commit
      const id=Utils.genId(); const s=State.get().style;
      State.addElement({id,_seed:Math.floor(Math.random()*9999),type:'curve',
        x:curveState.x1,y:curveState.y1,x2:curveState.x2,y2:curveState.y2,cx:curveState.cx,cy:curveState.cy,
        strokeColor:s.strokeColor,strokeWidth:s.strokeWidth,opacity:s.opacity,roughness:s.roughness,fillColor:'none',
        zIndex:State.getElements().length});
      curveState=null; Renderer.render();
    }
  }

  function handleCurveMove(wp) {
    if (!curveState) return;
    if (curveState.phase===1) {
      curveState.x2=wp.x; curveState.y2=wp.y;
      // preview with midpoint control
      curveState.cx=(curveState.x1+wp.x)/2; curveState.cy=(curveState.y1+wp.y)/2-50;
      // live preview element
      if (!curveState._previewId) {
        const id=Utils.genId(); const s=State.get().style;
        const el={id,_seed:1,type:'curve',x:curveState.x1,y:curveState.y1,x2:wp.x,y2:wp.y,cx:curveState.cx,cy:curveState.cy-50,strokeColor:s.strokeColor,strokeWidth:s.strokeWidth,opacity:s.opacity,roughness:0,fillColor:'none',zIndex:9999};
        State.getElements().push(el); curveState._previewId=id;
      } else {
        const el=State.getElementById(curveState._previewId);
        if(el){el.x2=wp.x;el.y2=wp.y;el.cx=(curveState.x1+wp.x)/2;el.cy=(curveState.y1+wp.y)/2-50;}
      }
    } else if (curveState.phase===2) {
      curveState.cx=wp.x; curveState.cy=wp.y;
      const el=State.getElementById(curveState._previewId);
      if(el){el.cx=wp.x;el.cy=wp.y;}
    }
    Renderer.render();
  }

  // Override mouseup for curve phase 1 → 2
  const _origMouseUp=onMouseUp;

  // ── Draw ──
  function startDraw(wp, e) {
    const s=State.get(); if(s.tool==='text'||s.tool==='curve') return;
    isDrawing=true; drawStart={x:wp.x,y:wp.y};
    const style=s.style; const id=Utils.genId();
    const base={id,_seed:Math.floor(Math.random()*9999),strokeColor:style.strokeColor,fillColor:style.fillColor,strokeWidth:style.strokeWidth,opacity:style.opacity,roughness:style.roughness,zIndex:State.getElements().length};

    if (s.tool==='freehand') { currentEl={...base,type:'freehand',x:wp.x,y:wp.y,points:[{x:wp.x,y:wp.y}]}; }
    else if (s.tool==='line'||s.tool==='arrow') { currentEl={...base,type:s.tool,x:wp.x,y:wp.y,x2:wp.x,y2:wp.y}; }
    else { currentEl={...base,type:s.tool,x:wp.x,y:wp.y,w:0,h:0}; }
    State.getElements().push(currentEl);
  }

  function continueDraw(wp, e) {
    if (!currentEl||!drawStart) return;
    const s=State.get(); const constrain=e.shiftKey;
    if (currentEl.type==='freehand'){currentEl.points.push({x:wp.x,y:wp.y});return;}
    if (currentEl.type==='line'||currentEl.type==='arrow'){
      let x2=wp.x,y2=wp.y;
      if(constrain){const dx=wp.x-drawStart.x,dy=wp.y-drawStart.y;const a=Math.atan2(dy,dx);const sn=Math.round(a/(Math.PI/4))*(Math.PI/4);const len=Math.sqrt(dx*dx+dy*dy);x2=drawStart.x+Math.cos(sn)*len;y2=drawStart.y+Math.sin(sn)*len;}
      currentEl.x2=x2;currentEl.y2=y2;return;
    }
    let w=wp.x-drawStart.x,h=wp.y-drawStart.y,x=drawStart.x,y=drawStart.y;
    if(constrain){const sq=Math.min(Math.abs(w),Math.abs(h));w=Math.sign(w)*sq;h=Math.sign(h)*sq;}
    if(e.altKey){x=drawStart.x-w;y=drawStart.y-h;w*=2;h*=2;}
    if(w<0){x=drawStart.x+w;w=-w;} if(h<0){y=drawStart.y+h;h=-h;}
    const snap=s.snapToGrid?s.gridSize:0;
    if(snap){w=Utils.snapGrid(w,snap);h=Utils.snapGrid(h,snap);}
    Object.assign(currentEl,{x,y,w,h});
  }

  function finishDraw(wp) {
    if (!currentEl) return;
    State.pushUndo();
    if ((currentEl.type==='rect'||currentEl.type==='ellipse'||currentEl.type==='diamond'||currentEl.type==='triangle'||currentEl.type==='star'||currentEl.type==='hexagon'||currentEl.type==='parallelogram'||currentEl.type==='cylinder')&&currentEl.w<3&&currentEl.h<3) { State.getElements().pop(); }
    State.get().isDirty=true; State.updateStatus();
  }

  // ── Text ──
  function openTextCreate(wp, screenPos) {
    const ti=document.getElementById('text-input');
    if(ti.style.display==='block') return;
    const s=State.get();
    ti.style.display='block'; ti.style.left=screenPos.x+'px'; ti.style.top=screenPos.y+'px';
    ti.style.fontSize=(s.style.fontSize*s.camera.zoom)+'px'; ti.style.color=s.style.strokeColor;
    ti.style.width='auto'; ti.style.height='auto'; ti.value=''; ti._editingId=null; ti._wx=wp.x; ti._wy=wp.y;
    requestAnimationFrame(()=>ti.focus());
  }
  function openTextEdit(el, screenPos) {
    const s=State.get(); const ti=document.getElementById('text-input');
    ti.style.display='block'; ti.style.left=screenPos.x+'px'; ti.style.top=screenPos.y+'px';
    ti.style.fontSize=((el.fontSize||24)*s.camera.zoom)+'px'; ti.style.color=el.strokeColor||s.style.strokeColor;
    ti.style.width='auto'; ti.style.height='auto'; ti.value=el.text||''; ti._editingId=el.id; ti._wx=el.x; ti._wy=el.y;
    requestAnimationFrame(()=>{ti.focus();ti.select();});
  }

  // ── Cursor ──
  function updateCursor(wp) {
    const s=State.get();
    if (s.tool==='pan') { canvas.style.cursor='grab'; return; }
    canvas.className='tool-'+s.tool;
    if (s.tool==='select') {
      // Multi-select resize handle?
      if (s.selectedIds.size>1) {
        const mh=Renderer.hitTestMultiHandle(s.selectedIds,wp.x,wp.y);
        if(mh){canvas.style.cursor=mh.cursor;return;}
      }
      for (const id of s.selectedIds) {
        const el=State.getElementById(id); if(!el)continue;
        const h=Renderer.hitTestHandle(el,wp.x,wp.y);
        if(h){canvas.style.cursor=h.cursor;return;}
      }
      canvas.style.cursor=Renderer.getTopElementAt(wp.x,wp.y)?'move':'default';
    } else { canvas.style.cursor=''; }
  }

  // ── Helpers ──
  function getPos(e) { const r=canvas.getBoundingClientRect(); return{x:e.clientX-r.left,y:e.clientY-r.top}; }

  function setTool(tool) {
    // Cancel curve
    if (curveState&&curveState._previewId) {
      State.getElements().splice(State.getElements().findIndex(e=>e.id===curveState._previewId),1);
      curveState=null;
    }
    State.get().tool=tool; State.get().selectedIds.clear();
    document.querySelectorAll('.tool-btn[data-tool]').forEach(b=>b.classList.toggle('active',b.dataset.tool===tool));
    document.querySelectorAll('.dropdown-tool[data-tool]').forEach(b=>b.classList.toggle('active',b.dataset.tool===tool));
    // Update shapes button active state
    const shapeTools=['rect','ellipse','diamond','triangle','star','hexagon','parallelogram','cylinder'];
    document.getElementById('shapes-btn').classList.toggle('active',shapeTools.includes(tool));
    document.getElementById('status-tool').textContent=tool.charAt(0).toUpperCase()+tool.slice(1);
    canvas.className='tool-'+tool; Renderer.render();
  }

  function toggleGrid() { State.get().gridEnabled=!State.get().gridEnabled; document.getElementById('btn-grid').classList.toggle('active',State.get().gridEnabled); Renderer.render(); }
  function selectAll() { State.getElements().forEach(el=>State.get().selectedIds.add(el.id)); Renderer.render(); }
  function groupSelected() { const sel=State.get().selectedIds; if(sel.size<2)return; State.pushUndo(); const gid=Utils.genId(); sel.forEach(id=>{const el=State.getElementById(id);if(el)el.groupId=gid;}); toast('Grouped '+sel.size+' elements'); Renderer.render(); }
  function ungroupSelected() { State.pushUndo(); State.get().selectedIds.forEach(id=>{const el=State.getElementById(id);if(el)delete el.groupId;}); toast('Ungrouped'); Renderer.render(); }
  function layerUp() { State.pushUndo(); State.get().selectedIds.forEach(id=>{const el=State.getElementById(id);if(el)el.zIndex=(el.zIndex||0)+1;}); Renderer.render(); }
  function layerDown() { State.pushUndo(); State.get().selectedIds.forEach(id=>{const el=State.getElementById(id);if(el)el.zIndex=(el.zIndex||0)-1;}); Renderer.render(); }

  function clearAll() {
    State.pushUndo(); State.get().elements.length=0; State.get().selectedIds.clear();
    State.get().isDirty=true; State.updateStatus(); Renderer.render(); toast('Canvas cleared!');
  }

  function importImage(file) {
    const reader=new FileReader();
    reader.onload=ev=>{
      const img=new Image(); img.onload=()=>{
        const s=State.get(); const cam=s.camera; const sz=Renderer.getSize();
        const cx=(sz.w/2-cam.x)/cam.zoom, cy=(sz.h/2-cam.y)/cam.zoom;
        const maxW=600/cam.zoom, maxH=400/cam.zoom;
        let w=img.naturalWidth,h=img.naturalHeight;
        const scale=Math.min(1,maxW/w,maxH/h); w*=scale;h*=scale;
        State.addElement({id:Utils.genId(),type:'image',x:cx-w/2,y:cy-h/2,w,h,src:ev.target.result,_img:img,opacity:1,zIndex:State.getElements().length});
        Renderer.render(); toast('Image imported!');
      }; img.src=ev.target.result;
    }; reader.readAsDataURL(file);
  }

  function importPDF(file) {
    // Use PDF.js CDN to render first page as image
    if (!window.pdfjsLib) {
      const script=document.createElement('script');
      script.src='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
      script.onload=()=>{ window.pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'; doImportPDF(file); };
      document.head.appendChild(script);
    } else { doImportPDF(file); }
  }

  function doImportPDF(file) {
    toast('Importing PDF…');
    const reader=new FileReader();
    reader.onload=ev=>{
      const typedArray=new Uint8Array(ev.target.result);
      window.pdfjsLib.getDocument({data:typedArray}).promise.then(pdf=>{
        const totalPages=pdf.numPages;
        let placedY=0;
        const s=State.get(); const cam=s.camera; const sz=Renderer.getSize();
        const startX=(sz.w/2-cam.x)/cam.zoom-300;
        let pagesLoaded=0;
        for(let pageNum=1;pageNum<=totalPages;pageNum++){
          pdf.getPage(pageNum).then(page=>{
            const viewport=page.getViewport({scale:1.5});
            const offscreen=document.createElement('canvas');
            offscreen.width=viewport.width; offscreen.height=viewport.height;
            const octx=offscreen.getContext('2d');
            page.render({canvasContext:octx,viewport}).promise.then(()=>{
              const src=offscreen.toDataURL();
              const img=new Image(); img.onload=()=>{
                State.addElement({id:Utils.genId(),type:'image',x:startX,y:placedY,w:viewport.width,h:viewport.height,src,_img:img,opacity:1,zIndex:State.getElements().length});
                placedY+=viewport.height+20; pagesLoaded++;
                if(pagesLoaded===totalPages){Renderer.render();toast('PDF imported ('+totalPages+' page'+( totalPages>1?'s':'')+')!');}
              }; img.src=src;
            });
          });
        }
      }).catch(()=>toast('Could not read PDF.'));
    }; reader.readAsArrayBuffer(file);
  }

  return { init, setTool, toggleGrid, selectAll, groupSelected, ungroupSelected, layerUp, layerDown, clearAll, importImage, importPDF,
           get selectionRect(){ return selectionRect; },
           get lassoPoints(){ return lassoPoints; },
           get curveState(){ return curveState; },
  };
})();

/* ══════════════════════════════════════
   § 7. CONTEXT MENU
══════════════════════════════════════ */
function showContextMenu(x,y) { const m=document.getElementById('context-menu'); m.style.left=x+'px'; m.style.top=y+'px'; m.classList.add('open'); }
function hideContextMenu() { document.getElementById('context-menu').classList.remove('open'); }

function buildContextMenu() {
  const m=document.createElement('div'); m.id='context-menu';
  m.innerHTML=`
    <button id="cm-delete" class="danger">🗑 Delete</button>
    <button id="cm-dup">⧉ Duplicate</button>
    <div class="menu-sep"></div>
    <button id="cm-layer-up">↑ Bring Forward</button>
    <button id="cm-layer-down">↓ Send Back</button>
    <div class="menu-sep"></div>
    <button id="cm-group">⊞ Group</button>
    <button id="cm-ungroup">⊟ Ungroup</button>
    <div class="menu-sep"></div>
    <button id="cm-select-all">⊡ Select All</button>
  `;
  document.body.appendChild(m);
  m.querySelector('#cm-delete').addEventListener('click',()=>{State.removeSelected();Renderer.render();hideContextMenu();});
  m.querySelector('#cm-dup').addEventListener('click',()=>{
    State.pushUndo(); const newEls=[];
    State.get().selectedIds.forEach(id=>{const el=State.getElementById(id);if(!el)return;const c=JSON.parse(JSON.stringify(el));c.id=Utils.genId();c.x+=20;c.y+=20;delete c._img;if('x2'in c){c.x2+=20;c.y2+=20;}if(c.cx!==undefined){c.cx+=20;c.cy+=20;}if(c.points)c.points=c.points.map(p=>({x:p.x+20,y:p.y+20}));newEls.push(c);});
    newEls.forEach(e=>State.getElements().push(e)); State.get().selectedIds.clear(); newEls.forEach(e=>State.get().selectedIds.add(e.id));
    State.updateStatus(); Renderer.render(); hideContextMenu();
  });
  m.querySelector('#cm-layer-up').addEventListener('click',()=>{Tools.layerUp();hideContextMenu();});
  m.querySelector('#cm-layer-down').addEventListener('click',()=>{Tools.layerDown();hideContextMenu();});
  m.querySelector('#cm-group').addEventListener('click',()=>{Tools.groupSelected();hideContextMenu();});
  m.querySelector('#cm-ungroup').addEventListener('click',()=>{Tools.ungroupSelected();hideContextMenu();});
  m.querySelector('#cm-select-all').addEventListener('click',()=>{Tools.selectAll();hideContextMenu();});
}

/* ══════════════════════════════════════
   § 8. EXPORTER
══════════════════════════════════════ */
const Exporter = (() => {
  function exportPNG() {
    const c=document.getElementById('canvas');
    c.toBlob(b=>{Utils.download(b,'sketchora.png');toast('Exported PNG!');});
  }
  function exportSVG() {
    const s=State.get(); const cam=s.camera; const sz=Renderer.getSize();
    let svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${sz.w}" height="${sz.h}" style="background:${State.getCanvasBgColor()}">`;
    svg+=`<defs><style>text{font-family:Caveat,cursive;}</style></defs>`;
    svg+=`<g transform="translate(${cam.x},${cam.y}) scale(${cam.zoom})">`;
    State.getElements().forEach(el=>{svg+=elementToSVG(el);});
    svg+='</g></svg>';
    Utils.download(new Blob([svg],{type:'image/svg+xml'}),'sketchora.svg'); toast('Exported SVG!');
  }
  function elementToSVG(el) {
    const stroke=el.strokeColor||'#e2e8f0'; const fill=el.fillColor==='none'||!el.fillColor?'none':el.fillColor;
    const sw=el.strokeWidth||2; const op=el.opacity||1;
    const common=`stroke="${stroke}" fill="${fill}" stroke-width="${sw}" opacity="${op}" stroke-linecap="round" stroke-linejoin="round"`;
    switch(el.type){
      case 'rect':    return `<rect x="${el.x}" y="${el.y}" width="${el.w}" height="${el.h}" ${common}/>`;
      case 'ellipse': return `<ellipse cx="${el.x+el.w/2}" cy="${el.y+el.h/2}" rx="${el.w/2}" ry="${el.h/2}" ${common}/>`;
      case 'diamond': { const cx=el.x+el.w/2,cy=el.y+el.h/2; return `<polygon points="${cx},${el.y} ${el.x+el.w},${cy} ${cx},${el.y+el.h} ${el.x},${cy}" ${common}/>`; }
      case 'triangle': { const cx=el.x+el.w/2; return `<polygon points="${cx},${el.y} ${el.x+el.w},${el.y+el.h} ${el.x},${el.y+el.h}" ${common}/>`; }
      case 'line':   return `<line x1="${el.x}" y1="${el.y}" x2="${el.x2}" y2="${el.y2}" ${common}/>`;
      case 'arrow':  { const a=Math.atan2(el.y2-el.y,el.x2-el.x),hl=14,sp=0.4; return `<line x1="${el.x}" y1="${el.y}" x2="${el.x2}" y2="${el.y2}" ${common}/><polygon points="${el.x2},${el.y2} ${el.x2-hl*Math.cos(a-sp)},${el.y2-hl*Math.sin(a-sp)} ${el.x2-hl*Math.cos(a+sp)},${el.y2-hl*Math.sin(a+sp)}" fill="${stroke}" opacity="${op}"/>`; }
      case 'curve':  return `<path d="M${el.x},${el.y} Q${el.cx},${el.cy} ${el.x2},${el.y2}" ${common} fill="none"/>`;
      case 'freehand': { if(!el.points||el.points.length<2)return''; return `<path d="M${el.points.map(p=>`${p.x},${p.y}`).join(' L')}" ${common} fill="none"/>`; }
      case 'text':   { const fs=el.fontSize||24; return (el.text||'').split('\n').map((l,i)=>`<text x="${el.x}" y="${el.y+i*fs*1.4+fs}" font-size="${fs}" fill="${stroke}" opacity="${op}">${l}</text>`).join(''); }
      case 'image':  return `<image href="${el.src}" x="${el.x}" y="${el.y}" width="${el.w}" height="${el.h}" opacity="${op}"/>`;
      default: return '';
    }
  }
  function exportPDF() {
    const c=document.getElementById('canvas');
    const dataURL=c.toDataURL('image/png');
    const win=window.open('','_blank');
    win.document.write(`<html><head><title>Sketchora</title><style>body{margin:0;background:#000}img{max-width:100%;height:auto}</style></head><body><img src="${dataURL}"/><script>window.onload=()=>{window.print();}<\/script></body></html>`);
    win.document.close(); toast('PDF dialog opened!');
  }
  return { exportPNG, exportSVG, exportPDF };
})();

/* ══════════════════════════════════════
   § 9. TOAST
══════════════════════════════════════ */
function toast(msg, dur=2200) {
  let el=document.getElementById('toast');
  if(!el){el=document.createElement('div');el.id='toast';document.body.appendChild(el);}
  el.textContent=msg; el.classList.add('show'); clearTimeout(el._t);
  el._t=setTimeout(()=>el.classList.remove('show'),dur);
}

/* ══════════════════════════════════════
   § 10. UI SETUP
══════════════════════════════════════ */
function finalizeText(save) {
  const ti=document.getElementById('text-input');
  const text=ti.value.trim(); const wx=ti._wx,wy=ti._wy,editId=ti._editingId,s=State.get();
  ti.style.display='none'; ti.value='';
  if(save&&text){
    if(editId){State.pushUndo();const el=State.getElementById(editId);if(el){el.text=text;el._measuredW=false;}}
    else{State.addElement({id:Utils.genId(),_seed:Math.floor(Math.random()*9999),type:'text',x:wx,y:wy,w:200,h:40,text,fontSize:s.style.fontSize,strokeColor:s.style.strokeColor,opacity:s.style.opacity,zIndex:State.getElements().length,_measuredW:false});}
    Renderer.render();
  }
}

function applyStyleToSelected(props) {
  State.get().selectedIds.forEach(id=>State.updateElement(id,props));
}

function setupUI() {
  const s=State.get();

  // ── Color swatches ──
  const strokePalette=['#e2e8f0','#ffffff','#f9c74f','#f4a261','#e76f51','#ff6b6b','#c77dff','#6c63ff','#4cc9f0','#43aa8b','#6bcb77','#000000','#1a1a2e','#2d3352'];
  const fillPalette=['none','#1a1e2e','#0d1b2a','#f8f9fc','#fef9ef','#ff6b6b','#ffd93d','#6bcb77','#4d96ff','#6c63ff','#ff9ff3','#f4a261','#43aa8b','#c77dff'];

  function buildSwatches(contId, colors, isStroke) {
    const cont=document.getElementById(contId);
    colors.forEach(color=>{
      const sw=document.createElement('div');
      sw.className='swatch'+(color==='none'?' swatch-none':'');
      sw.style.background=color==='none'?'transparent':color;
      if(color==='none') sw.style.cssText+='border:2px dashed #4a5270;';
      if(color==='#ffffff'||color==='#f8f9fc'||color==='#fef9ef') sw.style.border='2px solid #4a5270';
      sw.title=color;
      sw.addEventListener('click',()=>{
        if(isStroke){
          s.style.strokeColor=color;
          document.getElementById('stroke-color').value=color==='none'?'#ffffff':color;
          document.getElementById('stroke-hex').value=color;
          applyStyleToSelected({strokeColor:color});
        } else {
          s.style.fillColor=color;
          document.getElementById('fill-color').value=color==='none'?'#1a1e2e':color;
          document.getElementById('fill-hex').value=color;
          applyStyleToSelected({fillColor:color});
        }
        cont.querySelectorAll('.swatch').forEach(s=>s.classList.remove('active'));
        sw.classList.add('active'); Renderer.render();
      });
      cont.appendChild(sw);
    });
    cont.querySelector('.swatch').classList.add('active');
  }

  buildSwatches('stroke-swatches',strokePalette,true);
  buildSwatches('fill-swatches',fillPalette,false);

  // Hex inputs
  function syncStrokeHex(val) {
    if(!val||val==='none') return;
    const clean=val.startsWith('#')?val:'#'+val;
    if(/^#[0-9a-fA-F]{6}$/.test(clean)){
      s.style.strokeColor=clean;
      document.getElementById('stroke-color').value=clean;
      document.getElementById('stroke-hex').value=clean;
      applyStyleToSelected({strokeColor:clean}); Renderer.render();
    }
  }
  document.getElementById('stroke-color').addEventListener('input',e=>{
    s.style.strokeColor=e.target.value; document.getElementById('stroke-hex').value=e.target.value;
    applyStyleToSelected({strokeColor:e.target.value}); Renderer.render();
  });
  document.getElementById('stroke-hex').addEventListener('keydown',e=>{if(e.key==='Enter')syncStrokeHex(e.target.value);});
  document.getElementById('stroke-hex').addEventListener('blur',e=>syncStrokeHex(e.target.value));

  function syncFillHex(val) {
    if(val==='none'){s.style.fillColor='none';document.getElementById('fill-hex').value='none';applyStyleToSelected({fillColor:'none'});Renderer.render();return;}
    const clean=val.startsWith('#')?val:'#'+val;
    if(/^#[0-9a-fA-F]{6}$/.test(clean)){
      s.style.fillColor=clean; document.getElementById('fill-color').value=clean;
      document.getElementById('fill-hex').value=clean; applyStyleToSelected({fillColor:clean}); Renderer.render();
    }
  }
  document.getElementById('fill-color').addEventListener('input',e=>{
    s.style.fillColor=e.target.value; document.getElementById('fill-hex').value=e.target.value;
    applyStyleToSelected({fillColor:e.target.value}); Renderer.render();
  });
  document.getElementById('fill-hex').addEventListener('keydown',e=>{if(e.key==='Enter')syncFillHex(e.target.value);});
  document.getElementById('fill-hex').addEventListener('blur',e=>syncFillHex(e.target.value));
  document.getElementById('fill-none-btn').addEventListener('click',()=>syncFillHex('none'));

  // Sliders
  function setupSlider(id,key,valId) {
    const sl=document.getElementById(id), vl=document.getElementById(valId);
    sl.addEventListener('input',e=>{
      const v=parseFloat(e.target.value);
      vl.textContent=key==='opacity'?Math.round(v)+'%':v;
      const sv=key==='opacity'?v/100:v; s.style[key]=sv;
      const upd={}; upd[key]=sv; applyStyleToSelected(upd); Renderer.render();
    });
  }
  setupSlider('stroke-width','strokeWidth','stroke-width-val');
  setupSlider('opacity','opacity','opacity-val');
  setupSlider('roughness','roughness','roughness-val');
  setupSlider('font-size','fontSize','font-size-val');

  // Tool buttons
  document.querySelectorAll('.tool-btn[data-tool]').forEach(b=>b.addEventListener('click',()=>Tools.setTool(b.dataset.tool)));
  document.querySelectorAll('.dropdown-tool[data-tool]').forEach(b=>b.addEventListener('click',()=>{
    Tools.setTool(b.dataset.tool);
    document.getElementById('shapes-dropdown').classList.remove('open');
  }));

  // Shapes dropdown toggle
  document.getElementById('shapes-btn').addEventListener('click',e=>{
    e.stopPropagation(); document.getElementById('shapes-dropdown').classList.toggle('open');
  });

  // Undo/Redo
  document.getElementById('btn-undo').addEventListener('click',State.undo);
  document.getElementById('btn-redo').addEventListener('click',State.redo);
  document.getElementById('btn-grid').addEventListener('click',Tools.toggleGrid);
  document.getElementById('btn-layer-up').addEventListener('click',Tools.layerUp);
  document.getElementById('btn-layer-down').addEventListener('click',Tools.layerDown);
  document.getElementById('btn-group').addEventListener('click',Tools.groupSelected);
  document.getElementById('btn-ungroup').addEventListener('click',Tools.ungroupSelected);

  // Save/Load
  document.getElementById('btn-save').addEventListener('click',()=>{
    Utils.download(new Blob([State.toJSON()],{type:'application/json'}),'sketchora.json'); toast('Saved!');
  });
  document.getElementById('btn-load').addEventListener('click',()=>document.getElementById('file-input').click());
  document.getElementById('file-input').addEventListener('change',e=>{
    const f=e.target.files[0]; if(!f)return;
    const r=new FileReader(); r.onload=ev=>State.fromJSON(ev.target.result); r.readAsText(f); e.target.value='';
  });

  // Image import
  document.getElementById('btn-import-img').addEventListener('click',()=>document.getElementById('image-input').click());
  document.getElementById('image-input').addEventListener('change',e=>{
    const f=e.target.files[0]; if(!f)return; Tools.importImage(f); e.target.value='';
  });

  // PDF import
  document.getElementById('btn-import-pdf').addEventListener('click',()=>document.getElementById('pdf-input').click());
  document.getElementById('pdf-input').addEventListener('change',e=>{
    const f=e.target.files[0]; if(!f)return; Tools.importPDF(f); e.target.value='';
  });

  // Clear All
  const showClear=()=>document.getElementById('clear-dialog').style.display='flex';
  document.getElementById('btn-clear').addEventListener('click',showClear);
  document.getElementById('btn-clear-panel').addEventListener('click',showClear);
  document.getElementById('clear-cancel').addEventListener('click',()=>document.getElementById('clear-dialog').style.display='none');
  document.getElementById('clear-confirm').addEventListener('click',()=>{document.getElementById('clear-dialog').style.display='none';Tools.clearAll();});

  // Theme toggle
  document.getElementById('btn-theme').addEventListener('click',()=>{
    const html=document.documentElement;
    const isDark=html.getAttribute('data-theme')==='dark';
    html.setAttribute('data-theme',isDark?'light':'dark');
    document.getElementById('theme-icon-dark').style.display=isDark?'none':'';
    document.getElementById('theme-icon-light').style.display=isDark?'':'none';
    Renderer.render(); toast(isDark?'☀️ Light mode':'🌙 Dark mode');
  });

  // Canvas BG
  document.getElementById('btn-canvas-bg').addEventListener('click',e=>{
    e.stopPropagation(); document.getElementById('canvas-bg-menu').classList.toggle('open');
  });
  document.querySelectorAll('.bg-option').forEach(btn=>{
    btn.addEventListener('click',()=>{
      State.get().canvasBg=btn.dataset.bg;
      document.querySelectorAll('.bg-option').forEach(b=>b.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById('canvas-bg-menu').classList.remove('open');
      Renderer.render(); toast('Canvas background changed!');
    });
  });

  // Export
  document.getElementById('btn-export').addEventListener('click',e=>{
    e.stopPropagation(); document.getElementById('export-menu').classList.toggle('open');
  });
  document.querySelectorAll('[data-export]').forEach(btn=>btn.addEventListener('click',()=>{
    const t=btn.dataset.export; document.getElementById('export-menu').classList.remove('open');
    if(t==='png')Exporter.exportPNG(); else if(t==='svg')Exporter.exportSVG(); else if(t==='pdf')Exporter.exportPDF();
  }));

  // Close dropdowns on outside click
  document.addEventListener('click',e=>{
    if(!e.target.closest('.export-wrap')) document.getElementById('export-menu').classList.remove('open');
    if(!e.target.closest('#context-menu')) hideContextMenu();
    if(!e.target.closest('#shapes-wrap')) document.getElementById('shapes-dropdown').classList.remove('open');
    if(!e.target.closest('.canvas-bg-wrap')) document.getElementById('canvas-bg-menu').classList.remove('open');
  });

  // Zoom controls
  const sz=()=>Renderer.getSize(), cam=()=>State.get().camera;
  document.getElementById('zoom-in').addEventListener('click',()=>{
    const nz=Utils.clamp(cam().zoom*1.2,0.05,12); const s2=sz();
    State.setCamera(s2.w/2-(s2.w/2-cam().x)*(nz/cam().zoom),s2.h/2-(s2.h/2-cam().y)*(nz/cam().zoom),nz); Renderer.render();
  });
  document.getElementById('zoom-out').addEventListener('click',()=>{
    const nz=Utils.clamp(cam().zoom*0.83,0.05,12); const s2=sz();
    State.setCamera(s2.w/2-(s2.w/2-cam().x)*(nz/cam().zoom),s2.h/2-(s2.h/2-cam().y)*(nz/cam().zoom),nz); Renderer.render();
  });
  document.getElementById('zoom-reset').addEventListener('click',()=>{State.setCamera(0,0,1);Renderer.render();});

  // Text input
  const ti=document.getElementById('text-input');
  ti.addEventListener('keydown',e=>{
    if(e.key==='Escape'){e.preventDefault();finalizeText(false);}
    if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();finalizeText(true);}
  });
  document.addEventListener('mousedown',e=>{
    if(ti.style.display==='block'&&e.target!==ti) finalizeText(true);
  },true);
  ti.addEventListener('blur',()=>{ setTimeout(()=>{if(ti.style.display==='block')finalizeText(true);},80); });
  ti.addEventListener('input',()=>{
    ti.style.height='auto'; ti.style.height=ti.scrollHeight+'px';
    ti.style.width='auto'; ti.style.width=Math.max(120,ti.scrollWidth+10)+'px';
  });
}

/* ══════════════════════════════════════
   § 11. ZOOM + BOOT
══════════════════════════════════════ */
function buildZoomControls() {
  const ctrl=document.createElement('div'); ctrl.id='zoom-controls';
  ctrl.innerHTML=`<button id="zoom-in">+</button><button id="zoom-reset" style="font-size:.62rem">100%</button><button id="zoom-out">−</button>`;
  document.getElementById('canvas-area').appendChild(ctrl);
}

document.addEventListener('DOMContentLoaded',()=>{
  State.loadAutoSave();
  buildContextMenu();
  buildZoomControls();
  const canvas=document.getElementById('canvas');
  Renderer.init(canvas);
  Tools.init(canvas);
  Laser.init();
  setupUI();
  setInterval(State.autoSave,5000);
  State.updateStatus();
  Renderer.render();
  setTimeout(()=>toast('Welcome to Sketchora v2! ✏️'),600);
  document.addEventListener('dragover',e=>e.preventDefault());
  document.addEventListener('drop',e=>{
    e.preventDefault();
    const f=e.dataTransfer.files[0]; if(!f)return;
    if(f.type.startsWith('image/')) Tools.importImage(f);
    else if(f.type==='application/pdf') Tools.importPDF(f);
  });
  // Restore canvas BG button active state
  const bg=State.get().canvasBg;
  document.querySelectorAll('.bg-option').forEach(b=>{b.classList.toggle('active',b.dataset.bg===bg);});
  console.log('%cSketchora v2 🎨','color:#6c63ff;font-size:1.2rem;font-weight:bold');
});
