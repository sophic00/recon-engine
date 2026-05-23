/* ----------------------------------------------------
   KOINX RECONCILIATION ENGINE - CLIENT SIDE APPLICATION
   Manages API calls, history logs, Chart.js & data tables
   ---------------------------------------------------- */

document.addEventListener('DOMContentLoaded', () => {
  // Config Sliders
  const timeSlider = document.getElementById('timestampTolerance');
  const timeVal = document.getElementById('timeToleranceVal');
  const qtySlider = document.getElementById('quantityTolerance');
  const qtyVal = document.getElementById('qtyToleranceVal');

  // File Upload Elements
  const userFile = document.getElementById('userFile');
  const exchangeFile = document.getElementById('exchangeFile');
  const userInfo = document.getElementById('userInfo');
  const exchangeInfo = document.getElementById('exchangeInfo');
  
  // Forms & Buttons
  const reconForm = document.getElementById('reconForm');
  const btnReconcile = document.getElementById('btnReconcile');
  const btnUseDefault = document.getElementById('btnUseDefault');
  const btnDownloadCSV = document.getElementById('btnDownloadCSV');
  
  // Dashboard Metrics
  const runStatusBadge = document.getElementById('runStatusBadge');
  const cntMatched = document.getElementById('cntMatched');
  const cntConflicting = document.getElementById('cntConflicting');
  const cntUnmatchedUser = document.getElementById('cntUnmatchedUser');
  const cntUnmatchedExchange = document.getElementById('cntUnmatchedExchange');

  // Audit Metrics
  const audUserTotal = document.getElementById('audUserTotal');
  const audUserValid = document.getElementById('audUserValid');
  const audUserInvalid = document.getElementById('audUserInvalid');
  const audExTotal = document.getElementById('audExTotal');
  const audExValid = document.getElementById('audExValid');
  const audExInvalid = document.getElementById('audExInvalid');

  // Lists & Tables
  const historyList = document.getElementById('historyList');
  const resultsTableBody = document.getElementById('resultsTableBody');
  const resultSearch = document.getElementById('resultSearch');
  const tabSelectors = document.getElementById('tabSelectors');
  
  // Tab Counter Counters
  const tabCountAll = document.getElementById('tabCountAll');
  const tabCountMatched = document.getElementById('tabCountMatched');
  const tabCountConflicting = document.getElementById('tabCountConflicting');
  const tabCountUserOnly = document.getElementById('tabCountUserOnly');
  const tabCountExchOnly = document.getElementById('tabCountExchOnly');

  // Local state variables
  let currentRunId = null;
  let allReportResults = []; // stores full reconciliation result set
  let currentTab = 'all';
  let searchQuery = '';
  let doughnutChart = null;

  // --------------------------------------------------
  // 1. DYNAMIC CONFIG SLIDERS
  // --------------------------------------------------
  timeSlider.addEventListener('input', (e) => {
    timeVal.textContent = `${e.target.value} seconds`;
  });

  qtySlider.addEventListener('input', (e) => {
    qtyVal.textContent = `${e.target.value} %`;
  });

  // --------------------------------------------------
  // 2. FILE SELECTION UI
  // --------------------------------------------------
  userFile.addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
      userInfo.textContent = e.target.files[0].name;
      userInfo.style.display = 'inline-block';
    } else {
      userInfo.style.display = 'none';
    }
  });

  exchangeFile.addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
      exchangeInfo.textContent = e.target.files[0].name;
      exchangeInfo.style.display = 'inline-block';
    } else {
      exchangeInfo.style.display = 'none';
    }
  });

  // --------------------------------------------------
  // 3. CHART RUNNER (CHART.JS)
  // --------------------------------------------------
  const updateChart = (matched, conflicting, unmatchedUser, unmatchedExchange) => {
    const ctx = document.getElementById('reconciliationChart').getContext('2d');
    
    const chartData = {
      labels: ['Matched', 'Conflicting', 'Unmatched User', 'Unmatched Exchange'],
      datasets: [{
        data: [matched, conflicting, unmatchedUser, unmatchedExchange],
        backgroundColor: [
          '#10b981', // green
          '#f59e0b', // orange
          '#ef4444', // red
          '#3b82f6'  // blue
        ],
        borderWidth: 1,
        borderColor: '#1e1b4b'
      }]
    };

    if (doughnutChart) {
      doughnutChart.destroy();
    }

    doughnutChart = new Chart(ctx, {
      type: 'doughnut',
      data: chartData,
      options: {
        responsive: true,
        plugins: {
          legend: {
            position: 'right',
            labels: {
              color: '#d1d5db',
              font: {
                family: 'Plus Jakarta Sans',
                size: 11
              }
            }
          }
        },
        cutout: '65%'
      }
    });
  };

  // --------------------------------------------------
  // 4. INGESTION & RUN HISTORY
  // --------------------------------------------------
  const loadHistory = async () => {
    try {
      const res = await fetch('/runs');
      if (!res.ok) throw new Error('Failed to fetch run history');
      
      const runs = await res.json();
      historyList.innerHTML = '';

      if (runs.length === 0) {
        historyList.innerHTML = '<li class="history-empty">No historical runs found.</li>';
        return;
      }

      runs.forEach(run => {
        const item = document.createElement('li');
        item.className = `history-item ${run._id === currentRunId ? 'active' : ''}`;
        item.setAttribute('data-id', run._id);
        
        const dateStr = new Date(run.createdAt).toLocaleString();
        const totalRows = (run.summary?.totalUserRows || 0) + (run.summary?.totalExchangeRows || 0);

        item.innerHTML = `
          <div class="run-info">
            <span class="run-time">${dateStr}</span>
            <span class="run-meta">Tolerances: ±${run.config.timestampToleranceSeconds}s / ±${run.config.quantityTolerancePct}% (${totalRows} rows)</span>
          </div>
          <span class="pill-badge ${run.status === 'completed' ? 'pill-green' : (run.status === 'processing' ? 'pill-purple' : 'pill-red')}">${run.status}</span>
        `;

        item.addEventListener('click', () => {
          document.querySelectorAll('.history-item').forEach(i => i.classList.remove('active'));
          item.classList.add('active');
          loadRunReport(run._id);
        });

        historyList.appendChild(item);
      });

    } catch (err) {
      console.error(err);
      historyList.innerHTML = '<li class="history-empty text-red">Failed to load history</li>';
    }
  };

  // Load detailed reconciliation report for a single run
  const loadRunReport = async (runId) => {
    currentRunId = runId;
    btnDownloadCSV.disabled = false;
    runStatusBadge.textContent = 'Loading...';
    runStatusBadge.className = 'pill-badge pill-purple';

    try {
      const res = await fetch(`/report/${runId}`);
      if (!res.ok) throw new Error('Failed to load report');

      const data = await res.json();
      const run = data.run;
      allReportResults = data.results;

      // Update Header Badge
      runStatusBadge.textContent = run.status;
      runStatusBadge.className = `pill-badge ${run.status === 'completed' ? 'pill-green' : 'pill-red'}`;

      // Update counters
      cntMatched.textContent = run.summary.matchedCount;
      cntConflicting.textContent = run.summary.conflictingCount;
      cntUnmatchedUser.textContent = run.summary.unmatchedUserCount;
      cntUnmatchedExchange.textContent = run.summary.unmatchedExchangeCount;

      // Update Data Quality counters
      audUserTotal.textContent = run.summary.totalUserRows;
      audUserValid.textContent = run.summary.validUserRows;
      audUserInvalid.textContent = run.summary.invalidUserRows;
      audExTotal.textContent = run.summary.totalExchangeRows;
      audExValid.textContent = run.summary.validExchangeRows;
      audExInvalid.textContent = run.summary.invalidExchangeRows;

      // Update tolerances displays in slider
      timeSlider.value = run.config.timestampToleranceSeconds;
      timeVal.textContent = `${run.config.timestampToleranceSeconds} seconds`;
      qtySlider.value = run.config.quantityTolerancePct;
      qtyVal.textContent = `${run.config.quantityTolerancePct} %`;

      // Update ratio chart
      updateChart(
        run.summary.matchedCount,
        run.summary.conflictingCount,
        run.summary.unmatchedUserCount,
        run.summary.unmatchedExchangeCount
      );

      // Refresh Table
      updateTableFilterAndCounts();

    } catch (err) {
      console.error(err);
      alert('Error loading run report: ' + err.message);
    }
  };

  // --------------------------------------------------
  // 5. TABLE SEARCH & FILTERING LOGIC
  // --------------------------------------------------
  const updateTableFilterAndCounts = () => {
    // 1. Calculate count totals for each filter tab based on allReportResults
    const counts = {
      all: allReportResults.length,
      matched: allReportResults.filter(r => r.status === 'matched').length,
      conflicting: allReportResults.filter(r => r.status === 'conflicting').length,
      unmatched_user: allReportResults.filter(r => r.status === 'unmatched_user').length,
      unmatched_exchange: allReportResults.filter(r => r.status === 'unmatched_exchange').length
    };

    tabCountAll.textContent = counts.all;
    tabCountMatched.textContent = counts.matched;
    tabCountConflicting.textContent = counts.conflicting;
    tabCountUserOnly.textContent = counts.unmatched_user;
    tabCountExchOnly.textContent = counts.unmatched_exchange;

    // 2. Filter results based on current tab and search query
    let filtered = allReportResults;
    
    if (currentTab !== 'all') {
      filtered = filtered.filter(r => r.status === currentTab);
    }

    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      filtered = filtered.filter(r => {
        const u = r.userTransactionId;
        const e = r.exchangeTransactionId;
        
        return (
          r.reason.toLowerCase().includes(q) ||
          r.status.toLowerCase().includes(q) ||
          (u && u.transactionId.toLowerCase().includes(q)) ||
          (u && u.asset.toLowerCase().includes(q)) ||
          (u && u.type.toLowerCase().includes(q)) ||
          (u && u.note && u.note.toLowerCase().includes(q)) ||
          (e && e.transactionId.toLowerCase().includes(q)) ||
          (e && e.asset.toLowerCase().includes(q)) ||
          (e && e.type.toLowerCase().includes(q)) ||
          (e && e.note && e.note.toLowerCase().includes(q))
        );
      });
    }

    // 3. Render filtered rows into the table
    resultsTableBody.innerHTML = '';
    
    if (filtered.length === 0) {
      resultsTableBody.innerHTML = `
        <tr>
          <td colspan="8" class="table-empty">No records match your filter criteria.</td>
        </tr>
      `;
      return;
    }

    filtered.forEach(row => {
      const tr = document.createElement('tr');
      const u = row.userTransactionId;
      const e = row.exchangeTransactionId;
      
      // Status Badge
      let statusBadge = '';
      if (row.status === 'matched') {
        statusBadge = '<span class="status-badge badge-matched"><i class="fa-solid fa-circle-check"></i> Matched</span>';
      } else if (row.status === 'conflicting') {
        statusBadge = '<span class="status-badge badge-conflicting"><i class="fa-solid fa-triangle-exclamation"></i> Conflict</span>';
      } else if (row.status === 'unmatched_user') {
        statusBadge = '<span class="status-badge badge-unmatched-user"><i class="fa-solid fa-user-slash"></i> User Only</span>';
      } else {
        statusBadge = '<span class="status-badge badge-unmatched-exchange"><i class="fa-solid fa-building-circle-xmark"></i> Exch Only</span>';
      }

      // User columns
      let userTxDetails = '<span class="color-text-muted">-</span>';
      let userTypeCol = '-';
      let userAssetCol = '-';
      let userQtyCol = '-';
      if (u) {
        const uTimeStr = u.rawTimestamp || (u.timestamp ? new Date(u.timestamp).toLocaleString() : '');
        userTxDetails = `
          <div class="cell-tx">
            <span class="tx-id">${u.transactionId}</span>
            <span class="tx-time">${uTimeStr}</span>
          </div>
        `;
        const typeClass = u.type.toLowerCase();
        userTypeCol = `<span class="cell-type ${typeClass}">${u.type}</span>`;
        userAssetCol = `<span class="cell-asset">${u.asset}</span>`;
        
        // Highlight in red if quantity is invalid (negative or non-numeric)
        const qtyClass = u.isValid ? '' : 'text-red';
        userQtyCol = `<span class="cell-qty ${qtyClass}">${u.rawQuantity || u.quantity}</span>`;
      }

      // Exchange columns
      let exchangeTxDetails = '<span class="color-text-muted">-</span>';
      let exchangeQtyCol = '-';
      if (e) {
        const eTimeStr = e.rawTimestamp || (e.timestamp ? new Date(e.timestamp).toLocaleString() : '');
        exchangeTxDetails = `
          <div class="cell-tx">
            <span class="tx-id">${e.transactionId}</span>
            <span class="tx-time">${eTimeStr}</span>
          </div>
        `;
        // Highlighting in red if quantity is invalid
        const qtyClass = e.isValid ? '' : 'text-red';
        exchangeQtyCol = `<span class="cell-qty ${qtyClass}">${e.rawQuantity || e.quantity}</span>`;
      }

      // Reconciliation Reason / Notes
      const isIngestionIssue = row.reason.includes('Ingestion Flagged') || row.reason.includes('Data quality');
      const reasonClass = isIngestionIssue ? 'text-red font-semibold' : '';
      const finalReason = `
        <div class="cell-reason ${reasonClass}">
          ${row.reason}
          ${u && u.note ? `<div class="field-desc font-italic">Note: "${u.note}"</div>` : ''}
        </div>
      `;

      tr.innerHTML = `
        <td>${statusBadge}</td>
        <td>${userTxDetails}</td>
        <td>${userTypeCol}</td>
        <td>${userAssetCol}</td>
        <td>${userQtyCol}</td>
        <td>${exchangeQtyCol}</td>
        <td>${exchangeTxDetails}</td>
        <td>${finalReason}</td>
      `;

      resultsTableBody.appendChild(tr);
    });
  };

  // Search input handling
  resultSearch.addEventListener('input', (e) => {
    searchQuery = e.target.value;
    updateTableFilterAndCounts();
  });

  // Tab clicking
  tabSelectors.addEventListener('click', (e) => {
    const btn = e.target.closest('.tab-btn');
    if (!btn) return;

    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    
    currentTab = btn.getAttribute('data-tab');
    updateTableFilterAndCounts();
  });

  // --------------------------------------------------
  // 6. TRIGGER RECONCILIATION ACTIONS
  // --------------------------------------------------
  
  // Reconcile function helper
  const performReconciliation = async (formData = null) => {
    btnReconcile.classList.add('loading');
    btnDownloadCSV.disabled = true;
    runStatusBadge.textContent = 'Processing...';
    runStatusBadge.className = 'pill-badge pill-purple';

    try {
      let response;
      if (formData) {
        // Upload Custom Files (Multipart)
        response = await fetch('/reconcile', {
          method: 'POST',
          body: formData
        });
      } else {
        // Use Default Preloaded Sample Files (JSON)
        const params = {
          timestampTolerance: timeSlider.value,
          quantityTolerance: qtySlider.value
        };
        response = await fetch('/reconcile', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(params)
        });
      }

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.details || errorData.error || 'Reconciliation request failed');
      }

      const result = await response.json();
      
      // Reload history log list
      await loadHistory();

      // Load newly completed run details
      await loadRunReport(result.runId);

    } catch (err) {
      console.error(err);
      alert('Reconciliation run failed: ' + err.message);
      runStatusBadge.textContent = 'Failed';
      runStatusBadge.className = 'pill-badge pill-red';
    } finally {
      btnReconcile.classList.remove('loading');
    }
  };

  // Submit custom files form
  reconForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    
    // Check if user uploaded files
    if (userFile.files.length === 0 || exchangeFile.files.length === 0) {
      alert('Please select both User and Exchange CSV files, or click "Use Default Samples" to reconcile our preloaded datasets.');
      return;
    }

    const formData = new FormData();
    formData.append('userFile', userFile.files[0]);
    formData.append('exchangeFile', exchangeFile.files[0]);
    formData.append('timestampTolerance', timeSlider.value);
    formData.append('quantityTolerance', qtySlider.value);

    await performReconciliation(formData);
  });

  // Use preloaded default CSV files
  btnUseDefault.addEventListener('click', async () => {
    // Clear custom file selectors
    userFile.value = '';
    exchangeFile.value = '';
    userInfo.style.display = 'none';
    exchangeInfo.style.display = 'none';

    await performReconciliation(null);
  });

  // --------------------------------------------------
  // 7. DOWNLOAD REPORT AS CSV
  // --------------------------------------------------
  btnDownloadCSV.addEventListener('click', () => {
    if (!currentRunId) return;
    // Direct URL navigation for attachment downloads
    window.location.href = `/report/${currentRunId}?format=csv`;
  });

  // --------------------------------------------------
  // 8. ONLOAD INITIALIZATION
  // --------------------------------------------------
  const initializeDashboard = async () => {
    // Initialize standard chart representation
    updateChart(0, 0, 0, 0);
    
    // Load historical entries
    await loadHistory();

    // Auto-select latest run if it exists
    const latestItem = historyList.querySelector('.history-item');
    if (latestItem) {
      latestItem.click();
    }
  };

  initializeDashboard();
});
