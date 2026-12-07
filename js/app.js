/**
 * TiffinTrack - Main UI Controller
 */
(function (global) {
  'use strict';

  const Store = global.MessStore;
  const Logic = global.MessLogic;

  let state = Store.loadState();
  let currentTab = 'dashboard';
  let calendarYear = new Date().getFullYear();
  let calendarMonth = new Date().getMonth();

  // Modal working state
  let editingDateISO = null;
  let dayDraft = null;
  let messFormMode = 'create'; // 'create' | 'edit' | 'continue' | 'switch'
  let latestReportText = '';
  let toastTimer = null;

  function $(id) {
    return document.getElementById(id);
  }

  function escapeHTML(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(message) {
    const toast = $('toast');
    toast.textContent = message;
    toast.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.add('hidden');
    }, 2600);
  }

  function persist() {
    Store.saveState(state);
  }

  /* ---------------- Theme Management ---------------- */
  function getEffectiveTheme() {
    if (state.settings.theme === 'dark' || state.settings.theme === 'light') {
      return state.settings.theme;
    }
    return global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  }

  function applyTheme() {
    const pref = state.settings.theme;
    const root = document.documentElement;
    if (pref === 'light' || pref === 'dark') {
      root.setAttribute('data-theme', pref);
    } else {
      root.removeAttribute('data-theme');
    }

    const effective = getEffectiveTheme();
    $('theme-icon-sun').classList.toggle('hidden', effective !== 'dark');
    $('theme-icon-moon').classList.toggle('hidden', effective === 'dark');

    document.querySelectorAll('#settings-theme-control .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.themeChoice === pref);
    });
  }

  function setTheme(themeChoice) {
    state.settings.theme = themeChoice;
    persist();
    applyTheme();
  }

  /* ---------------- Navigation & Rendering ---------------- */
  function syncCalendarToActiveCycle() {
    if (!state.activeCycle) return;
    const today = Store.todayISO();
    const end = Logic.getCycleEndDate(state.activeCycle);
    const targetISO =
      today >= state.activeCycle.startDate && today <= end
        ? today
        : state.activeCycle.startDate;
    const dt = Logic.parseISO(targetISO);
    calendarYear = dt.getFullYear();
    calendarMonth = dt.getMonth();
  }

  function switchTab(tab) {
    currentTab = tab;
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      const isActive = btn.dataset.tab === tab;
      btn.classList.toggle('active', isActive);
      if (isActive) {
        btn.setAttribute('aria-current', 'page');
      } else {
        btn.removeAttribute('aria-current');
      }
    });
    render();
  }

  function renderHeader(stats) {
    const sub = $('header-subtitle');
    if (state.activeCycle && stats) {
      sub.textContent = `${state.activeCycle.messName} · ${Logic.formatShortDate(stats.startDate)}–${Logic.formatShortDate(stats.endDate)}`;
    } else {
      sub.textContent = 'Offline Mess Leave Tracker';
    }
  }

  function render() {
    applyTheme();

    const cycle = state.activeCycle;
    const stats = cycle ? Logic.computeCycleStats(cycle, Store.todayISO()) : null;
    renderHeader(stats);

    const viewOnboarding = $('view-onboarding');
    const viewDash = $('view-dashboard');
    const viewHist = $('view-history');
    const viewSettings = $('view-settings');

    viewOnboarding.classList.add('hidden');
    viewDash.classList.add('hidden');
    viewHist.classList.add('hidden');
    viewSettings.classList.add('hidden');

    if (currentTab === 'settings') {
      viewSettings.classList.remove('hidden');
      return;
    }

    if (!cycle) {
      if (currentTab === 'history' && state.history.length > 0) {
        viewHist.classList.remove('hidden');
        renderHistoryTab(null, null);
      } else {
        viewOnboarding.classList.remove('hidden');
      }
      return;
    }

    if (currentTab === 'dashboard') {
      viewDash.classList.remove('hidden');
      renderDashboard(cycle, stats);
    } else if (currentTab === 'history') {
      viewHist.classList.remove('hidden');
      renderHistoryTab(cycle, stats);
    }
  }

  /* ---------------- Dashboard View ---------------- */
  function renderDashboard(cycle, stats) {
    const today = Store.todayISO();
    const inCycle = today >= stats.startDate && today <= stats.endDate;

    // Due Alert Banner
    const alertBanner = $('due-alert-banner');
    if (stats.dueAlert.level !== 'ok') {
      alertBanner.classList.remove('hidden', 'is-overdue');
      if (stats.dueAlert.level === 'overdue') {
        alertBanner.classList.add('is-overdue');
      }
      alertBanner.innerHTML = `
        <div>
          <strong>${escapeHTML(stats.dueAlert.label)}</strong>
          <span>Effective due date: ${escapeHTML(Logic.formatMediumDate(stats.dueAlert.effectivePaymentDate))}</span>
        </div>
        <button type="button" class="btn btn-sm btn-primary" id="btn-banner-transition">Renew / Switch</button>
      `;
      $('btn-banner-transition').addEventListener('click', openTransitionDialog);
    } else {
      alertBanner.classList.add('hidden');
    }

    // Today's Card
    $('today-date-title').textContent = Logic.formatWeekdayDate(today);
    const outsideNotice = $('today-outside-notice');
    const slotGrid = $('today-slot-grid');
    const quickChips = document.querySelector('#today-card .quick-row-actions');
    const overallBadge = $('today-overall-badge');

    if (!inCycle) {
      outsideNotice.classList.remove('hidden');
      outsideNotice.innerHTML = `Today (${escapeHTML(Logic.formatShortDate(today))}) is outside the active cycle (${escapeHTML(Logic.formatShortDate(stats.startDate))} – ${escapeHTML(Logic.formatShortDate(stats.endDate))}). Use the calendar below to edit cycle dates or start a new cycle.`;
      slotGrid.classList.add('hidden');
      quickChips.classList.add('hidden');
      overallBadge.className = 'status-badge badge-holiday';
      overallBadge.textContent = 'Outside Cycle';
    } else {
      outsideNotice.classList.add('hidden');
      slotGrid.classList.remove('hidden');
      quickChips.classList.remove('hidden');

      const dayStatus = Logic.getDayStatus(cycle, today);
      applyTodaySlotUI('btn-today-afternoon', 'today-afternoon-pill', dayStatus.afternoon, dayStatus.isHoliday);
      applyTodaySlotUI('btn-today-night', 'today-night-pill', dayStatus.night, dayStatus.isHoliday);

      if (dayStatus.kind === 'holiday') {
        overallBadge.className = 'status-badge badge-holiday';
        overallBadge.textContent = 'Mess Holiday';
      } else if (dayStatus.kind === 'full-leave') {
        overallBadge.className = 'status-badge badge-leave';
        overallBadge.textContent = 'Full-Day Leave';
      } else if (dayStatus.kind === 'partial-leave') {
        overallBadge.className = 'status-badge badge-partial';
        overallBadge.textContent = '1 Slot Leave';
      } else {
        overallBadge.className = 'status-badge badge-present';
        overallBadge.textContent = 'Auto-Present';
      }

      $('btn-today-holiday').classList.toggle('active', dayStatus.isHoliday);
      $('btn-today-full-leave').classList.toggle('active', dayStatus.kind === 'full-leave');
      $('btn-today-both-present').classList.toggle('active', dayStatus.kind === 'present');
    }

    // Real-Time Counters
    $('stat-present').textContent = `${stats.presentTiffins} / ${stats.totalCycleTiffins}`;
    const pct = stats.totalCycleTiffins > 0
      ? Math.min(100, Math.round((stats.presentTiffins / stats.totalCycleTiffins) * 100))
      : 0;
    $('stat-present-bar').style.width = `${pct}%`;
    $('stat-present-sub').textContent = `${pct}% of cycle · ${stats.elapsedDays}/${stats.totalCycleDays} days elapsed`;

    $('stat-leaves').textContent = String(stats.totalLeaveTiffins);
    $('stat-leaves-sub').textContent = `${stats.afternoonLeaves} Afternoon · ${stats.nightLeaves} Night`;
    $('stat-holidays-sub').textContent = `${stats.holidayDays} mess holiday${stats.holidayDays === 1 ? '' : 's'}`;

    $('stat-remaining').textContent = `${stats.remainingDays} day${stats.remainingDays === 1 ? '' : 's'}`;
    $('stat-remaining-tiffins').textContent = `${stats.remainingTiffins} tiffins left`;

    if (cycle.leaveRule === 'extend') {
      $('stat-billing-label').textContent = 'Extended Due Date';
      $('stat-billing-value').textContent = `+${stats.extraDaysExtended} day${stats.extraDaysExtended === 1 ? '' : 's'}`;
      $('stat-billing-sub').textContent =
        `Due ${Logic.formatShortDate(stats.extendedPaymentDate)}` +
        (stats.remainderTiffinCredits > 0 ? ` (+${stats.remainderTiffinCredits} tiffin credit)` : '');
    } else {
      $('stat-billing-label').textContent = 'Leave Savings';
      $('stat-billing-value').textContent = Logic.formatCurrency(stats.deductionAmount);
      $('stat-billing-sub').textContent = `Net payable: ${Logic.formatCurrency(stats.netPayable)}`;
    }

    // Billing Insight Card
    const paySummary = Logic.computePaymentSummary(cycle, stats);
    $('billing-mess-name').textContent = `${cycle.messName} (${cycle.ownerName})`;
    const payBadge = $('billing-payment-badge');
    payBadge.textContent = cycle.paymentStatus;
    payBadge.className = 'status-badge ' + (
      cycle.paymentStatus === 'Paid'
        ? 'badge-present'
        : cycle.paymentStatus === 'Partial'
          ? 'badge-partial'
          : 'badge-leave'
    );

    const rows = [];
    rows.push(['Plan & Fixed Fee', `${Logic.PLAN_LABELS[cycle.planType]} · ${Logic.formatCurrency(paySummary.fixedAmount)}`]);
    rows.push(['Cycle Window', `${Logic.formatShortDate(stats.startDate)} – ${Logic.formatShortDate(stats.endDate)} (${stats.totalCycleDays} days)`]);
    if (cycle.leaveRule === 'extend') {
      rows.push(['Original Due Date', Logic.formatMediumDate(cycle.paymentDate)]);
      rows.push([
        'Leave Extension',
        `+${stats.extraDaysExtended} day${stats.extraDaysExtended === 1 ? '' : 's'} (${cycle.tiffinPerExtraDay} leaves = +1 day)` +
          (stats.remainderTiffinCredits > 0 ? ` · ${stats.remainderTiffinCredits} tiffin credit` : ''),
      ]);
      rows.push(['Extended Payment Date', Logic.formatMediumDate(stats.extendedPaymentDate)]);
      if (paySummary.appliedLeaveDeduction > 0) {
        rows.push(['Leave Minus', `-${Logic.formatCurrency(paySummary.appliedLeaveDeduction)}`]);
        rows.push(['Amount After Leave', Logic.formatCurrency(paySummary.amountAfterLeave)]);
      }
    } else {
      rows.push(['Per-Tiffin Rate', `${Logic.formatCurrency(stats.perTiffinRate)} / tiffin`]);
      rows.push(['Leave Minus', `-${Logic.formatCurrency(paySummary.appliedLeaveDeduction)}`]);
      rows.push(['Amount After Leave', Logic.formatCurrency(paySummary.amountAfterLeave)]);
    }
    rows.push(['Paid Amount', Logic.formatCurrency(paySummary.totalPaid)]);
    rows.push(['Balance Due', paySummary.balanceDue > 0 ? Logic.formatCurrency(paySummary.balanceDue) : 'Settled (₹0)']);

    $('billing-insight-details').innerHTML = rows
      .map(
        ([k, v]) => `<div class="insight-row"><span>${escapeHTML(k)}</span><strong>${escapeHTML(v)}</strong></div>`
      )
      .join('');

    // Calendar
    renderCalendar(cycle, stats);
  }

  function applyTodaySlotUI(btnId, pillId, slotState, isHoliday) {
    const btn = $(btnId);
    const pill = $(pillId);
    btn.classList.remove('is-leave', 'is-holiday', 'is-disabled');

    if (slotState === 'disabled') {
      btn.classList.add('is-disabled');
      btn.disabled = true;
      pill.textContent = 'Not in Plan';
      btn.querySelector('.slot-hint').textContent = 'Excluded by plan';
    } else if (isHoliday) {
      btn.classList.add('is-holiday');
      btn.disabled = false;
      pill.textContent = 'Holiday';
      btn.querySelector('.slot-hint').textContent = 'Mess closed (tap to override)';
    } else if (slotState === 'leave') {
      btn.classList.add('is-leave');
      btn.disabled = false;
      pill.textContent = 'Leave';
      btn.querySelector('.slot-hint').textContent = 'Tap to mark Present';
    } else {
      btn.disabled = false;
      pill.textContent = 'Present';
      btn.querySelector('.slot-hint').textContent = 'Tap to mark Leave';
    }
  }

  function renderCalendar(cycle, stats) {
    $('cal-month-label').textContent = Logic.formatMonthYear(calendarYear, calendarMonth);
    $('cal-cycle-range').textContent = `Cycle: ${Logic.formatShortDate(stats.startDate)} – ${Logic.formatShortDate(stats.endDate)}`;

    const grid = $('calendar-grid');
    grid.innerHTML = '';

    const today = Store.todayISO();
    const activeSlots = Logic.getActiveSlots(cycle.planType);
    const cells = Logic.getMonthCalendarCells(calendarYear, calendarMonth);

    cells.forEach((cell) => {
      if (!cell) {
        const empty = document.createElement('div');
        empty.className = 'cal-cell-empty';
        empty.setAttribute('aria-hidden', 'true');
        grid.appendChild(empty);
        return;
      }

      const inCycle = cell.iso >= stats.startDate && cell.iso <= stats.endDate;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cal-day';

      const numSpan = document.createElement('span');
      numSpan.className = 'cal-day-num';
      numSpan.textContent = String(cell.day);
      btn.appendChild(numSpan);

      if (cell.iso === today) {
        btn.classList.add('is-today');
      }

      if (!inCycle) {
        btn.classList.add('outside-cycle');
        btn.disabled = true;
        btn.setAttribute('aria-label', `${Logic.formatMediumDate(cell.iso)} (outside active cycle)`);
      } else {
        btn.classList.add('in-cycle');
        const st = Logic.getDayStatus(cycle, cell.iso);
        const isFuture = cell.iso > today;
        if (isFuture) btn.classList.add('is-future');

        if (st.kind === 'holiday') btn.classList.add('status-holiday');
        else if (st.kind === 'full-leave') btn.classList.add('status-full');
        else if (st.kind === 'partial-leave') btn.classList.add('status-partial');
        else btn.classList.add('status-present');

        const slotsWrap = document.createElement('div');
        slotsWrap.className = 'cal-slots';

        if (activeSlots.includes('afternoon')) {
          const a = document.createElement('span');
          a.className = 'slot-mini';
          if (st.isHoliday) a.classList.add('is-holiday');
          else if (st.afternoon === 'leave') a.classList.add('is-leave');
          a.textContent = 'A';
          slotsWrap.appendChild(a);
        }

        if (activeSlots.includes('night')) {
          const n = document.createElement('span');
          n.className = 'slot-mini';
          if (st.isHoliday) n.classList.add('is-holiday');
          else if (st.night === 'leave') n.classList.add('is-leave');
          n.textContent = 'N';
          slotsWrap.appendChild(n);
        }

        btn.appendChild(slotsWrap);
        btn.setAttribute('aria-label', `${Logic.formatMediumDate(cell.iso)}: ${st.kind}. Tap to edit.`);
        btn.addEventListener('click', () => openDayEditor(cell.iso));
      }

      grid.appendChild(btn);
    });
  }

  /* ---------------- History & Billing Tab ---------------- */
  function renderHistoryTab(cycle, stats) {
    const profileCard = $('active-mess-profile-card');
    const paymentCard = $('payment-records-card');
    if (!cycle) {
      profileCard.classList.add('hidden');
      paymentCard.classList.add('hidden');
    } else {
      profileCard.classList.remove('hidden');
      paymentCard.classList.remove('hidden');
      const paySummary = Logic.computePaymentSummary(cycle, stats);

      $('profile-mess-name').textContent = cycle.messName;
      $('profile-owner-name').textContent = `Owner: ${cycle.ownerName}${cycle.ownerPhone ? ` · ${cycle.ownerPhone}` : ''}`;

      const callLink = $('link-call-owner');
      const waLink = $('link-wa-owner');
      const telHref = Logic.buildTelLink(cycle.ownerPhone);
      if (telHref) {
        callLink.href = telHref;
        callLink.classList.remove('is-disabled');
        waLink.href = Logic.buildWhatsAppLink(cycle.ownerPhone, '');
        waLink.classList.remove('is-disabled');
      } else {
        callLink.href = '#';
        callLink.classList.add('is-disabled');
        waLink.href = '#';
        waLink.classList.add('is-disabled');
      }

      const details = [
        ['Fixed Amount', Logic.formatCurrency(paySummary.fixedAmount)],
        ['Plan Type', Logic.PLAN_LABELS[cycle.planType]],
        ['Mess Start Date', Logic.formatMediumDate(cycle.startDate)],
        [
          cycle.leaveRule === 'extend' ? 'Extended Due Date' : 'Payment Due Date',
          Logic.formatMediumDate(stats.effectivePaymentDate),
        ],
        [
          'Leave Rule',
          cycle.leaveRule === 'extend'
            ? `Extend End Date (+${stats.extraDaysExtended}d)`
            : `Per-Tiffin Deduction (-${Logic.formatCurrency(stats.deductionAmount)})`,
        ],
        [
          'Amount After Leave',
          `${Logic.formatCurrency(paySummary.amountAfterLeave)} (Paid: ${Logic.formatCurrency(paySummary.totalPaid)})`,
        ],
      ];

      $('profile-details-list').innerHTML = details
        .map(
          ([label, val]) =>
            `<div class="detail-item"><span class="detail-label">${escapeHTML(label)}</span><span class="detail-val">${escapeHTML(val)}</span></div>`
        )
        .join('');

      document.querySelectorAll('#active-mess-profile-card .seg-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.payStatus === cycle.paymentStatus);
      });

      // Payment Ledger Card
      const ledgerRows = [
        ['Fixed Amount', Logic.formatCurrency(paySummary.fixedAmount)],
        [
          `Leave Minus (${stats.totalLeaveTiffins} leave${stats.totalLeaveTiffins === 1 ? '' : 's'}${stats.holidayDays ? ` + ${stats.holidayDays} holiday` : ''})`,
          paySummary.appliedLeaveDeduction > 0
            ? `-${Logic.formatCurrency(paySummary.appliedLeaveDeduction)}`
            : cycle.leaveRule === 'extend' && stats.totalLeaveTiffins > 0
              ? `₹0 (Extended +${stats.extraDaysExtended}d)`
              : '₹0',
        ],
        ['Amount After Leave', Logic.formatCurrency(paySummary.amountAfterLeave)],
        ['Paid Amount', Logic.formatCurrency(paySummary.totalPaid)],
        [
          'Balance Due',
          paySummary.balanceDue > 0 ? Logic.formatCurrency(paySummary.balanceDue) : 'Settled (₹0)',
        ],
      ];

      $('payment-ledger-summary').innerHTML = ledgerRows
        .map(
          ([k, v]) => `<div class="insight-row"><span>${escapeHTML(k)}</span><strong>${escapeHTML(v)}</strong></div>`
        )
        .join('');

      const payList = $('payment-records-list');
      payList.innerHTML = '';
      if (paySummary.payments.length === 0) {
        payList.innerHTML = `<p class="muted-sm">No payment records logged yet. Tap <strong>+ Record Payment</strong> to enter your paid amount.</p>`;
      } else {
        paySummary.payments.forEach((p) => {
          const item = document.createElement('div');
          item.className = 'payment-record-item';
          const deductionPart =
            p.leaveDeduction > 0
              ? ` · Minus Leave -${Logic.formatCurrency(p.leaveDeduction)} · After Leave ${Logic.formatCurrency(p.amountAfterLeave)}`
              : '';
          const notePart = p.note ? ` · ${p.note}` : '';
          item.innerHTML = `
            <div class="payment-record-main">
              <div class="payment-record-title">
                <strong>Paid ${escapeHTML(Logic.formatCurrency(p.paidAmount))}</strong>
                <span class="pill">${escapeHTML(p.mode)}</span>
                <span class="muted-sm">${escapeHTML(Logic.formatMediumDate(p.paidDate))}</span>
              </div>
              <p class="payment-record-meta">Fixed ${escapeHTML(Logic.formatCurrency(p.fixedAmount))}${escapeHTML(deductionPart)}${escapeHTML(notePart)}</p>
            </div>
            <button type="button" class="btn-delete-pay" aria-label="Delete payment record">Delete</button>
          `;
          item.querySelector('.btn-delete-pay').addEventListener('click', () => {
            deletePaymentRecord(p.id);
          });
          payList.appendChild(item);
        });
      }
    }

    // Archive List (Read-Only)
    const count = state.history.length;
    $('history-count-pill').textContent = `${count} cycle${count === 1 ? '' : 's'}`;
    const list = $('history-list');
    list.innerHTML = '';

    if (count === 0) {
      const emptyCard = document.createElement('div');
      emptyCard.className = 'card';
      emptyCard.innerHTML = `
        <p class="muted-sm">No archived mess cycles yet. When a month ends, use <strong>Month-End Transition</strong> to archive your completed cycle and either continue or switch mess owners.</p>
      `;
      list.appendChild(emptyCard);
      return;
    }

    state.history.forEach((h) => {
      const s = h.summary || {};
      const card = document.createElement('article');
      card.className = 'history-card';

      const statusBadgeClass =
        h.paymentStatus === 'Paid'
          ? 'badge-present'
          : h.paymentStatus === 'Partial'
            ? 'badge-partial'
            : 'badge-leave';

      const missedItems = Array.isArray(s.missedDates) ? s.missedDates : [];
      const missedHtml = missedItems.length
        ? `<ul class="missed-list">${missedItems
            .map((m) => `<li>${escapeHTML(Logic.formatShortDate(m.date))}: ${escapeHTML(m.label)}${m.note ? ` — ${escapeHTML(m.note)}` : ''}</li>`)
            .join('')}</ul>`
        : `<p class="muted-sm">No leaves taken (100% attendance)</p>`;

      const fixedAmt = s.fixedAmount ?? h.monthlyFee;
      const leaveDed = s.appliedLeaveDeduction ?? (h.leaveRule === 'deduct' ? (s.deductionAmount || 0) : 0);
      const afterLeave = s.amountAfterLeave ?? Math.max(0, fixedAmt - leaveDed);
      const paidAmt = s.totalPaid ?? (h.paymentStatus === 'Paid' ? afterLeave : (h.partialPaidAmount || 0));
      const payRecords = Array.isArray(h.payments) ? h.payments : [];

      const billingSummary =
        h.leaveRule === 'extend'
          ? `Extended +${s.extraDaysExtended || 0}d (Due ${Logic.formatShortDate(h.extendedPaymentDate || h.paymentDate)})`
          : `Saved ${Logic.formatCurrency(leaveDed)} · After Leave ${Logic.formatCurrency(afterLeave)}`;

      const payRecordsHtml = payRecords.length
        ? `<ul class="missed-list">${payRecords
            .map((p) => `<li>${escapeHTML(Logic.formatShortDate(p.paidDate))}: Paid ${escapeHTML(Logic.formatCurrency(p.paidAmount))} (${escapeHTML(p.mode)})${p.note ? ` — ${escapeHTML(p.note)}` : ''}</li>`)
            .join('')}</ul>`
        : `<p class="muted-sm">Paid: ${escapeHTML(Logic.formatCurrency(paidAmt))} / ${escapeHTML(Logic.formatCurrency(afterLeave))}</p>`;

      card.innerHTML = `
        <div class="history-meta">
          <div>
            <h4>${escapeHTML(h.messName)}</h4>
            <p class="muted-sm">Owner: ${escapeHTML(h.ownerName)} · ${escapeHTML(Logic.formatShortDate(h.startDate))} – ${escapeHTML(Logic.formatShortDate(h.endDate))}</p>
          </div>
          <span class="status-badge ${statusBadgeClass}">${escapeHTML(h.paymentStatus)}</span>
        </div>

        <div class="history-stats-row">
          <div class="mini-stat">
            <span>Present</span>
            <strong>${escapeHTML(s.presentTiffins ?? 0)} / ${escapeHTML(s.totalCycleTiffins ?? 0)}</strong>
          </div>
          <div class="mini-stat">
            <span>Leaves (A/N)</span>
            <strong>${escapeHTML(s.totalLeaveTiffins ?? 0)} (${escapeHTML(s.afternoonLeaves ?? 0)}/${escapeHTML(s.nightLeaves ?? 0)})</strong>
          </div>
          <div class="mini-stat">
            <span>Paid / Net</span>
            <strong>${escapeHTML(Logic.formatCurrency(paidAmt))} / ${escapeHTML(Logic.formatCurrency(afterLeave))}</strong>
          </div>
        </div>

        <details class="history-details">
          <summary>View Attendance &amp; Payment Details</summary>
          <p class="muted-sm"><strong>Plan:</strong> ${escapeHTML(Logic.PLAN_LABELS[h.planType] || h.planType)}</p>
          <p class="muted-sm"><strong>Fixed Amount:</strong> ${escapeHTML(Logic.formatCurrency(fixedAmt))} · <strong>Leave Minus:</strong> -${escapeHTML(Logic.formatCurrency(leaveDed))} · <strong>After Leave:</strong> ${escapeHTML(Logic.formatCurrency(afterLeave))}</p>
          <p class="muted-sm"><strong>Payment Date:</strong> ${escapeHTML(Logic.formatMediumDate(h.paymentDate))}</p>
          <p class="muted-sm"><strong>Adjustment:</strong> ${escapeHTML(billingSummary)}</p>
          <p class="muted-sm"><strong>Mess Holidays:</strong> ${escapeHTML(s.holidayDays ?? 0)} day(s)</p>
          <p class="muted-sm"><strong>Payment Records:</strong></p>
          ${payRecordsHtml}
          <p class="muted-sm"><strong>Leaves Taken:</strong></p>
          ${missedHtml}
        </details>
      `;

      list.appendChild(card);
    });
  }

  /* ---------------- Attendance Editing ---------------- */
  function mutateDayEntry(dateISO, updater) {
    if (!state.activeCycle) return;
    const cycle = state.activeCycle;
    const current = cycle.entries[dateISO] || {
      afternoon: 'present',
      night: 'present',
      holiday: false,
      note: '',
    };
    const next = updater({ ...current });

    const activeSlots = Logic.getActiveSlots(cycle.planType);
    const isDefault =
      !next.holiday &&
      (!next.note || !next.note.trim()) &&
      (!activeSlots.includes('afternoon') || next.afternoon === 'present') &&
      (!activeSlots.includes('night') || next.night === 'present');

    if (isDefault) {
      delete cycle.entries[dateISO];
    } else {
      cycle.entries[dateISO] = {
        afternoon: next.afternoon === 'leave' ? 'leave' : 'present',
        night: next.night === 'leave' ? 'leave' : 'present',
        holiday: Boolean(next.holiday),
        note: (next.note || '').trim().slice(0, 140),
      };
    }
    if (Array.isArray(cycle.payments) && cycle.payments.length > 0) {
      Logic.syncCyclePaymentStatus(cycle, Logic.computeCycleStats(cycle, Store.todayISO()));
    }
    persist();
    render();
  }

  function toggleTodaySlot(slot) {
    const today = Store.todayISO();
    const cycle = state.activeCycle;
    if (!cycle) return;
    if (!Logic.getActiveSlots(cycle.planType).includes(slot)) return;

    mutateDayEntry(today, (entry) => {
      entry.holiday = false;
      entry[slot] = entry[slot] === 'leave' ? 'present' : 'leave';
      return entry;
    });
    const st = Logic.getDayStatus(cycle, today);
    const label = slot === 'afternoon' ? 'Afternoon' : 'Night';
    showToast(`Today ${label}: ${st[slot] === 'leave' ? 'Marked Leave' : 'Marked Present'}`);
  }

  function openDayEditor(dateISO) {
    const cycle = state.activeCycle;
    if (!cycle) return;
    editingDateISO = dateISO;
    const current = cycle.entries[dateISO] || {
      afternoon: 'present',
      night: 'present',
      holiday: false,
      note: '',
    };
    dayDraft = { ...current };

    $('day-modal-eyebrow').textContent = dateISO === Store.todayISO() ? 'Today' : 'Edit Date';
    $('day-modal-title').textContent = Logic.formatWeekdayDate(dateISO) + ' (' + Logic.formatMediumDate(dateISO) + ')';
    $('modal-holiday-checkbox').checked = Boolean(dayDraft.holiday);
    $('modal-day-note').value = dayDraft.note || '';

    refreshDayModalSlots();
    $('day-editor-dialog').showModal();
  }

  function refreshDayModalSlots() {
    const cycle = state.activeCycle;
    const activeSlots = Logic.getActiveSlots(cycle.planType);

    applyTodaySlotUI(
      'modal-slot-afternoon',
      'modal-afternoon-pill',
      activeSlots.includes('afternoon') ? dayDraft.afternoon : 'disabled',
      dayDraft.holiday
    );
    applyTodaySlotUI(
      'modal-slot-night',
      'modal-night-pill',
      activeSlots.includes('night') ? dayDraft.night : 'disabled',
      dayDraft.holiday
    );
  }

  /* ---------------- Mess Profile & Cycle Transition Modals ---------------- */
  function updateCyclePreviewChip() {
    const start = $('input-start-date').value;
    const pay = $('input-payment-date').value;
    const plan = $('input-plan-type').value;
    const chip = $('form-cycle-preview');
    if (!start || !pay) {
      chip.textContent = 'Select start and payment dates';
      return;
    }
    const diff = Logic.daysBetweenISO(start, pay);
    if (diff < 1) {
      chip.textContent = 'Next Payment Date must be after Start Date';
      return;
    }
    const endISO = Store.addDaysISO(pay, -1);
    const slots = plan === 'both' ? 2 : 1;
    chip.textContent = `${diff}-day cycle (${Logic.formatShortDate(start)} – ${Logic.formatShortDate(endISO)}) · ${diff * slots} tiffins`;
  }

  function updateConditionalFormFields() {
    const status = $('input-payment-status').value;
    $('partial-amount-wrap').classList.toggle('hidden', status !== 'Partial');

    const rule = $('input-leave-rule').value;
    $('tiffin-per-day-wrap').classList.toggle('hidden', rule !== 'extend');
  }

  function openMessForm(mode) {
    messFormMode = mode;
    const cycle = state.activeCycle;
    const today = Store.todayISO();

    const eyebrow = $('mess-form-eyebrow');
    const title = $('mess-form-title');
    const submitBtn = $('btn-save-mess-form');

    if (mode === 'create') {
      eyebrow.textContent = 'New Mess Setup';
      title.textContent = 'Set Up Your Mess';
      submitBtn.textContent = 'Start Tracking';
      $('input-mess-name').value = '';
      $('input-owner-name').value = '';
      $('input-owner-phone').value = '';
      $('input-monthly-fee').value = '3000';
      $('input-plan-type').value = 'both';
      $('input-start-date').value = today;
      $('input-payment-date').value = Store.addDaysISO(today, 30);
      $('input-payment-status').value = 'Pending';
      $('input-partial-amount').value = '0';
      $('input-leave-rule').value = 'extend';
      $('input-tiffin-per-day').value = '2';
    } else if (mode === 'edit' && cycle) {
      eyebrow.textContent = 'Update Active Mess';
      title.textContent = 'Edit Mess Profile';
      submitBtn.textContent = 'Save Changes';
      $('input-mess-name').value = cycle.messName;
      $('input-owner-name').value = cycle.ownerName;
      $('input-owner-phone').value = cycle.ownerPhone;
      $('input-monthly-fee').value = String(cycle.monthlyFee);
      $('input-plan-type').value = cycle.planType;
      $('input-start-date').value = cycle.startDate;
      $('input-payment-date').value = cycle.paymentDate;
      $('input-payment-status').value = cycle.paymentStatus;
      $('input-partial-amount').value = String(cycle.partialPaidAmount || 0);
      $('input-leave-rule').value = cycle.leaveRule;
      $('input-tiffin-per-day').value = String(cycle.tiffinPerExtraDay || 2);
    } else if (mode === 'continue' && cycle) {
      const stats = Logic.computeCycleStats(cycle, today);
      const nextStart = stats.effectivePaymentDate;
      eyebrow.textContent = 'Rollover Cycle';
      title.textContent = 'Continue with Current Mess';
      submitBtn.textContent = 'Archive Old & Start Cycle';
      $('input-mess-name').value = cycle.messName;
      $('input-owner-name').value = cycle.ownerName;
      $('input-owner-phone').value = cycle.ownerPhone;
      $('input-monthly-fee').value = String(cycle.monthlyFee);
      $('input-plan-type').value = cycle.planType;
      $('input-start-date').value = nextStart;
      $('input-payment-date').value = Store.addDaysISO(nextStart, 30);
      $('input-payment-status').value = 'Pending';
      $('input-partial-amount').value = '0';
      $('input-leave-rule').value = cycle.leaveRule;
      $('input-tiffin-per-day').value = String(cycle.tiffinPerExtraDay || 2);
    } else if (mode === 'switch' && cycle) {
      const stats = Logic.computeCycleStats(cycle, today);
      const nextStart = today > stats.effectivePaymentDate ? today : stats.effectivePaymentDate;
      eyebrow.textContent = 'New Mess Owner';
      title.textContent = 'Switch to New Mess Owner';
      submitBtn.textContent = 'Archive Old & Switch Mess';
      $('input-mess-name').value = '';
      $('input-owner-name').value = '';
      $('input-owner-phone').value = '';
      $('input-monthly-fee').value = String(cycle.monthlyFee);
      $('input-plan-type').value = 'both';
      $('input-start-date').value = nextStart;
      $('input-payment-date').value = Store.addDaysISO(nextStart, 30);
      $('input-payment-status').value = 'Pending';
      $('input-partial-amount').value = '0';
      $('input-leave-rule').value = 'extend';
      $('input-tiffin-per-day').value = '2';
    }

    updateConditionalFormFields();
    updateCyclePreviewChip();
    $('mess-form-dialog').showModal();
  }

  function handleMessFormSubmit(e) {
    e.preventDefault();
    const messName = $('input-mess-name').value.trim();
    const ownerName = $('input-owner-name').value.trim();
    const ownerPhone = $('input-owner-phone').value.trim();
    const monthlyFee = Number($('input-monthly-fee').value);
    const planType = $('input-plan-type').value;
    const startDate = $('input-start-date').value;
    const paymentDate = $('input-payment-date').value;
    const paymentStatus = $('input-payment-status').value;
    const partialPaidAmount = Number($('input-partial-amount').value) || 0;
    const leaveRule = $('input-leave-rule').value;
    const tiffinPerExtraDay = Math.max(1, Number($('input-tiffin-per-day').value) || (planType === 'both' ? 2 : 1));

    if (!messName || !ownerName) {
      showToast('Please enter Mess Name and Owner Name.');
      return;
    }
    if (isNaN(monthlyFee) || monthlyFee < 0) {
      showToast('Please enter a valid Monthly Fee.');
      return;
    }
    if (!startDate || !paymentDate || Logic.daysBetweenISO(startDate, paymentDate) < 1) {
      showToast('Next Payment Date must be after Mess Start Date.');
      return;
    }

    if ((messFormMode === 'continue' || messFormMode === 'switch') && state.activeCycle) {
      const prevStats = Logic.computeCycleStats(state.activeCycle, Store.todayISO());
      const archived = Logic.createArchiveRecord(state.activeCycle, prevStats);
      state.history.unshift(archived);
    }

    const preservedEntries =
      messFormMode === 'edit' && state.activeCycle ? { ...state.activeCycle.entries } : {};
    const preservedPayments =
      messFormMode === 'edit' && state.activeCycle && Array.isArray(state.activeCycle.payments)
        ? state.activeCycle.payments.map((p) => ({ ...p }))
        : [];

    state.activeCycle = Store.sanitizeCycle({
      id: messFormMode === 'edit' && state.activeCycle ? state.activeCycle.id : Store.generateId('cycle'),
      messName,
      ownerName,
      ownerPhone,
      monthlyFee,
      planType,
      startDate,
      paymentDate,
      paymentStatus,
      partialPaidAmount: paymentStatus === 'Partial' ? partialPaidAmount : 0,
      leaveRule,
      tiffinPerExtraDay,
      payments: preservedPayments,
      entries: preservedEntries,
      createdAt:
        messFormMode === 'edit' && state.activeCycle
          ? state.activeCycle.createdAt
          : new Date().toISOString(),
    });

    persist();
    syncCalendarToActiveCycle();
    $('mess-form-dialog').close();
    render();
    showToast(
      messFormMode === 'edit'
        ? 'Mess profile updated'
        : messFormMode === 'switch'
          ? 'Previous mess archived · New mess active'
          : messFormMode === 'continue'
            ? 'Previous cycle archived · Fresh cycle started'
            : 'Mess profile created!'
    );
  }

  function openTransitionDialog() {
    const cycle = state.activeCycle;
    if (!cycle) return;
    const stats = Logic.computeCycleStats(cycle, Store.todayISO());
    $('choice-current-mess-name').textContent = cycle.messName;
    $('transition-summary-box').innerHTML = `
      <strong>${escapeHTML(cycle.messName)}</strong> (${escapeHTML(Logic.formatShortDate(stats.startDate))} – ${escapeHTML(Logic.formatShortDate(stats.endDate))})<br/>
      Present: <strong>${stats.presentTiffins}/${stats.totalCycleTiffins}</strong> · Leaves: <strong>${stats.totalLeaveTiffins}</strong> (${stats.afternoonLeaves}A / ${stats.nightLeaves}N)
    `;
    $('transition-dialog').showModal();
  }

  /* ---------------- Payment Record Modal ---------------- */
  function getPaymentModalNumbers() {
    const cycle = state.activeCycle;
    const stats = Logic.computeCycleStats(cycle, Store.todayISO());
    const paySummary = Logic.computePaymentSummary(cycle, stats);
    const fixedAmount = paySummary.fixedAmount;
    const applyLeave = $('pay-apply-leave-checkbox').checked;
    const leaveDeduction = applyLeave
      ? Math.max(0, Math.min(fixedAmount, Number($('input-pay-leave-deduction').value) || 0))
      : 0;
    const amountAfterLeave = Math.max(0, fixedAmount - leaveDeduction);
    const remaining = Math.max(0, amountAfterLeave - paySummary.totalPaid);
    return { stats, paySummary, fixedAmount, applyLeave, leaveDeduction, amountAfterLeave, remaining };
  }

  function refreshPaymentModalPreview() {
    if (!state.activeCycle) return;
    const applyLeave = $('pay-apply-leave-checkbox').checked;
    $('pay-leave-amount-wrap').classList.toggle('hidden', !applyLeave);

    const { stats, paySummary, fixedAmount, leaveDeduction, amountAfterLeave, remaining } =
      getPaymentModalNumbers();

    $('pay-modal-fixed').textContent = Logic.formatCurrency(fixedAmount);
    $('pay-modal-leave-label').textContent =
      stats.totalLeaveTiffins > 0 || stats.holidayDays > 0
        ? `Leave Minus (${stats.totalLeaveTiffins}L${stats.holidayDays ? ` + ${stats.holidayDays}H` : ''})`
        : 'Leave Minus';
    $('pay-modal-leave-calc').textContent =
      leaveDeduction > 0 ? `-${Logic.formatCurrency(leaveDeduction)}` : '₹0';
    $('pay-modal-after-leave').textContent = Logic.formatCurrency(amountAfterLeave);
    $('pay-modal-remaining').textContent =
      `${Logic.formatCurrency(paySummary.totalPaid)} paid · ${Logic.formatCurrency(remaining)} due`;
    $('btn-pay-fill-balance').textContent = `Fill ${Logic.formatCurrency(remaining)}`;
  }

  function openPaymentModal() {
    const cycle = state.activeCycle;
    if (!cycle) return;
    const stats = Logic.computeCycleStats(cycle, Store.todayISO());
    const paySummary = Logic.computePaymentSummary(cycle, stats);

    const hasLeaves = stats.totalLeaveTiffins > 0 || stats.holidayDays > 0;
    const shouldDefaultDeduct =
      (cycle.leaveRule === 'deduct' && stats.deductionAmount > 0) ||
      paySummary.appliedLeaveDeduction > 0;

    $('pay-apply-leave-checkbox').checked = shouldDefaultDeduct;
    const defaultDeduction =
      paySummary.appliedLeaveDeduction > 0
        ? paySummary.appliedLeaveDeduction
        : stats.deductionAmount;
    $('input-pay-leave-deduction').value = String(defaultDeduction);

    $('pay-apply-leave-hint').textContent = hasLeaves
      ? `${stats.totalLeaveTiffins} leave tiffin(s)${stats.holidayDays ? ` + ${stats.holidayDays} holiday(s)` : ''} = -${Logic.formatCurrency(stats.deductionAmount)} (${Logic.formatCurrency(stats.perTiffinRate)}/tiffin)`
      : 'No leaves marked yet (you can still enter a deduction if needed)';

    refreshPaymentModalPreview();
    const { remaining } = getPaymentModalNumbers();
    $('input-pay-paid-amount').value = remaining > 0 ? String(remaining) : '';
    $('input-pay-date').value = Store.todayISO();
    $('input-pay-mode').value = 'UPI';
    $('input-pay-note').value = '';
    $('payment-record-dialog').showModal();
  }

  function handlePaymentFormSubmit(e) {
    e.preventDefault();
    const cycle = state.activeCycle;
    if (!cycle) return;

    const paidAmountRaw = $('input-pay-paid-amount').value;
    const paidAmount = Number(paidAmountRaw);
    if (paidAmountRaw === '' || isNaN(paidAmount) || paidAmount <= 0) {
      showToast('Please enter a Paid Amount greater than ₹0.');
      return;
    }

    const paidDate = $('input-pay-date').value || Store.todayISO();
    const mode = $('input-pay-mode').value || 'UPI';
    const note = $('input-pay-note').value.trim();

    const { stats, fixedAmount, leaveDeduction, amountAfterLeave } = getPaymentModalNumbers();
    if (!Array.isArray(cycle.payments)) cycle.payments = [];

    cycle.payments.unshift({
      id: Store.generateId('pay'),
      fixedAmount,
      leaveDeduction,
      amountAfterLeave,
      paidAmount: Math.round(paidAmount),
      paidDate,
      mode,
      note: note.slice(0, 100),
      createdAt: new Date().toISOString(),
    });

    Logic.syncCyclePaymentStatus(cycle, stats);
    persist();
    $('payment-record-dialog').close();
    render();
    showToast(`Recorded ${Logic.formatCurrency(Math.round(paidAmount))} payment`);
  }

  function deletePaymentRecord(paymentId) {
    const cycle = state.activeCycle;
    if (!cycle || !Array.isArray(cycle.payments)) return;
    if (!global.confirm('Delete this payment record?')) return;
    cycle.payments = cycle.payments.filter((p) => p.id !== paymentId);
    if (cycle.payments.length === 0) {
      cycle.paymentStatus = 'Pending';
      cycle.partialPaidAmount = 0;
    } else {
      const stats = Logic.computeCycleStats(cycle, Store.todayISO());
      Logic.syncCyclePaymentStatus(cycle, stats);
    }
    persist();
    render();
    showToast('Payment record deleted');
  }

  /* ---------------- Report Sharing ---------------- */
  function openReportDialog() {
    const cycle = state.activeCycle;
    if (!cycle) return;
    const stats = Logic.computeCycleStats(cycle, Store.todayISO());
    latestReportText = Logic.generateWhatsAppReport(cycle, stats);
    $('report-preview-text').textContent = latestReportText;
    $('btn-send-wa-report').href = Logic.buildWhatsAppLink(cycle.ownerPhone, latestReportText);
    $('report-dialog').showModal();
  }

  async function copyReportText() {
    if (!latestReportText) return;
    try {
      await navigator.clipboard.writeText(latestReportText);
      showToast('Monthly report copied to clipboard');
    } catch (_err) {
      const area = document.createElement('textarea');
      area.value = latestReportText;
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      document.body.removeChild(area);
      showToast('Monthly report copied');
    }
  }

  /* ---------------- JSON Backup & Restore ---------------- */
  function exportBackupJSON() {
    const payload = {
      app: 'TiffinTrack',
      exportedAt: new Date().toISOString(),
      ...state,
    };
    const filename = `mess-leave-tracker-backup-${Store.todayISO()}.json`;
    const jsonText = JSON.stringify(payload, null, 2);

    if (global.AndroidBridge && typeof global.AndroidBridge.exportJson === 'function') {
      global.AndroidBridge.exportJson(filename, jsonText);
      return;
    }

    const blob = new Blob([jsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('JSON backup downloaded');
  }

  function handleImportFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        const normalized = Store.validateAndNormalizeState(parsed);
        const activeLabel = normalized.activeCycle ? normalized.activeCycle.messName : 'None';
        const ok = global.confirm(
          `Restore backup?\n\nActive Mess: ${activeLabel}\nArchived Cycles: ${normalized.history.length}\n\nThis will replace current local data.`
        );
        if (!ok) return;
        state = normalized;
        persist();
        syncCalendarToActiveCycle();
        switchTab('dashboard');
        showToast('Backup restored successfully');
      } catch (err) {
        global.alert('Could not restore backup: ' + (err && err.message ? err.message : 'Invalid JSON file.'));
      } finally {
        $('import-file-input').value = '';
      }
    };
    reader.readAsText(file);
  }

  /* ---------------- Event Wiring ---------------- */
  function bindDialogLightDismiss() {
    document.querySelectorAll('dialog.modal').forEach((dlg) => {
      dlg.addEventListener('click', (e) => {
        if (e.target === dlg) dlg.close();
      });
    });
    document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = $(btn.dataset.closeDialog);
        if (target) target.close();
      });
    });
  }

  function bindEvents() {
    bindDialogLightDismiss();

    // Theme toggle
    $('theme-toggle-btn').addEventListener('click', () => {
      const next = getEffectiveTheme() === 'dark' ? 'light' : 'dark';
      setTheme(next);
      showToast(`${next === 'dark' ? 'Dark' : 'Light'} mode enabled`);
    });

    document.querySelectorAll('#settings-theme-control .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => setTheme(btn.dataset.themeChoice));
    });

    // Bottom navigation
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // Onboarding
    $('btn-setup-first-mess').addEventListener('click', () => openMessForm('create'));
    $('btn-load-sample').addEventListener('click', () => {
      state = Store.createSampleState();
      persist();
      syncCalendarToActiveCycle();
      switchTab('dashboard');
      showToast('Sample mess data loaded');
    });
    $('btn-onboarding-import').addEventListener('click', () => $('import-file-input').click());

    // Today's card toggles
    $('btn-today-afternoon').addEventListener('click', () => toggleTodaySlot('afternoon'));
    $('btn-today-night').addEventListener('click', () => toggleTodaySlot('night'));

    $('btn-today-full-leave').addEventListener('click', () => {
      const today = Store.todayISO();
      mutateDayEntry(today, (e) => ({ ...e, afternoon: 'leave', night: 'leave', holiday: false }));
      showToast('Today marked as Full-Day Leave');
    });
    $('btn-today-both-present').addEventListener('click', () => {
      const today = Store.todayISO();
      mutateDayEntry(today, (e) => ({ ...e, afternoon: 'present', night: 'present', holiday: false }));
      showToast('Today marked All Present');
    });
    $('btn-today-holiday').addEventListener('click', () => {
      const today = Store.todayISO();
      mutateDayEntry(today, (e) => ({ ...e, holiday: !e.holiday }));
      const st = Logic.getDayStatus(state.activeCycle, today);
      showToast(st.isHoliday ? 'Today marked as Mess Holiday' : 'Mess Holiday removed');
    });

    // Calendar month nav
    $('cal-prev-month').addEventListener('click', () => {
      calendarMonth -= 1;
      if (calendarMonth < 0) {
        calendarMonth = 11;
        calendarYear -= 1;
      }
      render();
    });
    $('cal-next-month').addEventListener('click', () => {
      calendarMonth += 1;
      if (calendarMonth > 11) {
        calendarMonth = 0;
        calendarYear += 1;
      }
      render();
    });

    // Day Editor Modal
    $('modal-slot-afternoon').addEventListener('click', () => {
      if (!dayDraft) return;
      if (!Logic.getActiveSlots(state.activeCycle.planType).includes('afternoon')) return;
      dayDraft.holiday = false;
      dayDraft.afternoon = dayDraft.afternoon === 'leave' ? 'present' : 'leave';
      $('modal-holiday-checkbox').checked = false;
      refreshDayModalSlots();
    });
    $('modal-slot-night').addEventListener('click', () => {
      if (!dayDraft) return;
      if (!Logic.getActiveSlots(state.activeCycle.planType).includes('night')) return;
      dayDraft.holiday = false;
      dayDraft.night = dayDraft.night === 'leave' ? 'present' : 'leave';
      $('modal-holiday-checkbox').checked = false;
      refreshDayModalSlots();
    });
    $('modal-holiday-checkbox').addEventListener('change', (e) => {
      if (!dayDraft) return;
      dayDraft.holiday = e.target.checked;
      refreshDayModalSlots();
    });
    $('modal-btn-both-present').addEventListener('click', () => {
      if (!dayDraft) return;
      dayDraft.holiday = false;
      dayDraft.afternoon = 'present';
      dayDraft.night = 'present';
      $('modal-holiday-checkbox').checked = false;
      refreshDayModalSlots();
    });
    $('modal-btn-full-leave').addEventListener('click', () => {
      if (!dayDraft) return;
      dayDraft.holiday = false;
      dayDraft.afternoon = 'leave';
      dayDraft.night = 'leave';
      $('modal-holiday-checkbox').checked = false;
      refreshDayModalSlots();
    });
    $('modal-save-day').addEventListener('click', () => {
      if (!editingDateISO || !dayDraft) return;
      const note = $('modal-day-note').value;
      mutateDayEntry(editingDateISO, () => ({
        afternoon: dayDraft.afternoon,
        night: dayDraft.night,
        holiday: dayDraft.holiday,
        note,
      }));
      $('day-editor-dialog').close();
      showToast(`Updated ${Logic.formatShortDate(editingDateISO)}`);
    });

    // Mess Form
    $('mess-profile-form').addEventListener('submit', handleMessFormSubmit);
    $('input-start-date').addEventListener('change', updateCyclePreviewChip);
    $('input-payment-date').addEventListener('change', updateCyclePreviewChip);
    $('input-plan-type').addEventListener('change', () => {
      const plan = $('input-plan-type').value;
      $('input-tiffin-per-day').value = plan === 'both' ? '2' : '1';
      updateCyclePreviewChip();
    });
    $('input-payment-status').addEventListener('change', updateConditionalFormFields);
    $('input-leave-rule').addEventListener('change', updateConditionalFormFields);

    // History & Billing Actions
    $('btn-edit-mess-profile').addEventListener('click', () => openMessForm('edit'));
    $('btn-cycle-transition').addEventListener('click', openTransitionDialog);
    $('btn-transition-dash').addEventListener('click', openTransitionDialog);
    $('btn-record-payment-dash').addEventListener('click', openPaymentModal);
    $('btn-record-payment-hist').addEventListener('click', openPaymentModal);
    $('btn-share-report-dash').addEventListener('click', openReportDialog);
    $('btn-share-report-hist').addEventListener('click', openReportDialog);
    $('btn-copy-report').addEventListener('click', copyReportText);

    // Payment Record Modal Events
    $('pay-apply-leave-checkbox').addEventListener('change', refreshPaymentModalPreview);
    $('input-pay-leave-deduction').addEventListener('input', refreshPaymentModalPreview);
    $('btn-pay-fill-balance').addEventListener('click', () => {
      const { remaining } = getPaymentModalNumbers();
      $('input-pay-paid-amount').value = String(remaining);
    });
    $('payment-record-form').addEventListener('submit', handlePaymentFormSubmit);

    document.querySelectorAll('#active-mess-profile-card .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!state.activeCycle) return;
        const newStatus = btn.dataset.payStatus;
        if (newStatus === 'Partial') {
          const current = state.activeCycle.partialPaidAmount || '';
          const entered = global.prompt('Enter partial amount paid (₹):', String(current));
          if (entered === null) return;
          const num = Math.max(0, Number(entered) || 0);
          state.activeCycle.partialPaidAmount = num;
        }
        state.activeCycle.paymentStatus = newStatus;
        persist();
        render();
        showToast(`Payment status: ${newStatus}`);
      });
    });

    // Transition Modal Choices
    $('btn-choice-continue').addEventListener('click', () => {
      $('transition-dialog').close();
      openMessForm('continue');
    });
    $('btn-choice-switch').addEventListener('click', () => {
      $('transition-dialog').close();
      openMessForm('switch');
    });

    // Settings Backup & Reset
    $('btn-export-json').addEventListener('click', exportBackupJSON);
    $('btn-import-json').addEventListener('click', () => $('import-file-input').click());
    $('import-file-input').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      handleImportFile(file);
    });

    $('btn-settings-load-demo').addEventListener('click', () => {
      if (state.activeCycle || state.history.length > 0) {
        const ok = global.confirm('Replace current data with sample demo data? You can export a JSON backup first.');
        if (!ok) return;
      }
      state = Store.createSampleState();
      persist();
      syncCalendarToActiveCycle();
      switchTab('dashboard');
      showToast('Sample demo data loaded');
    });

    $('btn-settings-clear-all').addEventListener('click', () => {
      const ok = global.confirm('Erase all active mess records and historical archive from this device?');
      if (!ok) return;
      const themePref = state.settings.theme;
      state = Store.createEmptyState();
      state.settings.theme = themePref;
      persist();
      switchTab('dashboard');
      showToast('All local data erased');
    });

    // System color scheme listener
    if (global.matchMedia) {
      global.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
        if (state.settings.theme === 'system') applyTheme();
      });
    }
  }

  function registerServiceWorker() {
    if (global.AndroidBridge) return;
    if ('serviceWorker' in navigator && global.location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
  }

  global.__handleAndroidBack = function () {
    const openDialog = document.querySelector('dialog[open]');
    if (openDialog) {
      openDialog.close();
      return 'handled';
    }
    if (currentTab !== 'dashboard') {
      switchTab('dashboard');
      return 'handled';
    }
    return 'exit';
  };

  function init() {
    syncCalendarToActiveCycle();
    bindEvents();
    render();
    registerServiceWorker();
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
