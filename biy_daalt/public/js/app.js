
const API_BASE = '/biy_daalt/api';

const $ = id => document.getElementById(id);

let coords = null;
let currentHospital = null;
let selectedSlot = null;
let timer = null;

const modal = new bootstrap.Modal($('bookModal'));

// API хүсэлт илгээх
async function api(url, opts = {}) {
    const endpoint = url.startsWith('/api/')
        ? API_BASE + url.slice(4)
        : url;

    const r = await fetch(endpoint, {
        headers: {
            'Content-Type': 'application/json'
        },
        ...opts
    });

    let data;

    try {
        data = await r.json();
    } catch {
        throw Error(`Server JSON буцаасангүй. HTTP ${r.status}`);
    }

    if (!r.ok) {
        throw Error(data.error || `API error: ${r.status}`);
    }

    return data;
}

// HTML-д харуулах текстийг цэвэрлэх
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
}[c]));

// Эмнэлэг хайх болон харуулах
async function load() {
    const p = new URLSearchParams();

    if ($('search').value.trim()) {
        p.set('q', $('search').value.trim());
    }

    if ($('type').value) {
        p.set('type', $('type').value);
    }

    if ($('district').value) {
        p.set('district', $('district').value);
    }

    if (coords) {
        p.set('lat', coords.lat);
        p.set('lng', coords.lng);
    }

    $('hospital-list').innerHTML = 'Хайж байна...';

    try {
        const rows = await api('/api/hospitals?' + p.toString());

        $('hospital-list').innerHTML = rows.map(h => `
            <div class="col-md-6 col-xl-4">
                <article class="hospital-card">
                    <div class="hospital-icon">✚</div>

                    <div class="hospital-body">
                        <span class="type">
                            ${esc(h.hospital_type)}
                        </span>

                        ${h.distance_km != null
                            ? `<small class="float-end text-secondary">
                                ${Number(h.distance_km).toFixed(1)} km
                               </small>`
                            : ''
                        }

                        <h5 class="fw-bold mt-3">
                            ${esc(h.name)}
                        </h5>

                        <p class="muted">
                            📍 ${esc(h.district)} · ${esc(h.address)}
                        </p>

                        <p class="muted">
                            ☎ ${esc(h.phone)}
                        </p>

                        <p class="small">
                            ${esc(h.description)}
                        </p>

                        <p class="small">
                            ${h.doctor_count ?? 0} эмч ·
                            ${esc(h.departments || '')}
                        </p>

                        <button
                            class="btn btn-primary w-100"
                            onclick="chooseHospital(${Number(h.id)}, this.dataset.name)"
                            data-name="${esc(h.name)}"
                        >
                            Тасаг, цаг сонгох
                        </button>
                    </div>
                </article>
            </div>
        `).join('') || '<p>Эмнэлэг олдсонгүй.</p>';

    } catch (e) {
        console.error('Hospital loading error:', e);
        $('hospital-list').textContent =
            'Эмнэлэг ачаалахад алдаа гарлаа: ' + e.message;
    }
}

// Эмнэлэг сонгох
async function chooseHospital(id, name) {
    currentHospital = id;
    selectedSlot = null;

    $('modal-title').textContent = name;

    $('doctor').disabled = true;
    $('doctor').innerHTML =
        '<option value="">Эхлээд тасаг сонгоно уу</option>';

    $('department').innerHTML =
        '<option value="">Тасаг ачаалж байна...</option>';

    $('slots').innerHTML = '';
    $('schedule-id').value = '';
    $('submit').disabled = true;

    try {
        const departments = await api(
            `/api/hospitals/${id}/departments`
        );

        $('department').innerHTML = `
            <option value="">Тасаг сонгоно уу</option>
            ${departments.map(x => `
                <option value="${x.id}">
                    ${esc(x.name)}
                </option>
            `).join('')}
        `;

        $('message').innerHTML = '';

        modal.show();

    } catch (e) {
        console.error('Department loading error:', e);
        alert('Тасаг ачаалахад алдаа гарлаа: ' + e.message);
    }
}

