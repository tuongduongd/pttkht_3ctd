/**
 * Mục 3.7.2: Màn hình Gọi món Mobile-first (<= 2 chạm để thêm món),
 * Giỏ hàng Slide-over Drawer, theo dõi trạng thái món (DaXong -> DaPhucVu / Làm lại),
 * Hủy món duyệt Quản lý (BR-03, BR-05) và Hàng đợi Offline (IndexedDB).
 */
import {
    TRANG_THAI_BAN,
    TRANG_THAI_MON,
    TRANG_THAI_MON_META,
    TRANG_THAI_PHUC_VU,
    KHU_CHE_BIEN_META,
    QUICK_ORDER_NOTES
} from '../../domain/enums.js';
import { formatVND, formatTimeHM, canCancelItemDirectly, requiresManagerApprovalToCancel } from '../../domain/rules.js';
import { icons } from '../components/icons.js';
import { escapeHtml, renderBadge, renderEmptyState } from '../components/uiPrimitives.js';

function waitMinutes(isoStr) {
    if (!isoStr) return 0;
    return Math.max(0, Math.floor((Date.now() - new Date(isoStr).getTime()) / 60000));
}

export function renderOrderView({
    tableDetail,
    allTables,
    categories,
    menuItems,
    categoryFilter = 'ALL',
    searchQuery = '',
    cart = [],
    isOffline = false
}) {
    if (!tableDetail) {
        const activeOrEmpty = allTables || [];
        return `
        <div class="space-y-4">
            <div class="flex items-center justify-between">
                <div>
                    <h1 class="text-xl font-extrabold text-navy">Chọn bàn để gọi món</h1>
                    <p class="text-xs text-slate-500">Chọn nhanh bàn đang phục vụ hoặc bàn trống.</p>
                </div>
                <button type="button" data-nav="table-map" class="touch-target rounded-xl border border-line bg-white px-3.5 py-2 text-xs font-bold text-navy hover:bg-slate-50 cursor-pointer">
                    Về sơ đồ bàn
                </button>
            </div>
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
                ${activeOrEmpty
                    .filter((b) => b.trang_thai !== 'ChoDon')
                    .map(
                        (b) => `
                    <button type="button" data-action="open-order-for-table" data-table-id="${b.ma_ban}" class="touch-target rounded-xl border border-line bg-white p-4 text-left hover:border-amberbrand shadow-sm cursor-pointer">
                        <div class="text-base font-extrabold text-navy">${escapeHtml(b.so_ban)}</div>
                        <div class="mt-1 text-xs text-slate-500">${b.activeOrder ? `${b.itemCount} món · ${formatVND(b.runningTotal)}` : `Trống · ${b.suc_chua} chỗ`}</div>
                    </button>`
                    )
                    .join('')}
            </div>
        </div>`;
    }

    const { ban, khuVuc, activeOrder, items, cancelledItems = [], activeTotal, supportRequests = [], openInvoice } = tableDetail;
    const readyItems = items.filter((i) => i.trang_thai_mon === TRANG_THAI_MON.DA_XONG);
    const activeSentItems = items.filter((i) => i.trang_thai_mon !== TRANG_THAI_MON.DA_HUY);
    const isAwaitingPayment = ban.trang_thai === TRANG_THAI_BAN.CHO_THANH_TOAN;
    const isEmptyTable = ban.trang_thai === TRANG_THAI_BAN.TRONG && !activeOrder;

    const q = searchQuery.trim().toLowerCase();
    const filteredMenu = menuItems.filter((m) => {
        if (categoryFilter !== 'ALL' && m.ma_danh_muc !== Number(categoryFilter)) return false;
        if (q && !m.ten_mon.toLowerCase().includes(q) && !(m.bien_the || '').toLowerCase().includes(q)) return false;
        return true;
    });

    const cartQtyCount = cart.reduce((s, c) => s + c.so_luong, 0);
    const cartSubtotal = cart.reduce((s, c) => s + c.so_luong * c.don_gia, 0);

    return `
    <div class="space-y-4 pb-24 lg:pb-6">
        <!-- Sticky Table Context Header -->
        <div class="rounded-2xl border border-line bg-white p-3.5 sm:p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div class="flex items-center gap-3 min-w-0">
                <button
                    type="button"
                    data-nav="table-map"
                    aria-label="Quay lại sơ đồ bàn"
                    class="touch-target inline-flex items-center justify-center rounded-xl border border-line bg-slate-50 px-3 text-navy hover:bg-slate-100 cursor-pointer"
                >
                    ${icons.arrowLeft('w-4 h-4')}
                </button>
                <div class="min-w-0">
                    <div class="flex items-center gap-2">
                        <h1 class="text-lg font-extrabold text-navy truncate">Bàn ${escapeHtml(ban.so_ban)}</h1>
                        <span class="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">${escapeHtml(khuVuc?.ten_khu_vuc || '')}</span>
                    </div>
                    <p class="text-xs text-slate-500 tabular-nums">
                        ${
                            activeOrder
                                ? `Đơn #${activeOrder.ma_don} · ${activeOrder.so_luong_khach} khách · Tạm tính ${formatVND(activeTotal)}`
                                : `Bàn trống (${ban.suc_chua} chỗ) — Chọn món để mở bàn ngay`
                        }
                    </p>
                </div>
            </div>

            <div class="flex flex-wrap items-center gap-2">
                <button
                    type="button"
                    data-action="open-cart-drawer"
                    ${isAwaitingPayment ? 'disabled' : ''}
                    class="touch-target inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer ${
                        isAwaitingPayment ? 'bg-slate-200 text-slate-400 cursor-not-allowed' : 'bg-navy text-white hover:bg-navy-dark'
                    }"
                >
                    ${icons.cart('w-4 h-4')}
                    <span>Giỏ &amp; Đơn (<span class="tabular-nums">${cartQtyCount}</span>)</span>
                </button>
                ${
                    activeOrder
                        ? `<button
                            type="button"
                            data-action="open-support-modal"
                            data-table-id="${ban.ma_ban}"
                            class="touch-target inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100 cursor-pointer"
                        >
                            ${icons.bellRing('w-4 h-4')}
                            <span class="hidden sm:inline">Hỗ trợ bàn</span>
                        </button>
                        <button
                            type="button"
                            data-action="print-order-ticket"
                            data-table-id="${ban.ma_ban}"
                            class="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                            ${icons.printer('w-4 h-4')}
                            <span class="hidden md:inline">In phiếu</span>
                        </button>
                        <button
                            type="button"
                            data-action="request-bill-table"
                            data-table-id="${ban.ma_ban}"
                            class="touch-target inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
                        >
                            ${icons.receipt('w-4 h-4')}
                            <span class="hidden sm:inline">Yêu cầu thanh toán</span>
                        </button>
                        <button
                            type="button"
                            data-action="open-table-actions"
                            data-table-id="${ban.ma_ban}"
                            class="touch-target inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                            ${icons.swap('w-4 h-4')}
                            <span class="hidden sm:inline">Đổi / Gộp / Tách</span>
                        </button>`
                        : ''
                }
            </div>
        </div>

        <!-- 1.3.1: Open Empty Table Directly (Trong -> CoKhach) -->
        ${
            isEmptyTable
                ? `<section class="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div class="text-xs text-emerald-950">
                        <strong class="font-extrabold">Đón khách &amp; mở bàn (1.3.1):</strong> Bạn có thể mở bàn đón khách trước khi khách chọn xong món, hoặc chọn món ở dưới để mở bàn tự động.
                    </div>
                    <form data-form="open-empty-table" data-table-id="${ban.ma_ban}" class="flex items-center gap-2">
                        <label for="open-tbl-guests" class="text-xs font-bold text-emerald-900">Số khách:</label>
                        <input id="open-tbl-guests" name="so_luong_khach" type="number" min="1" max="40" value="${ban.suc_chua}" class="h-9 w-16 rounded-lg border border-emerald-300 bg-white px-2 text-center text-xs font-extrabold tabular-nums" />
                        <button type="submit" class="touch-target rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 cursor-pointer">
                            Mở bàn đón khách
                        </button>
                    </form>
                </section>`
                : ''
        }

        <!-- UC-4 3b: Awaiting Payment Lock Banner -->
        ${
            isAwaitingPayment
                ? `<section role="alert" class="rounded-2xl border-2 border-blue-300 bg-blue-50 p-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div class="text-xs text-blue-950">
                        <strong class="font-extrabold">Bàn đang ở trạng thái Chờ thanh toán (UC-4 3b):</strong> Không thể gửi thêm món mới khi đã lập hóa đơn tạm tính${openInvoice ? ` (#${openInvoice.ma_hoa_don})` : ''}.
                    </div>
                    ${
                        openInvoice && openInvoice.trang_thai_hoa_don === 'TamTinh'
                            ? `<button type="button" data-action="reopen-table-from-temp" data-invoice-id="${openInvoice.ma_hoa_don}" class="touch-target rounded-xl border border-blue-300 bg-white px-3.5 py-2 text-xs font-bold text-blue-800 hover:bg-blue-100 cursor-pointer">
                                Hủy tạm tính để gọi thêm
                            </button>`
                            : ''
                    }
                </section>`
                : ''
        }

        <!-- NV08: Active Support Requests -->
        ${
            supportRequests.length > 0
                ? `<section class="rounded-2xl border border-amber-300 bg-amber-50/70 p-3.5 space-y-2">
                    <h2 class="text-xs font-extrabold uppercase tracking-wide text-amber-900">Yêu cầu chăm sóc bàn đang xử lý (${supportRequests.length})</h2>
                    <div class="flex flex-wrap gap-2">
                        ${supportRequests
                            .map(
                                (req) => `
                            <div class="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-white px-3 py-1.5 text-xs">
                                <span class="font-bold text-slate-900">${escapeHtml(req.loai_yeu_cau)}</span>
                                ${req.ghi_chu ? `<span class="text-slate-500">(${escapeHtml(req.ghi_chu)})</span>` : ''}
                                <button type="button" data-action="resolve-support" data-id="${req.id}" class="rounded-md bg-emerald-600 px-2 py-0.5 text-[11px] font-bold text-white hover:bg-emerald-700 cursor-pointer">Xong</button>
                            </div>`
                            )
                            .join('')}
                    </div>
                </section>`
                : ''
        }

        <!-- Ready-to-serve Pickup Alert Banner -->
        ${
            readyItems.length > 0
                ? `<section aria-label="Món đã xong chờ ra đồ" class="rounded-2xl border-2 border-teal-400 bg-teal-50/80 p-3.5 space-y-2">
                    <div class="flex items-center justify-between gap-2">
                        <h2 class="text-xs font-extrabold uppercase tracking-wide text-teal-900">
                            ${readyItems.length} món đã xong — Sẵn sàng phục vụ lên bàn ${escapeHtml(ban.so_ban)}
                        </h2>
                    </div>
                    <div class="space-y-2">
                        ${readyItems
                            .map(
                                (it) => `
                            <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white border border-teal-200 px-3 py-2">
                                <div class="min-w-0">
                                    <span class="font-bold text-sm text-slate-900 tabular-nums">${it.so_luong}× ${escapeHtml(it.mon_an?.ten_mon || 'Món')}</span>
                                    <span class="ml-2 text-xs text-slate-500">${it.khu_che_bien === 'QuayBar' ? 'Quầy Bar' : 'Khu Bếp'}</span>
                                </div>
                                <div class="flex items-center gap-1.5">
                                    <button type="button" data-action="mark-served" data-detail-id="${it.ma_chi_tiet}" class="touch-target rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-700 cursor-pointer">
                                        Đã phục vụ
                                    </button>
                                    <button type="button" data-action="request-remake" data-detail-id="${it.ma_chi_tiet}" class="touch-target rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer">
                                        Làm lại
                                    </button>
                                </div>
                            </div>`
                            )
                            .join('')}
                    </div>
                </section>`
                : ''
        }

        <!-- Search & Category Filter -->
        <div class="space-y-2.5">
            <div class="relative">
                <span class="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-slate-400">${icons.search('w-4 h-4')}</span>
                <label for="order-menu-search" class="sr-only">Tìm món ăn hoặc đồ uống</label>
                <input
                    id="order-menu-search"
                    data-input="order-search"
                    type="search"
                    value="${escapeHtml(searchQuery)}"
                    placeholder="Tìm nhanh: bia hơi, đậu lướt ván, lạc luộc…"
                    class="h-11 w-full rounded-xl border border-line bg-white pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400"
                />
            </div>

            <div class="flex flex-wrap items-center gap-2 pb-1">
                <button
                    type="button"
                    data-action="filter-order-cat"
                    data-cat="ALL"
                    class="touch-target shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-bold cursor-pointer ${
                        categoryFilter === 'ALL' ? 'bg-navy text-white border-navy' : 'bg-white text-slate-700 border-line hover:bg-slate-50'
                    }"
                >
                    Tất cả món
                </button>
                ${categories
                    .map((cat) => {
                        const active = String(categoryFilter) === String(cat.ma_danh_muc);
                        return `<button
                            type="button"
                            data-action="filter-order-cat"
                            data-cat="${cat.ma_danh_muc}"
                            class="touch-target shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-bold cursor-pointer ${
                                active ? 'bg-navy text-white border-navy' : 'bg-white text-slate-700 border-line hover:bg-slate-50'
                            }"
                        >
                            ${escapeHtml(cat.ten_danh_muc)}
                        </button>`;
                    })
                    .join('')}
            </div>
        </div>

        <!-- Menu Grid (Mobile-first 1-2 taps to add) -->
        ${
            filteredMenu.length === 0
                ? renderEmptyState({
                      title: 'Không tìm thấy món phù hợp',
                      description: 'Thử từ khóa khác hoặc chọn danh mục Tất cả món.'
                  })
                : `<div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                    ${filteredMenu
                        .map((item) => {
                            const outOfStock = item.trang_thai_phuc_vu === TRANG_THAI_PHUC_VU.TAM_HET;
                            const inCart = cart.find((c) => c.ma_mon === item.ma_mon);
                            const zoneMeta = KHU_CHE_BIEN_META[item.khu_che_bien];

                            return `
                            <div class="rounded-2xl border ${outOfStock ? 'border-rose-200 bg-rose-50/40 opacity-80' : 'border-line bg-white'} p-3.5 shadow-sm flex items-center justify-between gap-3">
                                <div class="min-w-0 flex-1">
                                    <div class="flex flex-wrap items-center gap-1.5">
                                        ${renderBadge(zoneMeta)}
                                        ${
                                            outOfStock
                                                ? '<span class="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">Tạm hết</span>'
                                                : ''
                                        }
                                    </div>
                                    <h3 class="mt-1.5 text-sm font-bold text-slate-900 truncate">${escapeHtml(item.ten_mon)}</h3>
                                    <p class="text-xs text-slate-500 truncate">${escapeHtml(item.bien_the || item.don_vi_tinh)}</p>
                                    <p class="mt-1.5 text-sm font-extrabold text-amberbrand-dark tabular-nums">${escapeHtml(formatVND(item.don_gia))}</p>
                                </div>

                                <div class="shrink-0 flex items-center gap-1.5">
                                    ${
                                        inCart
                                            ? `
                                            <button type="button" data-action="cart-dec" data-mon-id="${item.ma_mon}" aria-label="Giảm ${escapeHtml(item.ten_mon)}" class="touch-target flex items-center justify-center rounded-xl border border-line bg-slate-50 text-navy hover:bg-slate-100 cursor-pointer">
                                                ${icons.minus('w-4 h-4')}
                                            </button>
                                            <span class="w-7 text-center text-sm font-extrabold text-navy tabular-nums">${inCart.so_luong}</span>
                                            <button type="button" data-action="cart-add" data-mon-id="${item.ma_mon}" aria-label="Tăng ${escapeHtml(item.ten_mon)}" class="touch-target flex items-center justify-center rounded-xl bg-amberbrand text-white hover:bg-amberbrand-hover cursor-pointer">
                                                ${icons.plus('w-4 h-4')}
                                            </button>`
                                            : `<button
                                                type="button"
                                                data-action="cart-add"
                                                data-mon-id="${item.ma_mon}"
                                                ${outOfStock || isAwaitingPayment ? 'disabled' : ''}
                                                aria-label="Thêm ${escapeHtml(item.ten_mon)}"
                                                class="touch-target inline-flex items-center justify-center gap-1 rounded-xl px-3.5 text-xs font-bold btn-transition ${
                                                    outOfStock || isAwaitingPayment
                                                        ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                                                        : 'bg-amberbrand text-white hover:bg-amberbrand-hover cursor-pointer'
                                                }"
                                            >
                                                ${icons.plus('w-4 h-4')}
                                                <span>Thêm</span>
                                            </button>`
                                    }
                                </div>
                            </div>`;
                        })
                        .join('')}
                </div>`
        }

        <!-- Sent Order Items Section (Tracking & Cancel with Manager Approval) -->
        ${
            activeSentItems.length > 0
                ? `<section class="rounded-2xl border border-line bg-white p-4 shadow-sm space-y-3">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <h2 class="text-sm font-extrabold text-navy">Món đã gửi xuống Bếp / Quầy Bar (${activeSentItems.length} dòng)</h2>
                        <span class="text-xs font-semibold text-slate-500 tabular-nums">Tổng tạm tính: <strong class="text-navy">${escapeHtml(formatVND(activeTotal))}</strong></span>
                    </div>
                    <div class="divide-y divide-slate-100">
                        ${activeSentItems
                            .map((ct) => {
                                const meta = TRANG_THAI_MON_META[ct.trang_thai_mon];
                                const canEditDirect = canCancelItemDirectly(ct.trang_thai_mon);
                                const needsMgr = requiresManagerApprovalToCancel(ct.trang_thai_mon);
                                const isPending = ct.trang_thai_mon === TRANG_THAI_MON.CHO_LAM || ct.trang_thai_mon === TRANG_THAI_MON.DANG_LAM;
                                const isServed = ct.trang_thai_mon === TRANG_THAI_MON.DA_PHUC_VU;
                                const mins = waitMinutes(ct.thoi_gian_dat);
                                return `
                                <div class="py-2.5 flex flex-wrap items-center justify-between gap-2">
                                    <div class="min-w-0 flex-1">
                                        <div class="flex flex-wrap items-center gap-2">
                                            <span class="text-sm font-bold text-slate-900 tabular-nums">${ct.so_luong}× ${escapeHtml(ct.mon_an?.ten_mon || 'Món')}</span>
                                            ${renderBadge(meta)}
                                            <span class="text-[11px] text-slate-400 tabular-nums">${escapeHtml(formatTimeHM(ct.thoi_gian_dat))}</span>
                                            ${
                                                isPending && mins >= 15
                                                    ? `<span class="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 tabular-nums">Chờ ${mins}p</span>`
                                                    : ''
                                            }
                                            ${
                                                ct.da_nhac_bep && isPending
                                                    ? '<span class="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">Đã giục bếp</span>'
                                                    : ''
                                            }
                                        </div>
                                        ${ct.ghi_chu_che_bien ? `<p class="text-xs text-amber-800 mt-0.5">Ghi chú: ${escapeHtml(ct.ghi_chu_che_bien)}</p>` : ''}
                                    </div>
                                    <div class="flex flex-wrap items-center gap-1.5">
                                        <span class="text-xs font-bold text-slate-700 tabular-nums mr-1">${escapeHtml(formatVND(ct.so_luong * ct.don_gia_ap_dung))}</span>
                                        ${
                                            isPending
                                                ? `<button type="button" data-action="nudge-kitchen" data-detail-id="${ct.ma_chi_tiet}" class="touch-target rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer">Nhắc bếp</button>`
                                                : ''
                                        }
                                        ${
                                            canEditDirect
                                                ? `<button type="button" data-action="edit-sent-qty" data-detail-id="${ct.ma_chi_tiet}" data-qty="${ct.so_luong}" class="touch-target rounded-lg border border-line px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">Sửa / Đổi</button>
                                                   <button type="button" data-action="cancel-sent-item" data-detail-id="${ct.ma_chi_tiet}" class="touch-target rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer">Hủy</button>`
                                                : needsMgr
                                                  ? `<button type="button" data-action="cancel-sent-item" data-detail-id="${ct.ma_chi_tiet}" class="touch-target inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer">
                                                        ${icons.shield('w-3.5 h-3.5')}
                                                        <span>Hủy (QL)</span>
                                                    </button>`
                                                  : ''
                                        }
                                        ${
                                            isServed && !isAwaitingPayment
                                                ? `<button type="button" data-action="open-remake-modal" data-detail-id="${ct.ma_chi_tiet}" class="touch-target rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer">Báo sự cố / Làm lại</button>`
                                                : ''
                                        }
                                    </div>
                                </div>`;
                            })
                            .join('')}
                    </div>
                </section>`
                : ''
        }

        <!-- Cancelled Items History (FR-6, 1.3.5) -->
        ${
            cancelledItems.length > 0
                ? `<section class="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
                    <h2 class="text-xs font-extrabold uppercase tracking-wide text-slate-600">Món đã hủy trong đơn (${cancelledItems.length} dòng)</h2>
                    <div class="divide-y divide-slate-200/70">
                        ${cancelledItems
                            .map(
                                (ct) => `
                            <div class="py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                                <div>
                                    <span class="line-through font-semibold">${ct.so_luong}× ${escapeHtml(ct.mon_an?.ten_mon || 'Món')}</span>
                                    <span class="ml-2 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">Đã hủy</span>
                                    <span class="ml-1.5">Lý do: ${escapeHtml(ct.ly_do_huy || '—')}</span>
                                </div>
                                ${ct.ten_nguoi_duyet_huy ? `<span class="text-[11px] font-semibold text-navy">QL duyệt: ${escapeHtml(ct.ten_nguoi_duyet_huy)}</span>` : ''}
                            </div>`
                            )
                            .join('')}
                    </div>
                </section>`
                : ''
        }

        <!-- Floating Bottom Cart Bar -->
        ${
            cartQtyCount > 0
                ? `<div class="fixed bottom-16 lg:bottom-4 inset-x-3 lg:left-60 lg:right-6 z-20 mx-auto max-w-2xl">
                    <button
                        type="button"
                        data-action="open-cart-drawer"
                        class="touch-target w-full rounded-2xl bg-navy px-4 py-3 text-white shadow-xl border border-navy-light flex items-center justify-between gap-3 hover:bg-navy-dark cursor-pointer"
                    >
                        <div class="flex items-center gap-2.5">
                            <span class="flex h-8 w-8 items-center justify-center rounded-lg bg-amberbrand font-extrabold text-sm tabular-nums">${cartQtyCount}</span>
                            <div class="text-left">
                                <div class="text-xs font-bold">${isOffline ? 'Lưu vào hàng đợi Mạng yếu' : 'Xem giỏ &amp; Gửi xuống Bếp/Bar'}</div>
                                <div class="text-[11px] text-blue-200">Bàn ${escapeHtml(ban.so_ban)}</div>
                            </div>
                        </div>
                        <span class="text-base font-extrabold text-amber-300 tabular-nums">${escapeHtml(formatVND(cartSubtotal))}</span>
                    </button>
                </div>`
                : ''
        }
    </div>
    `;
}

