/**
 * KU ECE Question Bank — Upload Module
 * Handles: form validation, dynamic question rows, image previews,
 * MathJax live preview, and saving to DataStore / localStorage.
 */

document.addEventListener('DOMContentLoaded', () => {
  // Guard — redirect to login if not authenticated
  if (typeof Auth !== 'undefined') {
    Auth.requireAuth('login.html');
  }

  initUploadForm();
  populateUploadFilters();
  setupMathPreview();
  setupLogout();
});

// ─── Populate selects from data ───────────────────────────────
function populateUploadFilters() {
  const subjEl = document.getElementById('uploadSubject');
  const sessEl = document.getElementById('sessionOptions');

  if (subjEl && typeof SUBJECTS !== 'undefined') {
    SUBJECTS.forEach(s => {
      const opt = document.createElement('option');
      opt.value = s; opt.textContent = s;
      subjEl.appendChild(opt);
    });
  }

  if (sessEl && typeof SESSIONS !== 'undefined') {
    SESSIONS.forEach(s => {
      const opt = document.createElement('option');
      opt.value = s; opt.textContent = s;
      sessEl.appendChild(opt);
    });
  }
}

// ─── Init form ────────────────────────────────────────────────
function initUploadForm() {
  const form = document.getElementById('uploadForm');
  if (!form) return;

  // Add initial question rows
  addQuestionRow('secARows', 'A');
  addQuestionRow('secARows', 'A');
  addQuestionRow('secBRows', 'B');

  if (typeof Sortable !== 'undefined') {
    Sortable.create(document.getElementById('secARows'), {
      animation: 150,
      handle: '.drag-handle',
      ghostClass: 'sortable-ghost'
    });
    Sortable.create(document.getElementById('secBRows'), {
      animation: 150,
      handle: '.drag-handle',
      ghostClass: 'sortable-ghost'
    });
  }

  form.addEventListener('submit', handleFormSubmit);
}

// ─── Question row builder ─────────────────────────────────────
let rowCounterA = 0, rowCounterB = 0;

function addQuestionRow(containerId, sec) {
  const container = document.getElementById(containerId);
  if (!container) return;

  const counter = sec === 'A' ? ++rowCounterA : ++rowCounterB;
  const rowId = `q_${sec}_${counter}`;

  const row = document.createElement('div');
  row.className = 'q-row';
  row.id = rowId;
  row.style.display = 'grid';
  row.style.gridTemplateColumns = '24px 60px 1fr 70px auto';
  row.style.gap = '8px';
  row.style.alignItems = 'start';
  row.style.marginBottom = '8px';
  row.innerHTML = `
    <div class="drag-handle" style="cursor: grab; display: flex; align-items: center; justify-content: center; color: var(--admin-text-muted); padding-top: 10px;">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="4" y1="8" x2="20" y2="8"/><line x1="4" y1="16" x2="20" y2="16"/></svg>
    </div>
    <input class="form-control" type="text" placeholder="No." name="q${sec}_num_${counter}"
      style="text-align:center; font-family:var(--font-mono); font-size:13px;" required>
    <div>
      <textarea class="form-control" placeholder="Question text (LaTeX: use $..$ for inline, $$...$$ for block)"
        name="q${sec}_text_${counter}" rows="2" style="resize:vertical; width:100%; box-sizing:border-box;" required></textarea>
      
      <!-- Upload Placeholder -->
      <label class="q-img-upload-placeholder" style="display:flex; align-items:center; justify-content:center; gap:8px; width:100%; padding:8px; margin-top:8px; border:1px dashed var(--admin-border); border-radius:6px; cursor:pointer; font-size:12px; color:var(--admin-text-muted); background:var(--admin-bg); box-sizing:border-box; transition:all 0.2s;">
        <input type="file" accept="image/*" style="display:none;" onchange="handleRowImage(this, '${rowId}')">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>
        </svg>
        <span>Add Circuit Diagram / Table (Optional)</span>
      </label>

      <!-- Preview container -->
      <div class="q-img-preview-container" style="display:none; position:relative; margin-top:8px;">
        <div class="q-img-preview" style="width: 100%;"></div>
        <button type="button" onclick="removeRowImage('${rowId}')" style="position:absolute; top:4px; left:4px; background:rgba(255,255,255,0.9); border:1px solid #ddd; border-radius:4px; padding:4px; cursor:pointer; font-size:12px; color:#ef4444;" title="Remove Image">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
        </button>
      </div>
    </div>
    <input class="form-control" type="number" placeholder="Marks" name="q${sec}_marks_${counter}"
      min="1" max="100" style="text-align:center;">
    
    <div style="display:flex; flex-direction:column; gap:4px; align-items:center;">
      <input type="hidden" class="q-img-hidden" name="q${sec}_img_${counter}">

      <button type="button" title="Remove Question" style="background:transparent; border:none; cursor:pointer; padding:4px; color:#ef4444; display:flex; align-items:center; justify-content:center; border-radius:4px; transition:background 0.2s;" onmouseover="this.style.background='#fee2e2'" onmouseout="this.style.background='transparent'" onclick="removeRow('${rowId}')">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
          <circle cx="12" cy="12" r="10"></circle><line x1="8" y1="12" x2="16" y2="12"></line>
        </svg>
      </button>
    </div>`;
  container.appendChild(row);
}

