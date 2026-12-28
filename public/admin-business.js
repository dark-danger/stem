// Business ERP Modules: Overview & P&L, Expenses, Sales & Payments, Lab Management, Employees

function fmtINR(n) {
  return '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
}

function downloadCsv(filename, headers, rows) {
  const csvEsc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [headers.map(csvEsc).join(','), ...rows.map((r) => r.map(csvEsc).join(','))];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
}

let cachedExpenses = [];
let cachedSales = [];

// Default today's date on date inputs
['expDate', 'salDate', 'empJoin'].forEach((id) => {
  if ($(id) && !$(id).value) $(id).value = new Date().toISOString().slice(0, 10);
});

// ==================== 1. OVERVIEW & P&L ====================
async function loadAdminOverview() {
  const res = await apiFetch('/api/admin/overview');
  if (!res.ok) return;
  const d = await res.json();

  $('kpiSales').textContent = fmtINR(d.totalSales);
  $('kpiDeals').textContent = `${d.dealsCount} school deal(s)`;
  $('kpiCollected').textContent = fmtINR(d.totalCollected);
  $('kpiPending').textContent = `Pending: ${fmtINR(d.totalPending)}`;
  $('kpiExpense').textContent = fmtINR(d.totalExpense);

  $('kpiProfit').textContent = fmtINR(d.netProfitCollected);
  $('kpiProfitBox').className = `stat-box ${d.netProfitCollected >= 0 ? 'profit' : 'loss'}`;

  $('kpiStaff').textContent = d.activeEmployeesCount;
  $('kpiPayroll').textContent = `Payroll: ${fmtINR(d.monthlyPayroll)}/mo`;
  $('kpiOpsEnq').textContent = `${d.activeOpsCount} / ${d.newEnquiriesCount}`;
  $('kpiCmsMeta').textContent = `${d.galleryCount} photos • ${d.feedbackCount} reviews`;

  // Expense Category Bars
  const catWrap = $('ovExpenseBars');
  const entries = Object.entries(d.expenseByCategory || {}).sort((a, b) => b[1] - a[1]);
  if (!entries.length) {
    catWrap.innerHTML = '<div class="empty-box">No expenses logged yet. Add expenses in the <strong>Expenses &amp; Bills</strong> tab.</div>';
  } else {
    const maxVal = Math.max(...entries.map((e) => e[1]), 1);
    catWrap.innerHTML = entries
      .map(
        ([cat, val]) => `
        <div class="bar-row">
          <div class="bar-top"><span>${esc(cat)}</span><span>${fmtINR(val)}</span></div>
          <div class="bar-track"><div class="bar-fill exp" style="width:${Math.round((val / maxVal) * 100)}%"></div></div>
        </div>`
      )
      .join('');
  }

  // Pending School Payments
  const pendWrap = $('ovPendingSales');
  const pending = d.recentPendingSales || [];
  if (!pending.length) {
    pendWrap.innerHTML = '<div class="empty-box">No pending school payments right now.</div>';
  } else {
    pendWrap.innerHTML = pending
      .map(
        (s) => `
        <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--border);font-size:13px;">
          <div><strong>${esc(s.schoolName)}</strong> <span style="color:var(--muted);">(${esc(s.stage)})</span></div>
          <span class="pill due">Due: ${fmtINR(s.balanceDue)}</span>
        </div>`
      )
      .join('');
  }

  // Recent Expenses
  const recWrap = $('ovRecentExpenses');
  const recExp = d.recentExpenses || [];
  if (!recExp.length) {
    recWrap.innerHTML = '<div class="empty-box">No recent expense entries.</div>';
  } else {
    recWrap.innerHTML = recExp
      .map(
        (x) => `
        <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--border);font-size:13px;">
          <div><strong>${esc(x.title)}</strong> <span class="pill">${esc(x.category)}</span> <span style="color:var(--muted);">${esc(x.date)} • ${esc(x.vendorOrPerson || x.paymentMode)}</span></div>
          <strong style="color:#dc2626;">${fmtINR(x.amount)}</strong>
        </div>`
      )
      .join('');
  }
}

// ==================== 2. EXPENSES & BILLS (WITH BILL PHOTO UPLOAD) ====================
$('expBillPhoto').addEventListener('change', () => {
  const wrap = $('expBillPreview');
  wrap.innerHTML = '';
  const f = $('expBillPhoto').files?.[0];
  if (!f) return;
  if (f.type.startsWith('image/')) {
    const img = document.createElement('img');
    img.src = URL.createObjectURL(f);
    wrap.appendChild(img);
  } else {
    wrap.innerHTML = `<span class="pill">${esc(f.name)}</span>`;
  }
});

