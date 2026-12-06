/**
 * Mục 3.7.6: Màn hình Quản trị tổng hợp của Quản lý
 * (Dashboard KPI & Báo cáo UC-11, Thực đơn & Định lượng UC-2,
 * Trung tâm phê duyệt ngoại lệ, Khuyến mại UC-10, Nhân viên & RBAC UC-1/UC-9).
 */
import {
    VAI_TRO_META,
    TRANG_THAI_PHUC_VU_META,
    TRANG_THAI_KIEM_KHO_META,
    TRANG_THAI_CA_META,
    TRANG_THAI_KM
} from '../../domain/enums.js';
import { formatVND, formatQty, formatDateTimeVN } from '../../domain/rules.js';
import { icons } from '../components/icons.js';
import { escapeHtml, renderBadge, renderKpiCard, renderEmptyState } from '../components/uiPrimitives.js';

export function renderManagerView({
    analytics,
    menuData,
    promos,
    staffList,
    activeSubTab = 'reports' // 'reports' | 'menu' | 'approvals' | 'promos' | 'staff'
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
        auditLogs
    } = analytics;

    const cashPct = totalRevenue > 0 ? Math.round((cashRevenue / totalRevenue) * 100) : 0;
    const qrPct = totalRevenue > 0 ? 100 - cashPct : 0;
    const maxDishRev = Math.max(1, ...topDishes.map((d) => d.doanh_thu));

    return `
    <div class="space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
                <h1 class="text-xl font-extrabold text-navy">Quản trị Tổng hợp &amp; Báo cáo Doanh thu</h1>
                <p class="text-xs sm:text-sm text-slate-500">Theo dõi KPI Tiền mặt vs VietQR, cấu hình Thực đơn + Định lượng, Khuyến mại &amp; Phê duyệt ngoại lệ.</p>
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
                Nhân viên &amp; RBAC (${staffList.length})
            </button>
        </div>

        ${
            activeSubTab === 'reports'
                ? `<div class="space-y-4">
                    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
                        ${renderKpiCard({ title: 'Tổng doanh thu đã thu', value: formatVND(totalRevenue), subtitle: `${invoiceCount} hóa đơn đã chốt`, iconHtml: icons.chart('w-5 h-5'), tone: 'navy' })}
                        ${renderKpiCard({ title: 'Giá trị bình quân / HĐ', value: formatVND(avgTicket), subtitle: `Tiền mặt ${cashPct}% · VietQR ${qrPct}%`, iconHtml: icons.receipt('w-5 h-5'), tone: 'emerald' })}
                        ${renderKpiCard({ title: 'Cảnh báo tồn kho', value: String(openAlertsCount), subtitle: 'Nguyên liệu dưới ngưỡng', iconHtml: icons.boxes('w-5 h-5'), tone: 'amber' })}
                        ${renderKpiCard({ title: 'Phiếu chờ Quản lý duyệt', value: String(pendingApprovalCount), subtitle: 'Kiểm kho >3% & Chốt ca lệch', iconHtml: icons.shield('w-5 h-5'), tone: 'rose' })}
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

                    <!-- Audit Log (NFR7) -->
                    <section class="rounded-2xl border border-line bg-white p-5 shadow-sm space-y-3">
                        <h2 class="text-sm font-extrabold text-navy">Nhật ký Kiểm toán &amp; Hủy món sau chế biến (Audit Log — NFR7)</h2>
                        <div class="overflow-x-auto">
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
                                    ${auditLogs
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
                            <button type="button" data-action="open-menu-modal" class="touch-target inline-flex items-center gap-1.5 rounded-xl bg-amberbrand px-4 py-2 text-xs font-extrabold text-white hover:bg-amberbrand-hover cursor-pointer">
                                ${icons.plus('w-4 h-4')}
                                <span>Thêm món mới</span>
                            </button>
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
                                    ${menuData.items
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
                                            <td class="py-3 px-2">${renderBadge(TRANG_THAI_PHUC_VU_META[m.trang_thai_phuc_vu])}</td>
                                            <td class="py-3 pl-2 text-right whitespace-nowrap">
                                                <button type="button" data-action="open-menu-modal" data-mon-id="${m.ma_mon}" class="rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-navy hover:bg-slate-50 cursor-pointer">Sửa</button>
                                                <button type="button" data-action="delete-menu-item" data-mon-id="${m.ma_mon}" class="ml-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer">Xóa</button>
                                            </td>
                                        </tr>`
                                        )
                                        .join('')}
                                </tbody>
                            </table>
                        </div>
                    </section>`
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
                                            <button type="button" data-action="approve-shift" data-id="${s.ma_ca}" class="touch-target w-full rounded-xl bg-navy px-3 py-2 text-xs font-bold text-white hover:bg-navy-dark cursor-pointer">
                                                Phê duyệt &amp; Khóa ca (BR-32)
                                            </button>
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
                                                <div class="flex items-center gap-2">
                                                    <span class="rounded-lg bg-navy px-2.5 py-0.5 font-extrabold text-white">${escapeHtml(k.ma_code)}</span>
                                                    <span class="font-bold text-slate-900">${escapeHtml(k.ten_chuong_trinh)}</span>
                                                </div>
                                                <p class="mt-1 text-slate-500 tabular-nums">
                                                    Giảm ${k.loai_giam_gia === 'PhanTram' ? `${k.gia_tri_giam}%` : formatVND(k.gia_tri_giam)} ·
                                                    Đơn tối thiểu ${escapeHtml(formatVND(k.dieu_kien_toi_thieu))}
                                                </p>
                                            </div>
                                            <button type="button" data-action="toggle-promo" data-id="${k.ma_khuyen_mai}" class="touch-target rounded-xl border px-3 py-1.5 font-bold cursor-pointer ${
                                                k.trang_thai === TRANG_THAI_KM.KICH_HOAT
                                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                                    : 'border-slate-300 bg-slate-100 text-slate-600'
                                            }">
                                                ${k.trang_thai === TRANG_THAI_KM.KICH_HOAT ? 'Đang kích hoạt' : 'Đang tạm ngừng'}
                                            </button>
                                        </div>`
                                        )
                                        .join('')}
                                </div>
                            </section>
                        </div>`
                      : `<div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                            <section class="lg:col-span-5 rounded-2xl border border-line bg-white p-5 shadow-sm space-y-3">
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
                                            <input id="stf-zone" name="khu_vuc_phu_trach" type="text" placeholder="Ngoài trời / Bep…" class="h-10 w-full rounded-xl border border-slate-300 px-3 text-xs" />
                                        </div>
                                    </div>
                                    <button type="submit" class="touch-target w-full rounded-xl bg-navy px-4 py-2.5 text-xs font-extrabold text-white hover:bg-navy-dark cursor-pointer">
                                        Tạo nhân viên mới (MK: 123456)
                                    </button>
                                </form>
                            </section>

                            <section class="lg:col-span-7 rounded-2xl border border-line bg-white p-5 shadow-sm space-y-3">
                                <h2 class="text-sm font-extrabold text-navy">Danh sách Nhân sự &amp; Phân quyền</h2>
                                <div class="overflow-x-auto">
                                    <table class="w-full text-left text-xs">
                                        <thead class="border-b border-line text-slate-500">
                                            <tr>
                                                <th class="py-2 pr-2 font-semibold">Nhân viên</th>
                                                <th class="py-2 px-2 font-semibold">SĐT</th>
                                                <th class="py-2 px-2 font-semibold">Vai trò</th>
                                                <th class="py-2 px-2 font-semibold">Khu phụ trách</th>
                                                <th class="py-2 pl-2 font-semibold">Trạng thái</th>
                                            </tr>
                                        </thead>
                                        <tbody class="divide-y divide-slate-100">
                                            ${staffList
                                                .map(
                                                    (nv) => `
                                                <tr>
                                                    <td class="py-2.5 pr-2 font-bold text-slate-900">${escapeHtml(nv.ho_ten)}</td>
                                                    <td class="py-2.5 px-2 tabular-nums">${escapeHtml(nv.so_dien_thoai)}</td>
                                                    <td class="py-2.5 px-2">${renderBadge(VAI_TRO_META[nv.vai_tro])}</td>
                                                    <td class="py-2.5 px-2 text-slate-600">${escapeHtml(nv.khu_vuc_phu_trach || '—')}</td>
                                                    <td class="py-2.5 pl-2 text-emerald-700 font-semibold">${escapeHtml(nv.trang_thai_lam_viec)}</td>
                                                </tr>`
                                                )
                                                .join('')}
                                        </tbody>
                                    </table>
                                </div>
                            </section>
                        </div>`
        }
    </div>
    `;
}