// Тасаг сонгосны дараа эмч харуулах
$('department').onchange = async () => {
    const id = $('department').value;

    $('doctor').disabled = true;
    $('doctor').innerHTML =
        '<option value="">Ачаалж байна...</option>';

    $('slots').innerHTML = '';
    $('schedule-id').value = '';
    $('submit').disabled = true;
    selectedSlot = null;

    if (!id) {
        $('doctor').innerHTML =
            '<option value="">Эхлээд тасаг сонгоно уу</option>';
        return;
    }

    try {
        const doctors = await api(
            `/api/departments/${id}/doctors`
        );

        $('doctor').innerHTML = `
            <option value="">Эмч сонгоно уу</option>
            ${doctors.map(x => `
                <option value="${x.id}">
                    ${esc(x.full_name)} — ${esc(x.title)}
                </option>
            `).join('')}
        `;

        $('doctor').disabled = false;

    } catch (e) {
        console.error('Doctor loading error:', e);
        $('doctor').innerHTML =
            `<option value="">${esc(e.message)}</option>`;
    }
};

// Эмч сонгосны дараа сул цаг харуулах
$('doctor').onchange = async () => {
    const id = $('doctor').value;

    $('slots').innerHTML = '';
    $('schedule-id').value = '';
    $('submit').disabled = true;
    selectedSlot = null;

    if (!id) {
        return;
    }

    try {
        const rows = await api(`/api/doctors/${id}/slots`);

        if (!rows.length) {
            $('slots').textContent = 'Одоогоор сул цаг алга.';
            return;
        }

        const groups = {};

        rows.forEach(x => {
            (groups[x.appointment_date] ??= []).push(x);
        });

        $('slots').innerHTML = Object.entries(groups).map(
            ([date, items]) => `
                <div class="slot-day">${esc(date)}</div>

                ${items.map(x => `
                    <button
                        type="button"
                        class="btn btn-outline-primary btn-sm slot-btn"
                        data-id="${x.id}"
                    >
                        ${esc(x.appointment_time)}
                    </button>
                `).join('')}
            `
        ).join('');

        $('slots').querySelectorAll('[data-id]').forEach(b => {
            b.onclick = () => {
                $('slots').querySelectorAll('button').forEach(x => {
                    x.classList.remove('active');
                });

                b.classList.add('active');

                selectedSlot = b.dataset.id;
                $('schedule-id').value = selectedSlot;
                $('submit').disabled = false;
            };
        });

    } catch (e) {
        console.error('Schedule loading error:', e);
        $('slots').textContent =
            'Цаг ачаалахад алдаа гарлаа: ' + e.message;
    }
};

// Цаг захиалах
$('booking-form').onsubmit = async e => {
    e.preventDefault();

    if (!selectedSlot) {
        return;
    }

    $('submit').disabled = true;

    try {
        const result = await api('/api/appointments', {
            method: 'POST',
            body: JSON.stringify({
                patient_name: $('patient').value.trim(),
                phone: $('phone').value.trim(),
                email: $('email').value.trim(),
                doctor_id: $('doctor').value,
                schedule_id: selectedSlot,
                note: $('note').value.trim()
            })
        });

        $('message').innerHTML = `
            <div class="alert alert-success">
                ${esc(result.message)} · Дугаар #${result.id}
            </div>
        `;

        $('booking-form').reset();
        $('schedule-id').value = '';

        selectedSlot = null;

        $('doctor').dispatchEvent(new Event('change'));

    } catch (err) {
        console.error('Appointment error:', err);

        $('message').innerHTML = `
            <div class="alert alert-danger">
                ${esc(err.message)}
            </div>
        `;

        $('submit').disabled = false;
        $('doctor').dispatchEvent(new Event('change'));
    }
};