$('expenseForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('expMsg').innerHTML = '';
  const btn = $('expSubmitBtn');
  btn.disabled = true;
  btn.textContent = 'Saving...';

  const fd = new FormData();
  fd.append('date', $('expDate').value);
  fd.append('category', $('expCat').value);
  fd.append('amount', $('expAmount').value);
  fd.append('paymentMode', $('expMode').value);
  fd.append('title', $('expTitle').value.trim());
  fd.append('vendorOrPerson', $('expVendor').value.trim());
  fd.append('paidBy', $('expPaidBy').value.trim());
  const file = $('expBillPhoto').files?.[0];
  if (file) fd.append('billPhoto', file);

  try {
    const res = await apiFetch('/api/admin/expenses', { method: 'POST', body: fd });
    const data = await res.json();
    if (!res.ok) {
      $('expMsg').innerHTML = `<div class="form-msg err">${esc(data.error || 'Failed')}</div>`;
    } else {
      const gMsg = data.googleSync?.synced ? ' + Synced to Google Sheet/Drive!' : '';
      $('expMsg').innerHTML = `<div class="form-msg ok">Expense ${fmtINR(data.item.amount)} saved!${esc(gMsg)}</div>`;
      $('expTitle').value = '';
      $('expAmount').value = '';
      $('expVendor').value = '';
      $('expBillPhoto').value = '';
      $('expBillPreview').innerHTML = '';
      await loadAdminExpenses();
      loadAdminOverview();
    }
  } finally {
    btn.disabled = false;
    btn.textContent = 'Add Expense';
  }
});

async function loadAdminExpenses() {
  const res = await apiFetch('/api/admin/expenses');
  if (!res.ok) return;
  const data = await res.json();
  cachedExpenses = data.items || [];
  renderExpensesTable();
}

function renderExpensesTable() {
  const q = $('expSearch').value.trim().toLowerCase();
  const cat = $('expCatFilter').value;
  const mon = $('expMonthFilter').value;

  const filtered = cachedExpenses.filter((x) => {
    if (cat !== 'All' && x.category !== cat) return false;
    if (mon && !String(x.date || '').startsWith(mon)) return false;
    if (q && !`${x.title} ${x.vendorOrPerson} ${x.paidBy}`.toLowerCase().includes(q)) return false;
    return true;
  });

  const total = filtered.reduce((s, x) => s + (Number(x.amount) || 0), 0);
  $('expFilteredTotal').textContent = `Total: ${fmtINR(total)} (${filtered.length})`;

  const tbody = $('adminExpBody');
  if (!filtered.length) {
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:var(--muted);">No expense entries match filter.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered
    .map((x) => {
      const links = [
        x.billUrl ? `<a class="btn btn-outline btn-sm" href="${esc(x.billUrl)}" target="_blank" rel="noopener">View Bill</a>` : '',
        x.driveUrl ? `<a class="btn btn-teal btn-sm" href="${esc(x.driveUrl)}" target="_blank" rel="noopener">Drive</a>` : '',
      ].filter(Boolean).join(' ');
      return `
      <tr>
        <td>${esc(x.date)}</td>
        <td><span class="pill">${esc(x.category)}</span></td>
        <td><strong>${esc(x.title)}</strong></td>
        <td>${esc(x.vendorOrPerson || '-')}</td>
        <td>${esc(x.paymentMode)}<br/><span style="color:var(--muted);font-size:11.5px;">By: ${esc(x.paidBy)}</span></td>
        <td>${links || '<span style="color:var(--muted);font-size:12px;">No bill</span>'}</td>
        <td><strong style="color:#dc2626;">${fmtINR(x.amount)}</strong></td>
        <td><button type="button" class="btn btn-danger btn-sm" data-del-exp="${esc(x.id)}">Delete</button></td>
      </tr>`;
    })
    .join('');

  tbody.querySelectorAll('[data-del-exp]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this expense entry?')) return;
      await apiFetch(`/api/admin/expenses/${encodeURIComponent(btn.dataset.delExp)}`, { method: 'DELETE' });
      await loadAdminExpenses();
      loadAdminOverview();
    });
  });
}

