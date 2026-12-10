const API_BASE = '/biy_daalt/api';
const $ = id => document.getElementById(id);

let coords = null;
let currentHospital = null;
let selectedSlot = null;

const modal = new bootstrap.Modal($('bookModal'));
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

    const d = await r.json();

    if (!r.ok) {
        throw Error(d.error || 'Алдаа гарлаа');
    }

    return d;
}



// html deer haruulah textiig tseverleh

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
}[c]));


// emneleguudiig haih bolon haruulah

async function load() {
    const p = new URLSearchParams();

    if ($('search').value) {
        p.set('q', $('search').value);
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

    $('hospital-list').innerHTML = 'Haij baina...';

    try {
        const rows = await api('/api/hospitals?' + p);

        $('hospital-list').innerHTML = rows.map(h => `
            <div class="col-md-6 col-xl-4">
                <article class="hospital-card">

                    <div class="hospital-icon">
                        ✚
                    </div>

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
                            ${h.doctor_count} emch · ${esc(h.departments || '')}
                        </p>

                        <button
                            class="btn btn-primary w-100"
                            onclick="chooseHospital(${h.id}, '${esc(h.name).replace(/'/g, '&#39;')}')"
                        >
                            Tasag, tsag songoh
                        </button>

                    </div>
                </article>
            </div>
        `).join('') || '<p>Emneleg oldsongui.</p>';

    } catch (e) {
        $('hospital-list').textContent = e.message;
    }
}


// emneleg songoh

async function chooseHospital(id, name) {
    currentHospital = id;
    selectedSlot = null;

    $('modal-title').textContent = name;

    $('doctor').disabled = true;
    $('doctor').innerHTML = `
        <option>Ehлeed tasag songono uu</option>
    `;

    $('slots').innerHTML = '';
    $('schedule-id').value = '';
    $('submit').disabled = true;

    try {
        const ds = await api(`/api/hospitals/${id}/departments`);

        $('department').innerHTML = `
            <option value="">Tasag songono uu</option>
            ${ds.map(x => `
                <option value="${x.id}">
                    ${esc(x.name)}
                </option>
            `).join('')}
        `;

        $('message').innerHTML = '';

        modal.show();

    } catch (e) {
        alert(e.message);
    }
}


// tasag songosnii daraa emch haruulah

$('department').onchange = async () => {
    const id = $('department').value;

    $('doctor').disabled = true;

    $('doctor').innerHTML = `
        <option>Achaalj baina...</option>
    `;

    $('slots').innerHTML = '';
    $('submit').disabled = true;

    if (!id) {
        return;
    }

    try {
        const ds = await api(`/api/departments/${id}/doctors`);

        $('doctor').innerHTML = `
            <option value="">Emch songono uu</option>
            ${ds.map(x => `
                <option value="${x.id}">
                    ${esc(x.full_name)} — ${esc(x.title)}
                </option>
            `).join('')}
        `;

        $('doctor').disabled = false;

    } catch (e) {
        $('doctor').innerHTML = `
            <option>${esc(e.message)}</option>
        `;
    }
};


// emch songosnii daraa sul tsaguudiig haruulah

$('doctor').onchange = async () => {
    const id = $('doctor').value;

    $('slots').innerHTML = '';
    $('schedule-id').value = '';
    $('submit').disabled = true;

    if (!id) {
        return;
    }

    try {
        const rows = await api(`/api/doctors/${id}/slots`);

        if (!rows.length) {
            $('slots').textContent = 'Odoogoor sul tsag alga.';
            return;
        }

        // tsaguudiig odoroor ni bulegleh

        const groups = {};

        rows.forEach(x => {
            (groups[x.appointment_date] ??= []).push(x);
        });

        // sul tsaguudiig haruulah

        $('slots').innerHTML = Object.entries(groups).map(([date, items]) => `
            <div class="slot-day">
                ${date}
            </div>

            ${items.map(x => `
                <button
                    type="button"
                    class="btn btn-outline-primary btn-sm slot-btn"
                    data-id="${x.id}"
                >
                    ${x.appointment_time}
                </button>
            `).join('')}
        `).join('');

        // songoson tsagiig hadgalah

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
        $('slots').textContent = e.message;
    }
};


// tsag zahialah

$('booking-form').onsubmit = async e => {
    e.preventDefault();

    if (!selectedSlot) {
        return;
    }

    $('submit').disabled = true;

    try {
        const r = await api('/api/appointments', {
            method: 'POST',

            body: JSON.stringify({
                patient_name: $('patient').value,
                phone: $('phone').value,
                email: $('email').value,
                doctor_id: $('doctor').value,
                schedule_id: selectedSlot,
                note: $('note').value
            })
        });

        $('message').innerHTML = `
            <div class="alert alert-success">
                ${esc(r.message)} · Dugaar #${r.id}
            </div>
        `;

        $('booking-form').reset();
        $('schedule-id').value = '';

        selectedSlot = null;

        $('doctor').dispatchEvent(new Event('change'));

    } catch (err) {
        $('message').innerHTML = `
            <div class="alert alert-danger">
                ${esc(err.message)}
            </div>
        `;

        $('submit').disabled = false;

        $('doctor').dispatchEvent(new Event('change'));
    }
};


// utasnii dugaaraar zahialga haih

$('lookup').onsubmit = async e => {
    e.preventDefault();

    const phone = $('lookup-phone').value.trim();

    try {
        const rows = await api(
            '/api/appointments?phone=' + encodeURIComponent(phone)
        );

        $('booking-list').innerHTML = rows.map(a => `
            <div class="border rounded-3 p-3 mb-2 bg-white d-flex justify-content-between flex-wrap gap-2">

                <div>
                    <b>${esc(a.hospital)}</b>

                    <div>
                        ${esc(a.department)} · ${esc(a.doctor)}
                    </div>

                    <small>
                        ${a.appointment_date}
                        ${a.appointment_time}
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
                                onclick="cancel(${a.id}, '${esc(phone)}')"
                            >
                                Tsutslah
                            </button>`
                        : ''
                    }
                </div>

            </div>
        `).join('') || 'Zahialga oldsongui';

    } catch (err) {
        $('booking-list').textContent = err.message;
    }
};


// zahialga tsutslah

async function cancel(id, phone) {
    if (!confirm('Zahialgiig tsutslah uu?')) {
        return;
    }

    try {
        const r = await api(`/api/appointments/${id}/cancel`, {
            method: 'PATCH',

            body: JSON.stringify({
                phone
            })
        });

        alert(r.message);

        $('lookup').dispatchEvent(
            new Event('submit', {
                cancelable: true
            })
        );

    } catch (e) {
        alert(e.message);
    }
}


// oir emneleg haih

$('nearby').onclick = () => {
    if (!navigator.geolocation) {
        $('loc-status').textContent =
            'Bairshil togtooh bolomjgui.';

        return;
    }

    $('loc-status').textContent = 'Bairshil avch baina...';

    navigator.geolocation.getCurrentPosition(
        p => {
            coords = {
                lat: p.coords.latitude,
                lng: p.coords.longitude
            };

            $('loc-status').textContent =
                'Oir emneleguudiig ehend haruullaa.';

            load();
        },

        () => {
            $('loc-status').textContent =
                'Bairshliin zovshoorol oldsongui. Dүүрgeer songono uu.';
        }
    );
};


// haih bolon shuuhiin uildluud

let timer;

$('search').oninput = () => {
    clearTimeout(timer);

    timer = setTimeout(load, 250);
};

$('type').onchange = load;

$('district').onchange = load;


// huudas neegdhed ehnii medeeleluudiig achaalah

(async () => {
    try {
        const ds = await api('/api/districts');

        $('district').innerHTML = `
            <option value="">Buh duureg</option>
            ${ds.map(x => `
                <option>${esc(x)}</option>
            `).join('')}
        `;

        await load();

    } catch (e) {
        $('hospital-list').textContent = e.message;
    }
})();

// PAGE NAVIGATION

function showPage(page) {
    const validPages = ['home', 'booking', 'my-bookings'];

    if (!validPages.includes(page)) {
        page = 'home';
    }

    document.querySelectorAll('.page-section').forEach(section => {
        section.hidden = section.id !== `page-${page}`;
    });

    document.querySelectorAll('[data-page]').forEach(link => {
        link.classList.toggle('active', link.dataset.page === page);
    });

    if (page === 'booking') {
        load();
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });

    const nav = document.getElementById('nav');
    if (nav && nav.classList.contains('show')) {
        bootstrap.Collapse.getOrCreateInstance(nav).hide();
    }
}

document.querySelectorAll('[data-page]').forEach(link => {
    link.addEventListener('click', event => {
        event.preventDefault();
        const page = link.dataset.page;
        history.pushState({ page }, '', `#${page}`);
        showPage(page);
    });
});

document.querySelectorAll('[data-go]').forEach(button => {
    button.addEventListener('click', () => {
        const page = button.dataset.go;
        history.pushState({ page }, '', `#${page}`);
        showPage(page);
    });
});

window.addEventListener('popstate', () => {
    showPage(location.hash.replace('#', '') || 'home');
});

document.querySelector('.navbar-brand').addEventListener('click', event => {
    event.preventDefault();
    history.pushState({ page: 'home' }, '', '#home');
    showPage('home');
});

// Initial page
showPage(location.hash.replace('#', '') || 'home');
