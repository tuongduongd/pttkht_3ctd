/**
 * Mục 3.7.1: Sơ đồ bàn 3 khu vực & Quản lý bàn (UC-3: Mở bàn, Đổi/Gộp/Tách/Xác nhận dọn).
 * Thiết kế Mobile-first 1 tay với vùng chạm >= 44x44px.
 */
import { TRANG_THAI_BAN, TRANG_THAI_BAN_META } from '../../domain/enums.js';
import { formatVND, formatTimeHM } from '../../domain/rules.js';
import { icons } from '../components/icons.js';
import { escapeHtml, renderBadge, renderEmptyState } from '../components/uiPrimitives.js';

export function renderTableMapView({ areas, tables, areaFilter = 'ALL', statusFilter = 'ALL' }) {
    const counts = {
        all: tables.length,
        Trong: tables.filter((t) => t.trang_thai === TRANG_THAI_BAN.TRONG).length,
        CoKhach: tables.filter((t) => t.trang_thai === TRANG_THAI_BAN.CO_KHACH).length,
        ChoThanhToan: tables.filter((t) => t.trang_thai === TRANG_THAI_BAN.CHO_THANH_TOAN).length,
        ChoDon: tables.filter((t) => t.trang_thai === TRANG_THAI_BAN.CHO_DON).length
    };

    const filtered = tables.filter((t) => {
        if (areaFilter !== 'ALL' && t.ma_khu_vuc !== Number(areaFilter)) return false;
        if (statusFilter !== 'ALL' && t.trang_thai !== statusFilter) return false;
        return true;
    });

    return `
    <div class="space-y-4">
        <!-- Header & Summary Strip -->
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
                <h1 class="text-xl font-extrabold text-navy">Sơ đồ bàn nhà hàng</h1>
                <p class="text-xs sm:text-sm text-slate-500">Chạm vào bàn để mở bàn gọi món, đổi/gộp/tách bàn hoặc xác nhận dọn sạch.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2 text-xs">
                <button type="button" data-action="filter-table-status" data-status="ALL" class="touch-target rounded-xl border px-3 py-1.5 font-semibold cursor-pointer ${statusFilter === 'ALL' ? 'bg-navy text-white border-navy' : 'bg-white text-slate-700 border-line hover:bg-slate-50'}">
                    Tất cả (<span class="tabular-nums">${counts.all}</span>)
                </button>
                <button type="button" data-action="filter-table-status" data-status="${TRANG_THAI_BAN.TRONG}" class="touch-target rounded-xl border px-3 py-1.5 font-semibold cursor-pointer ${statusFilter === TRANG_THAI_BAN.TRONG ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50'}">
                    Trống (<span class="tabular-nums">${counts.Trong}</span>)
                </button>
                <button type="button" data-action="filter-table-status" data-status="${TRANG_THAI_BAN.CO_KHACH}" class="touch-target rounded-xl border px-3 py-1.5 font-semibold cursor-pointer ${statusFilter === TRANG_THAI_BAN.CO_KHACH ? 'bg-amberbrand text-white border-amberbrand' : 'bg-white text-amber-800 border-amber-300 hover:bg-amber-50'}">
                    Có khách (<span class="tabular-nums">${counts.CoKhach}</span>)
                </button>
                <button type="button" data-action="filter-table-status" data-status="${TRANG_THAI_BAN.CHO_THANH_TOAN}" class="touch-target rounded-xl border px-3 py-1.5 font-semibold cursor-pointer ${statusFilter === TRANG_THAI_BAN.CHO_THANH_TOAN ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-blue-700 border-blue-200 hover:bg-blue-50'}">
                    Chờ thanh toán (<span class="tabular-nums">${counts.ChoThanhToan}</span>)
                </button>
                <button type="button" data-action="filter-table-status" data-status="${TRANG_THAI_BAN.CHO_DON}" class="touch-target rounded-xl border px-3 py-1.5 font-semibold cursor-pointer ${statusFilter === TRANG_THAI_BAN.CHO_DON ? 'bg-violet-600 text-white border-violet-600' : 'bg-white text-violet-700 border-violet-200 hover:bg-violet-50'}">
                    Chờ dọn (<span class="tabular-nums">${counts.ChoDon}</span>)
                </button>
            </div>
        </div>

        <!-- Area Filter Pills -->
        <div class="flex flex-wrap items-center gap-2 pb-1">
            <button
                type="button"
                data-action="filter-table-area"
                data-area="ALL"
                class="touch-target shrink-0 rounded-full border px-4 py-2 text-xs font-bold cursor-pointer ${
                    areaFilter === 'ALL' ? 'bg-amberbrand text-white border-amberbrand' : 'bg-white text-slate-700 border-line hover:bg-slate-50'
                }"
            >
                Tất cả khu vực
            </button>
            ${areas
                .map((area) => {
                    const active = String(areaFilter) === String(area.ma_khu_vuc);
                    return `<button
                        type="button"
                        data-action="filter-table-area"
                        data-area="${area.ma_khu_vuc}"
                        class="touch-target shrink-0 rounded-full border px-4 py-2 text-xs font-bold cursor-pointer ${
                            active ? 'bg-amberbrand text-white border-amberbrand' : 'bg-white text-slate-700 border-line hover:bg-slate-50'
                        }"
                    >
                        ${escapeHtml(area.ten_khu_vuc)}
                    </button>`;
                })
                .join('')}
        </div>

        <!-- Table Cards Grid -->
        ${
            filtered.length === 0
                ? renderEmptyState({
                      title: 'Không có bàn phù hợp bộ lọc',
                      description: 'Hãy chuyển bộ lọc trạng thái hoặc khu vực để xem toàn bộ bàn của quán.'
                  })
                : `<div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
                    ${filtered
                        .map((table) => {
                            const meta = TRANG_THAI_BAN_META[table.trang_thai] || TRANG_THAI_BAN_META.Trong;
                            const areaName = areas.find((a) => a.ma_khu_vuc === table.ma_khu_vuc)?.ten_khu_vuc || '';
                            const hasOrder = Boolean(table.activeOrder);

                            return `
                            <button
                                type="button"
                                data-action="select-table"
                                data-table-id="${table.ma_ban}"
                                class="group relative min-w-0 text-left rounded-2xl border-2 p-3 sm:p-4 shadow-sm btn-transition cursor-pointer flex flex-col justify-between min-h-[144px] ${meta.cardBorderClass}"
                            >
                                <div class="absolute top-0 inset-x-4 h-1 rounded-b-full ${meta.accentBarClass}" aria-hidden="true"></div>

                                <div class="flex flex-wrap items-start justify-between gap-1.5 pt-1">
                                    <div class="min-w-0">
                                        <span class="text-lg sm:text-xl font-extrabold text-navy tabular-nums">${escapeHtml(table.so_ban)}</span>
                                        <p class="text-[11px] font-medium text-slate-500 truncate">${escapeHtml(areaName)}</p>
                                    </div>
                                    ${renderBadge(meta)}
                                </div>

                                <div class="mt-3 space-y-1.5">
                                    ${
                                        hasOrder
                                            ? `
                                            <div class="flex items-center justify-between text-xs text-slate-600">
                                                <span class="inline-flex items-center gap-1">${icons.users('w-3.5 h-3.5')} <span class="tabular-nums">${table.activeOrder.so_luong_khach}/${table.suc_chua}</span></span>
                                                <span class="inline-flex items-center gap-1 tabular-nums">${icons.clock('w-3.5 h-3.5')} ${escapeHtml(formatTimeHM(table.activeOrder.thoi_gian_mo))}</span>
                                            </div>
                                            <div class="flex items-center justify-between pt-1 border-t border-slate-200/70">
                                                <span class="text-[11px] font-medium text-slate-500 tabular-nums">${table.itemCount} món</span>
                                                <span class="text-sm font-extrabold text-navy tabular-nums">${escapeHtml(formatVND(table.runningTotal))}</span>
                                            </div>
                                            ${
                                                table.readyCount > 0
                                                    ? `<div class="rounded-lg bg-teal-600 text-white px-2 py-1 text-[11px] font-bold text-center tabular-nums">
                                                        ${table.readyCount} món đã xong — Ra đồ ngay
                                                    </div>`
                                                    : ''
                                            }`
                                            : table.trang_thai === TRANG_THAI_BAN.CHO_DON
                                              ? `<div class="rounded-lg bg-violet-100 text-violet-800 px-2.5 py-2 text-xs font-semibold text-center">
                                                    Chạm để xác nhận đã dọn sạch
                                                </div>`
                                              : `<div class="flex items-center justify-between text-xs text-slate-500 pt-2">
                                                    <span class="inline-flex items-center gap-1">${icons.users('w-3.5 h-3.5')} ${table.suc_chua} chỗ</span>
                                                    <span class="font-semibold text-emerald-700">Chạm để mở bàn</span>
                                                </div>`
                                    }
                                </div>
                            </button>`;
                        })
                        .join('')}
                </div>`
        }
    </div>
    `;
}