function removeRow(rowId) {
  const el = document.getElementById(rowId);
  if (el) el.remove();
}

function handleRowImage(input, rowId) {
  if (!input.files || !input.files[0]) return;
  const file = input.files[0];
  if (!file.type.startsWith('image/')) return;
  
  const reader = new FileReader();
  reader.onload = e => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      let width = img.width;
      let height = img.height;
      const MAX = 1000;
      if (width > MAX || height > MAX) {
        if (width > height) { height = Math.round(height * MAX / width); width = MAX; }
        else { width = Math.round(width * MAX / height); height = MAX; }
      }
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, width, height);
      const compressedBase64 = canvas.toDataURL('image/jpeg', 0.8);

      const row = document.getElementById(rowId);
      if (!row) return;
      const hiddenInput = row.querySelector('.q-img-hidden');
      const previewContainer = row.querySelector('.q-img-preview-container');
      const previewDiv = row.querySelector('.q-img-preview');
      const placeholder = row.querySelector('.q-img-upload-placeholder');
      
      if (hiddenInput) hiddenInput.value = compressedBase64;
      if (previewDiv) {
        previewDiv.innerHTML = `<img src="${compressedBase64}" style="max-height:140px; border-radius:4px; border:1px solid var(--admin-border); max-width:100%; object-fit:contain;">`;
      }
      if (previewContainer) previewContainer.style.display = 'block';
      if (placeholder) placeholder.style.display = 'none';
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function removeRowImage(rowId) {
  const row = document.getElementById(rowId);
  if (!row) return;
  
  const hiddenInput = row.querySelector('.q-img-hidden');
  const previewContainer = row.querySelector('.q-img-preview-container');
  const previewDiv = row.querySelector('.q-img-preview');
  const placeholder = row.querySelector('.q-img-upload-placeholder');
  const fileInput = row.querySelector('input[type="file"]');
  
  if (hiddenInput) hiddenInput.value = '';
  if (fileInput) fileInput.value = '';
  if (previewDiv) previewDiv.innerHTML = '';
  if (previewContainer) previewContainer.style.display = 'none';
  if (placeholder) placeholder.style.display = 'flex';
}



// ─── MathJax live preview ─────────────────────────────────────
function setupMathPreview() {
  // Any textarea with class 'math-input' gets a live preview
  document.addEventListener('input', e => {
    if (!e.target.matches('textarea')) return;
    const text = e.target.value;
    if (!text.includes('$') && !text.includes('\\')) return;

    const previewId = e.target.dataset.preview;
    const previewEl = previewId ? document.getElementById(previewId) : null;
    if (!previewEl) return;

    previewEl.textContent = text;
    previewEl.classList.add('has-content');
    if (window.MathJax) MathJax.typesetPromise([previewEl]);
  });
}