export function renderCartDrawerBody({ tableDetail, cart, isOffline }) {
    const { ban, activeOrder } = tableDetail;
    const subtotal = cart.reduce((s, c) => s + c.so_luong * c.don_gia, 0);

    if (cart.length === 0) {
        return renderEmptyState({
            title: 'Giỏ gọi món mới đang trống',
            description: 'Chạm nút "+ Thêm" trên thực đơn để chọn bia hơi và đồ nhắm cho bàn này.',
            iconHtml: icons.cart('w-7 h-7')
        });
    }

    return `
    <div class="space-y-4">
        <div class="rounded-xl border border-line bg-slate-50 p-3 flex items-center justify-between">
            <div>
                <p class="text-xs text-slate-500">Bàn đang chọn</p>
                <p class="text-sm font-extrabold text-navy">Bàn ${escapeHtml(ban.so_ban)} ${activeOrder ? `(Đơn #${activeOrder.ma_don})` : '(Mở bàn mới)'}</p>
            </div>
            ${
                !activeOrder
                    ? `<div class="flex items-center gap-2">
                        <label for="drawer-guest-count" class="text-xs font-semibold text-slate-700">Số khách:</label>
                        <input id="drawer-guest-count" data-input="guest-count" type="number" min="1" max="30" value="${ban.suc_chua}" class="h-9 w-16 rounded-lg border border-slate-300 bg-white px-2 text-center text-sm font-bold tabular-nums" />
                    </div>`
                    : ''
            }
        </div>

        <div class="space-y-2.5">
            ${cart
                .map(
                    (c) => `
                <div class="rounded-xl border border-line bg-white p-3 space-y-2">
                    <div class="flex items-start justify-between gap-2">
                        <div class="min-w-0">
                            <p class="text-sm font-bold text-slate-900 truncate">${escapeHtml(c.ten_mon)}</p>
                            <p class="text-xs text-slate-500 tabular-nums">${escapeHtml(formatVND(c.don_gia))} / ${escapeHtml(c.don_vi_tinh)} · ${c.khu_che_bien === 'QuayBar' ? 'Quầy Bar' : 'Bếp'}</p>
                        </div>
                        <div class="flex items-center gap-1.5">
                            <button type="button" data-action="cart-dec" data-mon-id="${c.ma_mon}" aria-label="Giảm" class="touch-target flex items-center justify-center rounded-lg border border-line bg-slate-50 text-navy hover:bg-slate-100 cursor-pointer">
                                ${icons.minus('w-4 h-4')}
                            </button>
                            <span class="w-7 text-center text-sm font-extrabold tabular-nums">${c.so_luong}</span>
                            <button type="button" data-action="cart-add" data-mon-id="${c.ma_mon}" aria-label="Tăng" class="touch-target flex items-center justify-center rounded-lg bg-amberbrand text-white hover:bg-amberbrand-hover cursor-pointer">
                                ${icons.plus('w-4 h-4')}
                            </button>
                        </div>
                    </div>
                    <div class="space-y-1.5">
                        <label class="sr-only" for="note-${c.ma_mon}">Ghi chú chế biến</label>
                        <input
                            id="note-${c.ma_mon}"
                            type="text"
                            data-input="cart-note"
                            data-mon-id="${c.ma_mon}"
                            value="${escapeHtml(c.ghi_chu_che_bien || '')}"
                            placeholder="Ghi chú bếp/bar (vd: ít bọt, không hành)…"
                            class="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-800 placeholder:text-slate-400"
                        />
                        <div class="flex flex-wrap gap-1">
                            ${QUICK_ORDER_NOTES.map(
                                (note) => `<button type="button" data-action="cart-quick-note" data-mon-id="${c.ma_mon}" data-note="${escapeHtml(note)}" class="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:border-amberbrand hover:text-amberbrand-dark cursor-pointer">+ ${escapeHtml(note)}</button>`
                            ).join('')}
                        </div>
                    </div>
                </div>`
                )
                .join('')}
        </div>

        <div class="rounded-xl border border-line bg-slate-50 p-3 flex items-center justify-between">
            <span class="text-sm font-semibold text-slate-700">Tổng lượt gọi này</span>
            <span class="text-lg font-extrabold text-navy tabular-nums">${escapeHtml(formatVND(subtotal))}</span>
        </div>

        <button
            type="button"
            data-action="submit-order-cart"
            class="touch-target w-full rounded-xl bg-amberbrand px-4 py-3.5 text-sm font-extrabold text-white shadow-sm hover:bg-amberbrand-hover cursor-pointer"
        >
            ${isOffline ? 'Xếp vào hàng đợi Mạng yếu (Offline)' : 'Gửi phiếu xuống Bếp & Quầy Bar'}
        </button>
    </div>
    `;
}