['expSearch', 'expCatFilter', 'expMonthFilter'].forEach((id) => {
  $(id).addEventListener('input', renderExpensesTable);
  $(id).addEventListener('change', renderExpensesTable);
});

function exportExpensesCsv() {
  downloadCsv(
    `STEM_Statics_Expenses_${new Date().toISOString().slice(0, 10)}.csv`,
    ['ID', 'Date', 'Category', 'Description', 'Vendor / Paid To', 'Payment Mode', 'Paid By', 'Amount (INR)'],
    cachedExpenses.map((x) => [x.id, x.date, x.category, x.title, x.vendorOrPerson, x.paymentMode, x.paidBy, x.amount])
  );
}
$('exportExpensesBtn').addEventListener('click', exportExpensesCsv);
$('exportExpensesTopBtn').addEventListener('click', exportExpensesCsv);

// ==================== 3. SALES & PAYMENTS (WITH PROOF UPLOAD) ====================
$('salesForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('salMsg').innerHTML = '';
  const btn = $('salSubmitBtn');
  btn.disabled = true;
  btn.textContent = 'Saving...';

  const fd = new FormData();
  fd.append('schoolName', $('salSchool').value.trim());
  fd.append('city', $('salCity').value.trim());
  fd.append('contactPerson', $('salPerson').value.trim());
  fd.append('phone', $('salPhone').value.trim());
  fd.append('packageType', $('salPkg').value);
  fd.append('kitsCount', $('salKits').value || '0');
  fd.append('totalAmount', $('salTotal').value || '0');
  fd.append('receivedAmount', $('salRecv').value || '0');
  fd.append('stage', $('salStage').value);
  fd.append('dealDate', $('salDate').value);
  fd.append('notes', $('salNotes').value.trim());
  const file = $('salReceiptPhoto').files?.[0];
  if (file) fd.append('receiptPhoto', file);

  try {
    const res = await apiFetch('/api/admin/sales', { method: 'POST', body: fd });
    const data = await res.json();
    if (!res.ok) {
      $('salMsg').innerHTML = `<div class="form-msg err">${esc(data.error || 'Failed')}</div>`;
    } else {
      const gMsg = data.googleSync?.synced ? ' + Synced to Google Sheet/Drive!' : '';
      $('salMsg').innerHTML = `<div class="form-msg ok">Sales deal saved for ${esc(data.item.schoolName)}!${esc(gMsg)}</div>`;
      $('salesForm').reset();
      $('salDate').value = new Date().toISOString().slice(0, 10);
      await loadAdminSales();
      loadAdminOverview();
    }
  } finally {
    btn.disabled = false;
    btn.textContent = 'Save Sales Deal';
  }
});

