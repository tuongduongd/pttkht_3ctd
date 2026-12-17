/**
 * Mục 3.7.4: Màn hình Thu ngân POS (UC-6: Hóa đơn, Khuyến mại, Tiền mặt/VietQR, Chia HĐ, In 80mm)
 * và Quản lý / Chốt ca làm việc (UC-8: BR-28..BR-32). Bố cục 2 cột 60/40 trên Desktop.
 */
import {
    TRANG_THAI_BAN_META,
    TRANG_THAI_HOA_DON,
    TRANG_THAI_HOA_DON_META,
    TRANG_THAI_CA,
    TRANG_THAI_CA_META,
    PHUONG_THUC_TT
} from '../../domain/enums.js';
import { formatVND, formatTimeHM, formatDateTimeVN } from '../../domain/rules.js';
import { icons } from '../components/icons.js';
import { escapeHtml, renderBadge, renderKpiCard, renderEmptyState } from '../components/uiPrimitives.js';

export function renderCashierView({
    workspaceData,
    shiftSummary,
    activeSubTab = 'pos', // 'pos' | 'shift'
    selectedBanId = null,
    selectedInvoiceDetail = null,
    tableSearch = '',
    paymentMethod = 'TienMat', // 'TienMat' | 'VietQR'
    cashReceived = '',
    payAmountInput = '',
    promoInput = '',
    actualShiftCash = ''
}) {
    const { activeBills, activeShift, paidInvoices, activePromos } = workspaceData;
    const { blockers, openCustomerTables, allShifts } = shiftSummary;

    const q = tableSearch.trim().toLowerCase();
    const filteredBills = activeBills.filter((b) => !q || b.ban.so_ban.toLowerCase().includes(q));
    const currentBill =
        filteredBills.find((b) => b.ban.ma_ban === Number(selectedBanId)) ||
        activeBills.find((b) => b.ban.ma_ban === Number(selectedBanId)) ||
        filteredBills[0] ||
        null;

    const inv = selectedInvoiceDetail?.invoice || null;
    const pendingQrTx = selectedInvoiceDetail?.pendingQrTx || null;
    const successfulTxs = selectedInvoiceDetail?.successfulTxs || [];
    const paidSoFar = selectedInvoiceDetail?.so_tien_da_thu || 0;
    const remainingAmount = inv ? selectedInvoiceDetail?.so_tien_con_lai ?? inv.thanh_tien_cuoi : 0;
    const targetPayAmount =
        payAmountInput !== '' && Number(payAmountInput) > 0
            ? Math.min(remainingAmount, Number(payAmountInput))
            : remainingAmount;
    const cashVal = Number(cashReceived || 0);
    const changeAmount = inv ? Math.max(0, cashVal - targetPayAmount) : 0;

    return `
    <div class="space-y-4">
        <!-- Header & Sub-tabs -->
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
                <h1 class="text-xl font-extrabold text-navy">Quầy Thu ngân POS &amp; Đối soát Ca</h1>
                <p class="text-xs sm:text-sm text-slate-500">
                    Phím tắt POS: <kbd class="rounded border bg-white px-1.5 py-0.5 text-[11px] font-bold">F2</kbd> Tìm bàn ·
                    <kbd class="rounded border bg-white px-1.5 py-0.5 text-[11px] font-bold">F4</kbd> Tiền mặt ·
                    <kbd class="rounded border bg-white px-1.5 py-0.5 text-[11px] font-bold">F8</kbd> VietQR
                </p>
            </div>

            <div class="inline-flex rounded-xl border border-line bg-white p-1 shadow-sm">
                <button
                    type="button"
                    data-action="cashier-tab"
                    data-tab="pos"
                    class="touch-target rounded-lg px-4 py-2 text-xs font-bold cursor-pointer ${
                        activeSubTab === 'pos' ? 'bg-navy text-white' : 'text-slate-600 hover:bg-slate-50'
                    }"
                >
                    Thu ngân POS (${activeBills.length} bàn)
                </button>
                <button
                    type="button"
                    data-action="cashier-tab"
                    data-tab="shift"
                    class="touch-target rounded-lg px-4 py-2 text-xs font-bold cursor-pointer ${
                        activeSubTab === 'shift' ? 'bg-navy text-white' : 'text-slate-600 hover:bg-slate-50'
                    }"
                >
                    Mở &amp; Chốt ca (${activeShift ? `Ca #${activeShift.ma_ca}` : 'Chưa mở'})
                </button>
            </div>
        </div>

        ${
            activeSubTab === 'pos'
                ? `
            <!-- 60 / 40 Desktop Split -->
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                <!-- Left 60% (7 cols): Tables + Invoice Items -->
                <div class="lg:col-span-7 space-y-4">
                    <!-- Table Picker Bar -->
                    <section class="rounded-2xl border border-line bg-white p-4 shadow-sm space-y-3">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <h2 class="text-sm font-extrabold text-navy">Bàn đang phục vụ / chờ thanh toán</h2>
                            <div class="relative w-full sm:w-56">
                                <span class="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-400">${icons.search('w-4 h-4')}</span>
                                <label for="cashier-table-search" class="sr-only">Tìm bàn</label>
                                <input
                                    id="cashier-table-search"
                                    data-input="cashier-table-search"
                                    type="search"
                                    value="${escapeHtml(tableSearch)}"
                                    placeholder="Tìm số bàn (F2)…"
                                    class="h-9 w-full rounded-lg border border-slate-300 bg-slate-50 pl-9 pr-3 text-xs text-slate-900"
                                />
                            </div>
                        </div>

                        ${
                            filteredBills.length === 0
                                ? '<p class="py-4 text-center text-xs text-slate-500">Không có bàn nào đang cần thanh toán.</p>'
                                : `<div class="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                                    ${filteredBills
                                        .map((b) => {
                                            const selected = currentBill && b.ban.ma_ban === currentBill.ban.ma_ban;
                                            const banMeta = TRANG_THAI_BAN_META[b.ban.trang_thai];
                                            return `
                                            <button
                                                type="button"
                                                data-action="cashier-select-table"
                                                data-table-id="${b.ban.ma_ban}"
                                                class="touch-target rounded-xl border-2 p-3 text-left btn-transition cursor-pointer ${
                                                    selected
                                                        ? 'border-navy bg-navy-soft/70 ring-1 ring-navy'
                                                        : 'border-line bg-white hover:border-slate-300'
                                                }"
                                            >
                                                <div class="flex items-center justify-between gap-1">
                                                    <span class="text-base font-extrabold text-navy">${escapeHtml(b.ban.so_ban)}</span>
                                                    ${renderBadge(banMeta)}
                                                </div>
                                                <div class="mt-2 flex items-center justify-between text-xs">
                                                    <span class="text-slate-500 tabular-nums">${b.allItems.length} dòng</span>
                                                    <span class="font-extrabold text-amberbrand-dark tabular-nums">${escapeHtml(formatVND(b.estimatedTotal))}</span>
                                                </div>
                                                ${
                                                    b.unfinishedItems.length > 0
                                                        ? `<p class="mt-1 text-[10px] font-semibold text-rose-600 tabular-nums">${b.unfinishedItems.length} món chưa lên hết</p>`
                                                        : '<p class="mt-1 text-[10px] font-semibold text-emerald-700">Sẵn sàng chốt bill</p>'
                                                }
                                            </button>`;
                                        })
                                        .join('')}
                                </div>`
                        }
                    </section>

                    <!-- Selected Table Line Items -->
                    ${
                        currentBill
                            ? `<section class="rounded-2xl border border-line bg-white p-4 shadow-sm space-y-3">
                                <div class="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                        <h2 class="text-sm font-extrabold text-navy">
                                            Chi tiết đơn Bàn ${escapeHtml(currentBill.ban.so_ban)}
                                            ${inv ? `<span class="ml-2 text-xs font-semibold text-slate-500">· HĐ #${inv.ma_hoa_don}</span>` : ''}
                                        </h2>
                                        <p class="text-xs text-slate-500">Chỉ tính tiền món Đã phục vụ (BR-10). Có thể giảm số lượng đồ chưa khui trước khi chốt.</p>
                                    </div>
                                    <div class="flex items-center gap-2">
                                        ${
                                            currentBill.servedItems.length > 1 && (!inv || inv.trang_thai_hoa_don === TRANG_THAI_HOA_DON.TAM_TINH)
                                                ? `<button type="button" data-action="open-split-invoice" data-table-id="${currentBill.ban.ma_ban}" class="touch-target rounded-lg border border-line bg-slate-50 px-3 py-1.5 text-xs font-bold text-navy hover:bg-slate-100 cursor-pointer">
                                                    Chia hóa đơn
                                                </button>`
                                                : ''
                                        }
                                        ${
                                            !inv && currentBill.unfinishedItems.length === 0 && currentBill.servedItems.length > 0
                                                ? `<button type="button" data-action="create-temp-invoice" data-table-id="${currentBill.ban.ma_ban}" class="touch-target rounded-lg bg-navy px-3 py-1.5 text-xs font-bold text-white hover:bg-navy-dark cursor-pointer">
                                                    Lập hóa đơn tạm tính
                                                </button>`
                                                : ''
                                        }
                                    </div>
                                </div>

                                ${
                                    currentBill.unfinishedItems.length > 0
                                        ? `<div role="alert" class="rounded-xl border border-amber-300 bg-amber-50 p-3 flex flex-wrap items-center justify-between gap-2">
                                            <div class="text-xs text-amber-950">
                                                <strong class="font-bold">Chặn chốt hóa đơn (BR-10):</strong> Còn ${currentBill.unfinishedItems.length} món ở trạng thái Chờ làm / Đang làm / Đã xong.
                                            </div>
                                            <button type="button" data-action="cashier-serve-all" data-table-id="${currentBill.ban.ma_ban}" class="rounded-lg bg-amberbrand px-3 py-1.5 text-xs font-bold text-white hover:bg-amberbrand-hover cursor-pointer">
                                                Xác nhận đã phục vụ hết
                                            </button>
                                        </div>`
                                        : ''
                                }

                                <div class="overflow-x-auto">
                                    <table class="w-full text-left text-xs sm:text-sm">
                                        <thead class="border-b border-line text-xs text-slate-500">
                                            <tr>
                                                <th class="py-2 pr-2 font-semibold">Món</th>
                                                <th class="py-2 px-2 text-center font-semibold">SL</th>
                                                <th class="py-2 px-2 text-right font-semibold">Đơn giá</th>
                                                <th class="py-2 pl-2 text-right font-semibold">Thành tiền</th>
                                                <th class="py-2 pl-2 text-right font-semibold">Kiểm đồ</th>
                                            </tr>
                                        </thead>
                                        <tbody class="divide-y divide-slate-100">
                                            ${currentBill.allItems
                                                .map((ct) => {
                                                    const isLocked = inv && inv.trang_thai_hoa_don !== TRANG_THAI_HOA_DON.TAM_TINH;
                                                    return `
                                                    <tr>
                                                        <td class="py-2.5 pr-2">
                                                            <div class="font-semibold text-slate-900">${escapeHtml(ct.mon_an?.ten_mon || 'Món')}</div>
                                                            <div class="text-[11px] text-slate-500">${escapeHtml(ct.trang_thai_mon)}</div>
                                                        </td>
                                                        <td class="py-2.5 px-2 text-center font-bold tabular-nums">${ct.so_luong}</td>
                                                        <td class="py-2.5 px-2 text-right tabular-nums text-slate-600">${escapeHtml(formatVND(ct.don_gia_ap_dung))}</td>
                                                        <td class="py-2.5 pl-2 text-right font-bold tabular-nums text-navy">${escapeHtml(formatVND(ct.so_luong * ct.don_gia_ap_dung))}</td>
                                                        <td class="py-2.5 pl-2 text-right">
                                                            ${
                                                                !isLocked && ct.trang_thai_mon === 'DaPhucVu'
                                                                    ? `<button type="button" data-action="adjust-unopened-qty" data-detail-id="${ct.ma_chi_tiet}" data-qty="${ct.so_luong}" class="rounded-md border border-line px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer">
                                                                        Điều chỉnh
                                                                    </button>`
                                                                    : '<span class="text-[11px] text-slate-400">—</span>'
                                                            }
                                                        </td>
                                                    </tr>`;
                                                })
                                                .join('')}
                                        </tbody>
                                    </table>
                                </div>
                            </section>`
                            : renderEmptyState({
                                  title: 'Chưa chọn bàn cần thanh toán',
                                  description: 'Chọn một bàn ở danh sách trên hoặc chuyển sang tab Sơ đồ bàn để mở bàn mới.'
                              })
                    }

                    <!-- Paid Invoices History in Shift -->
                    <section class="rounded-2xl border border-line bg-white p-4 shadow-sm space-y-3">
                        <h2 class="text-sm font-extrabold text-navy">Hóa đơn đã thanh toán trong ca (${paidInvoices.length})</h2>
                        <div class="overflow-x-auto">
                            <table class="w-full text-left text-xs">
                                <thead class="border-b border-line text-slate-500">
                                    <tr>
                                        <th class="py-2 pr-2 font-semibold">Mã HĐ</th>
                                        <th class="py-2 px-2 font-semibold">Bàn</th>
                                        <th class="py-2 px-2 font-semibold">Phương thức</th>
                                        <th class="py-2 px-2 text-right font-semibold">Tổng thu</th>
                                        <th class="py-2 pl-2 text-right font-semibold">Thao tác</th>
                                    </tr>
                                </thead>
                                <tbody class="divide-y divide-slate-100">
                                    ${paidInvoices
                                        .slice(0, 8)
                                        .map((h) => {
                                            const methodsLabel =
                                                h.giao_dich_list && h.giao_dich_list.length > 0
                                                    ? [...new Set(h.giao_dich_list.map((g) => g.phuong_thuc))].join(' + ')
                                                    : h.giao_dich?.phuong_thuc || '—';
                                            return `
                                        <tr>
                                            <td class="py-2 pr-2 font-bold text-navy tabular-nums">#${h.ma_hoa_don}</td>
                                            <td class="py-2 px-2 font-semibold">${escapeHtml(h.so_ban)}</td>
                                            <td class="py-2 px-2">${escapeHtml(methodsLabel)} · ${escapeHtml(formatTimeHM(h.thoi_gian_lap))}</td>
                                            <td class="py-2 px-2 text-right font-bold tabular-nums text-emerald-700">${escapeHtml(formatVND(h.thanh_tien_cuoi))}</td>
                                            <td class="py-2 pl-2 text-right whitespace-nowrap">
                                                <button type="button" data-action="print-invoice" data-invoice-id="${h.ma_hoa_don}" class="inline-flex items-center gap-1 rounded-md border border-line px-2.5 py-1 text-[11px] font-semibold text-navy hover:bg-slate-50 cursor-pointer">
                                                    ${icons.printer('w-3.5 h-3.5')}
                                                    <span>In 80mm</span>
                                                </button>
                                                <button type="button" data-action="open-einvoice-modal" data-invoice-id="${h.ma_hoa_don}" class="ml-1 inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                                                    h.eInvoice
                                                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                                        : 'border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100'
                                                }">
                                                    ${icons.fileText('w-3.5 h-3.5')}
                                                    <span>${h.eInvoice ? 'Xem HĐĐT' : 'Xuất HĐĐT'}</span>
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

                <!-- Right 40% (5 cols): Promo, Totals & Payment Terminal -->
                <div class="lg:col-span-5 rounded-2xl border border-line bg-white p-4 sm:p-5 shadow-sm space-y-4 lg:sticky lg:top-20">
                    ${
                        !inv
                            ? `<div class="py-8 text-center space-y-3">
                                <div class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-navy-soft text-navy">${icons.receipt('w-6 h-6')}</div>
                                <h2 class="text-base font-extrabold text-navy">Chưa lập hóa đơn tạm tính</h2>
                                <p class="text-xs text-slate-500">
                                    ${
                                        currentBill
                                            ? currentBill.unfinishedItems.length > 0
                                                ? 'Bàn này còn món chưa phục vụ xong (BR-10).'
                                                : 'Nhấn nút bên dưới để lập hóa đơn tạm tính và mở thanh toán Tiền mặt / VietQR.'
                                            : 'Chọn một bàn đang phục vụ ở cột bên trái.'
                                    }
                                </p>
                                ${
                                    currentBill && currentBill.unfinishedItems.length === 0 && currentBill.servedItems.length > 0
                                        ? `<button type="button" data-action="create-temp-invoice" data-table-id="${currentBill.ban.ma_ban}" class="touch-target w-full rounded-xl bg-amberbrand px-4 py-3 text-sm font-extrabold text-white hover:bg-amberbrand-hover cursor-pointer">
                                            Lập hóa đơn tạm tính (${escapeHtml(currentBill.ban.so_ban)})
                                        </button>`
                                        : ''
                                }
                            </div>`
                            : `
                            <div class="flex items-center justify-between gap-2 border-b border-line pb-3">
                                <div>
                                    <h2 class="text-base font-extrabold text-navy">Hóa đơn #${inv.ma_hoa_don} · Bàn ${escapeHtml(selectedInvoiceDetail?.ban?.so_ban || '')}</h2>
                                    <p class="text-xs text-slate-500">${escapeHtml(formatDateTimeVN(inv.thoi_gian_lap))}</p>
                                </div>
                                <div class="flex items-center gap-1.5">
                                    ${renderBadge(TRANG_THAI_HOA_DON_META[inv.trang_thai_hoa_don])}
                                    ${
                                        paidSoFar === 0 && !pendingQrTx
                                            ? `<button type="button" data-action="cancel-temp-invoice" data-invoice-id="${inv.ma_hoa_don}" title="Hủy tạm tính để mở lại gọi thêm" class="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100 cursor-pointer">
                                                Hủy tạm tính
                                            </button>`
                                            : ''
                                    }
                                </div>
                            </div>

                            <!-- Promo Code (BR-12) -->
                            <div class="space-y-2">
                                <label for="pos-promo-input" class="block text-xs font-semibold text-slate-700">Mã khuyến mại (tối đa 01 mã/HĐ)</label>
                                <div class="flex gap-2">
                                    <input
                                        id="pos-promo-input"
                                        data-input="pos-promo"
                                        type="text"
                                        value="${escapeHtml(promoInput || selectedInvoiceDetail?.promo?.ma_code || '')}"
                                        placeholder="Nhập BIAHOI10 hoặc GIAM50K…"
                                        class="h-10 flex-1 rounded-xl border border-slate-300 px-3 text-xs font-semibold uppercase"
                                    />
                                    <button type="button" data-action="apply-promo" data-invoice-id="${inv.ma_hoa_don}" class="touch-target rounded-xl bg-navy px-3.5 text-xs font-bold text-white hover:bg-navy-dark cursor-pointer">
                                        Áp mã
                                    </button>
                                </div>
                                <div class="flex flex-wrap gap-1.5">
                                    ${activePromos
                                        .map(
                                            (p) => `
                                        <button type="button" data-action="quick-promo" data-invoice-id="${inv.ma_hoa_don}" data-code="${escapeHtml(p.ma_code)}" class="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100 cursor-pointer">
                                            ${escapeHtml(p.ma_code)} (≥ ${escapeHtml(formatVND(p.dieu_kien_toi_thieu))})
                                        </button>`
                                        )
                                        .join('')}
                                    ${
                                        inv.ma_khuyen_mai
                                            ? `<button type="button" data-action="remove-promo" data-invoice-id="${inv.ma_hoa_don}" class="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100 cursor-pointer">Gỡ mã</button>`
                                            : ''
                                    }
                                </div>
                            </div>

                            <!-- Totals Breakdown (BR-11) -->
                            <div class="rounded-xl border border-line bg-slate-50 p-3.5 space-y-1.5 text-xs sm:text-sm">
                                <div class="flex justify-between">
                                    <span class="text-slate-600">Tổng tiền hàng:</span>
                                    <span class="font-semibold tabular-nums">${escapeHtml(formatVND(inv.tong_tien_hang))}</span>
                                </div>
                                <div class="flex justify-between">
                                    <span class="text-slate-600">Giảm giá ${selectedInvoiceDetail?.promo ? `(${escapeHtml(selectedInvoiceDetail.promo.ma_code)})` : ''}:</span>
                                    <span class="font-semibold text-emerald-700 tabular-nums">-${escapeHtml(formatVND(inv.tien_giam_gia))}</span>
                                </div>
                                <div class="flex justify-between">
                                    <span class="text-slate-600">Thuế GTGT (8%):</span>
                                    <span class="font-semibold tabular-nums">${escapeHtml(formatVND(inv.thue_gtgt))}</span>
                                </div>
                                <div class="border-t border-slate-200 pt-2 flex justify-between items-baseline">
                                    <span class="font-extrabold text-navy">Thành tiền cuối:</span>
                                    <span class="text-2xl font-extrabold text-amberbrand-dark tabular-nums">${escapeHtml(formatVND(inv.thanh_tien_cuoi))}</span>
                                </div>
                                ${
                                    paidSoFar > 0
                                        ? `<div class="border-t border-slate-200 pt-2 space-y-1 text-xs">
                                            <div class="flex justify-between text-emerald-700 font-bold">
                                                <span>Đã thu (${successfulTxs.length} đợt):</span>
                                                <span class="tabular-nums">${escapeHtml(formatVND(paidSoFar))}</span>
                                            </div>
                                            <div class="flex justify-between text-rose-700 font-extrabold">
                                                <span>Còn phải thu:</span>
                                                <span class="tabular-nums">${escapeHtml(formatVND(remainingAmount))}</span>
                                            </div>
                                        </div>`
                                        : ''
                                }
                            </div>

                            <!-- UC-6 5b: Partial / Split Payment Amount -->
                            <div class="rounded-xl border border-line bg-white p-3 space-y-2 text-xs">
                                <div class="flex items-center justify-between gap-2">
                                    <label for="pos-split-pay-amount" class="font-bold text-navy">Số tiền thu đợt này (UC-6 5b)</label>
                                    <span class="text-[11px] text-slate-500 tabular-nums">Còn lại: ${escapeHtml(formatVND(remainingAmount))}</span>
                                </div>
                                <input
                                    id="pos-split-pay-amount"
                                    data-input="pos-pay-amount"
                                    type="number"
                                    min="1000"
                                    max="${remainingAmount}"
                                    step="1000"
                                    value="${escapeHtml(payAmountInput !== '' ? payAmountInput : remainingAmount)}"
                                    class="h-10 w-full rounded-lg border border-slate-300 px-3 font-extrabold text-navy tabular-nums"
                                />
                                <div class="flex flex-wrap gap-1.5">
                                    <button type="button" data-action="quick-pay-split" data-amount="${remainingAmount}" class="rounded-md border border-emerald-300 bg-emerald-50 px-2 py-1 text-[11px] font-bold text-emerald-800 cursor-pointer">Đủ còn lại</button>
                                    <button type="button" data-action="quick-pay-split" data-amount="${Math.round(remainingAmount / 2)}" class="rounded-md border border-line bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-700 cursor-pointer">Chia 2</button>
                                    <button type="button" data-action="quick-pay-split" data-amount="${Math.round(remainingAmount / 3)}" class="rounded-md border border-line bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-700 cursor-pointer">Chia 3</button>
                                    <button type="button" data-action="quick-pay-split" data-amount="${Math.round(remainingAmount / 4)}" class="rounded-md border border-line bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-700 cursor-pointer">Chia 4</button>
                                </div>
                            </div>

                            <!-- Payment Method Switcher -->
                            <div class="grid grid-cols-2 gap-2">
                                <button
                                    type="button"
                                    data-action="select-pay-method"
                                    data-method="${PHUONG_THUC_TT.TIEN_MAT}"
                                    class="touch-target flex items-center justify-center gap-2 rounded-xl border-2 px-3 py-2.5 text-xs font-extrabold cursor-pointer ${
                                        paymentMethod === PHUONG_THUC_TT.TIEN_MAT
                                            ? 'border-navy bg-navy text-white'
                                            : 'border-line bg-white text-slate-700 hover:bg-slate-50'
                                    }"
                                >
                                    ${icons.cash('w-4 h-4')}
                                    <span>Tiền mặt (F4)</span>
                                </button>
                                <button
                                    type="button"
                                    data-action="select-pay-method"
                                    data-method="${PHUONG_THUC_TT.VIETQR}"
                                    data-invoice-id="${inv.ma_hoa_don}"
                                    class="touch-target flex items-center justify-center gap-2 rounded-xl border-2 px-3 py-2.5 text-xs font-extrabold cursor-pointer ${
                                        paymentMethod === PHUONG_THUC_TT.VIETQR
                                            ? 'border-navy bg-navy text-white'
                                            : 'border-line bg-white text-slate-700 hover:bg-slate-50'
                                    }"
                                >
                                    ${icons.qr('w-4 h-4')}
                                    <span>VietQR động (F8)</span>
                                </button>
                            </div>

                            ${
                                paymentMethod === PHUONG_THUC_TT.TIEN_MAT
                                    ? `<div class="space-y-3">
                                        <div>
                                            <label for="pos-cash-received" class="block text-xs font-semibold text-slate-700 mb-1">Tiền khách đưa (VNĐ)</label>
                                            <input
                                                id="pos-cash-received"
                                                data-input="pos-cash-received"
                                                type="number"
                                                min="0"
                                                step="1000"
                                                value="${escapeHtml(cashReceived)}"
                                                placeholder="Nhập tiền khách đưa…"
                                                class="h-11 w-full rounded-xl border border-slate-300 px-3.5 text-base font-extrabold text-navy tabular-nums"
                                            />
                                        </div>
                                        <div class="flex flex-wrap gap-1.5">
                                            <button type="button" data-action="quick-cash" data-amount="${targetPayAmount}" class="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 cursor-pointer">Vừa đủ</button>
                                            <button type="button" data-action="quick-cash" data-amount="50000" class="rounded-lg border border-line bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer tabular-nums">+50k</button>
                                            <button type="button" data-action="quick-cash" data-amount="100000" class="rounded-lg border border-line bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer tabular-nums">+100k</button>
                                            <button type="button" data-action="quick-cash" data-amount="200000" class="rounded-lg border border-line bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer tabular-nums">+200k</button>
                                            <button type="button" data-action="quick-cash" data-amount="500000" class="rounded-lg border border-line bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer tabular-nums">500k</button>
                                        </div>
                                        <div class="rounded-xl bg-navy-soft px-3.5 py-2.5 flex items-center justify-between">
                                            <span class="text-xs font-bold text-navy">Tiền thừa trả khách:</span>
                                            <span class="text-lg font-extrabold text-navy tabular-nums">${escapeHtml(formatVND(changeAmount))}</span>
                                        </div>
                                        <div class="grid grid-cols-2 gap-2">
                                            <button type="button" data-action="print-invoice" data-invoice-id="${inv.ma_hoa_don}" class="touch-target inline-flex items-center justify-center gap-1.5 rounded-xl border border-line bg-white px-3 py-2.5 text-xs font-bold text-navy hover:bg-slate-50 cursor-pointer">
                                                ${icons.printer('w-4 h-4')}
                                                <span>In tạm tính</span>
                                            </button>
                                            <button type="button" data-action="confirm-cash-payment" data-invoice-id="${inv.ma_hoa_don}" class="touch-target rounded-xl bg-amberbrand px-3 py-2.5 text-xs font-extrabold text-white hover:bg-amberbrand-hover cursor-pointer">
                                                Xác nhận thu tiền
                                            </button>
                                        </div>
                                    </div>`
                                    : `<div class="space-y-3">
                                        ${
                                            pendingQrTx?.qr_payload
                                                ? `<div class="rounded-2xl border border-blue-200 bg-blue-50/50 p-4 text-center space-y-2.5">
                                                    ${pendingQrTx.qr_payload.qr_svg}
                                                    <div class="text-xs space-y-0.5">
                                                        <p class="font-extrabold text-navy">${escapeHtml(pendingQrTx.qr_payload.bankName)}</p>
                                                        <p class="font-bold tabular-nums text-slate-700">STK: ${escapeHtml(pendingQrTx.qr_payload.accountNo)} · ${escapeHtml(pendingQrTx.qr_payload.accountName)}</p>
                                                        <p class="font-semibold text-amberbrand-dark tabular-nums">Số tiền: ${escapeHtml(formatVND(pendingQrTx.so_tien_thanh_toan))}</p>
                                                        <p class="text-[11px] text-slate-500">Nội dung: <strong>${escapeHtml(pendingQrTx.qr_payload.noi_dung_ck)}</strong></p>
                                                        <p class="text-[11px] text-slate-400 tabular-nums">Mã tham chiếu: ${escapeHtml(pendingQrTx.ma_tham_chieu_ngoai)} · Hiệu lực tới ${escapeHtml(formatTimeHM(pendingQrTx.qr_payload.expires_at))}</p>
                                                    </div>
                                                    <div class="pt-2 grid grid-cols-1 gap-2">
                                                        <button
                                                            type="button"
                                                            data-action="simulate-qr-success"
                                                            data-tx-id="${pendingQrTx.ma_giao_dich}"
                                                            class="touch-target w-full rounded-xl bg-emerald-600 px-3 py-2.5 text-xs font-extrabold text-white hover:bg-emerald-700 cursor-pointer"
                                                        >
                                                            Giả lập khách đã chuyển khoản thành công
                                                        </button>
                                                        <div class="grid grid-cols-2 gap-2">
                                                            <button
                                                                type="button"
                                                                data-action="simulate-qr-fail"
                                                                data-tx-id="${pendingQrTx.ma_giao_dich}"
                                                                class="touch-target w-full rounded-xl border border-rose-300 bg-white px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50 cursor-pointer"
                                                            >
                                                                Thất bại / Hủy QR
                                                            </button>
                                                            <button
                                                                type="button"
                                                                data-action="simulate-qr-expire"
                                                                data-tx-id="${pendingQrTx.ma_giao_dich}"
                                                                class="touch-target w-full rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100 cursor-pointer"
                                                            >
                                                                Quá hạn QR (5c)
                                                            </button>
                                                        </div>
                                                    </div>
                                                </div>`
                                                : `<button type="button" data-action="generate-vietqr" data-invoice-id="${inv.ma_hoa_don}" class="touch-target w-full rounded-xl bg-navy px-4 py-3 text-xs font-extrabold text-white hover:bg-navy-dark cursor-pointer">
                                                    Tạo mã VietQR động (${escapeHtml(formatVND(targetPayAmount))})
                                                </button>`
                                        }
                                    </div>`
                            }
                        `
                    }
                </div>
            </div>
            `
                : `
            <!-- Shift Management & Reconciliation (UC-8: BR-28..BR-32) -->
            <div class="space-y-4">
                ${
                    !activeShift
                        ? `<section class="rounded-2xl border border-line bg-white p-6 shadow-sm max-w-lg">
                            <h2 class="text-base font-extrabold text-navy">Mở ca làm việc mới</h2>
                            <p class="mt-1 text-xs text-slate-500">Bắt buộc mở ca để ghi nhận các giao dịch Tiền mặt và VietQR (BR-13).</p>
                            <form data-form="open-shift" class="mt-4 space-y-3">
                                <div>
                                    <label for="open-shift-cash" class="block text-xs font-semibold text-slate-700 mb-1">Tiền mặt đầu ca (VNĐ)</label>
                                    <input id="open-shift-cash" name="tien_dau_ca" type="number" min="0" step="10000" value="2000000" required class="h-11 w-full rounded-xl border border-slate-300 px-3.5 text-sm font-bold tabular-nums" />
                                </div>
                                <button type="submit" class="touch-target rounded-xl bg-amberbrand px-5 py-2.5 text-xs font-extrabold text-white hover:bg-amberbrand-hover cursor-pointer">
                                    Mở ca làm việc
                                </button>
                            </form>
                        </section>`
                        : `
                        <!-- Active Shift KPIs -->
                        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                            ${renderKpiCard({ title: 'Tiền đầu ca', value: formatVND(activeShift.tien_dau_ca), subtitle: `Ca #${activeShift.ma_ca} (${activeShift.ngay_lam_viec})`, iconHtml: icons.cash('w-5 h-5'), tone: 'navy' })}
                            ${renderKpiCard({ title: 'Tổng thu Tiền mặt', value: formatVND(activeShift.tong_tien_mat), subtitle: 'Tách bạch khỏi VietQR (BR-29)', iconHtml: icons.cash('w-5 h-5'), tone: 'emerald' })}
                            ${renderKpiCard({ title: 'Tổng thu VietQR', value: formatVND(activeShift.tong_chuyen_khoan), subtitle: 'Chuyển khoản ngân hàng', iconHtml: icons.qr('w-5 h-5'), tone: 'amber' })}
                            ${renderKpiCard({ title: 'Tiền mặt lý thuyết', value: formatVND(activeShift.tien_mat_ly_thuyet), subtitle: 'Đầu ca + Thu Tiền mặt (BR-28)', iconHtml: icons.receipt('w-5 h-5'), tone: 'navy' })}
                        </div>

                        <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                            <!-- Close Shift Form -->
                            <section class="lg:col-span-6 rounded-2xl border border-line bg-white p-5 shadow-sm space-y-4">
                                <div class="flex items-center justify-between gap-2">
                                    <h2 class="text-sm font-extrabold text-navy">Đối soát &amp; Chốt ca #${activeShift.ma_ca}</h2>
                                    <div class="flex items-center gap-2">
                                        <button type="button" data-action="open-shift-report" data-shift-id="${activeShift.ma_ca}" class="rounded-lg border border-line bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-navy hover:bg-slate-100 cursor-pointer">
                                            Báo cáo ca
                                        </button>
                                        ${renderBadge(TRANG_THAI_CA_META[activeShift.trang_thai_ca])}
                                    </div>
                                </div>

                                ${
                                    blockers.length > 0
                                        ? `<div role="alert" class="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs font-semibold text-rose-800 space-y-1">
                                            <p class="font-extrabold">Không thể chốt ca (BR-30):</p>
                                            ${blockers.map((b) => `<p>• ${escapeHtml(b)}</p>`).join('')}
                                        </div>`
                                        : ''
                                }

                                <form data-form="close-shift" class="space-y-3">
                                    <div>
                                        <label for="close-shift-actual" class="block text-xs font-semibold text-slate-700 mb-1">Tiền mặt thực tế kiểm đếm cuối ca (VNĐ)</label>
                                        <input
                                            id="close-shift-actual"
                                            name="tien_cuoi_ca_thuc_te"
                                            data-input="close-shift-actual"
                                            type="number"
                                            min="0"
                                            step="1000"
                                            required
                                            value="${escapeHtml(actualShiftCash !== '' ? actualShiftCash : activeShift.tien_mat_ly_thuyet)}"
                                            class="h-11 w-full rounded-xl border border-slate-300 px-3.5 text-base font-extrabold text-navy tabular-nums"
                                        />
                                    </div>

                                    ${(() => {
                                        const val = actualShiftCash !== '' ? Number(actualShiftCash) : activeShift.tien_mat_ly_thuyet;
                                        const diff = val - activeShift.tien_mat_ly_thuyet;
                                        return `
                                        <div class="rounded-xl border ${diff === 0 ? 'border-emerald-200 bg-emerald-50' : 'border-amber-300 bg-amber-50'} p-3 flex items-center justify-between text-xs">
                                            <span class="font-semibold">Chênh lệch quỹ:</span>
                                            <span class="text-sm font-extrabold tabular-nums ${diff === 0 ? 'text-emerald-700' : 'text-rose-700'}">
                                                ${diff > 0 ? '+' : ''}${escapeHtml(formatVND(diff))}
                                            </span>
                                        </div>
                                        ${
                                            diff !== 0
                                                ? `<div>
                                                    <label for="close-shift-reason" class="block text-xs font-semibold text-rose-700 mb-1">Lý do chênh lệch (Bắt buộc — BR-31)</label>
                                                    <input id="close-shift-reason" name="ly_do_chenh_lech" type="text" required placeholder="Giải trình lý do thừa/thiếu tiền mặt…" class="h-10 w-full rounded-xl border border-rose-300 px-3 text-xs" />
                                                </div>`
                                                : ''
                                        }`;
                                    })()}

                                    <div>
                                        <label for="close-shift-handover" class="block text-xs font-semibold text-slate-700 mb-1">Ghi chú biên bản bàn giao ca</label>
                                        <textarea id="close-shift-handover" name="noi_dung_ban_giao" rows="2" placeholder="Tình hình két tiền, bàn đang phục vụ…" class="w-full rounded-xl border border-slate-300 p-2.5 text-xs"></textarea>
                                    </div>

                                    <button
                                        type="submit"
                                        ${blockers.length > 0 ? 'disabled' : ''}
                                        class="touch-target w-full rounded-xl px-4 py-3 text-xs font-extrabold text-white ${
                                            blockers.length > 0 ? 'bg-slate-300 cursor-not-allowed' : 'bg-navy hover:bg-navy-dark cursor-pointer'
                                        }"
                                    >
                                        Chốt ca &amp; Xuất biên bản bàn giao
                                    </button>
                                </form>
                            </section>

                            <!-- Open Tables Handover Preview -->
                            <section class="lg:col-span-6 rounded-2xl border border-line bg-white p-5 shadow-sm space-y-3">
                                <h2 class="text-sm font-extrabold text-navy">Bàn đang phục vụ chuyển giao ca sau (${openCustomerTables.length})</h2>
                                <p class="text-xs text-slate-500">Các bàn ở trạng thái Có khách vẫn được phép giữ nguyên đơn và ghi nhận tự động vào Biên bản bàn giao ca (BR-30).</p>
                                ${
                                    openCustomerTables.length === 0
                                        ? '<p class="py-4 text-xs text-slate-500">Hiện không có bàn nào đang mở.</p>'
                                        : `<div class="divide-y divide-slate-100">
                                            ${openCustomerTables
                                                .map(
                                                    (b) => `
                                                <div class="py-2.5 flex items-center justify-between text-xs">
                                                    <div>
                                                        <span class="font-extrabold text-navy">Bàn ${escapeHtml(b.so_ban)}</span>
                                                        <span class="ml-2 text-slate-500">${b.so_luong_khach} khách · ${escapeHtml(b.trang_thai)}</span>
                                                    </div>
                                                    <span class="font-bold tabular-nums text-amberbrand-dark">${escapeHtml(formatVND(b.running_total))}</span>
                                                </div>`
                                                )
                                                .join('')}
                                        </div>`
                                }
                            </section>
                        </div>
                        `
                }

                <!-- Shift History -->
                <section class="rounded-2xl border border-line bg-white p-4 shadow-sm space-y-3">
                    <h2 class="text-sm font-extrabold text-navy">Lịch sử ca làm việc</h2>
                    <div class="overflow-x-auto">
                        <table class="w-full text-left text-xs">
                            <thead class="border-b border-line text-slate-500">
                                <tr>
                                    <th class="py-2 pr-2 font-semibold">Ca</th>
                                    <th class="py-2 px-2 font-semibold">Thu ngân</th>
                                    <th class="py-2 px-2 text-right font-semibold">Tiền mặt</th>
                                    <th class="py-2 px-2 text-right font-semibold">VietQR</th>
                                    <th class="py-2 px-2 text-right font-semibold">Chênh lệch</th>
                                    <th class="py-2 px-2 font-semibold">Trạng thái</th>
                                    <th class="py-2 pl-2 text-right font-semibold">In</th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-slate-100">
                                ${allShifts
                                    .map(
                                        (s) => `
                                    <tr>
                                        <td class="py-2 pr-2 font-bold text-navy tabular-nums">#${s.ma_ca} (${escapeHtml(s.ngay_lam_viec)})</td>
                                        <td class="py-2 px-2">${escapeHtml(s.ten_nhan_vien)}</td>
                                        <td class="py-2 px-2 text-right tabular-nums">${escapeHtml(formatVND(s.tong_tien_mat))}</td>
                                        <td class="py-2 px-2 text-right tabular-nums">${escapeHtml(formatVND(s.tong_chuyen_khoan))}</td>
                                        <td class="py-2 px-2 text-right tabular-nums ${s.chenh_lech ? 'font-bold text-rose-700' : ''}">${s.chenh_lech !== null ? escapeHtml(formatVND(s.chenh_lech)) : '—'}</td>
                                        <td class="py-2 px-2">${renderBadge(TRANG_THAI_CA_META[s.trang_thai_ca])}</td>
                                        <td class="py-2 pl-2 text-right whitespace-nowrap">
                                            <button type="button" data-action="open-shift-report" data-shift-id="${s.ma_ca}" class="rounded-md border border-line px-2 py-1 text-[11px] font-semibold text-navy hover:bg-slate-50 cursor-pointer">Báo cáo</button>
                                            <button type="button" data-action="print-shift" data-shift-id="${s.ma_ca}" class="ml-1 rounded-md border border-line px-2 py-1 text-[11px] font-semibold text-navy hover:bg-slate-50 cursor-pointer">In</button>
                                        </td>
                                    </tr>`
                                    )
                                    .join('')}
                            </tbody>
                        </table>
                    </div>
                </section>
            </div>
            `
        }
    </div>
    `;
}
