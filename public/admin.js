(() => {
    const { BUILDINGS, SIGNAL_LABELS, signalIcon, escapeHtml } = window.WifiShared;
    const REFRESH_MS = 30_000;
    const WEAK_SHARE = 0.3;
    const $ = id => document.getElementById(id);

    let issues = [];
    let refreshTimer;

    // ── พื้นฐาน ──
    let toastTimer;
    function showToast(message, type = 'success') {
        const toast = $('toast');
        const icon = type === 'success' ? 'bx-check-circle' : 'bx-error-circle';
        toast.innerHTML = `<i class="bx ${icon}"></i><span>${escapeHtml(message)}</span>`;
        toast.className = `toast show ${type}`;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toast.classList.remove('show'), 4000);
    }

    async function api(method, path, body) {
        let response;
        try {
            response = await fetch(path, {
                method,
                headers: body && { 'Content-Type': 'application/json' },
                body: body && JSON.stringify(body)
            });
        } catch {
            throw new Error('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้');
        }
        const data = await response.json().catch(() => null);
        if (!response.ok) {
            if (response.status === 401) showLogin();
            throw new Error(data?.error || 'เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง');
        }
        return data;
    }

    // ── เข้า/ออกระบบ ──
    function showLogin() {
        clearInterval(refreshTimer);
        issues = [];
        $('issueList').innerHTML = '';
        $('appContainer').hidden = true;
        $('loginContainer').hidden = false;
        $('adminUsername').focus();
    }

    function showApp() {
        $('loginContainer').hidden = true;
        $('appContainer').hidden = false;
        refresh();
        clearInterval(refreshTimer);
        refreshTimer = setInterval(() => { if (!document.hidden) refresh(); }, REFRESH_MS);
    }

    $('loginForm').addEventListener('submit', async event => {
        event.preventDefault();
        const button = event.target.querySelector('button');
        button.disabled = true;
        $('loginError').textContent = '';
        try {
            await api('POST', '/api/admin/login', {
                username: $('adminUsername').value,
                password: $('adminPassword').value
            });
            event.target.reset();
            showApp();
        } catch (err) {
            $('loginError').textContent = err.message;
        } finally {
            button.disabled = false;
        }
    });

    $('logoutBtn').addEventListener('click', async () => {
        try {
            await api('POST', '/api/admin/logout');
            showLogin();
        } catch (err) {
            showToast(err.message, 'error');
        }
    });

    // ── แท็บ ──
    const tabs = [...document.querySelectorAll('[role=tab]')];
    for (const tab of tabs) {
        tab.addEventListener('click', () => {
            for (const other of tabs) {
                other.setAttribute('aria-selected', String(other === tab));
                $(other.getAttribute('aria-controls')).hidden = other !== tab;
            }
        });
    }

    // ── ข้อมูล: โหลดครั้งเดียวแล้วคำนวณทุกแท็บจากชุดเดียวกัน ──
    async function refresh() {
        try {
            issues = await api('GET', '/api/issues');
            $('loadError').hidden = true;
        } catch (err) {
            $('loadError').textContent = `โหลดข้อมูลไม่สำเร็จ: ${err.message}`;
            $('loadError').hidden = false;
            return;
        }
        render();
    }

    const levelOf = issue => Math.min(4, Math.max(0, Number(issue.signal_level) || 0));
    const isResolved = issue => issue.status === 'resolved';
    const average = numbers => numbers.length ? numbers.reduce((a, b) => a + b, 0) / numbers.length : 0;
    const sumUp = list => {
        const levels = list.map(levelOf).filter(Boolean);   // 0 = ไม่ได้ระบุ ไม่นำมาเฉลี่ย
        return {
            total: list.length,
            resolved: list.filter(isResolved).length,
            average: average(levels),
            weakShare: levels.length ? levels.filter(level => level <= 2).length / levels.length : 0
        };
    };

    function render() {
        // รวมชื่ออาคารที่ไม่อยู่ในรายการ (ข้อมูลเก่า) เพื่อไม่ให้หายไปจากสถิติ
        const names = [...new Set([...BUILDINGS, ...issues.map(i => i.location).filter(Boolean)])];
        const buildings = names.map(name => {
            const own = issues.filter(i => i.location === name);
            return { name, ...sumUp(own), pending: sumUp(own.filter(i => !isResolved(i))) };
        });
        const ranked = buildings.filter(b => b.total).sort((a, b) => b.total - a.total);

        renderBuildingFilter(names);
        renderSummary(ranked);
        renderIssues();
        renderAlerts(buildings);
        renderBuildings(buildings);
        renderAnalytics(ranked);
    }

    function renderBuildingFilter(names) {
        const select = $('buildingFilter');
        if (select.options.length === names.length + 1) return;
        const selected = select.value;
        select.innerHTML = '<option value="">ทุกอาคาร</option>'
            + names.map(name => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('');
        select.value = selected;
    }

    function renderSummary(ranked) {
        const pending = issues.filter(i => !isResolved(i));
        const weak = pending.filter(i => levelOf(i) && levelOf(i) <= 2).length;
        const worst = [...ranked].sort((a, b) => b.pending.total - a.pending.total)[0];
        $('summaryText').textContent = !issues.length ? 'ยังไม่มีเรื่องที่ได้รับแจ้ง'
            : !pending.length ? `แก้ไขครบแล้วทั้ง ${issues.length} เรื่อง`
            : `ค้างอยู่ ${pending.length} เรื่อง เป็นสัญญาณอ่อน ${weak} เรื่อง — มากที่สุดที่ ${worst.name} (${worst.pending.total} เรื่อง) ควรตรวจสอบ Access Point บริเวณนี้ก่อน`;
    }

    function issueCard(issue) {
        const level = levelOf(issue);
        const resolved = isResolved(issue);
        const imageUrl = /^(https?:\/\/|\/api\/images\/)/.test(issue.image_url || '') ? escapeHtml(issue.image_url) : '';
        const details = issue.details && issue.details !== '-' ? `<p class="details">${escapeHtml(issue.details)}</p>` : '';
        const time = new Date(issue.created_at).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' });
        return `
            <article class="issue" data-id="${escapeHtml(issue.id)}">
                ${imageUrl ? `<a class="thumb" href="${imageUrl}" target="_blank" rel="noopener"><img src="${imageUrl}" alt="ภาพหลักฐาน" loading="lazy"></a>` : ''}
                <div class="issue-body">
                    <h3>${escapeHtml(issue.location || '-')} · ${escapeHtml(issue.room || '-')}</h3>
                    <p class="badges">
                        ${level ? `<span class="badge sig-${level}" title="${SIGNAL_LABELS[level]}">${signalIcon(level)}${level} ขีด</span>` : ''}
                        <span class="badge ${resolved ? 'done' : 'waiting'}">${resolved ? 'แก้ไขแล้ว' : 'กำลังดำเนินการ'}</span>
                    </p>
                    ${details}
                    <p class="meta">${escapeHtml(issue.username || 'ไม่ระบุ')} · ${time}</p>
                </div>
                <div class="actions">
                    <button type="button" class="btn" data-status="${resolved ? 'pending' : 'resolved'}">${resolved ? 'เปิดเรื่องอีกครั้ง' : 'แก้ไขแล้ว'}</button>
                    <button type="button" class="btn danger" data-delete>ลบ</button>
                </div>
            </article>`;
    }

    function renderIssues() {
        const search = $('searchFilter').value.trim().toLowerCase();
        const building = $('buildingFilter').value;
        const status = $('statusFilter').value;
        const shown = issues.filter(issue =>
            (!building || issue.location === building)
            && (!status || (isResolved(issue) ? 'resolved' : 'pending') === status)
            && (!search || [issue.username, issue.room, issue.details, issue.location].join(' ').toLowerCase().includes(search)));

        $('issueCount').textContent = shown.length === issues.length
            ? `${issues.length} รายการ` : `${shown.length} จาก ${issues.length} รายการ`;
        $('issueList').innerHTML = shown.map(issueCard).join('')
            || `<p class="empty">${issues.length ? 'ไม่พบรายการที่ตรงกับตัวกรอง' : 'ยังไม่มีการแจ้งปัญหา'}</p>`;
    }

    for (const id of ['searchFilter', 'buildingFilter', 'statusFilter']) $(id).addEventListener('input', renderIssues);

    function renderAlerts(buildings) {
        const alerts = buildings
            .filter(b => b.pending.weakShare > WEAK_SHARE)
            .sort((a, b) => b.pending.total - a.pending.total);
        $('alertList').innerHTML = alerts.map(b => `
            <div class="row">
                <strong>${escapeHtml(b.name)}</strong>
                <span>ค้าง ${b.pending.total} เรื่อง</span>
                <span class="weak">สัญญาณอ่อน ${Math.round(b.pending.weakShare * 100)}%</span>
            </div>`).join('') || '<p class="empty">ไม่มีอาคารที่เข้าเกณฑ์</p>';
    }

    function renderBuildings(buildings) {
        $('buildingList').innerHTML = buildings.map(b => {
            const level = Math.round(b.average);
            return `
            <div class="row">
                <strong>${escapeHtml(b.name)}</strong>
                <span>${b.total} เรื่อง${b.total ? ` (ค้าง ${b.pending.total})` : ''}</span>
                ${level ? `<span class="badge sig-${level}">${signalIcon(level)}เฉลี่ย ${b.average.toFixed(1)} ขีด</span>`
                        : '<span class="meta">ยังไม่มีข้อมูล</span>'}
            </div>`;
        }).join('');
    }

    function renderAnalytics(ranked) {
        const all = sumUp(issues);
        const metrics = [
            ['bx-message-alt-detail', all.total, 'เรื่องทั้งหมด'],
            ['bx-time-five', all.total - all.resolved, 'กำลังดำเนินการ'],
            ['bx-check-circle', all.total ? `${Math.round(all.resolved / all.total * 100)}%` : '-', 'แก้ไขแล้ว'],
            ['bx-signal-4', all.average ? all.average.toFixed(1) : '-', 'สัญญาณเฉลี่ย (ขีด)']
        ];
        $('metrics').innerHTML = metrics.map(([icon, value, label]) => `
            <div class="glass-card metric"><i class="bx ${icon}"></i><strong>${value}</strong><span>${label}</span></div>`).join('');

        $('buildingRanking').innerHTML = ranked.slice(0, 5).map((b, i) => `
            <li>
                <span class="rank">${i + 1}</span>
                <span class="spot-name">${escapeHtml(b.name)}</span>
                <span class="spot-count">${b.total} เรื่อง</span>
                <span class="bar"><span style="width:${b.total / ranked[0].total * 100}%"></span></span>
            </li>`).join('') || '<li class="empty">ยังไม่มีข้อมูล</li>';
    }

    // ── การจัดการ ──
    async function run(button, action, message) {
        button.disabled = true;
        try {
            await action();
            showToast(message);
            await refresh();
        } catch (err) {
            showToast(err.message, 'error');
        } finally {
            button.disabled = false;
        }
    }

    $('issueList').addEventListener('click', event => {
        const button = event.target.closest('button');
        if (!button) return;
        const path = `/api/issues/${encodeURIComponent(button.closest('.issue').dataset.id)}`;
        if (button.dataset.status) {
            run(button, () => api('PUT', `${path}/status`, { status: button.dataset.status }), 'อัปเดตสถานะแล้ว');
        } else if (confirm('ลบรายการนี้?')) {
            run(button, () => api('DELETE', path), 'ลบรายการแล้ว');
        }
    });

    $('clearAllBtn').addEventListener('click', event => {
        if (!confirm(`ล้างข้อมูลแจ้งปัญหาทั้งหมด ${issues.length} รายการ?`)) return;
        run(event.currentTarget, () => api('POST', '/api/clear-all'), 'ล้างข้อมูลแล้ว');
    });

    $('resetRankingBtn').addEventListener('click', event => {
        if (!confirm('เริ่มนับอันดับในหน้าผู้ใช้ใหม่จาก 0? (รายการแจ้งปัญหาจะไม่ถูกลบ)')) return;
        run(event.currentTarget, () => api('POST', '/api/reset'), 'รีเซ็ตอันดับแล้ว');
    });

    $('inventoryBtn').addEventListener('click', () => {
        alert('ข้อมูลตัวอย่าง (ยังไม่ได้เชื่อมกับระบบคลังจริง)\n\nAP 14 เครื่อง\nSwitch 10 ตัว\nสาย LAN 50 เส้น\nอุปกรณ์สำรอง 5 ชุด');
    });

    // ── ตั้งค่า (เก็บในเบราว์เซอร์) ──
    const applyAlertSetting = () => { $('alertsCard').hidden = !$('alertToggle').checked; };
    $('alertToggle').checked = localStorage.getItem('wifi_admin_alerts') !== 'off';
    applyAlertSetting();
    $('alertToggle').addEventListener('change', () => {
        localStorage.setItem('wifi_admin_alerts', $('alertToggle').checked ? 'on' : 'off');
        applyAlertSetting();
    });

    try {
        const saved = JSON.parse(localStorage.getItem('wifi_admin_demo_settings'));
        if (saved) {
            $('ssid').value = saved.ssid;
            $('speedLimit').value = saved.speedLimit;
            $('guestNetwork').checked = saved.guestNetwork;
        }
    } catch { /* ค่าที่เก็บไว้เสีย ใช้ค่าเริ่มต้น */ }
    $('wifiForm').addEventListener('submit', event => {
        event.preventDefault();
        localStorage.setItem('wifi_admin_demo_settings', JSON.stringify({
            ssid: $('ssid').value,
            speedLimit: $('speedLimit').value,
            guestNetwork: $('guestNetwork').checked
        }));
        showToast('บันทึกในเบราว์เซอร์นี้แล้ว (ยังไม่มีผลกับอุปกรณ์จริง)');
    });

    fetch('/api/admin/session')
        .then(response => response.json())
        .then(session => (session.authenticated ? showApp() : showLogin()))
        .catch(showLogin);
})();