async function loadAdminSales() {
  const res = await apiFetch('/api/admin/sales');
  if (!res.ok) return;
  const data = await res.json();
  cachedSales = data.items || [];

  const tbody = $('adminSalBody');
  if (!cachedSales.length) {
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--muted);">No sales deals recorded yet.</td></tr>';
    return;
  }

  const stages = ['Lead', 'Quotation Sent', 'Demo Done', 'Deal Won', 'Payment Pending', 'Completed'];
  tbody.innerHTML = cachedSales
    .map((s) => {
      const waDigits = String(s.phone || '').replace(/\D/g, '').slice(-10);
      const proofLinks = [
        s.receiptUrl ? `<a class="btn btn-outline btn-sm" href="${esc(s.receiptUrl)}" target="_blank" rel="noopener">View Proof</a>` : '',
        s.driveUrl ? `<a class="btn btn-teal btn-sm" href="${esc(s.driveUrl)}" target="_blank" rel="noopener">Drive</a>` : '',
      ].filter(Boolean).join(' ');
      return `
      <tr>
        <td><strong>${esc(s.schoolName)}</strong><br/><span style="color:var(--muted);">${esc(s.city)} • ${esc(s.dealDate)}</span></td>
        <td><strong>${esc(s.contactPerson || '-')}</strong><br/>${esc(s.phone || '-')}</td>
        <td>${esc(s.packageType)}<br/><span style="color:var(--muted);">${s.kitsCount ? s.kitsCount + ' kits' : ''} ${esc(s.notes || '')}</span></td>
        <td>
          <strong>${fmtINR(s.totalAmount)}</strong><br/>
          <span class="pill ok">Paid: ${fmtINR(s.receivedAmount)}</span>
          <span class="pill ${s.balanceDue > 0 ? 'due' : 'ok'}">Due: ${fmtINR(s.balanceDue)}</span>
        </td>
        <td>${proofLinks || '<span style="color:var(--muted);font-size:12px;">No proof</span>'}</td>
        <td>
          <select data-sal-stage="${esc(s.id)}" style="padding:5px;border:1px solid #cbd5e1;border-radius:6px;">
            ${stages.map((st) => `<option value="${esc(st)}" ${st === s.stage ? 'selected' : ''}>${esc(st)}</option>`).join('')}
          </select>
        </td>
        <td>
          <div style="display:flex;gap:5px;flex-wrap:wrap;">
            <button type="button" class="btn btn-teal btn-sm" data-add-pay="${esc(s.id)}">+ Payment</button>
            ${waDigits.length >= 10 ? `<a class="btn btn-outline btn-sm" href="https://wa.me/91${esc(waDigits)}" target="_blank" rel="noopener">WA</a>` : ''}
            <button type="button" class="btn btn-danger btn-sm" data-del-sal="${esc(s.id)}">Del</button>
          </div>
        </td>
      </tr>`;
    })
    .join('');

  tbody.querySelectorAll('[data-sal-stage]').forEach((sel) => {
    sel.addEventListener('change', async () => {
      await apiFetch(`/api/admin/sales/${encodeURIComponent(sel.dataset.salStage)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stage: sel.value }),
      });
      loadAdminOverview();
    });
  });

  tbody.querySelectorAll('[data-add-pay]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const amt = prompt('Enter payment received amount (₹):');
      if (!amt || Number(amt) <= 0) return;
      await apiFetch(`/api/admin/sales/${encodeURIComponent(btn.dataset.addPay)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ addPayment: Number(amt) }),
      });
      await loadAdminSales();
      loadAdminOverview();
    });
  });

  tbody.querySelectorAll('[data-del-sal]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this sales record?')) return;
      await apiFetch(`/api/admin/sales/${encodeURIComponent(btn.dataset.delSal)}`, { method: 'DELETE' });
      await loadAdminSales();
      loadAdminOverview();
    });
  });
}

function exportSalesCsv() {
  downloadCsv(
    `STEM_Statics_Sales_${new Date().toISOString().slice(0, 10)}.csv`,
    ['ID', 'Date', 'School', 'City', 'Contact', 'Phone', 'Package', 'Kits', 'Total (INR)', 'Paid (INR)', 'Due (INR)', 'Stage'],
    cachedSales.map((s) => [s.id, s.dealDate, s.schoolName, s.city, s.contactPerson, s.phone, s.packageType, s.kitsCount, s.totalAmount, s.receivedAmount, s.balanceDue, s.stage])
  );
}
$('exportSalesBtn').addEventListener('click', exportSalesCsv);
$('exportSalesTopBtn').addEventListener('click', exportSalesCsv);

// ==================== 4. LAB OPERATIONS & MANAGEMENT ====================
$('opsForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('opsMsg').innerHTML = '';
  const res = await apiFetch('/api/admin/operations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      schoolName: $('opsSchool').value.trim(),
      taskTitle: $('opsTitle').value.trim(),
      assignedTo: $('opsAssigned').value.trim(),
      kitsOrItems: $('opsItems').value.trim(),
      targetDate: $('opsDate').value,
      stage: $('opsStage').value,
      notes: $('opsNotes').value.trim(),
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    $('opsMsg').innerHTML = `<div class="form-msg err">${esc(data.error || 'Failed')}</div>`;
  } else {
    $('opsMsg').innerHTML = '<div class="form-msg ok">Operations task added!</div>';
    $('opsForm').reset();
    await loadAdminOperations();
    loadAdminOverview();
  }
});

