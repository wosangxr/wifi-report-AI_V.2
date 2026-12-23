(() => {
    const { BUILDINGS, SIGNAL_LABELS, signalIcon, escapeHtml } = window.WifiShared;
    const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
    const $ = id => document.getElementById(id);

    // ── ผู้แจ้ง (จำไว้ในเครื่อง ไม่ใช่การยืนยันตัวตน) ──
    const getUser = () => ({
        id: localStorage.getItem('wifi_user_id') || '',
        name: localStorage.getItem('wifi_user_name') || ''
    });

    function showPage() {
        const user = getUser();
        const known = Boolean(user.id && user.name);
        $('loginContainer').hidden = known;
        $('appContainer').hidden = !known;
        if (known) {
            $('currentUser').textContent = `${user.id} · ${user.name}`;
            loadRanking();
        } else {
            $('username').focus();
        }
    }

    $('loginForm').addEventListener('submit', event => {
        event.preventDefault();
        const id = $('username').value.trim();
        const name = $('fullName').value.trim();
        if (!id || !name) return showToast('กรุณากรอกข้อมูลให้ครบถ้วน', 'error');
        localStorage.setItem('wifi_user_id', id);
        localStorage.setItem('wifi_user_name', name);
        showPage();
    });

    $('switchUserBtn').addEventListener('click', () => {
        localStorage.removeItem('wifi_user_id');
        localStorage.removeItem('wifi_user_name');
        $('loginForm').reset();
        clearForm();
        showPage();
    });

    // ── ข้อความแจ้งผล ──
    let toastTimer;
    function showToast(message, type = 'success') {
        const toast = $('toast');
        const icon = type === 'success' ? 'bx-check-circle' : 'bx-error-circle';
        toast.innerHTML = `<i class="bx ${icon}"></i><span>${escapeHtml(message)}</span>`;
        toast.className = `toast show ${type}`;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toast.classList.remove('show'), 5000);
    }

    async function api(path, options) {
        let response;
        try {
            response = await fetch(path, options);
        } catch (err) {
            if (err.name === 'AbortError') throw err;
            throw new Error('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาตรวจสอบอินเทอร์เน็ต');
        }
        const data = await response.json().catch(() => null);
        if (!response.ok) throw new Error(data?.error || 'เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง');
        return data;
    }

    // ── ฟอร์ม ──
    $('location').insertAdjacentHTML('beforeend',
        BUILDINGS.map(name => `<option value="${name}">${name}</option>`).join(''));

    $('signalOptions').innerHTML = Object.entries(SIGNAL_LABELS).map(([level, label]) => `
        <label class="signal-option sig-${level}" title="${label}">
            <input type="radio" name="signal" value="${level}">
            <span>${signalIcon(level)}${level} ขีด</span>
        </label>`).join('');

    const form = $('issueForm');
    const getLevel = () => Number(form.elements.signal.value) || 0;

    function setSignalText(message, type = '') {
        $('signalText').textContent = message;
        $('signalText').className = `signal-text ${type}`;
    }

    let analysis = null;   // AbortController ของการวิเคราะห์ที่กำลังทำอยู่
    let sending = false;

    function updateSubmitButton() {
        const waiting = analysis && !getLevel();
        $('submitBtn').disabled = sending || waiting;
        $('submitBtn').innerHTML = sending ? '<i class="bx bx-loader-alt bx-spin"></i><span>กำลังส่งข้อมูล...</span>'
            : waiting ? '<i class="bx bx-loader-alt bx-spin"></i><span>รอ AI อ่านภาพ...</span>'
            : '<span>ส่งแจ้งปัญหา</span><i class="bx bx-send"></i>';
    }

    function stopAnalysis() {
        analysis?.abort();
        analysis = null;
    }

    $('signalOptions').addEventListener('change', () => {
        stopAnalysis();    // ผู้ใช้เลือกเองแล้ว ไม่ให้ผล AI มาเขียนทับ
        setSignalText(SIGNAL_LABELS[getLevel()]);
        updateSubmitButton();
    });

    async function analyzeImage(file) {
        stopAnalysis();
        const controller = analysis = new AbortController();
        form.querySelectorAll('[name=signal]').forEach(input => { input.checked = false; });
        setSignalText('AI กำลังอ่านขีดสัญญาณจากภาพ...', 'loading');
        updateSubmitButton();

        const body = new FormData();
        body.append('image', file);
        try {
            const result = await api('/api/analyze-signal', { method: 'POST', body, signal: controller.signal });
            if (analysis !== controller) return;
            if (!result.success) throw new Error(result.error);
            form.elements.signal.value = String(result.signal_level);
            const network = result.network && result.network !== 'unknown' ? ` · ${result.network}` : '';
            setSignalText(`AI อ่านได้ ${result.signal_level} ขีด${network} — เลือกใหม่ได้ถ้าไม่ตรง`, 'ok');
        } catch (err) {
            if (analysis !== controller) return;
            setSignalText(err.message || 'อ่านภาพไม่สำเร็จ กรุณาเลือกระดับสัญญาณเอง', 'error');
        }
        analysis = null;
        updateSubmitButton();
    }

    // ── รูปภาพ ──
    const fileInput = $('signalImage');
    let previewUrl = null;

    function clearImage() {
        stopAnalysis();
        fileInput.value = '';
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        previewUrl = null;
        $('previewImg').removeAttribute('src');
        $('imagePreview').hidden = true;
        $('uploadArea').hidden = false;
        updateSubmitButton();
    }

    function clearForm() {
        form.reset();
        clearImage();
        setSignalText('');
    }

    function onImageChosen() {
        const file = fileInput.files[0];
        if (!file) return;
        if (!file.type.startsWith('image/') || file.size > MAX_IMAGE_BYTES) {
            clearImage();
            showToast(file.size > MAX_IMAGE_BYTES ? 'ไฟล์ภาพใหญ่เกิน 15 MB' : 'กรุณาเลือกไฟล์ภาพ', 'error');
            return;
        }
        previewUrl = URL.createObjectURL(file);
        $('previewImg').src = previewUrl;
        $('uploadArea').hidden = true;
        $('imagePreview').hidden = false;
        analyzeImage(file);
    }

    fileInput.addEventListener('change', onImageChosen);
    $('removeImageBtn').addEventListener('click', () => {
        clearImage();
        setSignalText(getLevel() ? SIGNAL_LABELS[getLevel()] : '');
    });

    const uploadArea = $('uploadArea');
    for (const type of ['dragenter', 'dragover', 'dragleave', 'drop']) {
        uploadArea.addEventListener(type, event => {
            event.preventDefault();
            uploadArea.classList.toggle('dragging', type === 'dragenter' || type === 'dragover');
        });
    }
    uploadArea.addEventListener('drop', event => {
        if (!event.dataTransfer.files.length) return;
        fileInput.files = event.dataTransfer.files;
        onImageChosen();
    });

    // ── ส่งเรื่อง ──
    form.addEventListener('submit', async event => {
        event.preventDefault();
        if (sending) return;
        if (!getLevel()) {
            setSignalText('กรุณาเลือกระดับสัญญาณ หรือแนบภาพให้ AI อ่าน', 'error');
            $('signalPicker').scrollIntoView({ behavior: 'smooth', block: 'center' });
            return;
        }

        const user = getUser();
        const body = new FormData();
        body.append('student_id', user.id);
        body.append('fullname', user.name);
        body.append('location', $('location').value);
        body.append('room', $('room').value);
        body.append('signal', getLevel());
        body.append('details', $('details').value);
        if (fileInput.files[0]) body.append('image', fileInput.files[0]);

        sending = true;
        updateSubmitButton();
        try {
            const result = await api('/api/submit', { method: 'POST', body });
            clearForm();
            if (result.image_saved === false) showToast('รับเรื่องแล้ว แต่บันทึกรูปไม่สำเร็จ', 'warning');
            else showToast('ระบบได้รับแจ้งปัญหาของคุณแล้ว');
            loadRanking();
        } catch (err) {
            showToast(err.message, 'error');
        } finally {
            sending = false;
            updateSubmitButton();
        }
    });

    // ── อันดับจุดที่มีปัญหา ──
    async function loadRanking() {
        const list = $('topSpotsList');
        try {
            const spots = (await api('/api/ranking')).filter(spot => spot.count > 0).slice(0, 8);
            const max = spots[0]?.count;
            list.innerHTML = spots.length ? spots.map((spot, i) => `
                <li>
                    <span class="rank">${i + 1}</span>
                    <span class="spot-name">${escapeHtml(spot.location)}</span>
                    <span class="spot-count">${spot.count} ครั้ง</span>
                    <span class="bar"><span style="width:${spot.count / max * 100}%"></span></span>
                </li>`).join('') : '<li class="empty">เดือนนี้ยังไม่มีการแจ้งปัญหา</li>';
        } catch (err) {
            list.innerHTML = `<li class="empty">${escapeHtml(err.message)}</li>`;
        }
    }

    showPage();
})();
