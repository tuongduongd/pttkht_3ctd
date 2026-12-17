/**
 * Mục 3.7.5: Màn hình Quản lý Kho nguyên liệu (UC-7: Tồn chuẩn, Nhập quy đổi,
 * Xuất thủ công & Xuất tự động theo món BR-17, Kiểm kho > 3% BR-22, Cảnh báo realtime).
 */
import {
    TRANG_THAI_TON_META,
    TRANG_THAI_KIEM_KHO_META,
    TRANG_THAI_CANH_BAO_META,
    LOAI_NGUYEN_LIEU_LABEL,
    LOAI_XUAT
} from '../../domain/enums.js';
import { formatVND, formatQty, formatDateTimeVN, formatDateVN, isIngredientExpiringSoon } from '../../domain/rules.js';
import { icons } from '../components/icons.js';
import { escapeHtml, renderBadge, renderKpiCard } from '../components/uiPrimitives.js';

export function renderInventoryView({
    inventoryData,
    activeSubTab = 'stock', // 'stock' | 'import' | 'export' | 'stocktake' | 'suppliers'
    searchQuery = '',
    categoryFilter = 'ALL',
    quickImportNlId = null,
    importDraftLines = [],
    exportDraftLines = [],
    stocktakeDraft = {}
}) {
    const {
        ingredients,
        suppliers,
        alerts,
        allAlerts = [],
        expiringIngredients = [],
        consumptionSummary = [],
        importReceipts,
        exportReceipts,
        stocktakes
    } = inventoryData;
    const q = searchQuery.trim().toLowerCase();
    const filteredIngredients = ingredients.filter((n) => {
        if (categoryFilter !== 'ALL' && n.loai_nguyen_lieu !== categoryFilter) return false;
        if (q && !n.ten_nguyen_lieu.toLowerCase().includes(q)) return false;
        return true;
    });

    const lowCount = ingredients.filter((n) => n.trang_thai_ton === 'SapHet').length;
    const outCount = ingredients.filter((n) => n.trang_thai_ton === 'HetHang').length;
    const totalStockValue = ingredients.reduce(
        (s, n) => s + Math.max(0, n.so_luong_ton) * (n.gia_nhap_binh_quan || 0),
        0
    );
    const todayStr = new Date().toISOString().slice(0, 10);
    const defaultExpiryStr = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    const activeSuppliers = suppliers.filter((s) => s.trang_thai_hop_tac === 'DangHopTac');
    const draftImportTotal = importDraftLines.reduce(
        (s, l) => s + Math.round(Number(l.so_luong_nhap || 0) * Number(l.don_gia_nhap || 0)),
        0
    );

    return `
    <div class="space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
                <h1 class="text-xl font-extrabold text-navy">Quản lý Kho Nguyên liệu Bia &amp; Thực phẩm</h1>
                <p class="text-xs sm:text-sm text-slate-500">
                    Tự động trừ tồn khi Bếp/Bar báo xong (BR-17). Kiểm kho lệch &gt; 3% tự động chuyển Quản lý duyệt (BR-22).
                </p>
            </div>
        </div>

        <!-- Realtime Low-Stock Alert Banner -->
        ${
            alerts.length > 0
                ? `<section aria-label="Cảnh báo tồn kho thấp" class="rounded-2xl border-2 border-amber-300 bg-amber-50/90 p-3.5 space-y-2">
                    <div class="flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold text-amber-950">
                        <div class="flex items-center gap-2">
                            ${icons.alert('w-4 h-4 text-amberbrand')}
                            <span>Cảnh báo tồn kho thời gian thực (${alerts.length} nguyên liệu dưới ngưỡng)</span>
                        </div>
                        <span class="text-[11px] font-semibold text-slate-600">Lịch sử đã xử lý: ${allAlerts.filter((a) => a.trang_thai_xu_ly === 'DaXuLy').length}</span>
                    </div>
                    <div class="grid grid-cols-1 md:grid-cols-2 gap-2">
                        ${alerts
                            .map((a) => {
                                const isCritical = a.muc_do_canh_bao === 'KhanCap';
                                const alertMeta = TRANG_THAI_CANH_BAO_META[a.trang_thai_xu_ly];
                                return `
                                <div class="rounded-xl border ${isCritical ? 'border-rose-300 bg-rose-50' : 'border-amber-200 bg-white'} px-3 py-2 flex items-center justify-between gap-2">
                                    <div class="min-w-0">
                                        <div class="flex flex-wrap items-center gap-1.5">
                                            <span class="rounded px-1.5 py-0.5 text-[10px] font-extrabold ${isCritical ? 'bg-rose-600 text-white' : 'bg-amberbrand text-white'}">
                                                ${isCritical ? 'KHẨN CẤP' : 'CẦN NHẬP'}
                                            </span>
                                            <span class="text-xs font-bold text-slate-900 truncate">${escapeHtml(a.nguyen_lieu?.ten_nguyen_lieu || 'Nguyên liệu')}</span>
                                            ${renderBadge(alertMeta)}
                                        </div>
                                        <p class="mt-0.5 text-[11px] text-slate-600 tabular-nums">
                                            Tồn: <strong>${escapeHtml(formatQty(a.so_luong_hien_tai))} ${escapeHtml(a.nguyen_lieu?.don_vi_tinh_chuan || '')}</strong>
                                            / Ngưỡng: ${escapeHtml(formatQty(a.nguong_toi_thieu))}
                                        </p>
                                    </div>
                                    <div class="flex items-center gap-1.5 shrink-0">
                                        ${
                                            a.trang_thai_xu_ly === 'Moi'
                                                ? `<button type="button" data-action="mark-alert-viewed" data-alert-id="${a.ma_canh_bao}" class="touch-target rounded-lg border border-line bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50 cursor-pointer">
                                                    Đã xem
                                                </button>`
                                                : ''
                                        }
                                        <button type="button" data-action="quick-restock" data-nl-id="${a.ma_nguyen_lieu}" class="touch-target rounded-lg bg-navy px-3 py-1.5 text-xs font-bold text-white hover:bg-navy-dark cursor-pointer">
                                            Nhập ngay
                                        </button>
                                    </div>
                                </div>`;
                            })
                            .join('')}
                    </div>
                </section>`
                : ''
        }

        ${
            expiringIngredients.length > 0
                ? `<section class="rounded-2xl border border-rose-200 bg-rose-50/70 px-4 py-2.5 text-xs text-rose-900 flex flex-wrap items-center justify-between gap-2">
                    <span><strong>Cảnh báo hạn sử dụng (BR-20):</strong> ${expiringIngredients.map((n) => `${escapeHtml(n.ten_nguyen_lieu)} (${n.expiryInfo.expired ? 'Đã quá hạn' : `còn ${n.expiryInfo.daysLeft} ngày`})`).join(', ')}.</span>
                </section>`
                : ''
        }

        <!-- KPI Summary Strip -->
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
            ${renderKpiCard({ title: 'Tổng mặt hàng kho', value: String(ingredients.length), subtitle: 'Đang theo dõi định lượng', iconHtml: icons.boxes('w-5 h-5'), tone: 'navy' })}
            ${renderKpiCard({ title: 'Giá trị tồn ước tính', value: formatVND(totalStockValue), subtitle: 'Theo giá bình quân gia quyền', iconHtml: icons.cash('w-5 h-5'), tone: 'emerald' })}
            ${renderKpiCard({ title: 'Sắp hết (<= ngưỡng)', value: String(lowCount), subtitle: 'Cảnh báo CanNhap', iconHtml: icons.alert('w-5 h-5'), tone: 'amber' })}
            ${renderKpiCard({ title: 'Hết hàng (<= 0)', value: String(outCount), subtitle: 'Cảnh báo KhanCap', iconHtml: icons.alert('w-5 h-5'), tone: 'rose' })}
        </div>

        <!-- Sub-navigation Tabs -->
        <div class="flex flex-wrap items-center gap-2 border-b border-line pb-2">
            <button type="button" data-action="inv-tab" data-tab="stock" class="touch-target rounded-xl px-4 py-2 text-xs font-bold cursor-pointer ${activeSubTab === 'stock' ? 'bg-navy text-white' : 'bg-white border border-line text-slate-700 hover:bg-slate-50'}">
                Tồn kho chuẩn
            </button>
            <button type="button" data-action="inv-tab" data-tab="import" class="touch-target rounded-xl px-4 py-2 text-xs font-bold cursor-pointer ${activeSubTab === 'import' ? 'bg-navy text-white' : 'bg-white border border-line text-slate-700 hover:bg-slate-50'}">
                Nhập kho quy đổi (${importReceipts.length})
            </button>
            <button type="button" data-action="inv-tab" data-tab="export" class="touch-target rounded-xl px-4 py-2 text-xs font-bold cursor-pointer ${activeSubTab === 'export' ? 'bg-navy text-white' : 'bg-white border border-line text-slate-700 hover:bg-slate-50'}">
                Xuất kho &amp; Tự động trừ (${exportReceipts.length})
            </button>
            <button type="button" data-action="inv-tab" data-tab="stocktake" class="touch-target rounded-xl px-4 py-2 text-xs font-bold cursor-pointer ${activeSubTab === 'stocktake' ? 'bg-navy text-white' : 'bg-white border border-line text-slate-700 hover:bg-slate-50'}">
                Kiểm kho thực tế (${stocktakes.length})
            </button>
            <button type="button" data-action="inv-tab" data-tab="suppliers" class="touch-target rounded-xl px-4 py-2 text-xs font-bold cursor-pointer ${activeSubTab === 'suppliers' ? 'bg-navy text-white' : 'bg-white border border-line text-slate-700 hover:bg-slate-50'}">
                Nhà cung cấp (${suppliers.length})
            </button>
        </div>

        ${
            activeSubTab === 'stock'
                ? `<section class="rounded-2xl border border-line bg-white p-4 shadow-sm space-y-3">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <div class="flex flex-wrap items-center gap-2">
                            <h2 class="text-sm font-extrabold text-navy">Bảng tồn kho theo đơn vị chuẩn</h2>
                            <select data-action="inv-cat-filter" aria-label="Lọc nhóm nguyên liệu" class="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold">
                                <option value="ALL" ${categoryFilter === 'ALL' ? 'selected' : ''}>Tất cả nhóm</option>
                                ${Object.entries(LOAI_NGUYEN_LIEU_LABEL)
                                    .map(([k, v]) => `<option value="${k}" ${categoryFilter === k ? 'selected' : ''}>${escapeHtml(v)}</option>`)
                                    .join('')}
                            </select>
                        </div>
                        <div class="flex flex-wrap items-center gap-2">
                            <div class="relative w-full sm:w-56">
                                <span class="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-400">${icons.search('w-4 h-4')}</span>
                                <label for="inv-search" class="sr-only">Tìm nguyên liệu</label>
                                <input id="inv-search" data-input="inv-search" type="search" value="${escapeHtml(searchQuery)}" placeholder="Tìm nguyên liệu…" class="h-9 w-full rounded-lg border border-slate-300 bg-slate-50 pl-9 pr-3 text-xs" />
                            </div>
                            <button type="button" data-action="open-ingredient-modal" class="touch-target inline-flex items-center gap-1 rounded-xl bg-amberbrand px-3.5 py-1.5 text-xs font-extrabold text-white hover:bg-amberbrand-hover cursor-pointer">
                                ${icons.plus('w-4 h-4')}
                                <span>Thêm nguyên liệu</span>
                            </button>
                        </div>
                    </div>

                    <div class="overflow-x-auto">
                        <table class="w-full text-left text-xs sm:text-sm">
                            <thead class="border-b border-line text-xs text-slate-500">
                                <tr>
                                    <th class="py-2.5 pr-3 font-semibold">Nguyên liệu</th>
                                    <th class="py-2.5 px-2 font-semibold">Nhóm</th>
                                    <th class="py-2.5 px-2 font-semibold">Quy đổi nhập</th>
                                    <th class="py-2.5 px-2 text-right font-semibold">Tồn chuẩn</th>
                                    <th class="py-2.5 px-2 text-right font-semibold">Ngưỡng</th>
                                    <th class="py-2.5 px-2 text-right font-semibold">Giá BQ</th>
                                    <th class="py-2.5 px-2 font-semibold">Hạn SD gần nhất</th>
                                    <th class="py-2.5 px-2 font-semibold">Trạng thái</th>
                                    <th class="py-2.5 pl-2 text-right font-semibold">Sửa</th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-slate-100">
                                ${filteredIngredients
                                    .map((nl) => {
                                        const meta = TRANG_THAI_TON_META[nl.trang_thai_ton];
                                        const exp = isIngredientExpiringSoon(nl.han_su_dung_gan_nhat);
                                        return `
                                        <tr class="hover:bg-slate-50/70">
                                            <td class="py-3 pr-3 font-bold text-slate-900">${escapeHtml(nl.ten_nguyen_lieu)}</td>
                                            <td class="py-3 px-2 text-xs text-slate-600">${escapeHtml(LOAI_NGUYEN_LIEU_LABEL[nl.loai_nguyen_lieu] || nl.loai_nguyen_lieu)}</td>
                                            <td class="py-3 px-2 text-xs tabular-nums text-slate-600">1 ${escapeHtml(nl.don_vi_nhap)} = ${escapeHtml(formatQty(nl.he_so_quy_doi))} ${escapeHtml(nl.don_vi_tinh_chuan)}</td>
                                            <td class="py-3 px-2 text-right font-extrabold tabular-nums text-navy">${escapeHtml(formatQty(nl.so_luong_ton))} ${escapeHtml(nl.don_vi_tinh_chuan)}</td>
                                            <td class="py-3 px-2 text-right tabular-nums text-slate-500">${escapeHtml(formatQty(nl.nguong_toi_thieu))} ${escapeHtml(nl.don_vi_tinh_chuan)}</td>
                                            <td class="py-3 px-2 text-right tabular-nums text-slate-700">${escapeHtml(formatVND(nl.gia_nhap_binh_quan))}</td>
                                            <td class="py-3 px-2 text-xs tabular-nums ${exp.expired ? 'text-rose-700 font-bold' : exp.expiringSoon ? 'text-amber-700 font-bold' : 'text-slate-600'}">
                                                ${escapeHtml(formatDateVN(nl.han_su_dung_gan_nhat))}
                                                ${exp.expired ? ' · Quá hạn' : exp.expiringSoon ? ' · Sắp hết hạn' : ''}
                                            </td>
                                            <td class="py-3 px-2">${renderBadge(meta)}</td>
                                            <td class="py-3 pl-2 text-right">
                                                <button type="button" data-action="open-ingredient-modal" data-nl-id="${nl.ma_nguyen_lieu}" class="rounded-lg border border-line px-2.5 py-1 text-xs font-semibold text-navy hover:bg-slate-50 cursor-pointer">Sửa</button>
                                            </td>
                                        </tr>`;
                                    })
                                    .join('')}
                            </tbody>
                        </table>
                    </div>
                </section>`
                : activeSubTab === 'import'
                  ? `<div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                        <section class="lg:col-span-6 rounded-2xl border border-line bg-white p-5 shadow-sm space-y-3">
                            <h2 class="text-sm font-extrabold text-navy">Lập phiếu Nhập kho nhiều dòng (BR-16, BR-20)</h2>
                            <form data-form="inv-import-add-line" class="rounded-xl border border-line bg-slate-50 p-3 space-y-2.5">
                                <div class="text-xs font-bold text-navy">Thêm dòng mặt hàng vào phiếu nháp</div>
                                <div>
                                    <label for="imp-nl" class="block text-xs font-semibold text-slate-700 mb-1">Nguyên liệu</label>
                                    <select id="imp-nl" name="ma_nguyen_lieu" data-input="imp-nl-select" class="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold">
                                        ${ingredients
                                            .map(
                                                (n) => `<option value="${n.ma_nguyen_lieu}" ${Number(quickImportNlId) === n.ma_nguyen_lieu ? 'selected' : ''}>
                                                    ${escapeHtml(n.ten_nguyen_lieu)} (Đơn vị nhập: ${escapeHtml(n.don_vi_nhap)} = ${n.he_so_quy_doi} ${escapeHtml(n.don_vi_tinh_chuan)})
                                                </option>`
                                            )
                                            .join('')}
                                    </select>
                                </div>
                                <div class="grid grid-cols-2 gap-2.5">
                                    <div>
                                        <label for="imp-qty" class="block text-xs font-semibold text-slate-700 mb-1">SL theo đơn vị nhập</label>
                                        <input id="imp-qty" name="so_luong_nhap" type="number" min="0.1" step="0.1" value="2" required class="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold tabular-nums" />
                                    </div>
                                    <div>
                                        <label for="imp-price" class="block text-xs font-semibold text-slate-700 mb-1">Đơn giá nhập (VNĐ)</label>
                                        <input id="imp-price" name="don_gia_nhap" type="number" min="0" step="1000" value="925000" required class="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold tabular-nums" />
                                    </div>
                                </div>
                                <div class="grid grid-cols-2 gap-2.5">
                                    <div>
                                        <label for="imp-expiry" class="block text-xs font-semibold text-slate-700 mb-1">Hạn sử dụng (≥ hôm nay)</label>
                                        <input id="imp-expiry" name="han_su_dung" type="date" min="${todayStr}" value="${defaultExpiryStr}" required class="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs tabular-nums" />
                                    </div>
                                    <div>
                                        <label for="imp-lot" class="block text-xs font-semibold text-slate-700 mb-1">Số lô</label>
                                        <input id="imp-lot" name="so_lo" type="text" placeholder="LO-2026…" class="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs" />
                                    </div>
                                </div>
                                <button type="submit" class="touch-target rounded-xl border border-navy bg-white px-4 py-2 text-xs font-bold text-navy hover:bg-navy-soft cursor-pointer">
                                    + Thêm vào danh sách phiếu nhập
                                </button>
                            </form>

                            ${
                                importDraftLines.length > 0
                                    ? `<div class="rounded-xl border border-amber-200 bg-amber-50/40 p-3 space-y-2 text-xs">
                                        <div class="flex items-center justify-between font-extrabold text-navy">
                                            <span>Danh sách chờ nhập (${importDraftLines.length} dòng)</span>
                                            <span class="tabular-nums text-amberbrand-dark">${escapeHtml(formatVND(draftImportTotal))}</span>
                                        </div>
                                        <div class="space-y-1.5">
                                            ${importDraftLines
                                                .map(
                                                    (l, idx) => `
                                                <div class="flex items-center justify-between gap-2 rounded-lg bg-white border border-line px-2.5 py-1.5">
                                                    <div class="min-w-0">
                                                        <span class="font-bold text-slate-900">${escapeHtml(l.ten_nguyen_lieu)}</span>
                                                        <span class="ml-1 text-slate-600 tabular-nums">+${formatQty(l.so_luong_nhap)} ${escapeHtml(l.don_vi_nhap)} (= ${formatQty(l.so_luong_quy_doi)} ${escapeHtml(l.don_vi_tinh_chuan)}) · ${escapeHtml(formatVND(l.thanh_tien))}</span>
                                                    </div>
                                                    <button type="button" data-action="inv-import-remove-line" data-idx="${idx}" class="text-rose-600 font-bold hover:underline cursor-pointer">Xóa</button>
                                                </div>`
                                                )
                                                .join('')}
                                        </div>
                                    </div>`
                                    : ''
                            }

                            <form data-form="inventory-import" class="space-y-3">
                                <div>
                                    <label for="imp-ncc" class="block text-xs font-semibold text-slate-700 mb-1">Nhà cung cấp</label>
                                    <select id="imp-ncc" name="ma_nha_cung_cap" class="h-10 w-full rounded-xl border border-slate-300 px-3 text-xs font-semibold">
                                        ${activeSuppliers.map((s) => `<option value="${s.ma_nha_cung_cap}">${escapeHtml(s.ten_nha_cung_cap)}</option>`).join('')}
                                    </select>
                                </div>
                                <div>
                                    <label for="imp-note" class="block text-xs font-semibold text-slate-700 mb-1">Ghi chú phiếu nhập</label>
                                    <input id="imp-note" name="ghi_chu" type="text" placeholder="Nhập bổ sung hàng…" class="h-10 w-full rounded-xl border border-slate-300 px-3 text-xs" />
                                </div>
                                <button type="submit" class="touch-target w-full rounded-xl bg-amberbrand px-4 py-2.5 text-xs font-extrabold text-white hover:bg-amberbrand-hover cursor-pointer">
                                    ${importDraftLines.length > 0 ? `Xác nhận nhập phiếu (${importDraftLines.length} dòng)` : 'Xác nhận nhập ngay dòng trên & Quy đổi tồn chuẩn'}
                                </button>
                            </form>
                        </section>

                        <section class="lg:col-span-6 rounded-2xl border border-line bg-white p-5 shadow-sm space-y-3">
                            <h2 class="text-sm font-extrabold text-navy">Lịch sử phiếu nhập kho (Khóa bất biến — BR-19)</h2>
                            <div class="space-y-2.5 max-h-[560px] overflow-y-auto">
                                ${importReceipts
                                    .map(
                                        (p) => `
                                    <div class="rounded-xl border border-line p-3 text-xs space-y-1">
                                        <div class="flex items-center justify-between gap-2">
                                            <span class="font-extrabold text-navy">Phiếu #${p.ma_phieu_nhap} · ${escapeHtml(p.ten_ncc)}</span>
                                            <div class="flex items-center gap-2">
                                                <span class="font-extrabold text-emerald-700 tabular-nums">${escapeHtml(formatVND(p.tong_gia_tri_nhap))}</span>
                                                <button type="button" data-action="print-inv-receipt" data-type="import" data-id="${p.ma_phieu_nhap}" class="rounded border border-line px-2 py-0.5 text-[11px] font-semibold text-navy hover:bg-slate-50 cursor-pointer">In</button>
                                            </div>
                                        </div>
                                        <p class="text-slate-500">${escapeHtml(formatDateTimeVN(p.ngay_nhap))} · Người lập: ${escapeHtml(p.ten_nhan_vien)}</p>
                                        <div class="text-slate-700">
                                            ${p.chi_tiet.map((ct) => `${escapeHtml(ct.ten_nguyen_lieu)}: +${formatQty(ct.so_luong_nhap)} ${escapeHtml(ct.don_vi_nhap)} (= ${formatQty(ct.so_luong_quy_doi)} chuẩn)`).join(' · ')}
                                        </div>
                                    </div>`
                                    )
                                    .join('')}
                            </div>
                        </section>
                    </div>`
                  : activeSubTab === 'export'
                    ? `<div class="space-y-4">
                        <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                            <section class="lg:col-span-5 rounded-2xl border border-line bg-white p-5 shadow-sm space-y-3">
                                <h2 class="text-sm font-extrabold text-navy">Xuất kho thủ công / Xuất hủy (BR-18)</h2>
                                <p class="text-xs text-slate-500">Xuất thủ công không được vượt quá tồn kho hiện tại. Có thể thêm nhiều dòng vào 1 phiếu.</p>
                                <form data-form="inv-export-add-line" class="rounded-xl border border-line bg-slate-50 p-3 space-y-2.5">
                                    <div>
                                        <label for="exp-nl" class="block text-xs font-semibold text-slate-700 mb-1">Nguyên liệu</label>
                                        <select id="exp-nl" name="ma_nguyen_lieu" class="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold">
                                            ${ingredients.map((n) => `<option value="${n.ma_nguyen_lieu}">${escapeHtml(n.ten_nguyen_lieu)} (Tồn: ${formatQty(n.so_luong_ton)} ${escapeHtml(n.don_vi_tinh_chuan)})</option>`).join('')}
                                        </select>
                                    </div>
                                    <div>
                                        <label for="exp-qty" class="block text-xs font-semibold text-slate-700 mb-1">Số lượng xuất (theo đơn vị chuẩn)</label>
                                        <input id="exp-qty" name="so_luong_xuat" type="number" min="0.01" step="0.05" value="1" required class="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold tabular-nums" />
                                    </div>
                                    <button type="submit" class="touch-target rounded-xl border border-navy bg-white px-3.5 py-2 text-xs font-bold text-navy hover:bg-navy-soft cursor-pointer">
                                        + Thêm dòng xuất
                                    </button>
                                </form>

                                ${
                                    exportDraftLines.length > 0
                                        ? `<div class="rounded-xl border border-amber-200 bg-amber-50/40 p-3 space-y-1.5 text-xs">
                                            <p class="font-extrabold text-navy">Danh sách chờ xuất (${exportDraftLines.length} dòng)</p>
                                            ${exportDraftLines
                                                .map(
                                                    (l, idx) => `
                                                <div class="flex items-center justify-between rounded-lg bg-white border border-line px-2.5 py-1.5">
                                                    <span><strong>${escapeHtml(l.ten_nguyen_lieu)}</strong>: -${formatQty(l.so_luong_xuat)} ${escapeHtml(l.don_vi_tinh_chuan)}</span>
                                                    <button type="button" data-action="inv-export-remove-line" data-idx="${idx}" class="text-rose-600 font-bold cursor-pointer">Xóa</button>
                                                </div>`
                                                )
                                                .join('')}
                                        </div>`
                                        : ''
                                }

                                <form data-form="inventory-export" class="space-y-3">
                                    <div>
                                        <label for="exp-type" class="block text-xs font-semibold text-slate-700 mb-1">Loại xuất</label>
                                        <select id="exp-type" name="loai_xuat" class="h-10 w-full rounded-xl border border-slate-300 px-3 text-xs font-semibold">
                                            <option value="${LOAI_XUAT.XUAT_SU_DUNG}">Xuất sử dụng nội bộ</option>
                                            <option value="${LOAI_XUAT.XUAT_HUY}">Xuất hủy (Hỏng / Quá hạn / Làm lại món)</option>
                                        </select>
                                    </div>
                                    <div>
                                        <label for="exp-reason" class="block text-xs font-semibold text-slate-700 mb-1">Lý do xuất</label>
                                        <input id="exp-reason" name="ly_do_xuat" type="text" required placeholder="Xuất kiểm thử / hỏng do bảo quản / làm lại…" class="h-10 w-full rounded-xl border border-slate-300 px-3 text-xs" />
                                    </div>
                                    <button type="submit" class="touch-target w-full rounded-xl bg-navy px-4 py-2.5 text-xs font-extrabold text-white hover:bg-navy-dark cursor-pointer">
                                        ${exportDraftLines.length > 0 ? `Xác nhận xuất phiếu (${exportDraftLines.length} dòng)` : 'Xác nhận xuất kho'}
                                    </button>
                                </form>
                            </section>

                            <section class="lg:col-span-7 rounded-2xl border border-line bg-white p-5 shadow-sm space-y-3">
                                <h2 class="text-sm font-extrabold text-navy">Nhật ký Xuất kho (Tự động trừ theo món BR-17 &amp; Thủ công)</h2>
                                <div class="space-y-2.5 max-h-[540px] overflow-y-auto">
                                    ${exportReceipts
                                        .map(
                                            (p) => `
                                        <div class="rounded-xl border border-line p-3 text-xs space-y-1">
                                            <div class="flex items-center justify-between gap-2">
                                                <span class="font-extrabold text-navy">Phiếu #${p.ma_phieu_xuat}</span>
                                                <div class="flex items-center gap-2">
                                                    <span class="rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                                        p.loai_xuat === LOAI_XUAT.TU_DONG_THEO_MON
                                                            ? 'bg-sky-50 text-sky-800 border border-sky-200'
                                                            : 'bg-amber-50 text-amber-800 border border-amber-200'
                                                    }">${escapeHtml(p.loai_xuat)}</span>
                                                    <button type="button" data-action="print-inv-receipt" data-type="export" data-id="${p.ma_phieu_xuat}" class="rounded border border-line px-2 py-0.5 text-[11px] font-semibold text-navy hover:bg-slate-50 cursor-pointer">In</button>
                                                </div>
                                            </div>
                                            <p class="text-slate-600">${escapeHtml(p.ly_do_xuat)}</p>
                                            <div class="flex flex-wrap items-center justify-between gap-2 text-slate-500">
                                                <span>${p.chi_tiet.map((ct) => `${escapeHtml(ct.ten_nguyen_lieu)} (-${formatQty(ct.so_luong_xuat)} ${escapeHtml(ct.don_vi_tinh_chuan)})`).join(', ')}</span>
                                                <span class="tabular-nums">${escapeHtml(formatDateTimeVN(p.ngay_xuat))}</span>
                                            </div>
                                        </div>`
                                        )
                                        .join('')}
                                </div>
                            </section>
                        </div>

                        <!-- 1.2.5: Tổng hợp tiêu hao nguyên liệu theo món bán -->
                        <section class="rounded-2xl border border-line bg-white p-5 shadow-sm space-y-3">
                            <h2 class="text-sm font-extrabold text-navy">Tổng hợp tiêu hao nguyên liệu theo món bán &amp; xuất kho (1.2.5)</h2>
                            <div class="overflow-x-auto">
                                <table class="w-full text-left text-xs">
                                    <thead class="border-b border-line text-slate-500">
                                        <tr>
                                            <th class="py-2 pr-2 font-semibold">Nguyên liệu</th>
                                            <th class="py-2 px-2 text-right font-semibold">Tự động theo món (BR-17)</th>
                                            <th class="py-2 px-2 text-right font-semibold">Xuất sử dụng</th>
                                            <th class="py-2 px-2 text-right font-semibold">Xuất hủy</th>
                                            <th class="py-2 pl-2 text-right font-semibold">Tổng xuất</th>
                                        </tr>
                                    </thead>
                                    <tbody class="divide-y divide-slate-100">
                                        ${consumptionSummary
                                            .map(
                                                (row) => `
                                            <tr>
                                                <td class="py-2 pr-2 font-bold text-slate-900">${escapeHtml(row.ten_nguyen_lieu)}</td>
                                                <td class="py-2 px-2 text-right tabular-nums text-sky-700 font-semibold">${formatQty(row.tu_dong_theo_mon)} ${escapeHtml(row.don_vi_tinh_chuan)}</td>
                                                <td class="py-2 px-2 text-right tabular-nums">${formatQty(row.xuat_su_dung)} ${escapeHtml(row.don_vi_tinh_chuan)}</td>
                                                <td class="py-2 px-2 text-right tabular-nums text-rose-700">${formatQty(row.xuat_huy)} ${escapeHtml(row.don_vi_tinh_chuan)}</td>
                                                <td class="py-2 pl-2 text-right tabular-nums font-extrabold text-navy">${formatQty(row.tong_xuat)} ${escapeHtml(row.don_vi_tinh_chuan)}</td>
                                            </tr>`
                                            )
                                            .join('')}
                                    </tbody>
                                </table>
                            </div>
                        </section>
                    </div>`
                    : activeSubTab === 'stocktake'
                      ? `<div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                        <section class="lg:col-span-7 rounded-2xl border border-line bg-white p-5 shadow-sm space-y-3">
                            <h2 class="text-sm font-extrabold text-navy">Lập phiếu Kiểm kho thực tế cuối ngày (BR-22)</h2>
                            <p class="text-xs text-slate-500">Lệch ≤ 3%: tự động điều chỉnh tồn. Lệch &gt; 3%: chuyển trạng thái <strong>ChoDuyet</strong> chờ Quản lý phê duyệt.</p>
                            <form data-form="inventory-stocktake" class="space-y-3">
                                <div class="overflow-x-auto">
                                    <table class="w-full text-left text-xs">
                                        <thead class="border-b border-line text-slate-500">
                                            <tr>
                                                <th class="py-2 pr-2 font-semibold">Nguyên liệu</th>
                                                <th class="py-2 px-2 text-right font-semibold">Sổ sách</th>
                                                <th class="py-2 px-2 font-semibold">Thực tế đếm</th>
                                                <th class="py-2 px-2 text-right font-semibold">Chênh lệch</th>
                                                <th class="py-2 pl-2 font-semibold">Lý do nếu lệch</th>
                                            </tr>
                                        </thead>
                                        <tbody class="divide-y divide-slate-100">
                                            ${ingredients
                                                .map((nl) => {
                                                    const actualVal =
                                                        stocktakeDraft[nl.ma_nguyen_lieu] !== undefined
                                                            ? Number(stocktakeDraft[nl.ma_nguyen_lieu])
                                                            : Math.max(0, nl.so_luong_ton);
                                                    const diff = Math.round((actualVal - nl.so_luong_ton) * 1000) / 1000;
                                                    const pct =
                                                        nl.so_luong_ton <= 0
                                                            ? Math.abs(diff) > 0
                                                                ? 100
                                                                : 0
                                                            : Math.round((Math.abs(diff) / Math.abs(nl.so_luong_ton)) * 10000) / 100;
                                                    const overThreshold = pct > 3;
                                                    return `
                                                <tr>
                                                    <td class="py-2 pr-2 font-bold text-slate-900">${escapeHtml(nl.ten_nguyen_lieu)}</td>
                                                    <td class="py-2 px-2 text-right tabular-nums text-slate-600">${escapeHtml(formatQty(nl.so_luong_ton))} ${escapeHtml(nl.don_vi_tinh_chuan)}</td>
                                                    <td class="py-2 px-2">
                                                        <input type="number" step="0.05" min="0" data-input="stocktake-actual" data-nl-id="${nl.ma_nguyen_lieu}" name="actual_${nl.ma_nguyen_lieu}" value="${actualVal}" aria-label="Tồn thực tế ${escapeHtml(nl.ten_nguyen_lieu)}" class="h-8 w-24 rounded-lg border border-slate-300 px-2 text-xs font-bold tabular-nums" />
                                                    </td>
                                                    <td class="py-2 px-2 text-right tabular-nums ${overThreshold ? 'font-extrabold text-rose-700' : diff !== 0 ? 'font-semibold text-amber-700' : 'text-slate-400'}">
                                                        ${diff > 0 ? '+' : ''}${formatQty(diff)} (${pct}%)
                                                    </td>
                                                    <td class="py-2 pl-2">
                                                        <input type="text" name="reason_${nl.ma_nguyen_lieu}" placeholder="Ghi chú…" aria-label="Lý do chênh lệch ${escapeHtml(nl.ten_nguyen_lieu)}" class="h-8 w-full rounded-lg border border-slate-200 px-2 text-xs" />
                                                    </td>
                                                </tr>`;
                                                })
                                                .join('')}
                                        </tbody>
                                    </table>
                                </div>
                                <div>
                                    <label for="st-note" class="block text-xs font-semibold text-slate-700 mb-1">Ghi chú kiểm kê</label>
                                    <input id="st-note" name="ghi_chu" type="text" placeholder="Kiểm kê cuối ngày…" class="h-9 w-full rounded-xl border border-slate-300 px-3 text-xs" />
                                </div>
                                <button type="submit" class="touch-target rounded-xl bg-amberbrand px-5 py-2.5 text-xs font-extrabold text-white hover:bg-amberbrand-hover cursor-pointer">
                                    Gửi kết quả kiểm kho
                                </button>
                            </form>
                        </section>

                        <section class="lg:col-span-5 rounded-2xl border border-line bg-white p-5 shadow-sm space-y-3">
                            <h2 class="text-sm font-extrabold text-navy">Lịch sử phiếu Kiểm kho</h2>
                            <div class="space-y-2.5">
                                ${stocktakes
                                    .map(
                                        (p) => `
                                    <div class="rounded-xl border border-line p-3 text-xs space-y-1.5">
                                        <div class="flex items-center justify-between gap-2">
                                            <span class="font-extrabold text-navy">Kiểm kho #${p.ma_phieu_kiem}</span>
                                            <div class="flex items-center gap-1.5">
                                                ${renderBadge(TRANG_THAI_KIEM_KHO_META[p.trang_thai_phieu])}
                                                <button type="button" data-action="print-inv-receipt" data-type="stocktake" data-id="${p.ma_phieu_kiem}" class="rounded border border-line px-2 py-0.5 text-[11px] font-semibold text-navy hover:bg-slate-50 cursor-pointer">In</button>
                                            </div>
                                        </div>
                                        <p class="text-slate-500">${escapeHtml(formatDateTimeVN(p.ngay_kiem_ke))} · ${escapeHtml(p.ten_nhan_vien_lap)}</p>
                                        <div class="text-slate-700 space-y-0.5">
                                            ${p.chi_tiet
                                                .filter((c) => c.chenh_lech !== 0)
                                                .map((c) => `<p class="tabular-nums">• ${escapeHtml(c.ten_nguyen_lieu)}: Sổ ${formatQty(c.ton_so_sach)} → TT ${formatQty(c.ton_thuc_te)} (${c.deviation_percent || 0}%)</p>`)
                                                .join('') || '<p>Không có chênh lệch.</p>'}
                                        </div>
                                    </div>`
                                    )
                                    .join('')}
                            </div>
                        </section>
                    </div>`
                      : `<div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                            <section class="lg:col-span-5 rounded-2xl border border-line bg-white p-5 shadow-sm space-y-3">
                                <h2 class="text-sm font-extrabold text-navy">Thêm Nhà cung cấp (UC-7)</h2>
                                <form data-form="save-supplier" class="space-y-3">
                                    <div>
                                        <label for="sup-name" class="block text-xs font-semibold text-slate-700 mb-1">Tên nhà cung cấp</label>
                                        <input id="sup-name" name="ten_nha_cung_cap" type="text" required placeholder="Công ty Bia / Thực phẩm…" class="h-10 w-full rounded-xl border border-slate-300 px-3 text-xs" />
                                    </div>
                                    <div>
                                        <label for="sup-phone" class="block text-xs font-semibold text-slate-700 mb-1">Số điện thoại</label>
                                        <input id="sup-phone" name="so_dien_thoai" type="tel" placeholder="090…" class="h-10 w-full rounded-xl border border-slate-300 px-3 text-xs tabular-nums" />
                                    </div>
                                    <div>
                                        <label for="sup-addr" class="block text-xs font-semibold text-slate-700 mb-1">Địa chỉ</label>
                                        <input id="sup-addr" name="dia_chi" type="text" placeholder="Địa chỉ giao nhận…" class="h-10 w-full rounded-xl border border-slate-300 px-3 text-xs" />
                                    </div>
                                    <button type="submit" class="touch-target w-full rounded-xl bg-navy px-4 py-2.5 text-xs font-extrabold text-white hover:bg-navy-dark cursor-pointer">
                                        Lưu nhà cung cấp
                                    </button>
                                </form>
                            </section>

                            <section class="lg:col-span-7 rounded-2xl border border-line bg-white p-5 shadow-sm space-y-3">
                                <h2 class="text-sm font-extrabold text-navy">Danh sách Nhà cung cấp (${suppliers.length})</h2>
                                <div class="space-y-2.5">
                                    ${suppliers
                                        .map(
                                            (s) => `
                                        <div class="rounded-xl border border-line p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                                            <div>
                                                <div class="font-extrabold text-navy">${escapeHtml(s.ten_nha_cung_cap)}</div>
                                                <p class="text-slate-500 mt-0.5 tabular-nums">${escapeHtml(s.so_dien_thoai || '—')} · ${escapeHtml(s.dia_chi || '—')}</p>
                                            </div>
                                            <div class="flex items-center gap-2">
                                                <button type="button" data-action="open-supplier-modal" data-sup-id="${s.ma_nha_cung_cap}" class="rounded-lg border border-line px-2.5 py-1.5 font-semibold text-navy hover:bg-slate-50 cursor-pointer">Sửa</button>
                                                <button type="button" data-action="toggle-supplier-status" data-sup-id="${s.ma_nha_cung_cap}" class="rounded-lg border px-2.5 py-1.5 font-bold cursor-pointer ${
                                                    s.trang_thai_hop_tac === 'DangHopTac'
                                                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                                        : 'border-slate-300 bg-slate-100 text-slate-600'
                                                }">
                                                    ${s.trang_thai_hop_tac === 'DangHopTac' ? 'Đang hợp tác' : 'Ngừng hợp tác'}
                                                </button>
                                            </div>
                                        </div>`
                                        )
                                        .join('')}
                                </div>
                            </section>
                        </div>`
        }
    </div>
    `;
}