// ─── Form submit ──────────────────────────────────────────────
async function handleFormSubmit(e) {
  e.preventDefault();

  if (!validateForm()) return;

  const submitBtn = document.getElementById('uploadSubmitBtn');
  if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Saving…'; }

  const form = e.target;
  const fd = new FormData(form);

  // Build base paper object
  const paper = {
    subject:   document.getElementById('uploadSubject')?.value.trim() || '',
    code:      document.getElementById('uploadCode')?.value.trim() || '',
    session:   document.getElementById('uploadSession')?.value.trim() || '',
    examType:  document.getElementById('uploadExamType')?.value || '',
    year:      document.getElementById('uploadYear')?.value || '',
    term:      document.getElementById('uploadTerm')?.value || '',
    totalMarks: parseInt(document.getElementById('uploadMarks')?.value || '0') || null,
    duration:   document.getElementById('uploadDuration')?.value.trim() || '',
    date:       document.getElementById('uploadDate')?.value || '',
    secA: [],
    secB: [],
  };

  // Gather section A rows
  document.querySelectorAll('#secARows .q-row').forEach(row => {
    const inputs = row.querySelectorAll('input:not(.q-img-hidden), textarea');
    const num   = inputs[0]?.value?.trim();
    const text  = inputs[1]?.value?.trim();
    const marks = parseInt(inputs[2]?.value) || null;
    const imgInput = row.querySelector('.q-img-hidden');
    const image = imgInput && imgInput.value ? imgInput.value : null;

    if (num && text) {
      const qData = { num, text, marks };
      if (image) qData.image = image;
      paper.secA.push(qData);
    }
  });

  // Gather section B rows
  document.querySelectorAll('#secBRows .q-row').forEach(row => {
    const inputs = row.querySelectorAll('input:not(.q-img-hidden), textarea');
    const num   = inputs[0]?.value?.trim();
    const text  = inputs[1]?.value?.trim();
    const marks = parseInt(inputs[2]?.value) || null;
    const imgInput = row.querySelector('.q-img-hidden');
    const image = imgInput && imgInput.value ? imgInput.value : null;

    if (num && text) {
      const qData = { num, text, marks };
      if (image) qData.image = image;
      paper.secB.push(qData);
    }
  });

  const sumSecA = paper.secA.reduce((sum, q) => sum + (q.marks || 0), 0);
  const sumSecB = paper.secB.reduce((sum, q) => sum + (q.marks || 0), 0);
  
  const currentTotalMarks = paper.totalMarks || 60;
  const maxSectionMarks = Math.ceil((currentTotalMarks / 2) * (4/3));
  
  if (sumSecA > maxSectionMarks) {
    showUploadError('Total marks in Section A cannot exceed ' + maxSectionMarks + ' (Currently: ' + sumSecA + ').');
    if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Save Question Paper'; }
    return;
  }
  
  if (sumSecB > maxSectionMarks) {
    showUploadError('Total marks in Section B cannot exceed ' + maxSectionMarks + ' (Currently: ' + sumSecB + ').');
    if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Save Question Paper'; }
    return;
  }

  try {
    // Wait for Firebase
    let attempts = 0;
    while (!window.FirebaseDB && attempts < 30) {
      await new Promise(r => setTimeout(r, 100));
      attempts++;
    }
    if (!window.FirebaseDB) throw new Error('Firebase not available.');

    // Base64 images are now saved directly to Firestore to keep the app 100% free!

    const saved = await window.FirebaseDB.addPaper(paper);
    
    // Reset submit button before showing success
    if (submitBtn) { 
      submitBtn.disabled = false; 
      submitBtn.innerHTML = `
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <polyline points="20 6 9 17 4 12"/>
        </svg>
        Save Question Paper
      `;
    }
    
    showUploadSuccess(saved);
  } catch (err) {
    console.error('Save failed:', err);
    showUploadError('Failed to save: ' + err.message);
    if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Save Question Paper'; }
  }
}

// ─── Validation ───────────────────────────────────────────────
function validateForm() {
  let valid = true;

  const required = ['uploadSubject','uploadCode','uploadSession','uploadExamType','uploadYear'];
  required.forEach(id => {
    const el = document.getElementById(id);
    const errEl = document.getElementById(id + 'Error');
    if (!el) return;
    if (!el.value.trim()) {
      valid = false;
      if (errEl) errEl.classList.add('show');
      el.style.borderColor = '#f87171';
    } else {
      if (errEl) errEl.classList.remove('show');
      el.style.borderColor = '';
    }
  });

  // At least 1 question in secA or secB
  const hasValidRow = (selector) => {
    return Array.from(document.querySelectorAll(selector)).some(row => {
      const inputs = row.querySelectorAll('input:not(.q-img-hidden), textarea');
      return inputs[0]?.value?.trim() && inputs[1]?.value?.trim();
    });
  };
  
  const hasA = hasValidRow('#secARows .q-row');
  const hasB = hasValidRow('#secBRows .q-row');
  
  if (!hasA && !hasB) {
    valid = false;
    showUploadError('Please add at least one question in Section A or Section B.');
  }

  return valid;
}