// Утасны дугаараар захиалга хайх
$('lookup').onsubmit = async e => {
    e.preventDefault();

    const phone = $('lookup-phone').value.trim();

    try {
        const rows = await api(
            '/api/appointments?phone=' + encodeURIComponent(phone)
        );

        $('booking-list').innerHTML = rows.map(a => `
            <div class="border rounded-3 p-3 mb-2 bg-white
                        d-flex justify-content-between flex-wrap gap-2">

                <div>
                    <b>${esc(a.hospital)}</b>

                    <div>
                        ${esc(a.department)} · ${esc(a.doctor)}
                    </div>

                    <small>
                        ${esc(a.appointment_date)}
                        ${esc(a.appointment_time)}
                        · ${esc(a.patient_name)}
                    </small>
                </div>

                <div>
                    <span class="badge ${
                        a.status === 'Захиалсан'
                            ? 'text-bg-success'
                            : 'text-bg-secondary'
                    }">
                        ${esc(a.status)}
                    </span>

                    ${a.status === 'Захиалсан'
                        ? ` <button
                                class="btn btn-sm btn-outline-danger"
                                onclick="cancel(${Number(a.id)}, this.dataset.phone)"
                                data-phone="${esc(phone)}"
                            >
                                Цуцлах
                            </button>`
                        : ''
                    }
                </div>
            </div>
        `).join('') || 'Захиалга олдсонгүй.';

    } catch (err) {
        console.error('Booking lookup error:', err);
        $('booking-list').textContent = err.message;
    }
};

// Захиалга цуцлах
async function cancel(id, phone) {
    if (!confirm('Захиалгыг цуцлах уу?')) {
        return;
    }

    try {
        const result = await api(`/api/appointments/${id}/cancel`, {
            method: 'PATCH',
            body: JSON.stringify({ phone })
        });

        alert(result.message);

        $('lookup').requestSubmit();

    } catch (e) {
        console.error('Cancel error:', e);
        alert(e.message);
    }
}

// Ойр эмнэлэг хайх
$('nearby').onclick = () => {
    if (!navigator.geolocation) {
        $('loc-status').textContent =
            'Байршил тогтоох боломжгүй.';
        return;
    }

    $('loc-status').textContent = 'Байршил авч байна...';

    navigator.geolocation.getCurrentPosition(
        position => {
            coords = {
                lat: position.coords.latitude,
                lng: position.coords.longitude
            };

            $('loc-status').textContent =
                'Ойр эмнэлгүүдийг эхэнд харууллаа.';

            load();
        },
        () => {
            $('loc-status').textContent =
                'Байршлын зөвшөөрөл олдсонгүй. Дүүргээр сонгоно уу.';
        }
    );
};

// Хайх болон шүүх үйлдлүүд
$('search').oninput = () => {
    clearTimeout(timer);
    timer = setTimeout(load, 250);
};

$('type').onchange = load;
$('district').onchange = load;

// Хуудас нээгдэхэд эхний мэдээллийг ачаалах
(async () => {
    try {
        const districts = await api('/api/districts');

        $('district').innerHTML = `
            <option value="">Бүх дүүрэг</option>
            ${districts.map(x => `
                <option value="${esc(x)}">${esc(x)}</option>
            `).join('')}
        `;

        await load();

    } catch (e) {
        console.error('Initial loading error:', e);
        $('hospital-list').textContent =
            'Мэдээлэл ачаалахад алдаа гарлаа: ' + e.message;
    }
})();
// Page navigation
function showPage(page) {
    document.querySelectorAll('[data-page-section]').forEach(section => {
        section.hidden = section.dataset.pageSection !== page;
    });

    document.querySelectorAll('[data-page]').forEach(link => {
        link.classList.toggle(
            'active',
            link.dataset.page === page
        );
    });

    document.getElementById('nav')?.classList.remove('show');
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

document.querySelectorAll('[data-page]').forEach(link => {
    link.addEventListener('click', event => {
        event.preventDefault();
        showPage(link.dataset.page);
    });
});

// Default page
showPage('home');