async function loadAdminOperations() {
  const res = await apiFetch('/api/admin/operations');
  if (!res.ok) return;
  const data = await res.json();
  const items = data.items || [];

  const tbody = $('adminOpsBody');
  if (!items.length) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--muted);">No lab management tasks yet.</td></tr>';
    return;
  }

  const stages = ['Planned', 'Kits Packing', 'Dispatched', 'On-Site Setup', 'Live & Handover'];
  tbody.innerHTML = items
    .map(
      (o) => `
      <tr>
        <td><strong>${esc(o.schoolName)}</strong></td>
        <td><strong>${esc(o.taskTitle)}</strong><br/><span style="color:var(--muted);font-size:12px;">${esc(o.kitsOrItems)} ${o.notes ? '• ' + esc(o.notes) : ''}</span></td>
        <td>${esc(o.assignedTo || '-')}</td>
        <td>${esc(o.targetDate || '-')}</td>
        <td>
          <select data-ops-stage="${esc(o.id)}" style="padding:5px;border:1px solid #cbd5e1;border-radius:6px;">
            ${stages.map((st) => `<option value="${esc(st)}" ${st === o.stage ? 'selected' : ''}>${esc(st)}</option>`).join('')}
          </select>
        </td>
        <td><button type="button" class="btn btn-danger btn-sm" data-del-ops="${esc(o.id)}">Delete</button></td>
      </tr>`
    )
    .join('');

  tbody.querySelectorAll('[data-ops-stage]').forEach((sel) => {
    sel.addEventListener('change', async () => {
      await apiFetch(`/api/admin/operations/${encodeURIComponent(sel.dataset.opsStage)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stage: sel.value }),
      });
      loadAdminOverview();
    });
  });

  tbody.querySelectorAll('[data-del-ops]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this task?')) return;
      await apiFetch(`/api/admin/operations/${encodeURIComponent(btn.dataset.delOps)}`, { method: 'DELETE' });
      await loadAdminOperations();
      loadAdminOverview();
    });
  });
}

// ==================== 5. EMPLOYEES & PAYROLL ====================
$('empForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('empMsg').innerHTML = '';
  const res = await apiFetch('/api/admin/employees', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: $('empName').value.trim(),
      role: $('empRole').value,
      phone: $('empPhone').value.trim(),
      monthlySalary: Number($('empSalary').value) || 0,
      assignedLocation: $('empLoc').value.trim(),
      joiningDate: $('empJoin').value,
      notes: $('empNotes').value.trim(),
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    $('empMsg').innerHTML = `<div class="form-msg err">${esc(data.error || 'Failed')}</div>`;
  } else {
    $('empMsg').innerHTML = `<div class="form-msg ok">${esc(data.item.name)} added to team!</div>`;
    $('empForm').reset();
    $('empJoin').value = new Date().toISOString().slice(0, 10);
    await loadAdminEmployees();
    loadAdminOverview();
  }
});

async function loadAdminEmployees() {
  const res = await apiFetch('/api/admin/employees');
  if (!res.ok) return;
  const data = await res.json();
  const items = data.items || [];

  const tbody = $('adminEmpBody');
  if (!items.length) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--muted);">No employees added yet.</td></tr>';
    return;
  }

  const statuses = ['Active', 'On Leave', 'Inactive'];
  tbody.innerHTML = items
    .map(
      (emp) => `
      <tr>
        <td><strong>${esc(emp.name)}</strong><br/><span style="color:var(--muted);font-size:11.5px;">Joined: ${esc(emp.joiningDate)}</span></td>
        <td><strong>${esc(emp.role)}</strong><br/><span style="color:var(--muted);">${esc(emp.assignedLocation || '-')}</span></td>
        <td>${esc(emp.phone || '-')}</td>
        <td><strong>${fmtINR(emp.monthlySalary)}</strong>/mo</td>
        <td>
          <select data-emp-status="${esc(emp.id)}" style="padding:5px;border:1px solid #cbd5e1;border-radius:6px;">
            ${statuses.map((st) => `<option value="${esc(st)}" ${st === emp.status ? 'selected' : ''}>${esc(st)}</option>`).join('')}
          </select>
        </td>
        <td>
          <div style="display:flex;gap:5px;flex-wrap:wrap;">
            <button type="button" class="btn btn-teal btn-sm" data-pay-emp="${esc(emp.id)}" data-emp-name="${esc(emp.name)}" data-emp-sal="${emp.monthlySalary}">Pay Salary</button>
            <button type="button" class="btn btn-danger btn-sm" data-del-emp="${esc(emp.id)}">Del</button>
          </div>
        </td>
      </tr>`
    )
    .join('');

  tbody.querySelectorAll('[data-emp-status]').forEach((sel) => {
    sel.addEventListener('change', async () => {
      await apiFetch(`/api/admin/employees/${encodeURIComponent(sel.dataset.empStatus)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: sel.value }),
      });
      loadAdminOverview();
    });
  });

  tbody.querySelectorAll('[data-pay-emp]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const name = btn.dataset.empName;
      const sal = Number(btn.dataset.empSal) || 0;
      const amt = prompt(`Log salary payout in Expenses for ${name} (₹):`, String(sal));
      if (!amt || Number(amt) <= 0) return;
      await apiFetch('/api/admin/expenses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: new Date().toISOString().slice(0, 10),
          category: 'Employee Salary',
          title: `Monthly Salary - ${name}`,
          vendorOrPerson: name,
          amount: Number(amt),
          paymentMode: 'Bank Transfer',
          paidBy: 'Scientific Solution',
        }),
      });
      alert(`Salary ${fmtINR(amt)} logged into Expenses!`);
      await loadAdminExpenses();
      loadAdminOverview();
    });
  });

  tbody.querySelectorAll('[data-del-emp]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Remove this employee?')) return;
      await apiFetch(`/api/admin/employees/${encodeURIComponent(btn.dataset.delEmp)}`, { method: 'DELETE' });
      await loadAdminEmployees();
      loadAdminOverview();
    });
  });
}

