document.addEventListener('DOMContentLoaded', () => {
    const API_URL = 'http://127.0.0.1:8000';

    const tableBody = document.getElementById('hours-table-body');
    const salaryTableBody = document.getElementById('salary-table-body');
    const modal = document.getElementById('modal');
    const modalContent = document.getElementById('modal-content');
    const addHourBtn = document.getElementById('add-hour-btn');
    const addCompanyBtn = document.getElementById('add-company-btn');
    const monthFilter = document.getElementById('month-filter');
    const syncBtn = document.getElementById('sync-btn');
    const chartCanvas = document.getElementById('hours-chart');
    const summaryRegularEl = document.getElementById('summary-regular-hours');
    const summaryOvertimeEl = document.getElementById('summary-overtime-hours');
    const summaryTotalEl = document.getElementById('summary-total-hours');
    
    let allHoursData = [];
    let companiesCache = [];
    let savedSalariesCache = {};
    let hoursChart = null;

    const fetchSalaries = async () => {
        try {
            const response = await fetch(`${API_URL}/salaries`);
            if (!response.ok) throw new Error('API stipendi non raggiungibile');
            const salaries = await response.json();
            savedSalariesCache = salaries.reduce((acc, salary) => {
                acc[salary.month] = { ordinario: salary.amount };
                return acc;
            }, {});
        } catch (error) {
            console.error("Errore fetchSalaries:", error);
            savedSalariesCache = {};
        }
    };

    const saveSalaryToDB = async (month, amount) => {
        try {
            await fetch(`${API_URL}/salaries`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ month, amount })
            });
        } catch (error) {
            console.error("Errore nel salvataggio dello stipendio:", error);
            alert("Impossibile salvare lo stipendio. Controlla la connessione al server.");
        }
    };

    const processDailyHours = (entries) => {
        const dailyData = {};
        entries.forEach(entry => {
            if (!entry.start_time || !entry.end_time) return;
            const start = new Date(entry.start_time);
            const end = new Date(entry.end_time);
            const dateKey = start.toISOString().split('T')[0];
            if (!dailyData[dateKey]) {
                dailyData[dateKey] = { totalMinutes: 0, dayOfWeek: start.getDay() };
            }
            let duration = (end - start) / 60000;
            if (entry.lunch_break) duration = Math.max(0, duration - 60);
            dailyData[dateKey].totalMinutes += duration;
        });
        for (const dateKey in dailyData) {
            const day = dailyData[dateKey];
            const isWeekend = day.dayOfWeek === 0 || day.dayOfWeek === 6;
            const totalHours = day.totalMinutes / 60;
            if (isWeekend) {
                day.regularHours = 0;
                day.overtimeHours = totalHours;
            } else {
                day.regularHours = Math.min(totalHours, 8);
                day.overtimeHours = Math.max(0, totalHours - 8);
            }
        }
        return dailyData;
    };

    const aggregateAndCompensateByMonth = (dailyTotals) => {
        const monthly = {};
        for (const dateKey in dailyTotals) {
            const monthKey = dateKey.substring(0, 7);
            const dayOfWeek = dailyTotals[dateKey].dayOfWeek;
            if (!monthly[monthKey]) {
                monthly[monthKey] = { regularHours: 0, overtimeHours: 0, weekdayCount: new Set() };
            }
            monthly[monthKey].regularHours += dailyTotals[dateKey].regularHours;
            monthly[monthKey].overtimeHours += dailyTotals[dateKey].overtimeHours;
            if (dayOfWeek > 0 && dayOfWeek < 6 && dailyTotals[dateKey].totalMinutes > 0) {
                monthly[monthKey].weekdayCount.add(dateKey);
            }
        }
        for(const monthKey in monthly) {
            const month = monthly[monthKey];
            const expectedHours = month.weekdayCount.size * 8;
            const deficit = Math.max(0, expectedHours - month.regularHours);
            const usedForCompensation = Math.min(deficit, month.overtimeHours);
            month.compensatedRegularHours = month.regularHours + usedForCompensation;
            month.compensatedOvertimeHours = month.overtimeHours - usedForCompensation;
        }
        return monthly;
    };

    const calculateAverageHourlyRate = (monthlyAggregates, savedSalaries) => {
        const rates = [];
        for (const monthKey in savedSalaries) {
            const salary = savedSalaries[monthKey];
            const monthData = monthlyAggregates[monthKey];
            if (salary && salary.ordinario > 0 && monthData && monthData.compensatedRegularHours > 0) {
                rates.push(salary.ordinario / monthData.compensatedRegularHours);
            }
        }
        if (rates.length === 0) return 8.50;
        return rates.reduce((a, b) => a + b, 0) / rates.length;
    };

    const fetchHours = async () => {
        try {
            const response = await fetch(`${API_URL}/hours`);
            if (!response.ok) throw new Error('API non raggiungibile');
            allHoursData = await response.json();
        } catch (error) { console.error("Errore fetchHours:", error); allHoursData = []; }
    };

    const fetchAndCacheCompanies = async () => {
        try {
            const response = await fetch(`${API_URL}/companies`);
            if (!response.ok) throw new Error('API non raggiungibile');
            companiesCache = await response.json();
        } catch(error) { console.error("Errore fetchAndCacheCompanies:", error); companiesCache = []; }
    };

    const renderAll = () => {
        const selectedMonth = monthFilter.value;
        const filteredData = selectedMonth === 'all' ? allHoursData : allHoursData.filter(e => e.start_time && e.start_time.startsWith(selectedMonth));
        
        const summaryDailyTotals = processDailyHours(filteredData);
        renderSummary(summaryDailyTotals);
        renderChart(summaryDailyTotals);
        
        renderHoursTable(filteredData);
        
        const allDailyTotals = processDailyHours(allHoursData);
        const monthlyAggregates = aggregateAndCompensateByMonth(allDailyTotals);
        renderSalaryTable(monthlyAggregates);
    };

    const renderHoursTable = (data) => {
        tableBody.innerHTML = '';
        if (data.length === 0) {
            tableBody.innerHTML = `<tr><td colspan="6" class="empty-row">Nessuna registrazione trovata.</td></tr>`;
            return;
        }
        data.sort((a, b) => new Date(b.start_time) - new Date(a.start_time));
        data.forEach(entry => {
            const format = (d) => d ? new Date(d).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short'}) : 'In corso';
            const row = document.createElement('tr');
            row.className = 'border-b border-slate-200 hover:bg-slate-50';
            row.innerHTML = `<td class="p-4 font-medium">${entry.company}</td><td class="p-4 text-slate-600">${format(entry.start_time)}</td><td class="p-4 text-slate-600">${format(entry.end_time)}</td><td class="p-4 text-slate-600">${entry.lunch_break ? '✔️' : '❌'}</td><td class="p-4 text-slate-600">${entry.notes || '-'}</td><td class="p-4 text-right flex gap-4 justify-end"><button class="text-blue-600 hover:text-blue-800 font-semibold btn-edit" data-id="${entry.id}">Modifica</button><button class="text-red-600 hover:text-red-800 font-semibold btn-delete" data-id="${entry.id}">Elimina</button></td>`;
            tableBody.appendChild(row);
        });
    };

    const renderSummary = (dailyTotals) => {
        let totalRegular = 0, totalOvertime = 0;
        for (const dateKey in dailyTotals) {
            totalRegular += dailyTotals[dateKey].regularHours;
            totalOvertime += dailyTotals[dateKey].overtimeHours;
        }
        summaryRegularEl.textContent = totalRegular.toFixed(2);
        summaryOvertimeEl.textContent = totalOvertime.toFixed(2);
        summaryTotalEl.textContent = (totalRegular + totalOvertime).toFixed(2);
    };

    const renderSalaryTable = (monthlyAggregates) => {
        salaryTableBody.innerHTML = '';
        const averageRate = calculateAverageHourlyRate(monthlyAggregates, savedSalariesCache);
        const OVERTIME_RATE = 10;
        const sortedMonths = Object.keys(monthlyAggregates).sort().reverse();

        sortedMonths.forEach(monthKey => {
            const data = monthlyAggregates[monthKey];
            const [year, monthNum] = monthKey.split('-');
            const monthName = new Date(year, monthNum - 1).toLocaleString('it-IT', { month: 'long', year: 'numeric' });
            
            const expectedOrdinaryPay = data.compensatedRegularHours * averageRate;
            const overtimePay = data.compensatedOvertimeHours * OVERTIME_RATE;
            const actualOrdinarySalary = savedSalariesCache[monthKey]?.ordinario || '';
            const totalPay = (parseFloat(actualOrdinarySalary) || expectedOrdinaryPay) + overtimePay;

            const row = document.createElement('tr');
            row.className = 'border-b border-slate-200';
            row.innerHTML = `<td class="p-4 font-medium">${monthName}</td><td class="p-4 text-right font-bold">${data.compensatedRegularHours.toFixed(2)}</td><td class="p-4 text-right font-bold text-red-600">${data.compensatedOvertimeHours.toFixed(2)}</td><td class="p-4 text-right font-bold text-slate-600">€ ${expectedOrdinaryPay.toFixed(2)}</td><td class="p-4 text-right"><input type="number" step="0.01" class="salary-input" data-month="${monthKey}" data-type="ordinario" value="${actualOrdinarySalary}" placeholder="€ 0.00"></td><td class="p-4 text-right font-bold text-slate-600 calculated-cell">€ ${overtimePay.toFixed(2)}</td><td class="p-4 text-right font-bold text-xl text-blue-600 calculated-cell">€ ${totalPay.toFixed(2)}</td>`;
            salaryTableBody.appendChild(row);
        });

        document.querySelectorAll('.salary-input').forEach(input => {
            input.addEventListener('blur', handleSalaryInput);
        });
    };

    const handleSalaryInput = async (event) => {
        const { month, type } = event.target.dataset;
        const value = parseFloat(event.target.value) || 0;
        
        await saveSalaryToDB(month, value);

        if (!savedSalariesCache[month]) savedSalariesCache[month] = {};
        savedSalariesCache[month][type] = value;
        
        const allDailyTotals = processDailyHours(allHoursData);
        const monthlyAggregates = aggregateAndCompensateByMonth(allDailyTotals);
        renderSalaryTable(monthlyAggregates);
    };

    const renderChart = (dailyTotals) => {
        if (hoursChart) hoursChart.destroy();
        const sortedDates = Object.keys(dailyTotals).sort((a, b) => new Date(a) - new Date(b));
        const labels = sortedDates.map(d => new Date(d).toLocaleDateString('it-IT', { timeZone: 'UTC', day: '2-digit', month: 'short' }));
        const totalHoursData = sortedDates.map(d => (dailyTotals[d].regularHours + dailyTotals[d].overtimeHours).toFixed(2));
        hoursChart = new Chart(chartCanvas.getContext('2d'), {
            type: 'line', data: { labels, datasets: [{ label: 'Ore Totali Lavorate', data: totalHoursData, backgroundColor: 'rgba(59, 130, 246, 0.1)', borderColor: 'rgba(59, 130, 246, 1)', borderWidth: 2, fill: true, tension: 0.1 }] },
            options: { scales: { y: { beginAtZero: true } }, responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } }
        });
    };

    const populateMonthFilter = () => {
        const months = [...new Set(allHoursData.map(e => e.start_time ? e.start_time.substring(0, 7) : null).filter(Boolean))].sort().reverse();
        monthFilter.innerHTML = '<option value="all">Tutti i mesi</option>';
        months.forEach(month => {
            const [year, monthNum] = month.split('-');
            const date = new Date(year, monthNum - 1);
            monthFilter.innerHTML += `<option value="${month}">${date.toLocaleString('it-IT', { month: 'long', year: 'numeric' })}</option>`;
        });
    };

    const openModal = (title, content) => {
        modalContent.innerHTML = `<div class="p-6"><h3 class="text-lg font-semibold mb-4">${title}</h3>${content}</div>`;
        modal.classList.remove('hidden');
    };
    const closeModal = () => modal.classList.add('hidden');
    const createFormContent = (entry = {}) => {
        const companyOptions = companiesCache.map(c => `<option value="${c.id}" ${entry.company && c.name === entry.company ? 'selected' : ''}>${c.name}</option>`).join('');
        const formatForInput = (d) => d ? new Date(new Date(d).getTime() - (new Date().getTimezoneOffset() * 60000)).toISOString().slice(0, 16) : '';
        return `<form id="${entry.id ? 'edit-hour-form' : 'add-hour-form'}" data-id="${entry.id || ''}"><div class="space-y-4"><div><label for="azienda_id" class="block text-sm font-medium mb-1">Azienda</label><select id="azienda_id" required class="w-full border border-slate-300 rounded-md p-2 bg-white">${companyOptions}</select></div><div><label for="start_time" class="block text-sm font-medium mb-1">Inizio</label><input type="datetime-local" id="start_time" required class="w-full border border-slate-300 rounded-md p-2" value="${formatForInput(entry.start_time)}"></div><div><label for="end_time" class="block text-sm font-medium mb-1">Fine</label><input type="datetime-local" id="end_time" class="w-full border border-slate-300 rounded-md p-2" value="${formatForInput(entry.end_time)}"></div><div class="flex items-center gap-2"><input type="checkbox" id="lunch_break" class="h-4 w-4 rounded border-slate-300" ${entry.lunch_break ? 'checked' : ''}><label for="lunch_break" class="text-sm font-medium">Pausa Pranzo</label></div><div><label for="notes" class="block text-sm font-medium mb-1">Note</label><textarea id="notes" class="w-full border border-slate-300 rounded-md p-2" rows="3">${entry.notes || ''}</textarea></div></div><div class="mt-6 flex justify-end gap-4"><button type="button" id="cancel-btn" class="bg-white text-slate-900 border border-slate-300 hover:bg-slate-100 px-4 py-2 rounded-md font-semibold">Annulla</button><button type="submit" class="bg-slate-900 text-white hover:bg-slate-800 px-4 py-2 rounded-md font-semibold">Salva</button></div></form>`;
    };

    const refreshUI = async () => { 
        await fetchHours(); 
        await fetchSalaries(); 
        populateMonthFilter(); 
        renderAll(); 
    };

    addHourBtn.addEventListener('click', () => openModal('Aggiungi Registrazione Ore', createFormContent()));
    addCompanyBtn.addEventListener('click', () => { openModal('Aggiungi Nuova Azienda', `<form id="add-company-form"><div><label for="name" class="block text-sm font-medium mb-1">Nome Azienda</label><input type="text" id="name" required class="w-full border border-slate-300 rounded-md p-2" placeholder="Es. Tech Corp"></div><div class="mt-6 flex justify-end gap-4"><button type="button" id="cancel-btn" class="bg-white text-slate-900 border border-slate-300 hover:bg-slate-100 px-4 py-2 rounded-md font-semibold">Annulla</button><button type="submit" class="bg-slate-900 text-white hover:bg-slate-800 px-4 py-2 rounded-md font-semibold">Salva</button></div></form>`); });
    syncBtn.addEventListener('click', async () => {
        const originalHTML = syncBtn.innerHTML;
        syncBtn.disabled = true;
        syncBtn.querySelector('.icon-sync').style.animation = 'spin 1s linear infinite';
        syncBtn.lastChild.textContent = ' Sincronizzazione...';
        try {
            const response = await fetch(`${API_URL}/sync-sheet`, { method: 'POST' });
            const result = await response.json();
            if (!response.ok) throw new Error(result.detail || 'Errore sconosciuto');
            alert(result.message);
            await initializeApp();
        } catch (error) { alert(`Errore: ${error.message}`); } finally { syncBtn.disabled = false; syncBtn.innerHTML = originalHTML; }
    });
    monthFilter.addEventListener('change', renderAll);
    modal.addEventListener('click', (e) => (e.target.id === 'modal' || e.target.id === 'cancel-btn') && closeModal());
    modalContent.addEventListener('submit', async (e) => {
        e.preventDefault();
        const form = e.target;
        let response;
        if (form.id === 'add-company-form') {
            response = await fetch(`${API_URL}/companies`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: document.getElementById('name').value }) });
            if (response.ok) await fetchAndCacheCompanies();
        } else {
            const select = document.getElementById('azienda_id');
            const payload = { azienda_id: parseInt(select.value), company_name: select.options[select.selectedIndex].text, start_time: document.getElementById('start_time').value, end_time: document.getElementById('end_time').value || null, lunch_break: document.getElementById('lunch_break').checked, notes: document.getElementById('notes').value };
            const method = form.id === 'add-hour-form' ? 'POST' : 'PUT';
            const url = `${API_URL}/hours${method === 'PUT' ? `/${form.dataset.id}` : ''}`;
            response = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
        }
        if (response.ok) { closeModal(); refreshUI(); } else { const errorData = await response.json(); alert(`Errore: ${errorData.detail || 'Si è verificato un errore.'}`); }
    });
    tableBody.addEventListener('click', async (e) => {
        const target = e.target;
        const id = target.dataset.id;
        if (!id) return;
        if (target.classList.contains('btn-delete')) {
            if (confirm('Sei sicuro di voler eliminare questa registrazione? (verrà cancellata solo localmente)')) {
                await fetch(`${API_URL}/hours/${id}`, { method: 'DELETE' });
                refreshUI();
            }
        }
        if (target.classList.contains('btn-edit')) {
            const entry = allHoursData.find(h => h.id == id);
            openModal('Modifica Registrazione Ore', createFormContent(entry));
        }
    });

    const initializeApp = async () => {
        await fetchAndCacheCompanies();
        await fetchHours();
        await fetchSalaries();
        populateMonthFilter();
        renderAll();
    };

    initializeApp();
});