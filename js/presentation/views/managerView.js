/**
 * Mục 3.7.6: Màn hình Quản trị tổng hợp của Quản lý
 * (Dashboard KPI & Báo cáo UC-11, Thực đơn & Định lượng UC-2,
 * Trung tâm phê duyệt ngoại lệ, Khuyến mại UC-10, Nhân viên & RBAC UC-1/UC-9).
 */
import {
    VAI_TRO_META,
    TRANG_THAI_PHUC_VU,
    TRANG_THAI_PHUC_VU_META,
    TRANG_THAI_KIEM_KHO_META,
    TRANG_THAI_CA_META,
    TRANG_THAI_KM,
    TRANG_THAI_KM_META,
    TRANG_THAI_NHAN_VIEN,
    TRANG_THAI_NHAN_VIEN_META,
    TRANG_THAI_BAN_META,
    CA_TRUC_TYPE,
    CA_TRUC_LABEL,
    KHU_VUC_PHAN_CONG_OPTIONS
} from '../../domain/enums.js';
import { formatVND, formatQty, formatDateTimeVN } from '../../domain/rules.js';
import { icons } from '../components/icons.js';
import { escapeHtml, renderBadge, renderKpiCard, renderEmptyState } from '../components/uiPrimitives.js';

export function renderManagerView({
    analytics,
    menuData,
    areasWithTables = { areas: [], tables: [] },
    promos,
    staffList,
    shiftSchedules = [],
    activeSubTab = 'reports', // 'reports' | 'menu' | 'tables' | 'approvals' | 'promos' | 'staff'
    reportShiftFilter = 'ALL',
    reportDateFrom = '',
    reportDateTo = '',
    menuSearch = '',
    menuStatusFilter = 'ALL',
    auditSearch = '',
    auditActionFilter = 'ALL'
}) {
    const {
        totalRevenue,
        cashRevenue,
        qrRevenue,
        invoiceCount,
        avgTicket,
        openAlertsCount,
        pendingApprovalCount,
        topDishes,
        pendingStocktakes,
        pendingShifts,
        auditLogs,
        shifts = [],
        revenueByShift = [],
        revenueByDay = [],
        cancelledItemsReport = [],
        totalCancelledValue = 0,
        staffPerformance = [],
        tablePerformance = []
    } = analytics;

    const cashPct = totalRevenue > 0 ? Math.round((cashRevenue / totalRevenue) * 100) : 0;
    const qrPct = totalRevenue > 0 ? 100 - cashPct : 0;
    const maxDishRev = Math.max(1, ...topDishes.map((d) => d.doanh_thu));
    const todayIso = new Date().toISOString().slice(0, 10);

    const mq = menuSearch.trim().toLowerCase();
    const filteredMenuItems = menuData.items.filter((m) => {
        if (menuStatusFilter !== 'ALL' && m.trang_thai_phuc_vu !== menuStatusFilter) return false;
        if (mq && !m.ten_mon.toLowerCase().includes(mq) && !(m.ten_danh_muc || '').toLowerCase().includes(mq)) return false;
        return true;
    });

    const aq = auditSearch.trim().toLowerCase();
    const uniqueAuditActions = [...new Set(auditLogs.map((l) => l.hanh_dong))];
    const filteredAuditLogs = auditLogs.filter((l) => {
        if (auditActionFilter !== 'ALL' && l.hanh_dong !== auditActionFilter) return false;
        if (
            aq &&
            !String(l.ten_nhan_vien || '').toLowerCase().includes(aq) &&
            !String(l.doi_tuong || '').toLowerCase().includes(aq) &&
            !String(l.chi_tiet || '').toLowerCase().includes(aq)
        ) {
            return false;
        }
        return true;
    });

    return `
    <div class="space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
                <h1 class="text-xl font-extrabold text-navy">Quản trị Tổng hợp &amp; Báo cáo Doanh thu</h1>
                <p class="text-xs sm:text-sm text-slate-500">Theo dõi KPI Tiền mặt vs VietQR, cấu hình Thực đơn + Định lượng, Sơ đồ bàn, Khuyến mại &amp; Phê duyệt ngoại lệ.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
                <button type="button" data-action="export-db-json" class="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3 py-2 text-xs font-bold text-navy hover:bg-slate-50 cursor-pointer">
                    ${icons.download('w-4 h-4')}
                    <span>Xuất JSON</span>
                </button>
                <label class="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3 py-2 text-xs font-bold text-navy hover:bg-slate-50 cursor-pointer">
                    ${icons.upload('w-4 h-4')}
                    <span>Nhập JSON</span>
                    <input type="file" accept="application/json,.json" data-action="import-db-json" class="hidden" />
                </label>
            </div>
        </div>

        <!-- Manager Sub-tabs -->
        <div class="flex flex-wrap items-center gap-2 border-b border-line pb-2">
            <button type="button" data-action="mgr-tab" data-tab="reports" class="touch-target rounded-xl px-4 py-2 text-xs font-bold cursor-pointer ${activeSubTab === 'reports' ? 'bg-navy text-white' : 'bg-white border border-line text-slate-700 hover:bg-slate-50'}">
                Dashboard &amp; Báo cáo
            </button>
            <button type="button" data-action="mgr-tab" data-tab="menu" class="touch-target rounded-xl px-4 py-2 text-xs font-bold cursor-pointer ${activeSubTab === 'menu' ? 'bg-navy text-white' : 'bg-white border border-line text-slate-700 hover:bg-slate-50'}">
                Thực đơn &amp; Định lượng (${menuData.items.length})
            </button>
            <button type="button" data-action="mgr-tab" data-tab="tables" class="touch-target rounded-xl px-4 py-2 text-xs font-bold cursor-pointer ${activeSubTab === 'tables' ? 'bg-navy text-white' : 'bg-white border border-line text-slate-700 hover:bg-slate-50'}">
                Khu vực &amp; Bàn (${areasWithTables.tables.length})
            </button>
            <button type="button" data-action="mgr-tab" data-tab="approvals" class="touch-target inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold cursor-pointer ${activeSubTab === 'approvals' ? 'bg-navy text-white' : 'bg-white border border-line text-slate-700 hover:bg-slate-50'}">
                <span>Trung tâm phê duyệt</span>
                ${
                    pendingApprovalCount > 0
                        ? `<span class="rounded-full bg-amberbrand px-2 py-0.5 text-[10px] font-extrabold text-white tabular-nums">${pendingApprovalCount}</span>`
                        : ''
                }
            </button>
            <button type="button" data-action="mgr-tab" data-tab="promos" class="touch-target rounded-xl px-4 py-2 text-xs font-bold cursor-pointer ${activeSubTab === 'promos' ? 'bg-navy text-white' : 'bg-white border border-line text-slate-700 hover:bg-slate-50'}">
                Khuyến mại (${promos.length})
            </button>
            <button type="button" data-action="mgr-tab" data-tab="staff" class="touch-target rounded-xl px-4 py-2 text-xs font-bold cursor-pointer ${activeSubTab === 'staff' ? 'bg-navy text-white' : 'bg-white border border-line text-slate-700 hover:bg-slate-50'}">
                Nhân viên &amp; Phân ca (${staffList.length})
            </button>
        </div>

        ${
            activeSubTab === 'reports'
                ? `<div class="space-y-4">
                    <!-- UC-11 Filter & Export Bar -->
                    <section class="rounded-2xl border border-line bg-white p-4 shadow-sm flex flex-wrap items-end justify-between gap-3">
                        <div class="flex flex-wrap items-end gap-2.5 text-xs">
                            <div>
                                <label for="rpt-shift" class="block font-semibold text-slate-600 mb-1">Lọc theo Ca</label>
                                <select id="rpt-shift" data-action="mgr-report-shift" class="h-9 rounded-lg border border-slate-300 bg-white px-2.5 font-semibold">
                                    <option value="ALL" ${reportShiftFilter === 'ALL' ? 'selected' : ''}>Tất cả các ca</option>
                                    ${shifts.map((s) => `<option value="${s.ma_ca}" ${String(reportShiftFilter) === String(s.ma_ca) ? 'selected' : ''}>Ca #${s.ma_ca} (${escapeHtml(s.ngay_lam_viec)})</option>`).join('')}
                                </select>
                            </div>
                            <div>
                                <label for="rpt-from" class="block font-semibold text-slate-600 mb-1">Từ ngày</label>
                                <input id="rpt-from" data-input="mgr-report-from" type="date" value="${escapeHtml(reportDateFrom)}" class="h-9 rounded-lg border border-slate-300 px-2.5 tabular-nums" />
                            </div>
                            <div>
                                <label for="rpt-to" class="block font-semibold text-slate-600 mb-1">Đến ngày</label>
                                <input id="rpt-to" data-input="mgr-report-to" type="date" value="${escapeHtml(reportDateTo)}" class="h-9 rounded-lg border border-slate-300 px-2.5 tabular-nums" />
                            </div>
                            <button type="button" data-action="mgr-report-reset-filter" class="h-9 rounded-lg border border-line bg-slate-50 px-3 font-bold text-slate-600 hover:bg-slate-100 cursor-pointer">Đặt lại</button>
                        </div>
                        <div class="flex flex-wrap items-center gap-2">
                            <button type="button" data-action="export-report-csv" data-report-type="revenue" class="touch-target inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 cursor-pointer">
                                ${icons.download('w-4 h-4')}
                                <span>Xuất CSV Doanh thu</span>
                            </button>
                            <button type="button" data-action="export-report-csv" data-report-type="cancelled" class="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3.5 py-2 text-xs font-bold text-navy hover:bg-slate-50 cursor-pointer">
                                ${icons.download('w-4 h-4')}
                                <span>Xuất CSV Món hủy</span>
                            </button>
                        </div>
                    </section>

                    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
                        ${renderKpiCard({ title: 'Tổng doanh thu đã thu', value: formatVND(totalRevenue), subtitle: `${invoiceCount} hóa đơn đã chốt`, iconHtml: icons.chart('w-5 h-5'), tone: 'navy' })}
                        ${renderKpiCard({ title: 'Giá trị bình quân / HĐ', value: formatVND(avgTicket), subtitle: `Tiền mặt ${cashPct}% · VietQR ${qrPct}%`, iconHtml: icons.receipt('w-5 h-5'), tone: 'emerald' })}
                        ${renderKpiCard({ title: 'Giá trị món hủy', value: formatVND(totalCancelledValue), subtitle: `${cancelledItemsReport.length} dòng hủy ghi vết`, iconHtml: icons.xCircle('w-5 h-5'), tone: 'amber' })}
                        ${renderKpiCard({ title: 'Phiếu chờ Quản lý duyệt', value: String(pendingApprovalCount), subtitle: `${openAlertsCount} cảnh báo tồn kho`, iconHtml: icons.shield('w-5 h-5'), tone: 'rose' })}
                    </div>

                    <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
                        <!-- Payment Method Split Chart -->
                        <section class="lg:col-span-5 rounded-2xl border border-line bg-white p-5 shadow-sm space-y-4">
                            <h2 class="text-sm font-extrabold text-navy">Cơ cấu Doanh thu: Tiền mặt vs VietQR</h2>
                            <div class="h-6 w-full rounded-full bg-slate-100 overflow-hidden flex" role="img" aria-label="Biểu đồ tỷ lệ Tiền mặt và VietQR">
                                <div class="bg-navy h-full" style="width:${cashPct}%"></div>
                                <div class="bg-amberbrand h-full" style="width:${qrPct}%"></div>
                            </div>
                            <div class="space-y-2 text-xs">
                                <div class="flex items-center justify-between rounded-xl bg-navy-soft p-3">
                                    <span class="inline-flex items-center gap-2 font-bold text-navy">
                                        <span class="h-3 w-3 rounded-full bg-navy"></span> Tiền mặt (${cashPct}%)
                                    </span>
                                    <span class="font-extrabold text-navy tabular-nums">${escapeHtml(formatVND(cashRevenue))}</span>
                                </div>
                                <div class="flex items-center justify-between rounded-xl bg-amberbrand-soft p-3">
                                    <span class="inline-flex items-center gap-2 font-bold text-amberbrand-dark">
                                        <span class="h-3 w-3 rounded-full bg-amberbrand"></span> Chuyển khoản VietQR (${qrPct}%)
                                    </span>
                                    <span class="font-extrabold text-amberbrand-dark tabular-nums">${escapeHtml(formatVND(qrRevenue))}</span>
                                </div>
                            </div>
                        </section>

                        <!-- Top Selling Dishes Chart -->
                        <section class="lg:col-span-7 rounded-2xl border border-line bg-white p-5 shadow-sm space-y-3">
                            <h2 class="text-sm font-extrabold text-navy">Top món gọi nhiều &amp; Doanh thu ước tính</h2>
                            <div class="space-y-2.5">
                                ${topDishes
                                    .map((d) => {
                                        const pct = Math.max(6, Math.round((d.doanh_thu / maxDishRev) * 100));
                                        return `
                                        <div class="space-y-1">
                                            <div class="flex items-center justify-between text-xs">
                                                <span class="font-bold text-slate-800 truncate">${escapeHtml(d.ten_mon)} <span class="text-slate-400 font-normal">(${d.so_luong} phần)</span></span>
                                                <span class="font-extrabold text-navy tabular-nums">${escapeHtml(formatVND(d.doanh_thu))}</span>
                                            </div>
                                            <div class="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                                                <div class="h-full rounded-full ${d.khu_che_bien === 'QuayBar' ? 'bg-amberbrand' : 'bg-navy'}" style="width:${pct}%"></div>
                                            </div>
                                        </div>`;
                                    })
                                    .join('')}
                            </div>
                        </section>
                    </div>

                    <!-- Revenue by Shift & Day (UC-11) -->
                    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <section class="rounded-2xl border border-line bg-white p-5 shadow-sm space-y-3">
                            <h2 class="text-sm font-extrabold text-navy">Doanh thu theo Ca làm việc</h2>
                            <div class="overflow-x-auto">
                                <table class="w-full text-left text-xs">
                                    <thead class="border-b border-line text-slate-500">
                                        <tr>
                                            <th class="py-2 pr-2 font-semibold">Ca / Ngày</th>
                                            <th class="py-2 px-2 font-semibold">Thu ngân</th>
                                            <th class="py-2 px-2 text-right font-semibold">Tiền mặt</th>
                                            <th class="py-2 px-2 text-right font-semibold">VietQR</th>
                                            <th class="py-2 pl-2 text-right font-semibold">Tổng thu</th>
                                        </tr>
                                    </thead>
                                    <tbody class="divide-y divide-slate-100">
                                        ${revenueByShift
                                            .map(
                                                (s) => `
                                            <tr>
                                                <td class="py-2 pr-2 font-bold text-navy tabular-nums">#${s.ma_ca} (${escapeHtml(s.ngay_lam_viec)})</td>
                                                <td class="py-2 px-2">${escapeHtml(s.ten_nhan_vien)}</td>
                                                <td class="py-2 px-2 text-right tabular-nums">${escapeHtml(formatVND(s.tien_mat))}</td>
                                                <td class="py-2 px-2 text-right tabular-nums">${escapeHtml(formatVND(s.viet_qr))}</td>
                                                <td class="py-2 pl-2 text-right font-extrabold tabular-nums text-emerald-700">${escapeHtml(formatVND(s.tong_thu))}</td>
                                            </tr>`
                                            )
                                            .join('')}
                                    </tbody>
                                </table>
                            </div>
                        </section>

                        <section class="rounded-2xl border border-line bg-white p-5 shadow-sm space-y-3">
                            <h2 class="text-sm font-extrabold text-navy">Doanh thu theo Ngày</h2>
                            <div class="overflow-x-auto">
                                <table class="w-full text-left text-xs">
                                    <thead class="border-b border-line text-slate-500">
                                        <tr>
                                            <th class="py-2 pr-2 font-semibold">Ngày</th>
                                            <th class="py-2 px-2 text-right font-semibold">Số GD</th>
                                            <th class="py-2 px-2 text-right font-semibold">Tiền mặt</th>
                                            <th class="py-2 px-2 text-right font-semibold">VietQR</th>
                                            <th class="py-2 pl-2 text-right font-semibold">Tổng</th>
                                        </tr>
                                    </thead>
                                    <tbody class="divide-y divide-slate-100">
                                        ${revenueByDay
                                            .map(
                                                (d) => `
                                            <tr>
                                                <td class="py-2 pr-2 font-bold text-navy tabular-nums">${escapeHtml(d.ngay)}</td>
                                                <td class="py-2 px-2 text-right tabular-nums">${d.so_giao_dich}</td>
                                                <td class="py-2 px-2 text-right tabular-nums">${escapeHtml(formatVND(d.tien_mat))}</td>
                                                <td class="py-2 px-2 text-right tabular-nums">${escapeHtml(formatVND(d.viet_qr))}</td>
                                                <td class="py-2 pl-2 text-right font-extrabold tabular-nums text-navy">${escapeHtml(formatVND(d.tong_thu))}</td>
                                            </tr>`
                                            )
                                            .join('') || '<tr><td colspan="5" class="py-4 text-center text-slate-400">Chưa có giao dịch trong khoảng lọc.</td></tr>'}
                                    </tbody>
                                </table>
                            </div>
                        </section>
                    </div>

                    <!-- Staff & Table Performance + Cancelled Items (UC-11) -->
                    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <section class="rounded-2xl border border-line bg-white p-5 shadow-sm space-y-3">
                            <h2 class="text-sm font-extrabold text-navy">Hiệu suất Nhân viên</h2>
                            <div class="overflow-x-auto">
                                <table class="w-full text-left text-xs">
                                    <thead class="border-b border-line text-slate-500">
                                        <tr>
                                            <th class="py-2 pr-2 font-semibold">Nhân viên</th>
                                            <th class="py-2 px-2 font-semibold">Vai trò</th>
                                            <th class="py-2 px-2 text-right font-semibold">Khối lượng</th>
                                            <th class="py-2 pl-2 text-right font-semibold">Doanh thu / TB</th>
                                        </tr>
                                    </thead>
                                    <tbody class="divide-y divide-slate-100">
                                        ${staffPerformance
                                            .map((sp) => {
                                                const roleMeta = VAI_TRO_META[sp.vai_tro];
                                                let vol = '—';
                                                let metric = '—';
                                                if (sp.vai_tro === 'PhucVu') {
                                                    vol = `${sp.so_don_phuc_vu} đơn bàn`;
                                                    metric = formatVND(sp.doanh_thu_phuc_vu);
                                                } else if (sp.vai_tro === 'ThuNgan') {
                                                    vol = `${sp.so_hoa_don_thu} hóa đơn`;
                                                    metric = formatVND(sp.doanh_thu_thu_ngan);
                                                } else if (sp.vai_tro === 'BepPhaChe') {
                                                    vol = `${sp.so_mon_hoan_tat} món xong`;
                                                    metric = `${sp.thoi_gian_che_bien_tb} phút TB`;
                                                }
                                                return `
                                                <tr>
                                                    <td class="py-2 pr-2 font-bold text-slate-900">${escapeHtml(sp.ho_ten)}</td>
                                                    <td class="py-2 px-2">${renderBadge(roleMeta, roleMeta?.short)}</td>
                                                    <td class="py-2 px-2 text-right tabular-nums">${escapeHtml(vol)}</td>
                                                    <td class="py-2 pl-2 text-right font-bold tabular-nums text-navy">${escapeHtml(metric)}</td>
                                                </tr>`;
                                            })
                                            .join('')}
                                    </tbody>
                                </table>
                            </div>
                        </section>

                        <section class="rounded-2xl border border-line bg-white p-5 shadow-sm space-y-3">
                            <h2 class="text-sm font-extrabold text-navy">Hiệu suất Bàn &amp; Khu vực</h2>
                            <div class="overflow-x-auto max-h-64 overflow-y-auto">
                                <table class="w-full text-left text-xs">
                                    <thead class="border-b border-line text-slate-500">
                                        <tr>
                                            <th class="py-2 pr-2 font-semibold">Bàn</th>
                                            <th class="py-2 px-2 font-semibold">Khu vực</th>
                                            <th class="py-2 px-2 text-right font-semibold">Lượt khách</th>
                                            <th class="py-2 px-2 text-right font-semibold">TB ngồi</th>
                                            <th class="py-2 pl-2 text-right font-semibold">Doanh thu</th>
                                        </tr>
                                    </thead>
                                    <tbody class="divide-y divide-slate-100">
                                        ${tablePerformance
                                            .filter((t) => t.so_luot > 0)
                                            .map(
                                                (t) => `
                                            <tr>
                                                <td class="py-2 pr-2 font-extrabold text-navy">${escapeHtml(t.so_ban)}</td>
                                                <td class="py-2 px-2 text-slate-600">${escapeHtml(t.ten_khu_vuc)}</td>
                                                <td class="py-2 px-2 text-right tabular-nums">${t.so_luot}</td>
                                                <td class="py-2 px-2 text-right tabular-nums">${t.thoi_gian_ngoi_tb}p</td>
                                                <td class="py-2 pl-2 text-right font-bold tabular-nums text-emerald-700">${escapeHtml(formatVND(t.doanh_thu))}</td>
                                            </tr>`
                                            )
                                            .join('') || '<tr><td colspan="5" class="py-4 text-center text-slate-400">Chưa có lượt phục vụ.</td></tr>'}
                                    </tbody>
                                </table>
                            </div>
                        </section>
                    </div>

                    <!-- Cancelled Items Detail Report -->
                    <section class="rounded-2xl border border-line bg-white p-5 shadow-sm space-y-3">
                        <div class="flex items-center justify-between gap-2">
                            <h2 class="text-sm font-extrabold text-navy">Danh sách Món hủy / Điều chỉnh (${cancelledItemsReport.length} dòng)</h2>
                            <span class="text-xs font-bold text-rose-700 tabular-nums">Tổng giá trị hủy: ${escapeHtml(formatVND(totalCancelledValue))}</span>
                        </div>
                        <div class="overflow-x-auto">
                            <table class="w-full text-left text-xs">
                                <thead class="border-b border-line text-slate-500">
                                    <tr>
                                        <th class="py-2 pr-2 font-semibold">Thời gian</th>
                                        <th class="py-2 px-2 font-semibold">Bàn</th>
                                        <th class="py-2 px-2 font-semibold">Món</th>
                                        <th class="py-2 px-2 text-right font-semibold">Giá trị</th>
                                        <th class="py-2 px-2 font-semibold">Lý do</th>
                                        <th class="py-2 pl-2 font-semibold">Người duyệt</th>
                                    </tr>
                                </thead>
                                <tbody class="divide-y divide-slate-100">
                                    ${cancelledItemsReport
                                        .map(
                                            (c) => `
                                        <tr>
                                            <td class="py-2 pr-2 tabular-nums text-slate-500">${escapeHtml(formatDateTimeVN(c.thoi_gian_dat))}</td>
                                            <td class="py-2 px-2 font-bold">${escapeHtml(c.so_ban)}</td>
                                            <td class="py-2 px-2 font-semibold">${c.so_luong}× ${escapeHtml(c.ten_mon)}</td>
                                            <td class="py-2 px-2 text-right tabular-nums text-rose-700 font-bold">${escapeHtml(formatVND(c.gia_tri_uoc_tinh))}</td>
                                            <td class="py-2 px-2 text-slate-600">${escapeHtml(c.ly_do_huy)}</td>
                                            <td class="py-2 pl-2 font-semibold text-navy">${escapeHtml(c.nguoi_duyet)}</td>
                                        </tr>`
                                        )
                                        .join('') || '<tr><td colspan="6" class="py-4 text-center text-slate-400">Chưa có món hủy nào được ghi nhận.</td></tr>'}
                                </tbody>
                            </table>
                        </div>
                    </section>

                    <!-- Audit Log (NFR7) -->
                    <section class="rounded-2xl border border-line bg-white p-5 shadow-sm space-y-3">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <h2 class="text-sm font-extrabold text-navy">Nhật ký Kiểm toán &amp; Hủy món sau chế biến (Audit Log — NFR7)</h2>
                            <div class="flex flex-wrap items-center gap-2 text-xs">
                                <input type="search" data-input="audit-search" value="${escapeHtml(auditSearch)}" placeholder="Tìm nhật ký…" class="h-9 rounded-lg border border-slate-300 px-3" />
                                <select data-action="audit-action-filter" aria-label="Lọc loại hành động" class="h-9 rounded-lg border border-slate-300 bg-white px-2.5 font-semibold">
                                    <option value="ALL" ${auditActionFilter === 'ALL' ? 'selected' : ''}>Tất cả hành động</option>
                                    ${uniqueAuditActions.map((act) => `<option value="${escapeHtml(act)}" ${auditActionFilter === act ? 'selected' : ''}>${escapeHtml(act)}</option>`).join('')}
                                </select>
                                <button type="button" data-action="export-report-csv" data-report-type="audit" class="h-9 rounded-lg border border-line bg-slate-50 px-3 font-bold text-navy hover:bg-slate-100 cursor-pointer">
                                    Xuất CSV
                                </button>
                            </div>
                        </div>
                        <div class="overflow-x-auto max-h-80 overflow-y-auto">
                            <table class="w-full text-left text-xs">
                                <thead class="border-b border-line text-slate-500">
                                    <tr>
                                        <th class="py-2 pr-2 font-semibold">Thời gian</th>
                                        <th class="py-2 px-2 font-semibold">Người thực hiện</th>
                                        <th class="py-2 px-2 font-semibold">Hành động</th>
                                        <th class="py-2 px-2 font-semibold">Đối tượng</th>
                                        <th class="py-2 pl-2 font-semibold">Chi tiết</th>
                                    </tr>
                                </thead>
                                <tbody class="divide-y divide-slate-100">
                                    ${filteredAuditLogs
                                        .map(
                                            (l) => `
                                        <tr>
                                            <td class="py-2 pr-2 tabular-nums text-slate-500 whitespace-nowrap">${escapeHtml(formatDateTimeVN(l.thoi_gian))}</td>
                                            <td class="py-2 px-2 font-semibold text-slate-800">${escapeHtml(l.ten_nhan_vien)}</td>
                                            <td class="py-2 px-2"><span class="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-navy">${escapeHtml(l.hanh_dong)}</span></td>
                                            <td class="py-2 px-2 font-semibold">${escapeHtml(l.doi_tuong)}</td>
                                            <td class="py-2 pl-2 text-slate-600">${escapeHtml(l.chi_tiet)}</td>
                                        </tr>`
                                        )
                                        .join('')}
                                </tbody>
                            </table>
                        </div>
                    </section>
                </div>`
                : activeSubTab === 'menu'
                  ? `<section class="rounded-2xl border border-line bg-white p-5 shadow-sm space-y-4">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <h2 class="text-sm font-extrabold text-navy">Danh mục Thực đơn &amp; Định lượng Nguyên liệu (UC-2)</h2>
                                <p class="text-xs text-slate-500">Cập nhật giá không hồi tố đơn cũ (BR-23). Xóa mềm nếu đã có lịch sử giao dịch (BR-25).</p>
                            </div>
                            <div class="flex flex-wrap items-center gap-2">
                                <button type="button" data-action="open-categories-modal" class="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3.5 py-2 text-xs font-bold text-navy hover:bg-slate-50 cursor-pointer">
                                    ${icons.layers('w-4 h-4')}
                                    <span>Quản lý danh mục (${menuData.categories.length})</span>
                                </button>
                                <button type="button" data-action="open-menu-modal" class="touch-target inline-flex items-center gap-1.5 rounded-xl bg-amberbrand px-4 py-2 text-xs font-extrabold text-white hover:bg-amberbrand-hover cursor-pointer">
                                    ${icons.plus('w-4 h-4')}
                                    <span>Thêm món mới</span>
                                </button>
                            </div>
                        </div>

                        <div class="flex flex-wrap items-center gap-2 text-xs">
                            <input type="search" data-input="mgr-menu-search" value="${escapeHtml(menuSearch)}" placeholder="Tìm món hoặc danh mục…" class="h-9 w-full sm:w-64 rounded-lg border border-slate-300 px-3" />
                            <select data-action="mgr-menu-status-filter" aria-label="Lọc trạng thái món" class="h-9 rounded-lg border border-slate-300 bg-white px-2.5 font-semibold">
                                <option value="ALL" ${menuStatusFilter === 'ALL' ? 'selected' : ''}>Tất cả trạng thái</option>
                                <option value="${TRANG_THAI_PHUC_VU.CON_MON}" ${menuStatusFilter === TRANG_THAI_PHUC_VU.CON_MON ? 'selected' : ''}>Còn món</option>
                                <option value="${TRANG_THAI_PHUC_VU.TAM_HET}" ${menuStatusFilter === TRANG_THAI_PHUC_VU.TAM_HET ? 'selected' : ''}>Tạm hết</option>
                                <option value="${TRANG_THAI_PHUC_VU.NGUNG_KINH_DOANH}" ${menuStatusFilter === TRANG_THAI_PHUC_VU.NGUNG_KINH_DOANH ? 'selected' : ''}>Ngừng kinh doanh</option>
                            </select>
                        </div>

                        <div class="overflow-x-auto">
                            <table class="w-full text-left text-xs sm:text-sm">
                                <thead class="border-b border-line text-xs text-slate-500">
                                    <tr>
                                        <th class="py-2.5 pr-2 font-semibold">Tên món</th>
                                        <th class="py-2.5 px-2 font-semibold">Danh mục / Khu</th>
                                        <th class="py-2.5 px-2 text-right font-semibold">Đơn giá</th>
                                        <th class="py-2.5 px-2 font-semibold">Định lượng tiêu hao (BR-26)</th>
                                        <th class="py-2.5 px-2 font-semibold">Trạng thái</th>
                                        <th class="py-2.5 pl-2 text-right font-semibold">Thao tác</th>
                                    </tr>
                                </thead>
                                <tbody class="divide-y divide-slate-100">
                                    ${filteredMenuItems
                                        .map(
                                            (m) => `
                                        <tr>
                                            <td class="py-3 pr-2">
                                                <div class="font-bold text-slate-900">${escapeHtml(m.ten_mon)}</div>
                                                <div class="text-xs text-slate-500">${escapeHtml(m.bien_the || m.don_vi_tinh)}</div>
                                            </td>
                                            <td class="py-3 px-2 text-xs">
                                                <div class="font-semibold">${escapeHtml(m.ten_danh_muc)}</div>
                                                <div class="text-slate-500">${m.khu_che_bien === 'QuayBar' ? 'Quầy Bar' : 'Khu Bếp'}</div>
                                            </td>
                                            <td class="py-3 px-2 text-right font-extrabold tabular-nums text-navy">${escapeHtml(formatVND(m.don_gia))}</td>
                                            <td class="py-3 px-2 text-xs text-slate-600">
                                                ${
                                                    m.recipes.length > 0
                                                        ? m.recipes.map((r) => `<span class="inline-block rounded bg-slate-100 px-2 py-0.5 mr-1 mb-1 tabular-nums">${escapeHtml(r.ten_nguyen_lieu)}: ${formatQty(r.so_luong_tieu_hao)} ${escapeHtml(r.don_vi_tinh_chuan)}</span>`).join('')
                                                        : '<span class="text-slate-400">Không định lượng kho</span>'
                                                }
                                            </td>
                                            <td class="py-3 px-2">
                                                <button type="button" data-action="toggle-dish-serving" data-mon-id="${m.ma_mon}" title="Nhấn để chuyển Còn món / Tạm hết" class="cursor-pointer">
                                                    ${renderBadge(TRANG_THAI_PHUC_VU_META[m.trang_thai_phuc_vu])}
                                                </button>
                                            </td>
                                            <td class="py-3 pl-2 text-right whitespace-nowrap">
                                                <button type="button" data-action="open-menu-modal" data-mon-id="${m.ma_mon}" class="rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-navy hover:bg-slate-50 cursor-pointer">Sửa</button>
                                                ${
                                                    m.trang_thai_phuc_vu === TRANG_THAI_PHUC_VU.NGUNG_KINH_DOANH
                                                        ? `<button type="button" data-action="restore-menu-item" data-mon-id="${m.ma_mon}" class="ml-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer">Mở bán</button>`
                                                        : `<button type="button" data-action="delete-menu-item" data-mon-id="${m.ma_mon}" class="ml-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer">Ngừng / Xóa</button>`
                                                }
                                            </td>
                                        </tr>`
                                        )
                                        .join('')}
                                </tbody>
                            </table>
                        </div>
                    </section>`
                  : activeSubTab === 'tables'
                    ? `<div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                        <!-- CRUD Khu vực -->
                        <section class="lg:col-span-5 rounded-2xl border border-line bg-white p-5 shadow-sm space-y-4">
                            <h2 class="text-sm font-extrabold text-navy">Quản lý Khu vực (UC-3 «crud»)</h2>
                            <form data-form="save-area" class="space-y-2.5 text-xs">
                                <div>
                                    <label for="area-name" class="block font-semibold text-slate-700 mb-1">Tên khu vực mới</label>
                                    <input id="area-name" name="ten_khu_vuc" type="text" required placeholder="Vd: Sân thượng tầng 2…" class="h-10 w-full rounded-xl border border-slate-300 px-3" />
                                </div>
                                <div>
                                    <label for="area-desc" class="block font-semibold text-slate-700 mb-1">Mô tả</label>
                                    <input id="area-desc" name="mo_ta" type="text" placeholder="Không gian ngoài trời…" class="h-10 w-full rounded-xl border border-slate-300 px-3" />
                                </div>
                                <button type="submit" class="touch-target w-full rounded-xl bg-navy px-4 py-2.5 font-extrabold text-white hover:bg-navy-dark cursor-pointer">
                                    Thêm khu vực
                                </button>
                            </form>

                            <div class="divide-y divide-slate-100 border-t border-line pt-2">
                                ${areasWithTables.areas
                                    .map(
                                        (k) => `
                                    <div class="py-2.5 flex items-center justify-between gap-2 text-xs">
                                        <div>
                                            <div class="font-bold text-navy">${escapeHtml(k.ten_khu_vuc)}</div>
                                            <div class="text-slate-500">${escapeHtml(k.mo_ta || '—')}</div>
                                        </div>
                                        <div class="flex items-center gap-1.5">
                                            <button type="button" data-action="open-area-modal" data-area-id="${k.ma_khu_vuc}" class="rounded-lg border border-line px-2 py-1 font-semibold text-navy hover:bg-slate-50 cursor-pointer">Sửa</button>
                                            <button type="button" data-action="delete-area" data-area-id="${k.ma_khu_vuc}" class="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer">Xóa</button>
                                        </div>
                                    </div>`
                                    )
                                    .join('')}
                            </div>
                        </section>

                        <!-- CRUD Bàn -->
                        <section class="lg:col-span-7 rounded-2xl border border-line bg-white p-5 shadow-sm space-y-4">
                            <div class="flex items-center justify-between gap-2">
                                <h2 class="text-sm font-extrabold text-navy">Danh sách Bàn nhà hàng (${areasWithTables.tables.length} bàn)</h2>
                                <button type="button" data-action="open-table-crud-modal" class="touch-target inline-flex items-center gap-1.5 rounded-xl bg-amberbrand px-3.5 py-2 text-xs font-extrabold text-white hover:bg-amberbrand-hover cursor-pointer">
                                    ${icons.plus('w-4 h-4')}
                                    <span>Thêm bàn</span>
                                </button>
                            </div>
                            <div class="overflow-x-auto">
                                <table class="w-full text-left text-xs">
                                    <thead class="border-b border-line text-slate-500">
                                        <tr>
                                            <th class="py-2 pr-2 font-semibold">Số bàn</th>
                                            <th class="py-2 px-2 font-semibold">Khu vực</th>
                                            <th class="py-2 px-2 text-center font-semibold">Sức chứa</th>
                                            <th class="py-2 px-2 font-semibold">Trạng thái</th>
                                            <th class="py-2 pl-2 text-right font-semibold">Thao tác</th>
                                        </tr>
                                    </thead>
                                    <tbody class="divide-y divide-slate-100">
                                        ${areasWithTables.tables
                                            .map((t) => {
                                                const areaName = areasWithTables.areas.find((a) => a.ma_khu_vuc === t.ma_khu_vuc)?.ten_khu_vuc || '';
                                                return `
                                                <tr>
                                                    <td class="py-2.5 pr-2 font-extrabold text-navy">${escapeHtml(t.so_ban)}</td>
                                                    <td class="py-2.5 px-2 text-slate-600">${escapeHtml(areaName)}</td>
                                                    <td class="py-2.5 px-2 text-center tabular-nums">${t.suc_chua} chỗ</td>
                                                    <td class="py-2.5 px-2">${renderBadge(TRANG_THAI_BAN_META[t.trang_thai])}</td>
                                                    <td class="py-2.5 pl-2 text-right whitespace-nowrap">
                                                        <button type="button" data-action="open-table-crud-modal" data-table-id="${t.ma_ban}" class="rounded-lg border border-line px-2.5 py-1 font-semibold text-navy hover:bg-slate-50 cursor-pointer">Sửa</button>
                                                        <button type="button" data-action="delete-table-crud" data-table-id="${t.ma_ban}" class="ml-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer">Xóa</button>
                                                    </td>
                                                </tr>`;
                                            })
                                            .join('')}
                                    </tbody>
                                </table>
                            </div>
                        </section>
                    </div>`
                    : activeSubTab === 'approvals'
                      ? `<div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <section class="rounded-2xl border border-line bg-white p-5 shadow-sm space-y-3">
                            <h2 class="text-sm font-extrabold text-navy">Phiếu Kiểm kho lệch &gt; 3% chờ duyệt (BR-22)</h2>
                            ${
                                pendingStocktakes.length === 0
                                    ? renderEmptyState({ title: 'Không có phiếu kiểm kho chờ duyệt', description: 'Tất cả phiếu kiểm kê có độ lệch > 3% đã được xử lý.' })
                                    : pendingStocktakes
                                          .map(
                                              (p) => `
                                        <div class="rounded-xl border border-amber-200 bg-amber-50/40 p-4 space-y-2.5 text-xs">
                                            <div class="flex items-center justify-between">
                                                <span class="font-extrabold text-navy">Phiếu kiểm #${p.ma_phieu_kiem} · ${escapeHtml(p.ten_nhan_vien_lap)}</span>
                                                ${renderBadge(TRANG_THAI_KIEM_KHO_META[p.trang_thai_phieu])}
                                            </div>
                                            <p class="text-slate-600">${escapeHtml(p.ghi_chu || '')}</p>
                                            <div class="space-y-1">
                                                ${p.chi_tiet
                                                    .map(
                                                        (c) => `
                                                    <div class="rounded-lg bg-white border border-line px-2.5 py-1.5 flex justify-between tabular-nums">
                                                        <span>${escapeHtml(c.ten_nguyen_lieu)}: Sổ ${formatQty(c.ton_so_sach)} → TT ${formatQty(c.ton_thuc_te)}</span>
                                                        <strong class="text-rose-700">${c.deviation_percent || 0}%</strong>
                                                    </div>`
                                                    )
                                                    .join('')}
                                            </div>
                                            <input id="st-mgr-note-${p.ma_phieu_kiem}" type="text" placeholder="Ghi chú duyệt / từ chối của Quản lý…" class="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs" />
                                            <div class="flex gap-2 pt-1">
                                                <button type="button" data-action="approve-stocktake" data-id="${p.ma_phieu_kiem}" data-approve="true" class="touch-target flex-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer">Duyệt điều chỉnh</button>
                                                <button type="button" data-action="approve-stocktake" data-id="${p.ma_phieu_kiem}" data-approve="false" class="touch-target flex-1 rounded-xl border border-rose-300 bg-white px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50 cursor-pointer">Từ chối</button>
                                            </div>
                                        </div>`
                                          )
                                          .join('')
                            }
                        </section>

                        <section class="rounded-2xl border border-line bg-white p-5 shadow-sm space-y-3">
                            <h2 class="text-sm font-extrabold text-navy">Ca làm việc chênh lệch tiền mặt chờ duyệt (BR-31)</h2>
                            ${
                                pendingShifts.length === 0
                                    ? renderEmptyState({ title: 'Không có ca lệch quỹ chờ duyệt', description: 'Mọi ca chốt lệch tiền mặt đều đã được xác nhận.' })
                                    : pendingShifts
                                          .map(
                                              (s) => `
                                        <div class="rounded-xl border border-amber-200 bg-amber-50/40 p-4 space-y-2.5 text-xs">
                                            <div class="flex items-center justify-between">
                                                <span class="font-extrabold text-navy">Ca #${s.ma_ca} · ${escapeHtml(s.ten_nhan_vien)}</span>
                                                ${renderBadge(TRANG_THAI_CA_META[s.trang_thai_ca])}
                                            </div>
                                            <div class="grid grid-cols-3 gap-2 tabular-nums">
                                                <div>Lý thuyết: <strong>${escapeHtml(formatVND(s.tien_mat_ly_thuyet))}</strong></div>
                                                <div>Thực tế: <strong>${escapeHtml(formatVND(s.tien_cuoi_ca_thuc_te))}</strong></div>
                                                <div class="text-rose-700">Lệch: <strong>${escapeHtml(formatVND(s.chenh_lech))}</strong></div>
                                            </div>
                                            <p class="text-slate-700">Lý do: ${escapeHtml(s.ly_do_chenh_lech || '')}</p>
                                            <input id="sh-mgr-note-${s.ma_ca}" type="text" placeholder="Ghi chú duyệt / yêu cầu đếm lại…" class="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs" />
                                            <div class="flex gap-2">
                                                <button type="button" data-action="approve-shift" data-id="${s.ma_ca}" class="touch-target flex-1 rounded-xl bg-navy px-3 py-2 text-xs font-bold text-white hover:bg-navy-dark cursor-pointer">
                                                    Phê duyệt &amp; Khóa ca (BR-32)
                                                </button>
                                                <button type="button" data-action="reject-shift" data-id="${s.ma_ca}" class="touch-target flex-1 rounded-xl border border-rose-300 bg-white px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50 cursor-pointer">
                                                    Từ chối / Đếm lại
                                                </button>
                                            </div>
                                        </div>`
                                          )
                                          .join('')
                            }
                        </section>
                    </div>`
                      : activeSubTab === 'promos'
                        ? `<div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                            <section class="lg:col-span-5 rounded-2xl border border-line bg-white p-5 shadow-sm space-y-3">
                                <h2 class="text-sm font-extrabold text-navy">Tạo mã Khuyến mại mới (UC-10)</h2>
                                <form data-form="save-promo" class="space-y-3">
                                    <div>
                                        <label for="km-code" class="block text-xs font-semibold text-slate-700 mb-1">Mã Code</label>
                                        <input id="km-code" name="ma_code" type="text" required placeholder="CUOITUAN15…" class="h-10 w-full rounded-xl border border-slate-300 px-3 text-xs font-bold uppercase" />
                                    </div>
                                    <div>
                                        <label for="km-name" class="block text-xs font-semibold text-slate-700 mb-1">Tên chương trình</label>
                                        <input id="km-name" name="ten_chuong_trinh" type="text" required placeholder="Giảm 15% cuối tuần…" class="h-10 w-full rounded-xl border border-slate-300 px-3 text-xs" />
                                    </div>
                                    <div class="grid grid-cols-2 gap-2">
                                        <div>
                                            <label for="km-type" class="block text-xs font-semibold text-slate-700 mb-1">Loại giảm</label>
                                            <select id="km-type" name="loai_giam_gia" class="h-10 w-full rounded-xl border border-slate-300 px-3 text-xs font-semibold">
                                                <option value="PhanTram">Phần trăm (%)</option>
                                                <option value="SoTienCoDinh">Số tiền cố định (đ)</option>
                                            </select>
                                        </div>
                                        <div>
                                            <label for="km-val" class="block text-xs font-semibold text-slate-700 mb-1">Giá trị giảm</label>
                                            <input id="km-val" name="gia_tri_giam" type="number" min="1" required value="15" class="h-10 w-full rounded-xl border border-slate-300 px-3 text-xs font-bold tabular-nums" />
                                        </div>
                                    </div>
                                    <div>
                                        <label for="km-min" class="block text-xs font-semibold text-slate-700 mb-1">Đơn tối thiểu (VNĐ)</label>
                                        <input id="km-min" name="dieu_kien_toi_thieu" type="number" min="0" step="10000" value="300000" class="h-10 w-full rounded-xl border border-slate-300 px-3 text-xs font-bold tabular-nums" />
                                    </div>
                                    <div class="grid grid-cols-2 gap-2">
                                        <div>
                                            <label for="km-start" class="block text-xs font-semibold text-slate-700 mb-1">Ngày bắt đầu</label>
                                            <input id="km-start" name="ngay_bat_dau" type="date" value="${todayIso}" class="h-10 w-full rounded-xl border border-slate-300 px-3 text-xs tabular-nums" />
                                        </div>
                                        <div>
                                            <label for="km-end" class="block text-xs font-semibold text-slate-700 mb-1">Ngày kết thúc</label>
                                            <input id="km-end" name="ngay_ket_thuc" type="date" value="${new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)}" class="h-10 w-full rounded-xl border border-slate-300 px-3 text-xs tabular-nums" />
                                        </div>
                                    </div>
                                    <button type="submit" class="touch-target w-full rounded-xl bg-amberbrand px-4 py-2.5 text-xs font-extrabold text-white hover:bg-amberbrand-hover cursor-pointer">
                                        Lưu chương trình khuyến mại
                                    </button>
                                </form>
                            </section>

                            <section class="lg:col-span-7 rounded-2xl border border-line bg-white p-5 shadow-sm space-y-3">
                                <h2 class="text-sm font-extrabold text-navy">Danh sách Khuyến mại</h2>
                                <div class="space-y-2.5">
                                    ${promos
                                        .map(
                                            (k) => `
                                        <div class="rounded-xl border border-line p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                                            <div>
                                                <div class="flex flex-wrap items-center gap-2">
                                                    <span class="rounded-lg bg-navy px-2.5 py-0.5 font-extrabold text-white">${escapeHtml(k.ma_code)}</span>
                                                    <span class="font-bold text-slate-900">${escapeHtml(k.ten_chuong_trinh)}</span>
                                                    ${renderBadge(TRANG_THAI_KM_META[k.trang_thai])}
                                                </div>
                                                <p class="mt-1 text-slate-500 tabular-nums">
                                                    Giảm ${k.loai_giam_gia === 'PhanTram' ? `${k.gia_tri_giam}%` : formatVND(k.gia_tri_giam)} ·
                                                    Đơn tối thiểu ${escapeHtml(formatVND(k.dieu_kien_toi_thieu))} ·
                                                    Hiệu lực ${escapeHtml(k.ngay_bat_dau)} → ${escapeHtml(k.ngay_ket_thuc)} ·
                                                    Đã dùng ${k.so_lan_su_dung || 0} lượt
                                                </p>
                                            </div>
                                            <div class="flex items-center gap-1.5">
                                                <button type="button" data-action="open-promo-modal" data-id="${k.ma_khuyen_mai}" class="rounded-lg border border-line px-2.5 py-1.5 font-semibold text-navy hover:bg-slate-50 cursor-pointer">Sửa</button>
                                                <button type="button" data-action="toggle-promo" data-id="${k.ma_khuyen_mai}" class="rounded-lg border px-2.5 py-1.5 font-bold cursor-pointer ${
                                                    k.trang_thai === TRANG_THAI_KM.KICH_HOAT
                                                        ? 'border-amber-300 bg-amber-50 text-amber-800'
                                                        : 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                                }">
                                                    ${k.trang_thai === TRANG_THAI_KM.KICH_HOAT ? 'Tạm ngừng' : 'Kích hoạt'}
                                                </button>
                                                ${
                                                    k.trang_thai !== TRANG_THAI_KM.HET_HAN
                                                        ? `<button type="button" data-action="end-promo" data-id="${k.ma_khuyen_mai}" class="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 font-bold text-rose-700 hover:bg-rose-100 cursor-pointer">Kết thúc</button>`
                                                        : ''
                                                }
                                            </div>
                                        </div>`
                                        )
                                        .join('')}
                                </div>
                            </section>
                        </div>`
                        : `<div class="space-y-4">
                            <div class="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
                                <section class="xl:col-span-4 rounded-2xl border border-line bg-white p-5 shadow-sm space-y-3">
                                    <h2 class="text-sm font-extrabold text-navy">Thêm tài khoản Nhân viên (UC-1, UC-9)</h2>
                                    <form data-form="save-staff" class="space-y-3">
                                        <div>
                                            <label for="stf-name" class="block text-xs font-semibold text-slate-700 mb-1">Họ tên</label>
                                            <input id="stf-name" name="ho_ten" type="text" required placeholder="Nguyễn Văn A…" class="h-10 w-full rounded-xl border border-slate-300 px-3 text-xs" />
                                        </div>
                                        <div>
                                            <label for="stf-phone" class="block text-xs font-semibold text-slate-700 mb-1">Số điện thoại (Tên đăng nhập)</label>
                                            <input id="stf-phone" name="so_dien_thoai" type="tel" required placeholder="0901000099…" class="h-10 w-full rounded-xl border border-slate-300 px-3 text-xs tabular-nums" />
                                        </div>
                                        <div class="grid grid-cols-2 gap-2">
                                            <div>
                                                <label for="stf-role" class="block text-xs font-semibold text-slate-700 mb-1">Vai trò RBAC</label>
                                                <select id="stf-role" name="vai_tro" class="h-10 w-full rounded-xl border border-slate-300 px-3 text-xs font-semibold">
                                                    ${Object.entries(VAI_TRO_META)
                                                        .map(([val, meta]) => `<option value="${val}">${escapeHtml(meta.label)}</option>`)
                                                        .join('')}
                                                </select>
                                            </div>
                                            <div>
                                                <label for="stf-zone" class="block text-xs font-semibold text-slate-700 mb-1">Khu vực phụ trách</label>
                                                <select id="stf-zone" name="khu_vuc_phu_trach" class="h-10 w-full rounded-xl border border-slate-300 px-3 text-xs font-semibold">
                                                    ${KHU_VUC_PHAN_CONG_OPTIONS.map((z) => `<option value="${escapeHtml(z)}">${escapeHtml(z)}</option>`).join('')}
                                                </select>
                                            </div>
                                        </div>
                                        <button type="submit" class="touch-target w-full rounded-xl bg-navy px-4 py-2.5 text-xs font-extrabold text-white hover:bg-navy-dark cursor-pointer">
                                            Tạo nhân viên mới (MK: 123456)
                                        </button>
                                    </form>
                                </section>

                                <section class="xl:col-span-8 rounded-2xl border border-line bg-white p-5 shadow-sm space-y-3">
                                    <h2 class="text-sm font-extrabold text-navy">Danh sách Nhân sự &amp; Phân quyền</h2>
                                    <div class="overflow-x-auto">
                                        <table class="w-full text-left text-xs">
                                            <thead class="border-b border-line text-slate-500">
                                                <tr>
                                                    <th class="py-2 pr-2 font-semibold">Nhân viên</th>
                                                    <th class="py-2 px-2 font-semibold">SĐT</th>
                                                    <th class="py-2 px-2 font-semibold">Vai trò</th>
                                                    <th class="py-2 px-2 font-semibold">Khu phụ trách</th>
                                                    <th class="py-2 px-2 font-semibold">Trạng thái</th>
                                                    <th class="py-2 pl-2 text-right font-semibold">Thao tác</th>
                                                </tr>
                                            </thead>
                                            <tbody class="divide-y divide-slate-100">
                                                ${staffList
                                                    .map((nv) => {
                                                        const isLocked = nv.trang_thai_lam_viec !== TRANG_THAI_NHAN_VIEN.DANG_LAM;
                                                        return `
                                                    <tr>
                                                        <td class="py-2.5 pr-2 font-bold text-slate-900">${escapeHtml(nv.ho_ten)}</td>
                                                        <td class="py-2.5 px-2 tabular-nums">${escapeHtml(nv.so_dien_thoai)}</td>
                                                        <td class="py-2.5 px-2">${renderBadge(VAI_TRO_META[nv.vai_tro])}</td>
                                                        <td class="py-2.5 px-2 text-slate-600">${escapeHtml(nv.khu_vuc_phu_trach || '—')}</td>
                                                        <td class="py-2.5 px-2">${renderBadge(TRANG_THAI_NHAN_VIEN_META[nv.trang_thai_lam_viec])}</td>
                                                        <td class="py-2.5 pl-2 text-right whitespace-nowrap">
                                                            <button type="button" data-action="open-staff-modal" data-id="${nv.ma_nhan_vien}" class="rounded-lg border border-line px-2.5 py-1 font-semibold text-navy hover:bg-slate-50 cursor-pointer">Sửa</button>
                                                            <button type="button" data-action="toggle-staff-status" data-id="${nv.ma_nhan_vien}" class="ml-1 rounded-lg border px-2.5 py-1 font-semibold cursor-pointer ${
                                                                isLocked
                                                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                                                    : 'border-rose-200 bg-rose-50 text-rose-700'
                                                            }">
                                                                ${isLocked ? 'Mở khóa' : 'Khóa'}
                                                            </button>
                                                        </td>
                                                    </tr>`;
                                                    })
                                                    .join('')}
                                            </tbody>
                                        </table>
                                    </div>
                                </section>
                            </div>

                            <!-- UC-9: Lịch phân ca & Phân công khu vực -->
                            <div class="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
                                <section class="xl:col-span-4 rounded-2xl border border-line bg-white p-5 shadow-sm space-y-3">
                                    <h2 class="text-sm font-extrabold text-navy">Lập lịch Ca làm việc &amp; Phân công khu vực (UC-9)</h2>
                                    <form data-form="save-shift-schedule" class="space-y-3 text-xs">
                                        <div class="grid grid-cols-2 gap-2">
                                            <div>
                                                <label for="sch-date" class="block font-semibold text-slate-700 mb-1">Ngày làm việc</label>
                                                <input id="sch-date" name="ngay_lam_viec" type="date" value="${todayIso}" required class="h-10 w-full rounded-xl border border-slate-300 px-3 tabular-nums" />
                                            </div>
                                            <div>
                                                <label for="sch-shift" class="block font-semibold text-slate-700 mb-1">Ca trực</label>
                                                <select id="sch-shift" name="ca_truc" class="h-10 w-full rounded-xl border border-slate-300 px-3 font-semibold">
                                                    ${Object.entries(CA_TRUC_LABEL)
                                                        .map(([k, v]) => `<option value="${k}" ${k === CA_TRUC_TYPE.CA_TOI ? 'selected' : ''}>${escapeHtml(v)}</option>`)
                                                        .join('')}
                                                </select>
                                            </div>
                                        </div>
                                        <div class="grid grid-cols-2 gap-2">
                                            <div>
                                                <label for="sch-staff" class="block font-semibold text-slate-700 mb-1">Nhân viên</label>
                                                <select id="sch-staff" name="ma_nhan_vien" class="h-10 w-full rounded-xl border border-slate-300 px-3 font-semibold">
                                                    ${staffList.map((nv) => `<option value="${nv.ma_nhan_vien}">${escapeHtml(nv.ho_ten)} (${escapeHtml(VAI_TRO_META[nv.vai_tro]?.short || nv.vai_tro)})</option>`).join('')}
                                                </select>
                                            </div>
                                            <div>
                                                <label for="sch-zone" class="block font-semibold text-slate-700 mb-1">Khu vực phân công</label>
                                                <select id="sch-zone" name="khu_vuc_phan_cong" class="h-10 w-full rounded-xl border border-slate-300 px-3 font-semibold">
                                                    ${KHU_VUC_PHAN_CONG_OPTIONS.map((z) => `<option value="${escapeHtml(z)}">${escapeHtml(z)}</option>`).join('')}
                                                </select>
                                            </div>
                                        </div>
                                        <div>
                                            <label for="sch-note" class="block font-semibold text-slate-700 mb-1">Ghi chú phân công</label>
                                            <input id="sch-note" name="ghi_chu" type="text" placeholder="Vd: Phụ trách thêm dãy bàn ngoài trời…" class="h-10 w-full rounded-xl border border-slate-300 px-3" />
                                        </div>
                                        <button type="submit" class="touch-target w-full rounded-xl bg-amberbrand px-4 py-2.5 font-extrabold text-white hover:bg-amberbrand-hover cursor-pointer">
                                            Lưu lịch phân ca
                                        </button>
                                    </form>
                                </section>

                                <section class="xl:col-span-8 rounded-2xl border border-line bg-white p-5 shadow-sm space-y-3">
                                    <h2 class="text-sm font-extrabold text-navy">Bảng phân ca hiện hành (${shiftSchedules.length})</h2>
                                    <div class="overflow-x-auto max-h-80 overflow-y-auto">
                                        <table class="w-full text-left text-xs">
                                            <thead class="border-b border-line text-slate-500">
                                                <tr>
                                                    <th class="py-2 pr-2 font-semibold">Ngày</th>
                                                    <th class="py-2 px-2 font-semibold">Ca trực</th>
                                                    <th class="py-2 px-2 font-semibold">Nhân viên</th>
                                                    <th class="py-2 px-2 font-semibold">Khu phân công</th>
                                                    <th class="py-2 pl-2 text-right font-semibold">Xóa</th>
                                                </tr>
                                            </thead>
                                            <tbody class="divide-y divide-slate-100">
                                                ${shiftSchedules
                                                    .map(
                                                        (s) => `
                                                    <tr>
                                                        <td class="py-2 pr-2 tabular-nums font-semibold">${escapeHtml(s.ngay_lam_viec)}</td>
                                                        <td class="py-2 px-2">${escapeHtml(CA_TRUC_LABEL[s.ca_truc] || s.ca_truc)}</td>
                                                        <td class="py-2 px-2 font-bold text-navy">${escapeHtml(s.ho_ten)}</td>
                                                        <td class="py-2 px-2 text-slate-700">${escapeHtml(s.khu_vuc_phan_cong || '—')}</td>
                                                        <td class="py-2 pl-2 text-right">
                                                            <button type="button" data-action="delete-shift-schedule" data-id="${s.ma_lich}" class="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer">Xóa</button>
                                                        </td>
                                                    </tr>`
                                                    )
                                                    .join('')}
                                            </tbody>
                                        </table>
                                    </div>
                                </section>
                            </div>
                        </div>`
        }
    </div>
    `;
}