// ─── Success / error feedback ─────────────────────────────────
function showUploadSuccess(paper) {
  const form = document.getElementById('uploadForm');
  const successEl = document.getElementById('uploadSuccess');
  if (form) form.style.display = 'none';
  if (successEl) {
    successEl.style.display = 'block';
    const linkEl = document.getElementById('successViewLink');
    if (linkEl) linkEl.href = `index.html?q=${encodeURIComponent(paper.code || '')}`;
  }
}

function showUploadError(msg) {
  const errEl = document.getElementById('formError');
  if (errEl) { errEl.textContent = msg; errEl.classList.add('show'); }
  else alert(msg);
}

// ─── Logout ───────────────────────────────────────────────────
function setupLogout() {
  const btn = document.getElementById('uploadLogoutBtn');
  if (btn) btn.addEventListener('click', () => {
    if (typeof Auth !== 'undefined') Auth.logout();
    window.location.href = 'index.html';
  });
}

// Expose for inline HTML
window.addQuestionRow = addQuestionRow;
window.removeRow = removeRow;
window.handleRowImage = handleRowImage;
window.removeRowImage = removeRowImage;

// ─── HELP MODAL & OCR LOGIC ───────────────────────────────────

function openHelpModal() {
  const modal = document.getElementById('helpModal');
  if (modal) {
    modal.style.display = 'flex';
    // Re-render MathJax inside modal to ensure it shows up correctly
    if (window.MathJax) {
      MathJax.typesetPromise([modal]);
    }
  }
}

function closeHelpModal() {
  const modal = document.getElementById('helpModal');
  if (modal) modal.style.display = 'none';
}

// Expose modal functions for inline onclick handlers
window.openHelpModal = openHelpModal;
window.closeHelpModal = closeHelpModal;

// ─── AI SETTINGS & MAGIC UPLOAD ───────────────────────────────

function openAiSettingsModal() {
  const modal = document.getElementById('aiSettingsModal');
  const input = document.getElementById('geminiApiKey');
  const savedKey = localStorage.getItem('gemini_api_key');
  
  if (savedKey) input.value = savedKey;
  if (modal) modal.style.display = 'flex';
}

function closeAiSettingsModal() {
  const modal = document.getElementById('aiSettingsModal');
  const status = document.getElementById('aiSettingsStatus');
  if (modal) modal.style.display = 'none';
  if (status) status.style.display = 'none';
}

function saveAiSettings() {
  const input = document.getElementById('geminiApiKey');
  const status = document.getElementById('aiSettingsStatus');
  const key = input.value.trim();
  
  if (key) {
    localStorage.setItem('gemini_api_key', key);
    status.style.display = 'block';
    setTimeout(() => {
      closeAiSettingsModal();
    }, 1500);
  } else {
    alert("Please enter a valid API key.");
  }
}

async function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => {
      const base64String = reader.result.split(',')[1];
      resolve({
        inlineData: {
          data: base64String,
          mimeType: file.type
        }
      });
    };
    reader.onerror = error => reject(error);
  });
}

