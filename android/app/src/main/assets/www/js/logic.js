/**
 * Mess Leave Tracker - Cycle Calculations, Billing Rules & Report Formatting
 */
(function (global) {
  'use strict';

  const PLAN_LABELS = {
    both: 'Both Afternoon & Night',
    afternoon: 'Only Afternoon (Lunch)',
    night: 'Only Night (Dinner)',
  };

  function parseISO(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function formatISO(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function daysBetweenISO(startISO, endISO) {
    const a = parseISO(startISO);
    const b = parseISO(endISO);
    const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
    const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
    return Math.round((utcB - utcA) / 86400000);
  }

  function formatShortDate(iso) {
    if (!iso) return '';
    const d = parseISO(iso);
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  }

  function formatMediumDate(iso) {
    if (!iso) return '';
    const d = parseISO(iso);
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  function formatWeekdayDate(iso) {
    if (!iso) return '';
    const d = parseISO(iso);
    return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  }

  function formatMonthYear(year, monthIndex) {
    return new Date(year, monthIndex, 1).toLocaleDateString('en-IN', {
      month: 'long',
      year: 'numeric',
    });
  }

  function formatCurrency(amount) {
    const n = Math.round((Number(amount) || 0) * 100) / 100;
    return `₹${n.toLocaleString('en-IN', { maximumFractionDigits: Number.isInteger(n) ? 0 : 2 })}`;
  }

  function getActiveSlots(planType) {
    if (planType === 'afternoon') return ['afternoon'];
    if (planType === 'night') return ['night'];
    return ['afternoon', 'night'];
  }

  function getCycleEndDate(cycle) {
    if (!cycle) return '';
    const diff = daysBetweenISO(cycle.startDate, cycle.paymentDate);
    if (diff >= 1) {
      return global.MessStore.addDaysISO(cycle.paymentDate, -1);
    }
    return cycle.startDate;
  }

  function enumerateCycleDates(cycle) {
    const endDate = getCycleEndDate(cycle);
    const total = Math.max(1, daysBetweenISO(cycle.startDate, endDate) + 1);
    const dates = [];
    for (let i = 0; i < total; i++) {
      dates.push(global.MessStore.addDaysISO(cycle.startDate, i));
    }
    return dates;
  }

  function getDayStatus(cycle, dateISO) {
    const activeSlots = getActiveSlots(cycle.planType);
    const entry = (cycle.entries && cycle.entries[dateISO]) || null;
    const isHoliday = Boolean(entry && entry.holiday);
    const afternoon = activeSlots.includes('afternoon')
      ? entry && entry.afternoon === 'leave'
        ? 'leave'
        : 'present'
      : 'disabled';
    const night = activeSlots.includes('night')
      ? entry && entry.night === 'leave'
        ? 'leave'
        : 'present'
      : 'disabled';

    let kind = 'present';
    if (isHoliday) {
      kind = 'holiday';
    } else {
      const activeStatuses = activeSlots.map((s) => (s === 'afternoon' ? afternoon : night));
      const leaves = activeStatuses.filter((s) => s === 'leave').length;
      if (leaves === activeStatuses.length) {
        kind = 'full-leave';
      } else if (leaves > 0) {
        kind = 'partial-leave';
      }
    }

    return {
      dateISO,
      isHoliday,
      afternoon,
      night,
      kind,
      note: entry && entry.note ? entry.note : '',
    };
  }

  function computeCycleStats(cycle, referenceTodayISO) {
    const today = referenceTodayISO || global.MessStore.todayISO();
    const dates = enumerateCycleDates(cycle);
    const endDate = dates[dates.length - 1];
    const activeSlots = getActiveSlots(cycle.planType);
    const slotsPerDay = activeSlots.length;
    const totalCycleDays = dates.length;
    const scheduledTiffins = totalCycleDays * slotsPerDay;

    let presentTiffins = 0;
    let afternoonLeaves = 0;
    let nightLeaves = 0;
    let holidayDays = 0;
    let remainingDays = 0;
    let remainingTiffins = 0;
    let elapsedDays = 0;

    const missedDates = [];
    const holidayDates = [];

    dates.forEach((dateISO) => {
      const status = getDayStatus(cycle, dateISO);
      const isElapsed = dateISO <= today;

      if (status.isHoliday) {
        holidayDays += 1;
        holidayDates.push({ date: dateISO, note: status.note });
        if (isElapsed) elapsedDays += 1;
        return;
      }

      if (isElapsed) {
        elapsedDays += 1;
      } else {
        remainingDays += 1;
      }

      let dayMissedAfternoon = false;
      let dayMissedNight = false;

      if (activeSlots.includes('afternoon')) {
        if (status.afternoon === 'leave') {
          afternoonLeaves += 1;
          dayMissedAfternoon = true;
        } else if (isElapsed) {
          presentTiffins += 1;
        } else {
          remainingTiffins += 1;
        }
      }

      if (activeSlots.includes('night')) {
        if (status.night === 'leave') {
          nightLeaves += 1;
          dayMissedNight = true;
        } else if (isElapsed) {
          presentTiffins += 1;
        } else {
          remainingTiffins += 1;
        }
      }

      if (dayMissedAfternoon || dayMissedNight) {
        let label = 'Leave';
        if (dayMissedAfternoon && dayMissedNight) {
          label = 'Full Day';
        } else if (dayMissedAfternoon) {
          label = 'Afternoon only';
        } else {
          label = 'Night only';
        }
        missedDates.push({
          date: dateISO,
          label,
          afternoon: dayMissedAfternoon,
          night: dayMissedNight,
          note: status.note,
          isFuture: !isElapsed,
        });
      }
    });

    const totalLeaveTiffins = afternoonLeaves + nightLeaves;
    const totalCycleTiffins = Math.max(0, scheduledTiffins - holidayDays * slotsPerDay);

    const tiffinPerExtraDay = Math.max(1, Number(cycle.tiffinPerExtraDay) || slotsPerDay);
    const extraDaysFromLeaves = Math.floor(totalLeaveTiffins / tiffinPerExtraDay);
    const remainderTiffinCredits = totalLeaveTiffins % tiffinPerExtraDay;
    const extraDaysExtended = extraDaysFromLeaves + holidayDays;
    const extendedPaymentDate = global.MessStore.addDaysISO(cycle.paymentDate, extraDaysExtended);

    const perTiffinRate = scheduledTiffins > 0 ? cycle.monthlyFee / scheduledTiffins : 0;
    const leaveDeduction = Math.round(totalLeaveTiffins * perTiffinRate);
    const holidayDeduction = Math.round(holidayDays * slotsPerDay * perTiffinRate);
    const deductionAmount = leaveDeduction + holidayDeduction;
    const netPayable = Math.max(0, Math.round(cycle.monthlyFee - deductionAmount));

    const effectivePaymentDate =
      cycle.leaveRule === 'extend' ? extendedPaymentDate : cycle.paymentDate;
    const daysUntilDue = daysBetweenISO(today, effectivePaymentDate);

    let dueAlert = {
      level: 'ok',
      daysUntilDue,
      effectivePaymentDate,
      label: `Due in ${daysUntilDue} day${daysUntilDue === 1 ? '' : 's'}`,
    };

    if (daysUntilDue < 0) {
      const overdue = Math.abs(daysUntilDue);
      dueAlert = {
        level: 'overdue',
        daysUntilDue,
        effectivePaymentDate,
        label: `Cycle ended ${overdue} day${overdue === 1 ? '' : 's'} ago`,
      };
    } else if (daysUntilDue === 0) {
      dueAlert = {
        level: 'due-today',
        daysUntilDue,
        effectivePaymentDate,
        label: 'Payment & Cycle Renewal Due Today',
      };
    } else if (daysUntilDue <= 3) {
      dueAlert = {
        level: 'due-soon',
        daysUntilDue,
        effectivePaymentDate,
        label: `Payment due in ${daysUntilDue} day${daysUntilDue === 1 ? '' : 's'}`,
      };
    }

    return {
      startDate: cycle.startDate,
      endDate,
      totalCycleDays,
      elapsedDays,
      remainingDays,
      scheduledTiffins,
      totalCycleTiffins,
      presentTiffins,
      remainingTiffins,
      afternoonLeaves,
      nightLeaves,
      totalLeaveTiffins,
      holidayDays,
      missedDates,
      holidayDates,
      tiffinPerExtraDay,
      extraDaysFromLeaves,
      remainderTiffinCredits,
      extraDaysExtended,
      extendedPaymentDate,
      perTiffinRate,
      leaveDeduction,
      holidayDeduction,
      deductionAmount,
      netPayable,
      effectivePaymentDate,
      dueAlert,
    };
  }

  function normalizePhoneForWhatsApp(phone) {
    const digits = String(phone || '').replace(/\D/g, '');
    if (!digits) return '';
    if (digits.length === 10) return `91${digits}`;
    return digits;
  }

  function buildTelLink(phone) {
    const cleaned = String(phone || '').replace(/[^\d+]/g, '');
    return cleaned ? `tel:${cleaned}` : '';
  }

  function buildWhatsAppLink(phone, messageText) {
    const waPhone = normalizePhoneForWhatsApp(phone);
    const query = messageText ? `?text=${encodeURIComponent(messageText)}` : '';
    return waPhone ? `https://wa.me/${waPhone}${query}` : `https://wa.me/${query}`;
  }

  function computePaymentSummary(cycle, stats) {
    const fixedAmount = Math.max(0, Number(cycle.monthlyFee) || 0);
    const payments = Array.isArray(cycle.payments) ? cycle.payments : [];
    const hasLeaveOrHoliday = stats.totalLeaveTiffins > 0 || stats.holidayDays > 0;
    const calculatedLeaveDeduction = stats.deductionAmount;

    const latestWithDeduction = payments.find((p) => Number(p.leaveDeduction) > 0);
    const appliedLeaveDeduction =
      cycle.leaveRule === 'deduct'
        ? calculatedLeaveDeduction
        : latestWithDeduction
          ? Math.max(0, Number(latestWithDeduction.leaveDeduction) || 0)
          : 0;

    const amountAfterLeave = Math.max(0, fixedAmount - appliedLeaveDeduction);

    let totalPaid = 0;
    if (payments.length > 0) {
      totalPaid = payments.reduce((sum, p) => sum + Math.max(0, Number(p.paidAmount) || 0), 0);
    } else if (cycle.paymentStatus === 'Paid') {
      totalPaid = amountAfterLeave;
    } else if (cycle.paymentStatus === 'Partial') {
      totalPaid = Math.max(0, Number(cycle.partialPaidAmount) || 0);
    }

    const balanceDue = Math.max(0, amountAfterLeave - totalPaid);

    return {
      fixedAmount,
      hasLeaveOrHoliday,
      calculatedLeaveDeduction,
      appliedLeaveDeduction,
      amountAfterLeave,
      totalPaid,
      balanceDue,
      payments,
    };
  }

  function syncCyclePaymentStatus(cycle, stats) {
    const summary = computePaymentSummary(cycle, stats);
    cycle.partialPaidAmount = summary.totalPaid;
    if (Array.isArray(cycle.payments) && cycle.payments.length > 0) {
      if (summary.totalPaid <= 0) {
        cycle.paymentStatus = 'Pending';
      } else if (summary.totalPaid >= summary.amountAfterLeave) {
        cycle.paymentStatus = 'Paid';
      } else {
        cycle.paymentStatus = 'Partial';
      }
    }
    return summary;
  }

  function generateWhatsAppReport(cycle, stats) {
    const paySummary = computePaymentSummary(cycle, stats);
    const lines = [
      `*Mess Monthly Tiffin Report*`,
      `Mess: ${cycle.messName}`,
      `Owner: ${cycle.ownerName}`,
      `Cycle: ${formatMediumDate(stats.startDate)} – ${formatMediumDate(stats.endDate)} (${stats.totalCycleDays} days)`,
      `Plan: ${PLAN_LABELS[cycle.planType] || cycle.planType}`,
      ``,
      `• *Present Tiffins:* ${stats.presentTiffins} / ${stats.totalCycleTiffins}`,
      `• *Total Leaves:* ${stats.totalLeaveTiffins} tiffins (${stats.afternoonLeaves} Afternoon, ${stats.nightLeaves} Night)`,
    ];

    if (stats.holidayDays > 0) {
      lines.push(`• *Mess Closed / Holidays:* ${stats.holidayDays} day${stats.holidayDays === 1 ? '' : 's'}`);
    }

    if (stats.missedDates.length > 0) {
      lines.push(``);
      lines.push(`*Dates Missed:*`);
      stats.missedDates.forEach((m) => {
        lines.push(`- ${formatShortDate(m.date)}: ${m.label}${m.note ? ` (${m.note})` : ''}`);
      });
    } else {
      lines.push(``);
      lines.push(`*Dates Missed:* None (100% attendance)`);
    }

    lines.push(``);
    if (cycle.leaveRule === 'extend') {
      lines.push(`*Billing Rule:* Extend End Date`);
      lines.push(`• Original Due Date: ${formatMediumDate(cycle.paymentDate)}`);
      lines.push(`• Extra Days Earned: +${stats.extraDaysExtended} day${stats.extraDaysExtended === 1 ? '' : 's'}${stats.remainderTiffinCredits > 0 ? ` (+${stats.remainderTiffinCredits} tiffin credit)` : ''}`);
      lines.push(`• *Extended Next Due Date:* ${formatMediumDate(stats.extendedPaymentDate)}`);
      lines.push(`• Fixed Amount: ${formatCurrency(paySummary.fixedAmount)}`);
      if (paySummary.appliedLeaveDeduction > 0) {
        lines.push(`• Leave Minus: -${formatCurrency(paySummary.appliedLeaveDeduction)}`);
        lines.push(`• Amount After Leave: ${formatCurrency(paySummary.amountAfterLeave)}`);
      }
    } else {
      lines.push(`*Billing Rule:* Per-Tiffin Deduction (${formatCurrency(stats.perTiffinRate)}/tiffin)`);
      lines.push(`• Fixed Amount: ${formatCurrency(paySummary.fixedAmount)}`);
      lines.push(`• Leave/Holiday Deduction: -${formatCurrency(paySummary.appliedLeaveDeduction)}`);
      lines.push(`• *Amount After Leave:* ${formatCurrency(paySummary.amountAfterLeave)}`);
    }

    lines.push(`• Paid Amount: ${formatCurrency(paySummary.totalPaid)} (${cycle.paymentStatus})`);
    if (paySummary.balanceDue > 0) {
      lines.push(`• Balance Due: ${formatCurrency(paySummary.balanceDue)}`);
    }

    return lines.join('\n');
  }

  function createArchiveRecord(cycle, stats) {
    const paySummary = computePaymentSummary(cycle, stats);
    return {
      id: global.MessStore.generateId('hist'),
      messName: cycle.messName,
      ownerName: cycle.ownerName,
      ownerPhone: cycle.ownerPhone,
      monthlyFee: cycle.monthlyFee,
      planType: cycle.planType,
      startDate: stats.startDate,
      endDate: stats.endDate,
      paymentDate: cycle.paymentDate,
      extendedPaymentDate: stats.extendedPaymentDate,
      paymentStatus: cycle.paymentStatus,
      partialPaidAmount: paySummary.totalPaid,
      leaveRule: cycle.leaveRule,
      tiffinPerExtraDay: cycle.tiffinPerExtraDay,
      payments: Array.isArray(cycle.payments) ? cycle.payments.map((p) => ({ ...p })) : [],
      summary: {
        totalCycleDays: stats.totalCycleDays,
        totalCycleTiffins: stats.totalCycleTiffins,
        presentTiffins: stats.presentTiffins,
        afternoonLeaves: stats.afternoonLeaves,
        nightLeaves: stats.nightLeaves,
        totalLeaveTiffins: stats.totalLeaveTiffins,
        holidayDays: stats.holidayDays,
        extraDaysExtended: stats.extraDaysExtended,
        remainderTiffinCredits: stats.remainderTiffinCredits,
        perTiffinRate: Math.round(stats.perTiffinRate * 100) / 100,
        deductionAmount: stats.deductionAmount,
        netPayable: stats.netPayable,
        fixedAmount: paySummary.fixedAmount,
        appliedLeaveDeduction: paySummary.appliedLeaveDeduction,
        amountAfterLeave: paySummary.amountAfterLeave,
        totalPaid: paySummary.totalPaid,
        balanceDue: paySummary.balanceDue,
        missedDates: stats.missedDates.map((m) => ({
          date: m.date,
          label: m.label,
          afternoon: m.afternoon,
          night: m.night,
          note: m.note || '',
        })),
      },
      archivedAt: new Date().toISOString(),
    };
  }

  function getMonthCalendarCells(year, monthIndex) {
    const firstOfMonth = new Date(year, monthIndex, 1);
    const startWeekday = firstOfMonth.getDay(); // 0=Sun..6=Sat
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
    const cells = [];

    for (let i = 0; i < startWeekday; i++) {
      cells.push(null);
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = formatISO(new Date(year, monthIndex, day));
      cells.push({ day, iso });
    }
    return cells;
  }

  global.MessLogic = {
    PLAN_LABELS,
    parseISO,
    formatISO,
    daysBetweenISO,
    formatShortDate,
    formatMediumDate,
    formatWeekdayDate,
    formatMonthYear,
    formatCurrency,
    getActiveSlots,
    getCycleEndDate,
    enumerateCycleDates,
    getDayStatus,
    computeCycleStats,
    computePaymentSummary,
    syncCyclePaymentStatus,
    normalizePhoneForWhatsApp,
    buildTelLink,
    buildWhatsAppLink,
    generateWhatsAppReport,
    createArchiveRecord,
    getMonthCalendarCells,
  };
})(window);