// ==================== 6. GOOGLE SHEET & DRIVE SYNC ====================
async function loadGoogleSyncSettings() {
  const res = await apiFetch('/api/admin/google-sync');
  if (res.ok) {
    const cfg = await res.json();
    $('gsSheetId').value = cfg.sheetId || '';
    $('gsDriveId').value = cfg.driveFolderId || '';
    $('gsScriptUrl').value = cfg.appsScriptUrl || '';
    $('gsSheetLink').href = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(cfg.sheetId)}/edit`;
    $('gsDriveLink').href = `https://drive.google.com/drive/folders/${encodeURIComponent(cfg.driveFolderId)}`;
    const badge = $('gsStatusBadge');
    if (cfg.appsScriptUrl) {
      badge.className = 'pill ok';
      badge.textContent = cfg.lastSyncError ? `Warning: ${cfg.lastSyncError}` : 'Auto-Sync Active';
    } else {
      badge.className = 'pill due';
      badge.textContent = 'Web App URL Not Set';
    }
  }
  const sRes = await apiFetch('/api/admin/google-script');
  if (sRes.ok) {
    const sData = await sRes.json();
    $('gsCodeBox').value = sData.code || '';
  }
}

$('gsForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('gsMsg').innerHTML = '';
  const res = await apiFetch('/api/admin/google-sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sheetId: $('gsSheetId').value.trim(),
      driveFolderId: $('gsDriveId').value.trim(),
      appsScriptUrl: $('gsScriptUrl').value.trim(),
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    $('gsMsg').innerHTML = `<div class="form-msg err">${esc(data.error || 'Failed to save')}</div>`;
  } else if (data.ping?.synced) {
    $('gsMsg').innerHTML = '<div class="form-msg ok">Connected! Google Sheet &amp; Drive folder verified.</div>';
  } else if (data.ping?.error) {
    $('gsMsg').innerHTML = `<div class="form-msg err">Saved, but connection check returned: ${esc(data.ping.error)}</div>`;
  } else {
    $('gsMsg').innerHTML = '<div class="form-msg ok">Saved settings! Paste Apps Script URL to activate live sync.</div>';
  }
  loadGoogleSyncSettings();
});

$('gsSyncAllBtn').addEventListener('click', async () => {
  $('gsMsg').innerHTML = '';
  const btn = $('gsSyncAllBtn');
  btn.disabled = true;
  btn.textContent = 'Syncing all records...';
  try {
    const res = await apiFetch('/api/admin/google-sync/all', { method: 'POST' });
    const data = await res.json();
    if (!res.ok) {
      $('gsMsg').innerHTML = `<div class="form-msg err">${esc(data.error || 'Sync failed')}</div>`;
    } else {
      $('gsMsg').innerHTML = `<div class="form-msg ok">Sync finished! Synced: ${data.synced}, Failed: ${data.failed}</div>`;
      loadAllAdmin();
    }
  } finally {
    btn.disabled = false;
    btn.textContent = 'Push All Existing Data to Sheet Now';
  }
});

$('gsCopyCodeBtn').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('gsCodeBox').value);
    $('gsCopyCodeBtn').textContent = 'Copied!';
    setTimeout(() => ($('gsCopyCodeBtn').textContent = 'Copy Apps Script Code'), 1500);
  } catch {
    $('gsCodeBox').select();
  }
});

window.loadBusinessModules = function () {
  loadAdminOverview();
  loadAdminExpenses();
  loadAdminSales();
  loadAdminOperations();
  loadAdminEmployees();
  loadGoogleSyncSettings();
};
