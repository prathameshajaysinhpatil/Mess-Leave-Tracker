/**
 * Mess Leave Tracker - Local-first State & Persistence Store
 * Uses localStorage with schema validation, migration safety, and demo seeding.
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'mess_leave_tracker_v1';
  const SCHEMA_VERSION = 1;

  function todayISO() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function addDaysISO(iso, days) {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() + days);
    const yy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    return `${yy}-${mm}-${dd}`;
  }

  function generateId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function createEmptyState() {
    return {
      version: SCHEMA_VERSION,
      settings: {
        theme: 'system', // 'system' | 'light' | 'dark'
        defaultCycleDays: 30,
        dueAlertDays: 3,
      },
      activeCycle: null,
      history: [],
    };
  }

  function createSampleState() {
    const today = todayISO();
    const activeStart = addDaysISO(today, -23);
    const activePayment = addDaysISO(activeStart, 30);

    const day1 = addDaysISO(activeStart, 3);
    const day2 = addDaysISO(activeStart, 7);
    const day3 = addDaysISO(activeStart, 12);
    const day4 = addDaysISO(activeStart, 17);
    const holidayDay = addDaysISO(activeStart, 14);

    const prevEnd = addDaysISO(activeStart, -1);
    const prevStart = addDaysISO(prevEnd, -29);
    const olderEnd = addDaysISO(prevStart, -1);
    const olderStart = addDaysISO(olderEnd, -29);

    return {
      version: SCHEMA_VERSION,
      settings: {
        theme: 'system',
        defaultCycleDays: 30,
        dueAlertDays: 3,
      },
      activeCycle: {
        id: generateId('cycle'),
        messName: 'Annapurna Home Tiffin',
        ownerName: 'Ramesh Sharma',
        ownerPhone: '9876543210',
        monthlyFee: 3200,
        planType: 'both', // 'both' | 'afternoon' | 'night'
        startDate: activeStart,
        paymentDate: activePayment,
        paymentStatus: 'Partial', // 'Paid' | 'Pending' | 'Partial'
        partialPaidAmount: 1500,
        leaveRule: 'extend', // 'extend' | 'deduct'
        tiffinPerExtraDay: 2,
        payments: [
          {
            id: generateId('pay'),
            fixedAmount: 3200,
            leaveDeduction: 0,
            amountAfterLeave: 3200,
            paidAmount: 1500,
            paidDate: activeStart,
            mode: 'UPI',
            note: 'Advance at cycle start',
            createdAt: new Date(Date.now() - 86400000 * 23).toISOString(),
          },
        ],
        entries: {
          [day1]: { afternoon: 'leave', night: 'present', holiday: false, note: 'College fest lunch outside' },
          [day2]: { afternoon: 'present', night: 'leave', holiday: false, note: 'Dinner with friends' },
          [day3]: { afternoon: 'leave', night: 'leave', holiday: false, note: 'Went home for weekend' },
          [holidayDay]: { afternoon: 'present', night: 'present', holiday: true, note: 'Mess closed (Sunday evening/maintenance)' },
          [day4]: { afternoon: 'present', night: 'leave', holiday: false, note: 'Late lab session' },
        },
        createdAt: new Date().toISOString(),
      },
      history: [
        {
          id: generateId('hist'),
          messName: 'Annapurna Home Tiffin',
          ownerName: 'Ramesh Sharma',
          ownerPhone: '9876543210',
          monthlyFee: 3200,
          planType: 'both',
          startDate: prevStart,
          endDate: prevEnd,
          paymentDate: activeStart,
          extendedPaymentDate: addDaysISO(activeStart, 2),
          paymentStatus: 'Paid',
          partialPaidAmount: 3200,
          leaveRule: 'extend',
          tiffinPerExtraDay: 2,
          payments: [
            {
              id: generateId('pay'),
              fixedAmount: 3200,
              leaveDeduction: 0,
              amountAfterLeave: 3200,
              paidAmount: 3200,
              paidDate: activeStart,
              mode: 'UPI',
              note: 'Full cycle settlement',
              createdAt: new Date(Date.now() - 86400000 * 23).toISOString(),
            },
          ],
          summary: {
            totalCycleDays: 30,
            totalCycleTiffins: 58,
            presentTiffins: 54,
            afternoonLeaves: 2,
            nightLeaves: 2,
            totalLeaveTiffins: 4,
            holidayDays: 1,
            extraDaysExtended: 2,
            perTiffinRate: 53.33,
            deductionAmount: 0,
            netPayable: 3200,
            missedDates: [
              { date: addDaysISO(prevStart, 5), label: 'Afternoon only', afternoon: true, night: false },
              { date: addDaysISO(prevStart, 11), label: 'Full Day', afternoon: true, night: true },
              { date: addDaysISO(prevStart, 21), label: 'Night only', afternoon: false, night: true },
            ],
          },
          archivedAt: new Date(Date.now() - 86400000 * 23).toISOString(),
        },
        {
          id: generateId('hist'),
          messName: 'Maa Durga Mess & Tiffin',
          ownerName: 'Sunita Devi',
          ownerPhone: '9811223344',
          monthlyFee: 2800,
          planType: 'both',
          startDate: olderStart,
          endDate: olderEnd,
          paymentDate: prevStart,
          extendedPaymentDate: prevStart,
          paymentStatus: 'Paid',
          partialPaidAmount: 2520,
          leaveRule: 'deduct',
          tiffinPerExtraDay: 2,
          payments: [
            {
              id: generateId('pay'),
              fixedAmount: 2800,
              leaveDeduction: 280,
              amountAfterLeave: 2520,
              paidAmount: 2520,
              paidDate: prevStart,
              mode: 'Cash',
              note: 'Paid after 6 leave tiffins deduction',
              createdAt: new Date(Date.now() - 86400000 * 53).toISOString(),
            },
          ],
          summary: {
            totalCycleDays: 30,
            totalCycleTiffins: 60,
            presentTiffins: 54,
            afternoonLeaves: 3,
            nightLeaves: 3,
            totalLeaveTiffins: 6,
            holidayDays: 0,
            extraDaysExtended: 0,
            perTiffinRate: 46.67,
            deductionAmount: 280,
            netPayable: 2520,
            missedDates: [
              { date: addDaysISO(olderStart, 4), label: 'Full Day', afternoon: true, night: true },
              { date: addDaysISO(olderStart, 14), label: 'Full Day', afternoon: true, night: true },
              { date: addDaysISO(olderStart, 22), label: 'Full Day', afternoon: true, night: true },
            ],
          },
          archivedAt: new Date(Date.now() - 86400000 * 53).toISOString(),
        },
      ],
    };
  }

  function sanitizePayment(p) {
    if (!p || typeof p !== 'object') return null;
    const fixedAmount = Math.max(0, Number(p.fixedAmount) || 0);
    const leaveDeduction = Math.max(0, Number(p.leaveDeduction) || 0);
    const rawAfter = p.amountAfterLeave != null ? Number(p.amountAfterLeave) : fixedAmount - leaveDeduction;
    return {
      id: typeof p.id === 'string' && p.id ? p.id : generateId('pay'),
      fixedAmount,
      leaveDeduction,
      amountAfterLeave: Math.max(0, Number.isFinite(rawAfter) ? rawAfter : 0),
      paidAmount: Math.max(0, Number(p.paidAmount) || 0),
      paidDate: /^\d{4}-\d{2}-\d{2}$/.test(p.paidDate) ? p.paidDate : todayISO(),
      mode: ['UPI', 'Cash', 'Bank', 'Other'].includes(p.mode) ? p.mode : 'UPI',
      note: typeof p.note === 'string' ? p.note.slice(0, 100) : '',
      createdAt: typeof p.createdAt === 'string' ? p.createdAt : new Date().toISOString(),
    };
  }

  function sanitizeEntry(entry) {
    if (!entry || typeof entry !== 'object') return null;
    return {
      afternoon: entry.afternoon === 'leave' ? 'leave' : 'present',
      night: entry.night === 'leave' ? 'leave' : 'present',
      holiday: Boolean(entry.holiday),
      note: typeof entry.note === 'string' ? entry.note.slice(0, 140) : '',
    };
  }

  function sanitizeCycle(c) {
    if (!c || typeof c !== 'object') return null;
    const planType = ['both', 'afternoon', 'night'].includes(c.planType) ? c.planType : 'both';
    const paymentStatus = ['Paid', 'Pending', 'Partial'].includes(c.paymentStatus) ? c.paymentStatus : 'Pending';
    const leaveRule = ['extend', 'deduct'].includes(c.leaveRule) ? c.leaveRule : 'extend';
    const entries = {};
    if (c.entries && typeof c.entries === 'object') {
      Object.keys(c.entries).forEach((dateKey) => {
        if (/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
          const clean = sanitizeEntry(c.entries[dateKey]);
          if (clean) entries[dateKey] = clean;
        }
      });
    }
    return {
      id: typeof c.id === 'string' && c.id ? c.id : generateId('cycle'),
      messName: String(c.messName || 'My Mess').trim().slice(0, 80),
      ownerName: String(c.ownerName || 'Mess Owner').trim().slice(0, 80),
      ownerPhone: String(c.ownerPhone || '').trim().slice(0, 20),
      monthlyFee: Math.max(0, Number(c.monthlyFee) || 0),
      planType,
      startDate: /^\d{4}-\d{2}-\d{2}$/.test(c.startDate) ? c.startDate : todayISO(),
      paymentDate: /^\d{4}-\d{2}-\d{2}$/.test(c.paymentDate) ? c.paymentDate : addDaysISO(todayISO(), 30),
      paymentStatus,
      partialPaidAmount: Math.max(0, Number(c.partialPaidAmount) || 0),
      leaveRule,
      tiffinPerExtraDay: Math.max(1, Number(c.tiffinPerExtraDay) || (planType === 'both' ? 2 : 1)),
      payments: Array.isArray(c.payments) ? c.payments.map(sanitizePayment).filter(Boolean) : [],
      entries,
      createdAt: typeof c.createdAt === 'string' ? c.createdAt : new Date().toISOString(),
    };
  }

  function validateAndNormalizeState(raw) {
    if (!raw || typeof raw !== 'object') {
      throw new Error('Invalid backup format: root object missing.');
    }
    const base = createEmptyState();
    if (raw.settings && typeof raw.settings === 'object') {
      if (['system', 'light', 'dark'].includes(raw.settings.theme)) {
        base.settings.theme = raw.settings.theme;
      }
      if (Number(raw.settings.defaultCycleDays) >= 1 && Number(raw.settings.defaultCycleDays) <= 60) {
        base.settings.defaultCycleDays = Math.round(Number(raw.settings.defaultCycleDays));
      }
      if (Number(raw.settings.dueAlertDays) >= 1 && Number(raw.settings.dueAlertDays) <= 15) {
        base.settings.dueAlertDays = Math.round(Number(raw.settings.dueAlertDays));
      }
    }
    if (raw.activeCycle) {
      base.activeCycle = sanitizeCycle(raw.activeCycle);
    }
    if (Array.isArray(raw.history)) {
      base.history = raw.history
        .filter((h) => h && typeof h === 'object' && h.messName)
        .map((h) => ({
          ...h,
          id: typeof h.id === 'string' && h.id ? h.id : generateId('hist'),
          monthlyFee: Math.max(0, Number(h.monthlyFee) || 0),
          planType: ['both', 'afternoon', 'night'].includes(h.planType) ? h.planType : 'both',
          paymentStatus: ['Paid', 'Pending', 'Partial'].includes(h.paymentStatus) ? h.paymentStatus : 'Paid',
          leaveRule: ['extend', 'deduct'].includes(h.leaveRule) ? h.leaveRule : 'extend',
          payments: Array.isArray(h.payments) ? h.payments.map(sanitizePayment).filter(Boolean) : [],
          summary: h.summary && typeof h.summary === 'object' ? h.summary : {},
        }));
    }
    return base;
  }

  function loadState() {
    try {
      const raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return createEmptyState();
      const parsed = JSON.parse(raw);
      return validateAndNormalizeState(parsed);
    } catch (err) {
      console.warn('Failed to load state from localStorage:', err);
      return createEmptyState();
    }
  }

  function saveState(state) {
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (err) {
      console.error('Failed to save state to localStorage:', err);
      return false;
    }
  }

  global.MessStore = {
    STORAGE_KEY,
    SCHEMA_VERSION,
    todayISO,
    addDaysISO,
    generateId,
    createEmptyState,
    createSampleState,
    sanitizeCycle,
    validateAndNormalizeState,
    loadState,
    saveState,
  };
})(window);