async function handleMagicUpload(e) {
  const files = e.target.files;
  if (!files || files.length === 0) return;

  const apiKey = localStorage.getItem('gemini_api_key');
  if (!apiKey) {
    alert("Please configure your Gemini API Key in the AI Settings first.");
    openAiSettingsModal();
    e.target.value = '';
    return;
  }

  const dropzone = document.getElementById('magicDropzone');
  const loading = document.getElementById('magicLoading');
  const status = document.getElementById('magicStatus');

  dropzone.style.display = 'none';
  loading.style.display = 'block';
  status.textContent = "Processing images for AI...";

  try {
    // Read all images
    const imageParts = [];
    for (let i = 0; i < files.length; i++) {
      const part = await fileToBase64(files[i]);
      imageParts.push(part);
    }

    status.textContent = "Gemini AI is analyzing your paper...";

    const prompt = `Analyze this exam paper. Extract all questions. Format all mathematical equations and symbols strictly in LaTeX (using $ for inline and $$ for block). Pay close attention to the question format (e.g. 1. (a), (b)... 2. (a)...).
Identify which questions belong to Section A and which to Section B. If marks are present next to questions, extract them as numbers.
Return the result strictly as a JSON object matching this exact schema, with no markdown code blocks wrapping it, just the raw JSON:
{
  "secA": [{ "num": "1(a)", "text": "Question text here...", "marks": 5 }],
  "secB": [{ "num": "5(a)", "text": "Question text here...", "marks": 10 }]
}`;

    const requestBody = {
      contents: [{
        parts: [
          { text: prompt },
          ...imageParts
        ]
      }]
    };

    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash:generateContent?key=${apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestBody)
    });

    if (!response.ok) {
      const errBody = await response.json().catch(() => ({}));
      const errMsg = errBody?.error?.message || `HTTP ${response.status}`;
      throw new Error(`Gemini API error: ${errMsg}`);
    }

    const data = await response.json();
    
    // Check for blocked content
    if (!data.candidates || data.candidates.length === 0) {
      throw new Error('Gemini returned no candidates. The image may have been blocked by safety filters.');
    }
    
    let jsonText = data.candidates[0].content.parts[0].text;
    
    // Robustly strip markdown code fences (```json ... ``` or ``` ... ```)
    jsonText = jsonText.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
    
    let parsedData;
    try {
      parsedData = JSON.parse(jsonText);
    } catch (parseErr) {
      console.error('Raw Gemini response:', jsonText);
      throw new Error('AI returned invalid JSON. Raw response logged to console.');
    }

    status.textContent = "Auto-filling form...";

    // Helper to fill a section
    const fillSection = (sectionId, type, questions) => {
      const container = document.getElementById(sectionId);
      if (!container) return;
      
      // Clear existing empty rows
      container.innerHTML = '';
      
      // Reset counter
      if (type === 'A') rowCounterA = 0;
      else rowCounterB = 0;

      questions.forEach(q => {
        addQuestionRow(sectionId, type);
        const currentCounter = type === 'A' ? rowCounterA : rowCounterB;
        
        const numInput = document.querySelector(`input[name="q${type}_num_${currentCounter}"]`);
        const textInput = document.querySelector(`textarea[name="q${type}_text_${currentCounter}"]`);
        const marksInput = document.querySelector(`input[name="q${type}_marks_${currentCounter}"]`);

        if (numInput) numInput.value = q.num || '';
        if (textInput) textInput.value = q.text || '';
        if (marksInput) marksInput.value = q.marks || '';
      });
    };

    if (parsedData.secA && Array.isArray(parsedData.secA)) {
      fillSection('secARows', 'A', parsedData.secA);
    }
    if (parsedData.secB && Array.isArray(parsedData.secB)) {
      fillSection('secBRows', 'B', parsedData.secB);
    }

    // Trigger MathJax live preview if available
    if (window.MathJax) {
      setTimeout(() => {
        document.querySelectorAll('textarea').forEach(ta => {
          ta.dispatchEvent(new Event('input', { bubbles: true }));
        });
      }, 500);
    }

    loading.style.display = 'none';
    dropzone.style.display = 'block';
    e.target.value = '';

    // Show a quick success toast/alert
    alert("✨ AI Magic Import Successful! Please review the extracted questions and LaTeX formatting.");

  } catch (err) {
    console.error('Magic Import Error:', err);
    const errorMessage = err.message || 'Unknown error';
    status.textContent = `Error: ${errorMessage}`;
    alert(`AI Import Failed:\n\n${errorMessage}\n\nPlease check your API key in AI Settings and try again.`);
    setTimeout(() => {
      loading.style.display = 'none';
      dropzone.style.display = 'block';
      e.target.value = '';
    }, 100);
  }
}

// Expose new functions
window.openAiSettingsModal = openAiSettingsModal;
window.closeAiSettingsModal = closeAiSettingsModal;
window.saveAiSettings = saveAiSettings;
window.handleMagicUpload = handleMagicUpload;
