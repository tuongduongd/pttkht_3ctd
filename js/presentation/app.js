/**
 * Tầng 4 (Presentation — App Controller): Khởi tạo Event Bus, RBAC Router,
 * Event Delegation, đồng bộ BroadcastChannel, Offline Queue & phím tắt POS.
 */
import {
    VAI_TRO,
    VAI_TRO_META,
    TRANG_THAI_BAN,
    KHU_CHE_BIEN,
    PHUONG_THUC_TT,
    LOAI_XUAT,
    LOAI_NGUYEN_LIEU_LABEL,
    TRANG_THAI_KM,
    TRANG_THAI_NHAN_VIEN,
    KHU_VUC_PHAN_CONG_OPTIONS,
    REMAKE_REASONS,
    OUT_OF_STOCK_REASONS,
    SUPPORT_REQUEST_TYPES
} from '../domain/enums.js';
import {
    formatVND,
    formatQty,
    formatDateTimeVN,
    requiresManagerApprovalToCancel,
    convertImportQuantity,
    buildCsvString
} from '../domain/rules.js';
import { DOMAIN_EVENTS, eventBus } from '../domain/events.js';
import { storageRepository } from '../infrastructure/storageRepository.js';
import { syncChannel } from '../infrastructure/syncChannel.js';
import { offlineQueue } from '../infrastructure/offlineQueue.js';
import { vietQrGateway } from '../infrastructure/vietQrGateway.js';
import { authAdminService } from '../application/authAdminService.js';
import { tableOrderService } from '../application/tableOrderService.js';
import { kitchenService } from '../application/kitchenService.js';
import { billingShiftService } from '../application/billingShiftService.js';
import { inventoryMenuService } from '../application/inventoryMenuService.js';

import {
    escapeHtml,
    showToast,
    openModal,
    closeModal,
    openDrawer,
    closeDrawer,
    printThermalInvoice,
    printOrderTicket,
    printInventoryReceipt,
    printShiftReport,
    triggerFileDownload
} from './components/uiPrimitives.js';
import { renderAppShell } from './components/layoutShell.js';
import { renderLoginView } from './views/loginView.js';
import { renderTableMapView } from './views/tableMapView.js';
import { renderOrderView, renderCartDrawerBody } from './views/orderView.js';
import { renderKitchenView } from './views/kitchenView.js';
import { renderCashierView } from './views/cashierView.js';
import { renderInventoryView } from './views/inventoryView.js';
import { renderManagerView } from './views/managerView.js';

const state = {
    user: null,
    route: 'login',
    loginError: '',
    bellOpen: false,
    offlineCount: 0,
    // Table Map & Order state
    tableAreaFilter: 'ALL',
    tableStatusFilter: 'ALL',
    selectedTableId: null,
    orderCategoryFilter: 'ALL',
    orderSearch: '',
    cart: [], // [{ ma_mon, ten_mon, don_gia, don_vi_tinh, khu_che_bien, so_luong, ghi_chu_che_bien }]
    drawerOpen: false,
    // Kitchen state
    kdsZone: KHU_CHE_BIEN.BEP,
    kdsMode: 'tickets',
    // Cashier state
    cashierTab: 'pos',
    cashierSelectedBanId: 2, // mặc định chọn B02 nếu đang mở
    cashierSelectedInvoiceId: null,
    cashierTableSearch: '',
    cashierPayMethod: PHUONG_THUC_TT.TIEN_MAT,
    cashierCashReceived: '',
    cashierPayAmount: '',
    cashierPromoInput: '',
    cashierActualShiftCash: '',
    // Inventory state
    invTab: 'stock',
    invSearch: '',
    invCategoryFilter: 'ALL',
    invQuickImportNlId: null,
    invImportDraftLines: [],
    invExportDraftLines: [],
    invStocktakeDraft: {},
    // Manager state
    mgrTab: 'reports',
    mgrReportShift: 'ALL',
    mgrReportFrom: '',
    mgrReportTo: '',
    mgrMenuSearch: '',
    mgrMenuStatus: 'ALL',
    mgrAuditSearch: '',
    mgrAuditAction: 'ALL'
};

function getDefaultRouteForUser(user) {
    if (!user) return 'login';
    return VAI_TRO_META[user.vai_tro]?.defaultRoute || 'table-map';
}

function applyUserContext(user) {
    state.user = user;
    state.loginError = '';
    state.bellOpen = false;
    if (!user) {
        state.route = 'login';
        return;
    }
    state.route = getDefaultRouteForUser(user);
    if (user.vai_tro === VAI_TRO.BEP_PHA_CHE) {
        state.kdsZone = user.khu_vuc_phu_trach === KHU_CHE_BIEN.QUAY_BAR ? KHU_CHE_BIEN.QUAY_BAR : KHU_CHE_BIEN.BEP;
    } else if (user.vai_tro === VAI_TRO.QUAN_LY) {
        state.kdsZone = 'ALL';
    }
}

function captureFocusMeta() {
    const active = document.activeElement;
    if (!active || !active.id) return null;
    const isInput = active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT';
    if (!isInput) return null;
    return {
        id: active.id,
        start: typeof active.selectionStart === 'number' ? active.selectionStart : null,
        end: typeof active.selectionEnd === 'number' ? active.selectionEnd : null
    };
}

function restoreFocusMeta(meta) {
    if (!meta || !meta.id) return;
    const el = document.getElementById(meta.id);
    if (!el) return;
    el.focus({ preventScroll: true });
    if (meta.start !== null && typeof el.setSelectionRange === 'function') {
        try {
            el.setSelectionRange(meta.start, meta.end);
        } catch {
            // Bỏ qua với input type=number/search trên một số trình duyệt
        }
    }
}

function buildActiveViewHtml() {
    if (!state.user || state.route === 'login') {
        return renderLoginView({
            demoAccounts: authAdminService.getDemoAccounts(),
            errorMsg: state.loginError
        });
    }

    if (!authAdminService.canAccessRoute(state.user, state.route)) {
        state.route = getDefaultRouteForUser(state.user);
    }

    switch (state.route) {
        case 'table-map': {
            const { areas, tables } = tableOrderService.getAreasWithTables();
            const checkInContext = authAdminService.getShiftCheckInContext(state.user);
            return renderTableMapView({
                areas,
                tables,
                areaFilter: state.tableAreaFilter,
                statusFilter: state.tableStatusFilter,
                checkInContext,
                isManager: state.user.vai_tro === VAI_TRO.QUAN_LY
            });
        }
        case 'order': {
            const { tables } = tableOrderService.getAreasWithTables();
            const tableDetail = state.selectedTableId ? tableOrderService.getTableDetail(state.selectedTableId) : null;
            const menu = inventoryMenuService.listMenuWithRecipes({ includeInactive: false });
            return renderOrderView({
                tableDetail,
                allTables: tables,
                categories: menu.activeCategories || menu.categories,
                menuItems: menu.items,
                categoryFilter: state.orderCategoryFilter,
                searchQuery: state.orderSearch,
                cart: state.cart,
                isOffline: offlineQueue.isOffline()
            });
        }
        case 'kitchen': {
            const kdsData = kitchenService.getQueueByZone(state.kdsZone);
            const zoneStockCheck = kitchenService.getZoneStockCheck(state.kdsZone);
            return renderKitchenView({
                kdsData,
                zoneStockCheck,
                zoneFilter: state.kdsZone,
                displayMode: state.kdsMode,
                isManager: state.user.vai_tro === VAI_TRO.QUAN_LY
            });
        }
        case 'cashier': {
            const workspaceData = billingShiftService.getCashierWorkspaceData();
            const shiftSummary = billingShiftService.getActiveShiftSummary();
            const currentBill =
                workspaceData.activeBills.find((b) => b.ban.ma_ban === Number(state.cashierSelectedBanId)) ||
                workspaceData.activeBills[0] ||
                null;
            if (currentBill) {
                state.cashierSelectedBanId = currentBill.ban.ma_ban;
            }
            const invoiceId = currentBill?.openInvoice?.ma_hoa_don || state.cashierSelectedInvoiceId;
            const selectedInvoiceDetail = invoiceId ? billingShiftService.getInvoiceDetail(invoiceId) : null;
            return renderCashierView({
                workspaceData,
                shiftSummary,
                activeSubTab: state.cashierTab,
                selectedBanId: state.cashierSelectedBanId,
                selectedInvoiceDetail:
                    selectedInvoiceDetail && selectedInvoiceDetail.invoice.trang_thai_hoa_don !== 'DaThanhToan'
                        ? selectedInvoiceDetail
                        : currentBill?.openInvoice
                          ? billingShiftService.getInvoiceDetail(currentBill.openInvoice.ma_hoa_don)
                          : null,
                tableSearch: state.cashierTableSearch,
                paymentMethod: state.cashierPayMethod,
                cashReceived: state.cashierCashReceived,
                payAmountInput: state.cashierPayAmount,
                promoInput: state.cashierPromoInput,
                actualShiftCash: state.cashierActualShiftCash
            });
        }
        case 'inventory': {
            const inventoryData = inventoryMenuService.getInventoryOverview();
            return renderInventoryView({
                inventoryData,
                activeSubTab: state.invTab,
                searchQuery: state.invSearch,
                categoryFilter: state.invCategoryFilter,
                quickImportNlId: state.invQuickImportNlId,
                importDraftLines: state.invImportDraftLines,
                exportDraftLines: state.invExportDraftLines,
                stocktakeDraft: state.invStocktakeDraft
            });
        }
        case 'manager': {
            const analytics = inventoryMenuService.getDashboardAnalytics({
                shiftId: state.mgrReportShift,
                dateFrom: state.mgrReportFrom,
                dateTo: state.mgrReportTo
            });
            const menuData = inventoryMenuService.listMenuWithRecipes({ includeInactive: true });
            const areasWithTables = tableOrderService.getAreasWithTables();
            const promos = billingShiftService.listPromos();
            const staffList = authAdminService.listStaff();
            const shiftSchedules = authAdminService.listShiftSchedules();
            return renderManagerView({
                analytics,
                menuData,
                areasWithTables,
                promos,
                staffList,
                shiftSchedules,
                activeSubTab: state.mgrTab,
                reportShiftFilter: state.mgrReportShift,
                reportDateFrom: state.mgrReportFrom,
                reportDateTo: state.mgrReportTo,
                menuSearch: state.mgrMenuSearch,
                menuStatusFilter: state.mgrMenuStatus,
                auditSearch: state.mgrAuditSearch,
                auditActionFilter: state.mgrAuditAction
            });
        }
        default:
            return '';
    }
}

function render(partialOnly = false) {
    const shell = document.getElementById('app-shell');
    if (!shell) return;

    const focusMeta = captureFocusMeta();
    const scrollY = partialOnly ? window.scrollY : 0;

    if (!state.user || state.route === 'login') {
        shell.innerHTML = buildActiveViewHtml();
        restoreFocusMeta(focusMeta);
        return;
    }

    const viewHtml = buildActiveViewHtml();
    const existingViewRoot = document.getElementById('view-root');

    if (partialOnly && existingViewRoot) {
        existingViewRoot.innerHTML = viewHtml;
    } else {
        shell.innerHTML = renderAppShell({
            user: state.user,
            activeRoute: state.route,
            demoAccounts: authAdminService.getDemoAccounts(),
            isOffline: offlineQueue.isOffline(),
            offlineCount: state.offlineCount,
            notifications: authAdminService.listNotifications(state.user.vai_tro),
            bellOpen: state.bellOpen,
            mainContentHtml: viewHtml
        });
    }

    if (state.drawerOpen && state.route === 'order' && state.selectedTableId) {
        refreshOrderDrawer();
    }

    window.scrollTo({ top: scrollY, behavior: 'instant' });
    restoreFocusMeta(focusMeta);
}

function refreshOrderDrawer() {
    const detail = tableOrderService.getTableDetail(state.selectedTableId);
    if (!detail) return;
    openDrawer({
        title: `Giỏ gọi món — Bàn ${detail.ban.so_ban}`,
        subtitle: detail.activeOrder ? `Đơn #${detail.activeOrder.ma_don} · ${detail.activeOrder.so_luong_khach} khách` : 'Mở bàn mới',
        bodyHtml: renderCartDrawerBody({
            tableDetail: detail,
            cart: state.cart,
            isOffline: offlineQueue.isOffline()
        })
    });
}

function openTableActionsModal(maBan) {
    const detail = tableOrderService.getTableDetail(maBan);
    if (!detail) return;
    const { tables } = tableOrderService.getAreasWithTables();
    const emptyTables = tables.filter((t) => t.trang_thai === TRANG_THAI_BAN.TRONG && t.ma_ban !== detail.ban.ma_ban);
    const activeTables = tables.filter((t) => t.trang_thai === TRANG_THAI_BAN.CO_KHACH && t.ma_ban !== detail.ban.ma_ban);
    const activeItems = detail.items.filter((i) => i.trang_thai_mon !== 'DaHuy');

    openModal({
        title: `Thao tác Bàn ${detail.ban.so_ban} (UC-3)`,
        subtitle: `Đơn #${detail.activeOrder?.ma_don || '?'} · Tạm tính ${formatVND(detail.activeTotal)}`,
        maxWidth: 'max-w-xl',
        bodyHtml: `
        <div class="space-y-4 text-xs">
            <div class="grid grid-cols-2 gap-2">
                <button type="button" data-action="open-order-for-table" data-table-id="${detail.ban.ma_ban}" class="touch-target rounded-xl bg-amberbrand px-3 py-2.5 font-extrabold text-white hover:bg-amberbrand-hover cursor-pointer">
                    Gọi thêm / Xem đơn
                </button>
                <button type="button" data-action="go-cashier-for-table" data-table-id="${detail.ban.ma_ban}" class="touch-target rounded-xl bg-navy px-3 py-2.5 font-extrabold text-white hover:bg-navy-dark cursor-pointer">
                    Chuyển tới Thu ngân
                </button>
            </div>

            <!-- Đổi bàn -->
            <form data-form="switch-table" data-from-ban="${detail.ban.ma_ban}" class="rounded-xl border border-line p-3 space-y-2">
                <p class="font-extrabold text-navy">1. Đổi sang bàn trống</p>
                <div class="flex gap-2">
                    <select name="to_ban" class="h-10 flex-1 rounded-lg border border-slate-300 px-2.5 font-semibold" ${emptyTables.length === 0 ? 'disabled' : ''}>
                        ${
                            emptyTables.length === 0
                                ? '<option>Không có bàn trống</option>'
                                : emptyTables.map((t) => `<option value="${t.ma_ban}">${escapeHtml(t.so_ban)} (${t.suc_chua} chỗ)</option>`).join('')
                        }
                    </select>
                    <button type="submit" ${emptyTables.length === 0 ? 'disabled' : ''} class="touch-target rounded-lg bg-navy px-4 font-bold text-white hover:bg-navy-dark disabled:bg-slate-300 cursor-pointer">
                        Đổi bàn
                    </button>
                </div>
            </form>

            <!-- Gộp bàn -->
            <form data-form="merge-tables" data-source-ban="${detail.ban.ma_ban}" class="rounded-xl border border-line p-3 space-y-2">
                <p class="font-extrabold text-navy">2. Gộp đơn của Bàn ${escapeHtml(detail.ban.so_ban)} vào bàn đang có khách</p>
                <div class="flex gap-2">
                    <select name="target_ban" class="h-10 flex-1 rounded-lg border border-slate-300 px-2.5 font-semibold" ${activeTables.length === 0 ? 'disabled' : ''}>
                        ${
                            activeTables.length === 0
                                ? '<option>Không có bàn khác đang có khách</option>'
                                : activeTables.map((t) => `<option value="${t.ma_ban}">${escapeHtml(t.so_ban)} (${formatVND(t.runningTotal)})</option>`).join('')
                        }
                    </select>
                    <button type="submit" ${activeTables.length === 0 ? 'disabled' : ''} class="touch-target rounded-lg border border-navy px-4 font-bold text-navy hover:bg-navy-soft disabled:opacity-40 cursor-pointer">
                        Gộp bàn
                    </button>
                </div>
            </form>

            <!-- Tách bàn -->
            ${
                activeItems.length > 1 && emptyTables.length > 0
                    ? `<form data-form="split-table" data-source-ban="${detail.ban.ma_ban}" class="rounded-xl border border-line p-3 space-y-2">
                        <p class="font-extrabold text-navy">3. Tách một số món sang bàn trống</p>
                        <div class="max-h-36 overflow-y-auto space-y-1 border rounded-lg p-2 bg-slate-50">
                            ${activeItems
                                .map(
                                    (ct) => `
                                <label class="flex items-center justify-between gap-2 py-1 cursor-pointer">
                                    <span class="flex items-center gap-2">
                                        <input type="checkbox" name="split_items" value="${ct.ma_chi_tiet}" class="h-4 w-4 accent-navy" />
                                        <span class="font-semibold">${ct.so_luong}× ${escapeHtml(ct.mon_an?.ten_mon || 'Món')}</span>
                                    </span>
                                    <span class="tabular-nums text-slate-500">${escapeHtml(formatVND(ct.so_luong * ct.don_gia_ap_dung))}</span>
                                </label>`
                                )
                                .join('')}
                        </div>
                        <div class="flex gap-2">
                            <select name="target_ban" class="h-10 flex-1 rounded-lg border border-slate-300 px-2.5 font-semibold">
                                ${emptyTables.map((t) => `<option value="${t.ma_ban}">Sang bàn ${escapeHtml(t.so_ban)}</option>`).join('')}
                            </select>
                            <button type="submit" class="touch-target rounded-lg bg-amberbrand px-4 font-bold text-white hover:bg-amberbrand-hover cursor-pointer">
                                Tách bàn
                            </button>
                        </div>
                    </form>`
                    : ''
            }
        </div>`
    });
}

function openMenuItemModal(maMon = null) {
    const menuData = inventoryMenuService.listMenuWithRecipes({ includeInactive: true });
    const item = maMon ? menuData.items.find((m) => m.ma_mon === Number(maMon)) : null;

    openModal({
        title: item ? `Sửa món: ${item.ten_mon}` : 'Thêm món mới vào Thực đơn (UC-2)',
        subtitle: 'Cấu hình đơn giá, khu chế biến (Bep/QuayBar) và định lượng nguyên liệu tiêu hao (BR-26).',
        maxWidth: 'max-w-2xl',
        bodyHtml: `
        <form id="menu-item-form" data-form="save-menu-item" class="space-y-3 text-xs">
            <input type="hidden" name="ma_mon" value="${item?.ma_mon || ''}" />
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                    <label for="mn-name" class="block font-semibold text-slate-700 mb-1">Tên món ăn / đồ uống</label>
                    <input id="mn-name" name="ten_mon" type="text" required value="${escapeHtml(item?.ten_mon || '')}" placeholder="Vd: Lẩu riêu cua bắp bò…" class="h-10 w-full rounded-xl border border-slate-300 px-3" />
                </div>
                <div>
                    <label for="mn-cat" class="block font-semibold text-slate-700 mb-1">Danh mục</label>
                    <select id="mn-cat" name="ma_danh_muc" class="h-10 w-full rounded-xl border border-slate-300 px-3 font-semibold">
                        ${(menuData.activeCategories || menuData.categories)
                            .map(
                                (c) => `<option value="${c.ma_danh_muc}" ${item?.ma_danh_muc === c.ma_danh_muc ? 'selected' : ''}>${escapeHtml(c.ten_danh_muc)}</option>`
                            )
                            .join('')}
                    </select>
                </div>
                <div>
                    <label for="mn-price" class="block font-semibold text-slate-700 mb-1">Đơn giá (VNĐ &gt; 0)</label>
                    <input id="mn-price" name="don_gia" type="number" min="1000" step="1000" required value="${item?.don_gia || 50000}" class="h-10 w-full rounded-xl border border-slate-300 px-3 font-bold tabular-nums" />
                </div>
                <div>
                    <label for="mn-zone" class="block font-semibold text-slate-700 mb-1">Khu chế biến (BR-24)</label>
                    <select id="mn-zone" name="khu_che_bien" class="h-10 w-full rounded-xl border border-slate-300 px-3 font-semibold">
                        <option value="Bep" ${item?.khu_che_bien === 'Bep' ? 'selected' : ''}>Khu Bếp (Bep)</option>
                        <option value="QuayBar" ${item?.khu_che_bien === 'QuayBar' ? 'selected' : ''}>Quầy Bar (QuayBar)</option>
                    </select>
                </div>
                <div>
                    <label for="mn-variant" class="block font-semibold text-slate-700 mb-1">Biến thể (Cốc/Ca/Đĩa)</label>
                    <input id="mn-variant" name="bien_the" type="text" value="${escapeHtml(item?.bien_the || '')}" placeholder="Đĩa tiêu chuẩn…" class="h-10 w-full rounded-xl border border-slate-300 px-3" />
                </div>
                <div>
                    <label for="mn-unit" class="block font-semibold text-slate-700 mb-1">Đơn vị tính</label>
                    <input id="mn-unit" name="don_vi_tinh" type="text" required value="${escapeHtml(item?.don_vi_tinh || 'Đĩa')}" class="h-10 w-full rounded-xl border border-slate-300 px-3" />
                </div>
            </div>
            <div>
                <label for="mn-desc" class="block font-semibold text-slate-700 mb-1">Mô tả món ăn / tư vấn khách (NV03)</label>
                <input id="mn-desc" name="mo_ta" type="text" value="${escapeHtml(item?.mo_ta || '')}" placeholder="Mô tả thành phần, hương vị…" class="h-10 w-full rounded-xl border border-slate-300 px-3" />
            </div>

            <div class="rounded-xl border border-line bg-slate-50 p-3 space-y-2">
                <p class="font-extrabold text-navy">Định lượng nguyên liệu tiêu hao mỗi 1 đơn vị bán (BR-26)</p>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto">
                    ${menuData.ingredients
                        .map((nl) => {
                            const existing = item?.recipes?.find((r) => r.ma_nguyen_lieu === nl.ma_nguyen_lieu);
                            return `
                            <div class="flex items-center justify-between gap-2 rounded-lg border border-line bg-white px-2.5 py-1.5">
                                <span class="truncate font-semibold text-slate-700">${escapeHtml(nl.ten_nguyen_lieu)} (${escapeHtml(nl.don_vi_tinh_chuan)})</span>
                                <input
                                    type="number"
                                    min="0"
                                    step="0.05"
                                    name="recipe_${nl.ma_nguyen_lieu}"
                                    value="${existing ? existing.so_luong_tieu_hao : ''}"
                                    placeholder="0"
                                    class="h-8 w-20 rounded-md border border-slate-300 px-2 text-right font-bold tabular-nums"
                                />
                            </div>`;
                        })
                        .join('')}
                </div>
            </div>

            <div class="flex justify-end gap-2 pt-2">
                <button type="button" data-action="close-modal" class="touch-target rounded-xl border border-line bg-white px-4 py-2 font-bold text-slate-700 cursor-pointer">Hủy</button>
                <button type="submit" class="touch-target rounded-xl bg-amberbrand px-5 py-2 font-extrabold text-white hover:bg-amberbrand-hover cursor-pointer">Lưu món &amp; Định lượng</button>
            </div>
        </form>`
    });
}

function openSplitInvoiceModal(maBan) {
    const detail = tableOrderService.getTableDetail(maBan);
    if (!detail) return;
    const served = detail.items.filter((ct) => ct.trang_thai_mon === 'DaPhucVu');

    openModal({
        title: `Chia hóa đơn — Bàn ${detail.ban.so_ban}`,
        subtitle: 'Chọn các món đã phục vụ muốn tách thành hóa đơn thanh toán riêng.',
        bodyHtml: `
        <form data-form="split-invoice" data-table-id="${maBan}" class="space-y-3 text-xs">
            <div class="max-h-60 overflow-y-auto divide-y divide-slate-100 border border-line rounded-xl px-3">
                ${served
                    .map(
                        (ct) => `
                    <label class="flex items-center justify-between gap-2 py-2.5 cursor-pointer">
                        <span class="flex items-center gap-2.5">
                            <input type="checkbox" name="split_ids" value="${ct.ma_chi_tiet}" class="h-4 w-4 accent-navy" />
                            <span class="font-bold text-slate-900">${ct.so_luong}× ${escapeHtml(ct.mon_an?.ten_mon || 'Món')}</span>
                        </span>
                        <span class="font-bold tabular-nums text-navy">${escapeHtml(formatVND(ct.so_luong * ct.don_gia_ap_dung))}</span>
                    </label>`
                    )
                    .join('')}
            </div>
            <div class="flex justify-end gap-2">
                <button type="button" data-action="close-modal" class="touch-target rounded-xl border border-line px-4 py-2 font-bold text-slate-700 cursor-pointer">Đóng</button>
                <button type="submit" class="touch-target rounded-xl bg-navy px-4 py-2 font-extrabold text-white hover:bg-navy-dark cursor-pointer">Tạo hóa đơn tách</button>
            </div>
        </form>`
    });
}

async function openOfflineQueueModal() {
    const pending = await offlineQueue.getPending();
    openModal({
        title: `Hàng đợi đơn Mạng yếu (${pending.length})`,
        subtitle: 'Các đơn được lưu an toàn trong IndexedDB kèm khóa lũy đẳng (UUID) chống trùng đơn (NFR4).',
        maxWidth: 'max-w-xl',
        bodyHtml:
            pending.length === 0
                ? '<p class="text-xs text-slate-500 py-4 text-center">Hiện không có đơn nào đang chờ đồng bộ.</p>'
                : `<div class="space-y-2.5 text-xs">
                    ${pending
                        .map(
                            (p) => `
                        <div class="rounded-xl border border-line p-3 space-y-1">
                            <div class="flex items-center justify-between gap-2">
                                <span class="font-extrabold text-navy">Bàn #${p.payload.maBan} · ${p.payload.items.length} dòng món</span>
                                <span class="text-[11px] text-slate-500 tabular-nums">${escapeHtml(formatDateTimeVN(p.createdAt))}</span>
                            </div>
                            <p class="font-mono text-[10px] text-slate-500">Idempotency Key: ${escapeHtml(p.idempotencyKey)}</p>
                        </div>`
                        )
                        .join('')}
                </div>`,
        footerHtml: `
            <button type="button" data-action="close-modal" class="touch-target rounded-xl border border-line px-4 py-2 text-xs font-bold text-slate-700 cursor-pointer">Đóng</button>
            ${
                pending.length > 0
                    ? `<button type="button" data-action="flush-offline-now" class="touch-target rounded-xl bg-amberbrand px-4 py-2 text-xs font-extrabold text-white hover:bg-amberbrand-hover cursor-pointer">Bật Online &amp; Đồng bộ ngay</button>`
                    : ''
            }
        `
    });
}

function openEInvoiceModal(maHoaDon) {
    const detail = billingShiftService.getInvoiceDetail(maHoaDon);
    if (!detail) return;
    const eInv = detail.eInvoice;

    openModal({
        title: eInv ? `Hóa đơn điện tử ${eInv.ky_hieu}-${eInv.so_hoa_don_dt}` : `Phát hành Hóa đơn điện tử — HĐ #${maHoaDon}`,
        subtitle: 'Tuân thủ Nghị định 123/2020/NĐ-CP & 70/2025/NĐ-CP (NFR9).',
        maxWidth: 'max-w-lg',
        bodyHtml: eInv
            ? `<div class="space-y-3 text-xs">
                <div class="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 space-y-1">
                    <p class="font-extrabold text-emerald-900">Đã phát hành &amp; cấp mã cơ quan thuế (${escapeHtml(eInv.trang_thai_cqt)})</p>
                    <p>Ký hiệu / Số HĐĐT: <strong class="tabular-nums">${escapeHtml(eInv.ky_hieu)} - ${escapeHtml(eInv.so_hoa_don_dt)}</strong></p>
                    <p>Mã CQT: <strong class="font-mono">${escapeHtml(eInv.ma_co_quan_thue)}</strong></p>
                    <p>Ngày phát hành: ${escapeHtml(formatDateTimeVN(eInv.ngay_phat_hanh))}</p>
                </div>
                <div class="rounded-xl border border-line bg-slate-50 p-3.5 space-y-1">
                    <p><strong>Đơn vị mua:</strong> ${escapeHtml(eInv.ten_don_vi)}</p>
                    <p><strong>Mã số thuế:</strong> ${escapeHtml(eInv.ma_so_thue || 'Khách lẻ không lấy MST')}</p>
                    <p><strong>Địa chỉ:</strong> ${escapeHtml(eInv.dia_chi || '—')}</p>
                    <p><strong>Email nhận HĐ:</strong> ${escapeHtml(eInv.email || '—')}</p>
                    <p><strong>Tổng thanh toán (gồm VAT 8%):</strong> <strong class="text-navy tabular-nums">${escapeHtml(formatVND(eInv.tong_thanh_toan))}</strong></p>
                </div>
                <div class="flex justify-end gap-2">
                    <button type="button" data-action="close-modal" class="touch-target rounded-xl border border-line px-4 py-2 font-bold text-slate-700 cursor-pointer">Đóng</button>
                    <button type="button" data-action="download-einvoice-xml" data-invoice-id="${maHoaDon}" class="touch-target rounded-xl bg-navy px-4 py-2 font-extrabold text-white hover:bg-navy-dark cursor-pointer">Tải XML HĐĐT</button>
                </div>
            </div>`
            : `<form data-form="issue-einvoice" data-invoice-id="${maHoaDon}" class="space-y-3 text-xs">
                <div>
                    <label for="einv-company" class="block font-semibold text-slate-700 mb-1">Tên đơn vị / Người mua hàng (*)</label>
                    <input id="einv-company" name="ten_don_vi" type="text" required placeholder="Công ty TNHH… / Khách lẻ" class="h-10 w-full rounded-xl border border-slate-300 px-3" />
                </div>
                <div class="grid grid-cols-2 gap-2">
                    <div>
                        <label for="einv-mst" class="block font-semibold text-slate-700 mb-1">Mã số thuế</label>
                        <input id="einv-mst" name="ma_so_thue" type="text" placeholder="0101234567" class="h-10 w-full rounded-xl border border-slate-300 px-3 tabular-nums" />
                    </div>
                    <div>
                        <label for="einv-email" class="block font-semibold text-slate-700 mb-1">Email nhận HĐĐT</label>
                        <input id="einv-email" name="email" type="email" placeholder="ketoan@congty.vn" class="h-10 w-full rounded-xl border border-slate-300 px-3" />
                    </div>
                </div>
                <div>
                    <label for="einv-addr" class="block font-semibold text-slate-700 mb-1">Địa chỉ</label>
                    <input id="einv-addr" name="dia_chi" type="text" placeholder="Hà Nội…" class="h-10 w-full rounded-xl border border-slate-300 px-3" />
                </div>
                <div class="flex justify-end gap-2 pt-1">
                    <button type="button" data-action="close-modal" class="touch-target rounded-xl border border-line px-4 py-2 font-bold text-slate-700 cursor-pointer">Hủy</button>
                    <button type="submit" class="touch-target rounded-xl bg-amberbrand px-4 py-2 font-extrabold text-white hover:bg-amberbrand-hover cursor-pointer">Phát hành HĐĐT</button>
                </div>
            </form>`
    });
}

function openShiftReportModal(maCa) {
    const rpt = billingShiftService.getShiftDetailReport(maCa);
    if (!rpt) return;
    const { shift, bienBan, invoices, cancelledItems, tong_giam_gia, tong_gia_tri_huy } = rpt;

    openModal({
        title: `Báo cáo chi tiết Ca #${shift.ma_ca} (${shift.ngay_lam_viec})`,
        subtitle: `Thu ngân: ${shift.ten_nhan_vien} · Trạng thái: ${shift.trang_thai_ca}`,
        maxWidth: 'max-w-2xl',
        bodyHtml: `
        <div class="space-y-4 text-xs">
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 tabular-nums">
                <div class="rounded-xl border border-line bg-slate-50 p-2.5"><div class="text-slate-500">Tiền đầu ca</div><div class="font-extrabold text-navy mt-0.5">${escapeHtml(formatVND(shift.tien_dau_ca))}</div></div>
                <div class="rounded-xl border border-line bg-emerald-50 p-2.5"><div class="text-emerald-700">Thu Tiền mặt</div><div class="font-extrabold text-emerald-800 mt-0.5">${escapeHtml(formatVND(shift.tong_tien_mat))}</div></div>
                <div class="rounded-xl border border-line bg-amber-50 p-2.5"><div class="text-amber-800">Thu VietQR</div><div class="font-extrabold text-amberbrand-dark mt-0.5">${escapeHtml(formatVND(shift.tong_chuyen_khoan))}</div></div>
                <div class="rounded-xl border border-line bg-navy-soft p-2.5"><div class="text-navy">Tổng giảm giá</div><div class="font-extrabold text-navy mt-0.5">${escapeHtml(formatVND(tong_giam_gia))}</div></div>
            </div>
            <div>
                <h3 class="font-extrabold text-navy mb-1.5">Danh sách hóa đơn trong ca (${invoices.length})</h3>
                <div class="max-h-40 overflow-y-auto border border-line rounded-xl divide-y divide-slate-100">
                    ${invoices
                        .map(
                            (h) => `
                        <div class="px-3 py-2 flex items-center justify-between tabular-nums">
                            <span><strong>#${h.ma_hoa_don}</strong> · Bàn ${escapeHtml(h.so_ban)} (${escapeHtml(h.phuong_thuc)})</span>
                            <span class="font-bold text-navy">${escapeHtml(formatVND(h.thanh_tien_cuoi))}</span>
                        </div>`
                        )
                        .join('') || '<p class="p-3 text-slate-400 text-center">Chưa có hóa đơn.</p>'}
                </div>
            </div>
            <div>
                <h3 class="font-extrabold text-navy mb-1.5">Món hủy trong khung giờ ca (${cancelledItems.length} dòng · ${escapeHtml(formatVND(tong_gia_tri_huy))})</h3>
                <div class="max-h-32 overflow-y-auto border border-line rounded-xl divide-y divide-slate-100">
                    ${cancelledItems
                        .map(
                            (c) => `
                        <div class="px-3 py-1.5 flex items-center justify-between">
                            <span>Bàn ${escapeHtml(c.so_ban)}: ${c.so_luong}× ${escapeHtml(c.ten_mon)}</span>
                            <span class="text-slate-500">${escapeHtml(c.ly_do_huy || '')}</span>
                        </div>`
                        )
                        .join('') || '<p class="p-3 text-slate-400 text-center">Không có món hủy.</p>'}
                </div>
            </div>
            ${bienBan ? `<div class="rounded-xl border border-line bg-slate-50 p-3"><strong>Biên bản bàn giao:</strong> ${escapeHtml(bienBan.noi_dung_ban_giao)}</div>` : ''}
        </div>`,
        footerHtml: `
            <button type="button" data-action="close-modal" class="touch-target rounded-xl border border-line px-4 py-2 text-xs font-bold text-slate-700 cursor-pointer">Đóng</button>
            <button type="button" data-action="export-shift-csv" data-shift-id="${shift.ma_ca}" class="touch-target rounded-xl border border-line bg-slate-50 px-4 py-2 text-xs font-bold text-navy hover:bg-slate-100 cursor-pointer">Xuất CSV ca</button>
            <button type="button" data-action="print-shift" data-shift-id="${shift.ma_ca}" class="touch-target rounded-xl bg-navy px-4 py-2 text-xs font-extrabold text-white hover:bg-navy-dark cursor-pointer">In 80mm</button>
        `
    });
}

function openCategoriesModal() {
    const menuData = inventoryMenuService.listMenuWithRecipes({ includeInactive: true });
    openModal({
        title: 'Quản lý Danh mục món ăn (UC-2)',
        maxWidth: 'max-w-lg',
        bodyHtml: `
        <div class="space-y-4 text-xs">
            <form data-form="save-category" class="rounded-xl border border-line bg-slate-50 p-3 space-y-2.5">
                <p class="font-extrabold text-navy">Thêm danh mục mới</p>
                <div class="grid grid-cols-3 gap-2">
                    <div class="col-span-2">
                        <input name="ten_danh_muc" type="text" required placeholder="Tên danh mục (vd: Lẩu & Nướng)…" class="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5" />
                    </div>
                    <div>
                        <input name="thu_tu_hien_thi" type="number" min="1" value="${menuData.categories.length + 1}" class="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 tabular-nums" />
                    </div>
                </div>
                <button type="submit" class="touch-target w-full rounded-lg bg-amberbrand px-3 py-2 font-extrabold text-white hover:bg-amberbrand-hover cursor-pointer">Thêm danh mục</button>
            </form>
            <div class="divide-y divide-slate-100 border border-line rounded-xl px-3">
                ${menuData.categories
                    .map(
                        (c) => `
                    <div class="py-2.5 flex items-center justify-between gap-2">
                        <div>
                            <span class="font-bold text-navy">${escapeHtml(c.ten_danh_muc)}</span>
                            <span class="ml-2 text-slate-400 tabular-nums">Thứ tự #${c.thu_tu_hien_thi}</span>
                        </div>
                        <button type="button" data-action="delete-category" data-id="${c.ma_danh_muc}" class="rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer">Xóa</button>
                    </div>`
                    )
                    .join('')}
            </div>
        </div>`
    });
}

function openIngredientModal(maNguyenLieu = null) {
    const db = storageRepository.load();
    const nl = maNguyenLieu ? db.nguyen_lieu.find((n) => n.ma_nguyen_lieu === Number(maNguyenLieu)) : null;
    openModal({
        title: nl ? `Sửa nguyên liệu: ${nl.ten_nguyen_lieu}` : 'Thêm nguyên liệu mới (UC-7)',
        maxWidth: 'max-w-lg',
        bodyHtml: `
        <form data-form="save-ingredient" class="space-y-3 text-xs">
            <input type="hidden" name="ma_nguyen_lieu" value="${nl?.ma_nguyen_lieu || ''}" />
            <div class="grid grid-cols-2 gap-2.5">
                <div class="col-span-2">
                    <label for="nl-name" class="block font-semibold text-slate-700 mb-1">Tên nguyên liệu</label>
                    <input id="nl-name" name="ten_nguyen_lieu" type="text" required value="${escapeHtml(nl?.ten_nguyen_lieu || '')}" placeholder="Vd: Thịt ba chỉ…" class="h-10 w-full rounded-xl border border-slate-300 px-3" />
                </div>
                <div>
                    <label for="nl-type" class="block font-semibold text-slate-700 mb-1">Loại nguyên liệu</label>
                    <select id="nl-type" name="loai_nguyen_lieu" class="h-10 w-full rounded-xl border border-slate-300 px-3 font-semibold">
                        ${Object.entries(LOAI_NGUYEN_LIEU_LABEL)
                            .map(([k, v]) => `<option value="${k}" ${nl?.loai_nguyen_lieu === k ? 'selected' : ''}>${escapeHtml(v)}</option>`)
                            .join('')}
                    </select>
                </div>
                <div>
                    <label for="nl-min" class="block font-semibold text-slate-700 mb-1">Ngưỡng tối thiểu</label>
                    <input id="nl-min" name="nguong_toi_thieu" type="number" min="0" step="0.1" required value="${nl?.nguong_toi_thieu ?? 5}" class="h-10 w-full rounded-xl border border-slate-300 px-3 font-bold tabular-nums" />
                </div>
                <div>
                    <label for="nl-std-unit" class="block font-semibold text-slate-700 mb-1">Đơn vị tính chuẩn</label>
                    <input id="nl-std-unit" name="don_vi_tinh_chuan" type="text" required value="${escapeHtml(nl?.don_vi_tinh_chuan || 'kg')}" class="h-10 w-full rounded-xl border border-slate-300 px-3" />
                </div>
                <div>
                    <label for="nl-imp-unit" class="block font-semibold text-slate-700 mb-1">Đơn vị nhập</label>
                    <input id="nl-imp-unit" name="don_vi_nhap" type="text" required value="${escapeHtml(nl?.don_vi_nhap || 'kg')}" class="h-10 w-full rounded-xl border border-slate-300 px-3" />
                </div>
                <div>
                    <label for="nl-factor" class="block font-semibold text-slate-700 mb-1">Hệ số quy đổi (1 nhập = ? chuẩn)</label>
                    <input id="nl-factor" name="he_so_quy_doi" type="number" min="0.01" step="0.01" required value="${nl?.he_so_quy_doi ?? 1}" class="h-10 w-full rounded-xl border border-slate-300 px-3 font-bold tabular-nums" />
                </div>
                <div>
                    <label for="nl-price" class="block font-semibold text-slate-700 mb-1">Giá nhập bình quân (VNĐ)</label>
                    <input id="nl-price" name="gia_nhap_binh_quan" type="number" min="0" step="500" value="${nl?.gia_nhap_binh_quan ?? 0}" class="h-10 w-full rounded-xl border border-slate-300 px-3 font-bold tabular-nums" />
                </div>
                ${
                    !nl
                        ? `<div class="col-span-2">
                            <label for="nl-init" class="block font-semibold text-slate-700 mb-1">Tồn kho ban đầu (theo đơn vị chuẩn)</label>
                            <input id="nl-init" name="so_luong_ton" type="number" min="0" step="0.1" value="0" class="h-10 w-full rounded-xl border border-slate-300 px-3 font-bold tabular-nums" />
                        </div>`
                        : ''
                }
            </div>
            <div class="flex justify-end gap-2 pt-1">
                <button type="button" data-action="close-modal" class="touch-target rounded-xl border border-line px-4 py-2 font-bold text-slate-700 cursor-pointer">Hủy</button>
                <button type="submit" class="touch-target rounded-xl bg-amberbrand px-4 py-2 font-extrabold text-white hover:bg-amberbrand-hover cursor-pointer">Lưu nguyên liệu</button>
            </div>
        </form>`
    });
}

function openStaffEditModal(maNhanVien) {
    const staff = authAdminService.listStaff().find((nv) => nv.ma_nhan_vien === Number(maNhanVien));
    if (!staff) return;
    openModal({
        title: `Cập nhật nhân sự: ${staff.ho_ten}`,
        bodyHtml: `
        <form data-form="save-staff" class="space-y-3 text-xs">
            <input type="hidden" name="ma_nhan_vien" value="${staff.ma_nhan_vien}" />
            <div>
                <label class="block font-semibold text-slate-700 mb-1">Họ tên</label>
                <input name="ho_ten" type="text" required value="${escapeHtml(staff.ho_ten)}" class="h-10 w-full rounded-xl border border-slate-300 px-3" />
            </div>
            <div>
                <label class="block font-semibold text-slate-700 mb-1">Số điện thoại</label>
                <input name="so_dien_thoai" type="tel" required value="${escapeHtml(staff.so_dien_thoai)}" class="h-10 w-full rounded-xl border border-slate-300 px-3 tabular-nums" />
            </div>
            <div class="grid grid-cols-2 gap-2">
                <div>
                    <label class="block font-semibold text-slate-700 mb-1">Vai trò RBAC</label>
                    <select name="vai_tro" class="h-10 w-full rounded-xl border border-slate-300 px-3 font-semibold">
                        ${Object.entries(VAI_TRO_META)
                            .map(([val, meta]) => `<option value="${val}" ${staff.vai_tro === val ? 'selected' : ''}>${escapeHtml(meta.label)}</option>`)
                            .join('')}
                    </select>
                </div>
                <div>
                    <label class="block font-semibold text-slate-700 mb-1">Khu vực phụ trách</label>
                    <select name="khu_vuc_phu_trach" class="h-10 w-full rounded-xl border border-slate-300 px-3 font-semibold">
                        ${KHU_VUC_PHAN_CONG_OPTIONS.map((z) => `<option value="${escapeHtml(z)}" ${staff.khu_vuc_phu_trach === z ? 'selected' : ''}>${escapeHtml(z)}</option>`).join('')}
                    </select>
                </div>
            </div>
            <div class="grid grid-cols-2 gap-2">
                <div>
                    <label class="block font-semibold text-slate-700 mb-1">Trạng thái làm việc</label>
                    <select name="trang_thai_lam_viec" class="h-10 w-full rounded-xl border border-slate-300 px-3 font-semibold">
                        <option value="${TRANG_THAI_NHAN_VIEN.DANG_LAM}" ${staff.trang_thai_lam_viec === 'DangLam' ? 'selected' : ''}>Đang làm</option>
                        <option value="${TRANG_THAI_NHAN_VIEN.TAM_NGHI}" ${staff.trang_thai_lam_viec === 'TamNghi' ? 'selected' : ''}>Tạm nghỉ / Khóa</option>
                        <option value="${TRANG_THAI_NHAN_VIEN.DA_NGHI}" ${staff.trang_thai_lam_viec === 'DaNghi' ? 'selected' : ''}>Đã nghỉ việc</option>
                    </select>
                </div>
                <div>
                    <label class="block font-semibold text-slate-700 mb-1">Mật khẩu mới (để trống nếu giữ nguyên)</label>
                    <input name="mat_khau" type="password" placeholder="••••••" class="h-10 w-full rounded-xl border border-slate-300 px-3" />
                </div>
            </div>
            <div class="flex justify-end gap-2 pt-1">
                <button type="button" data-action="close-modal" class="touch-target rounded-xl border border-line px-4 py-2 font-bold text-slate-700 cursor-pointer">Hủy</button>
                <button type="submit" class="touch-target rounded-xl bg-navy px-4 py-2 font-extrabold text-white hover:bg-navy-dark cursor-pointer">Lưu cập nhật</button>
            </div>
        </form>`
    });
}

async function handleAction(el, event) {
    const action = el.dataset.action;
    try {
        switch (action) {
            case 'close-modal':
                closeModal();
                return;
            case 'close-drawer':
                state.drawerOpen = false;
                closeDrawer();
                return;
            case 'quick-login': {
                const session = authAdminService.switchRoleDemo(el.dataset.phone);
                applyUserContext(session);
                showToast({ title: `Đăng nhập: ${session.ho_ten}`, message: VAI_TRO_META[session.vai_tro]?.label, type: 'success' });
                render();
                return;
            }
            case 'logout':
                authAdminService.logout();
                applyUserContext(null);
                render();
                return;
            case 'toggle-bell':
                state.bellOpen = !state.bellOpen;
                render();
                return;
            case 'mark-notifications-read':
                authAdminService.markAllNotificationsRead(state.user?.vai_tro);
                state.bellOpen = false;
                render();
                return;
            case 'confirm-reset-seed':
                openModal({
                    title: 'Khôi phục dữ liệu mẫu ban đầu?',
                    subtitle: 'Toàn bộ thay đổi trên trình duyệt sẽ được đưa về bộ dữ liệu mẫu Bia Hơi POS.',
                    bodyHtml: `<p class="text-xs text-slate-600">Dữ liệu sau khôi phục gồm 16 bàn, 6 tài khoản demo, 7 nguyên liệu, bàn B02/NT01/B05 và ca làm việc mẫu #1.</p>`,
                    footerHtml: `
                        <button type="button" data-action="close-modal" class="touch-target rounded-xl border border-line bg-white px-4 py-2 text-xs font-bold text-slate-700 cursor-pointer">Hủy</button>
                        <button type="button" data-action="do-reset-seed" class="touch-target rounded-xl bg-rose-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-rose-700 cursor-pointer">Khôi phục ngay</button>
                    `
                });
                return;
            case 'do-reset-seed':
                storageRepository.resetToSeed();
                await offlineQueue.clear();
                offlineQueue.setOffline(false);
                state.offlineCount = 0;
                state.cart = [];
                state.invImportDraftLines = [];
                state.invExportDraftLines = [];
                closeModal();
                showToast({ title: 'Đã khôi phục dữ liệu mẫu', type: 'success' });
                render();
                return;
            case 'open-offline-queue-modal':
                await openOfflineQueueModal();
                return;
            case 'flush-offline-now': {
                offlineQueue.setOffline(false);
                const flushed = await tableOrderService.flushOfflineQueue();
                state.offlineCount = await offlineQueue.count();
                closeModal();
                showToast({
                    title: `Đã đồng bộ ${flushed.length} đơn lên hệ thống`,
                    message: 'Đã kiểm tra Idempotency Key chống trùng đơn.',
                    type: 'success'
                });
                render();
                return;
            }
            case 'staff-checkin': {
                const log = authAdminService.confirmStaffCheckIn(state.user.ma_nhan_vien);
                showToast({
                    title: 'Đã xác nhận nhận ca làm việc (NV01)',
                    message: `Khu vực: ${log.khu_vuc_phu_trach || 'Chung'}`,
                    type: 'success'
                });
                render(true);
                return;
            }
            case 'goto-manager-tables':
                state.mgrTab = 'tables';
                state.route = 'manager';
                render();
                return;
            case 'toggle-offline-mode': {
                const nextOffline = !offlineQueue.isOffline();
                offlineQueue.setOffline(nextOffline);
                if (!nextOffline) {
                    const flushed = await tableOrderService.flushOfflineQueue();
                    state.offlineCount = await offlineQueue.count();
                    if (flushed.length > 0) {
                        showToast({
                            title: `Đã đồng bộ ${flushed.length} đơn từ hàng đợi Offline`,
                            message: 'Đã kiểm tra Idempotency Key chống trùng đơn.',
                            type: 'success'
                        });
                    } else {
                        showToast({ title: 'Đã kết nối lại Online', type: 'info' });
                    }
                } else {
                    showToast({
                        title: 'Đã bật chế độ Mạng yếu (Offline)',
                        message: 'Các đơn gọi món sẽ lưu an toàn vào hàng đợi IndexedDB.',
                        type: 'warning'
                    });
                }
                render();
                return;
            }
            case 'filter-table-area':
                state.tableAreaFilter = el.dataset.area;
                render(true);
                return;
            case 'filter-table-status':
                state.tableStatusFilter = el.dataset.status;
                render(true);
                return;
            case 'select-table': {
                const maBan = Number(el.dataset.tableId);
                const detail = tableOrderService.getTableDetail(maBan);
                if (!detail) return;
                if (detail.ban.trang_thai === TRANG_THAI_BAN.CHO_DON) {
                    openModal({
                        title: `Xác nhận dọn sạch Bàn ${detail.ban.so_ban}`,
                        subtitle: 'Chuyển trạng thái bàn từ Chờ dọn sang Trống (UC-3).',
                        bodyHtml: `<p class="text-sm text-slate-600">Xác nhận bàn ${escapeHtml(detail.ban.so_ban)} đã được thu dọn sạch sẽ và sẵn sàng đón lượt khách mới?</p>`,
                        footerHtml: `
                            <button type="button" data-action="close-modal" class="touch-target rounded-xl border border-line bg-white px-4 py-2 text-xs font-bold text-slate-700 cursor-pointer">Đóng</button>
                            <button type="button" data-action="confirm-clean-table" data-table-id="${maBan}" class="touch-target rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 cursor-pointer">Xác nhận đã dọn sạch</button>
                        `
                    });
                    return;
                }
                if (detail.ban.trang_thai === TRANG_THAI_BAN.TRONG) {
                    state.selectedTableId = maBan;
                    state.cart = [];
                    state.route = 'order';
                    render();
                    return;
                }
                openTableActionsModal(maBan);
                return;
            }
            case 'confirm-clean-table':
                tableOrderService.confirmTableCleaned(el.dataset.tableId);
                closeModal();
                showToast({ title: 'Bàn đã sẵn sàng đón khách (Trống)', type: 'success' });
                render(true);
                return;
            case 'open-order-for-table':
                closeModal();
                state.selectedTableId = Number(el.dataset.tableId);
                state.cart = [];
                state.route = 'order';
                render();
                return;
            case 'go-cashier-for-table':
                closeModal();
                state.cashierSelectedBanId = Number(el.dataset.tableId);
                state.cashierTab = 'pos';
                state.route = 'cashier';
                render();
                return;
            case 'open-table-actions':
                openTableActionsModal(el.dataset.tableId);
                return;
            case 'filter-order-cat':
                state.orderCategoryFilter = el.dataset.cat;
                render(true);
                return;
            case 'cart-add': {
                const maMon = Number(el.dataset.monId);
                const menu = inventoryMenuService.listMenuWithRecipes({ includeInactive: false });
                const mon = menu.items.find((m) => m.ma_mon === maMon);
                if (!mon) return;
                const existing = state.cart.find((c) => c.ma_mon === maMon);
                if (existing) {
                    existing.so_luong += 1;
                } else {
                    state.cart.push({
                        ma_mon: mon.ma_mon,
                        ten_mon: mon.ten_mon,
                        don_gia: mon.don_gia,
                        don_vi_tinh: mon.don_vi_tinh,
                        khu_che_bien: mon.khu_che_bien,
                        so_luong: 1,
                        ghi_chu_che_bien: ''
                    });
                }
                render(true);
                return;
            }
            case 'cart-dec': {
                const maMon = Number(el.dataset.monId);
                const idx = state.cart.findIndex((c) => c.ma_mon === maMon);
                if (idx !== -1) {
                    state.cart[idx].so_luong -= 1;
                    if (state.cart[idx].so_luong <= 0) state.cart.splice(idx, 1);
                }
                render(true);
                return;
            }
            case 'cart-quick-note': {
                const maMon = Number(el.dataset.monId);
                const note = el.dataset.note || '';
                const item = state.cart.find((c) => c.ma_mon === maMon);
                if (item && note) {
                    const existing = String(item.ghi_chu_che_bien || '').trim();
                    if (!existing.includes(note)) {
                        item.ghi_chu_che_bien = existing ? `${existing}, ${note}` : note;
                    }
                    render(true);
                }
                return;
            }
            case 'open-cart-drawer':
                state.drawerOpen = true;
                refreshOrderDrawer();
                return;
            case 'print-order-ticket': {
                const detail = tableOrderService.getTableDetail(el.dataset.tableId);
                printOrderTicket(detail);
                return;
            }
            case 'open-support-modal': {
                const maBan = Number(el.dataset.tableId);
                openModal({
                    title: 'Yêu cầu chăm sóc bàn (NV08)',
                    subtitle: 'Ghi nhận yêu cầu thêm đá, cốc, bát đũa, khăn giấy hoặc thu dọn.',
                    bodyHtml: `
                    <form data-form="add-support-request" data-table-id="${maBan}" class="space-y-3 text-xs">
                        <div>
                            <label for="sup-req-type" class="block font-semibold text-slate-700 mb-1">Nội dung hỗ trợ</label>
                            <select id="sup-req-type" name="loai_yeu_cau" class="h-10 w-full rounded-xl border border-slate-300 px-3 font-semibold">
                                ${SUPPORT_REQUEST_TYPES.map((t) => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join('')}
                            </select>
                        </div>
                        <div>
                            <label for="sup-req-note" class="block font-semibold text-slate-700 mb-1">Ghi chú thêm</label>
                            <input id="sup-req-note" name="ghi_chu" type="text" placeholder="Vd: Thêm 1 xô đá + 4 cốc sạch…" class="h-10 w-full rounded-xl border border-slate-300 px-3" />
                        </div>
                        <div class="flex justify-end gap-2">
                            <button type="button" data-action="close-modal" class="touch-target rounded-xl border border-line px-4 py-2 font-bold text-slate-700 cursor-pointer">Hủy</button>
                            <button type="submit" class="touch-target rounded-xl bg-amberbrand px-4 py-2 font-extrabold text-white hover:bg-amberbrand-hover cursor-pointer">Gửi yêu cầu</button>
                        </div>
                    </form>`
                });
                return;
            }
            case 'resolve-support':
                tableOrderService.resolveTableSupportRequest(el.dataset.id, state.user.ma_nhan_vien);
                showToast({ title: 'Đã hoàn thành hỗ trợ bàn', type: 'success' });
                render(true);
                return;
            case 'request-bill-table': {
                const res = tableOrderService.requestBillForTable(el.dataset.tableId, state.user.ma_nhan_vien);
                showToast({
                    title: `Đã gửi yêu cầu thanh toán Bàn ${res.ban.so_ban} (NV13)`,
                    message: `HĐ tạm tính #${res.invoice.ma_hoa_don} (${formatVND(res.invoice.thanh_tien_cuoi)}) đã chuyển tới quầy Thu ngân.`,
                    type: 'success'
                });
                if (state.user.vai_tro === VAI_TRO.THU_NGAN || state.user.vai_tro === VAI_TRO.QUAN_LY) {
                    state.cashierSelectedBanId = res.ban.ma_ban;
                    state.cashierSelectedInvoiceId = res.invoice.ma_hoa_don;
                    state.cashierTab = 'pos';
                    state.route = 'cashier';
                    render();
                } else {
                    render(true);
                }
                return;
            }
            case 'reopen-table-from-temp': {
                billingShiftService.cancelTempInvoice(el.dataset.invoiceId, {
                    lyDo: 'Khách gọi thêm món tại bàn',
                    actorId: state.user.ma_nhan_vien
                });
                showToast({ title: 'Đã mở lại bàn để tiếp tục gọi món', type: 'info' });
                render(true);
                return;
            }
            case 'nudge-kitchen':
                tableOrderService.nudgeKitchenItem(el.dataset.detailId, state.user.ma_nhan_vien);
                showToast({ title: 'Đã gửi nhắc giục món xuống Bếp / Quầy Bar', type: 'warning' });
                render(true);
                return;
            case 'submit-order-cart': {
                const guestInput = document.getElementById('drawer-guest-count');
                const guestCount = guestInput ? Number(guestInput.value) : 4;
                const res = await tableOrderService.submitOrder({
                    maBan: state.selectedTableId,
                    soLuongKhach: guestCount,
                    items: state.cart,
                    staffId: state.user.ma_nhan_vien
                });
                state.cart = [];
                state.drawerOpen = false;
                closeDrawer();
                state.offlineCount = await offlineQueue.count();
                if (res.queued) {
                    showToast({
                        title: 'Đã lưu đơn vào hàng đợi Offline',
                        message: `Idempotency Key: ${res.idempotencyKey.slice(0, 8)}… Sẽ đồng bộ tự động khi có mạng.`,
                        type: 'warning'
                    });
                } else {
                    showToast({
                        title: `Đã gửi ${res.addedCount} món xuống Bếp / Quầy Bar`,
                        type: 'success'
                    });
                }
                render();
                return;
            }
            case 'mark-served':
                tableOrderService.markItemServed(el.dataset.detailId);
                showToast({ title: 'Đã xác nhận phục vụ món lên bàn', type: 'success' });
                render(true);
                return;
            case 'request-remake':
                tableOrderService.requestRemake(el.dataset.detailId, 'Yêu cầu làm lại từ bàn', state.user.ma_nhan_vien);
                showToast({ title: 'Đã đẩy món ưu tiên làm lại lên đầu KDS (BR-07)', type: 'warning' });
                render(true);
                return;
            case 'open-remake-modal': {
                const detailId = Number(el.dataset.detailId);
                openModal({
                    title: 'Báo sự cố & Yêu cầu làm lại món (FR-7, UC-5 7a)',
                    bodyHtml: `
                    <form data-form="request-remake-form" data-detail-id="${detailId}" class="space-y-3 text-xs">
                        <div>
                            <label for="rmk-reason" class="block font-semibold text-slate-700 mb-1">Lý do sự cố</label>
                            <select id="rmk-reason" name="reason_preset" class="h-10 w-full rounded-xl border border-slate-300 px-3 font-semibold">
                                ${REMAKE_REASONS.map((r) => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join('')}
                            </select>
                        </div>
                        <div>
                            <label for="rmk-note" class="block font-semibold text-slate-700 mb-1">Ghi chú chi tiết cho Bếp/Bar</label>
                            <input id="rmk-note" name="note" type="text" placeholder="Vd: Đĩa mới chiên hơi nguội, đổi đĩa nóng…" class="h-10 w-full rounded-xl border border-slate-300 px-3" />
                        </div>
                        <div class="flex justify-end gap-2">
                            <button type="button" data-action="close-modal" class="touch-target rounded-xl border border-line px-4 py-2 font-bold text-slate-700 cursor-pointer">Hủy</button>
                            <button type="submit" class="touch-target rounded-xl bg-rose-600 px-4 py-2 font-extrabold text-white hover:bg-rose-700 cursor-pointer">Đẩy ưu tiên làm lại</button>
                        </div>
                    </form>`
                });
                return;
            }
            case 'edit-sent-qty': {
                const detailId = Number(el.dataset.detailId);
                const db = storageRepository.load();
                const ct = db.chi_tiet_don_goi_mon.find((x) => x.ma_chi_tiet === detailId);
                const curQty = Number(ct?.so_luong || el.dataset.qty || 1);
                const menu = inventoryMenuService.listMenuWithRecipes({ includeInactive: false });
                const activeDishes = menu.items.filter((m) => m.trang_thai_phuc_vu === 'ConMon');
                openModal({
                    title: 'Sửa số lượng, ghi chú hoặc Đổi món (Chờ làm)',
                    maxWidth: 'max-w-lg',
                    bodyHtml: `
                    <div class="space-y-4 text-xs">
                        <form data-form="edit-sent-qty" data-detail-id="${detailId}" class="rounded-xl border border-line p-3 space-y-2.5">
                            <p class="font-extrabold text-navy">1. Sửa số lượng &amp; ghi chú</p>
                            <div>
                                <label for="edit-qty-input" class="block font-semibold text-slate-700 mb-1">Số lượng mới (&gt; 0)</label>
                                <input id="edit-qty-input" name="so_luong" type="number" min="1" required value="${curQty}" class="h-10 w-full rounded-xl border border-slate-300 px-3 text-sm font-bold tabular-nums" />
                            </div>
                            <div>
                                <label for="edit-note-input" class="block font-semibold text-slate-700 mb-1">Ghi chú chế biến</label>
                                <input id="edit-note-input" name="ghi_chu_che_bien" type="text" value="${escapeHtml(ct?.ghi_chu_che_bien || '')}" class="h-10 w-full rounded-xl border border-slate-300 px-3" />
                            </div>
                            <button type="submit" class="touch-target w-full rounded-xl bg-navy px-4 py-2 font-bold text-white cursor-pointer">Cập nhật số lượng / ghi chú</button>
                        </form>
                        <form data-form="replace-sent-item" data-detail-id="${detailId}" class="rounded-xl border border-line bg-slate-50 p-3 space-y-2.5">
                            <p class="font-extrabold text-navy">2. Hoặc Đổi sang món khác (1.3.5)</p>
                            <div class="grid grid-cols-3 gap-2">
                                <select name="new_ma_mon" class="col-span-2 h-10 rounded-xl border border-slate-300 bg-white px-2.5 font-semibold">
                                    ${activeDishes.map((m) => `<option value="${m.ma_mon}" ${m.ma_mon === ct?.ma_mon ? 'selected' : ''}>${escapeHtml(m.ten_mon)} (${formatVND(m.don_gia)})</option>`).join('')}
                                </select>
                                <input name="new_so_luong" type="number" min="1" value="${curQty}" required class="h-10 rounded-xl border border-slate-300 bg-white px-2.5 text-center font-bold tabular-nums" />
                            </div>
                            <input name="new_ghi_chu" type="text" placeholder="Ghi chú cho món mới…" class="h-9 w-full rounded-xl border border-slate-300 bg-white px-3" />
                            <button type="submit" class="touch-target w-full rounded-xl bg-amberbrand px-4 py-2 font-extrabold text-white hover:bg-amberbrand-hover cursor-pointer">Xác nhận đổi món</button>
                        </form>
                    </div>`
                });
                return;
            }
            case 'cancel-sent-item': {
                const detailId = Number(el.dataset.detailId);
                const db = storageRepository.load();
                const ct = db.chi_tiet_don_goi_mon.find((x) => x.ma_chi_tiet === detailId);
                if (!ct) return;
                const needsMgr = requiresManagerApprovalToCancel(ct.trang_thai_mon);
                if (!needsMgr) {
                    tableOrderService.cancelOrderItem({
                        maChiTiet: detailId,
                        lyDoHuy: 'Khách đổi món khi chưa chế biến',
                        actorId: state.user.ma_nhan_vien
                    });
                    showToast({ title: 'Đã hủy món ở trạng thái Chờ làm', type: 'info' });
                    render(true);
                    return;
                }
                openModal({
                    title: 'Xác thực Quản lý để hủy món (BR-03, BR-05)',
                    subtitle: `Món đang ở trạng thái ${ct.trang_thai_mon}. Bắt buộc có tài khoản Quản lý duyệt & ghi lý do.`,
                    bodyHtml: `
                    <form data-form="manager-cancel-item" data-detail-id="${detailId}" class="space-y-3 text-xs">
                        <div>
                            <label for="mgr-reason" class="block font-semibold text-slate-700 mb-1">Lý do hủy món (Bắt buộc)</label>
                            <input id="mgr-reason" name="ly_do_huy" type="text" required placeholder="Vd: Khách hủy do chờ lâu / đổi món khác…" class="h-10 w-full rounded-xl border border-slate-300 px-3" />
                        </div>
                        <div class="grid grid-cols-2 gap-2">
                            <div>
                                <label for="mgr-phone" class="block font-semibold text-slate-700 mb-1">SĐT Quản lý</label>
                                <input id="mgr-phone" name="manager_phone" type="tel" required value="0901000001" class="h-10 w-full rounded-xl border border-slate-300 px-3 tabular-nums" />
                            </div>
                            <div>
                                <label for="mgr-pass" class="block font-semibold text-slate-700 mb-1">Mật khẩu Quản lý</label>
                                <input id="mgr-pass" name="manager_password" type="password" required placeholder="123456…" class="h-10 w-full rounded-xl border border-slate-300 px-3" />
                            </div>
                        </div>
                        <div class="flex justify-end gap-2 pt-1">
                            <button type="button" data-action="close-modal" class="touch-target rounded-xl border border-line px-4 py-2 font-bold text-slate-700 cursor-pointer">Đóng</button>
                            <button type="submit" class="touch-target rounded-xl bg-rose-600 px-4 py-2 font-extrabold text-white hover:bg-rose-700 cursor-pointer">Xác nhận duyệt hủy</button>
                        </div>
                    </form>`
                });
                return;
            }
            // Kitchen KDS actions
            case 'kds-zone':
                if (state.user.vai_tro === VAI_TRO.BEP_PHA_CHE) {
                    showToast({ title: 'Nhân viên Bếp/Bar chỉ thao tác tại khu được phân công (BR-06)', type: 'warning' });
                    return;
                }
                state.kdsZone = el.dataset.zone;
                render(true);
                return;
            case 'kds-mode':
                state.kdsMode = el.dataset.mode;
                render(true);
                return;
            case 'kds-start':
                kitchenService.startItem(el.dataset.detailId, state.user);
                showToast({ title: 'Đã chuyển món sang Đang làm', type: 'info' });
                render(true);
                return;
            case 'kds-start-batch': {
                const ids = String(el.dataset.ids || '').split(',').filter(Boolean).map(Number);
                const updated = kitchenService.startItemsBatch(ids, state.user);
                showToast({ title: `Đã bắt đầu ${updated.length} món cùng lúc`, type: 'info' });
                render(true);
                return;
            }
            case 'kds-complete': {
                const res = kitchenService.completeItem(el.dataset.detailId, state.user.ma_nhan_vien, state.user);
                const ded = res.deductionSummary?.deducted || [];
                const msg =
                    ded.length > 0
                        ? `Trừ kho tự động (BR-17): ${ded.map((d) => `${d.ten_nguyen_lieu} -${d.so_luong_xuat} ${d.don_vi_tinh_chuan}`).join(', ')}`
                        : 'Đã báo Phục vụ mang món ra bàn.';
                showToast({ title: `Đã xong: ${res.mon?.ten_mon || 'Món'}`, message: msg, type: 'success' });
                render(true);
                return;
            }
            case 'kds-complete-batch': {
                const ids = String(el.dataset.ids || '').split(',').filter(Boolean).map(Number);
                const res = kitchenService.completeItemsBatch(ids, state.user.ma_nhan_vien, state.user);
                const msg =
                    res.deducted.length > 0
                        ? `Trừ kho: ${res.deducted.map((d) => `${d.ten_nguyen_lieu} -${d.so_luong_xuat} ${d.don_vi_tinh_chuan}`).join(', ')}`
                        : 'Đã báo Phục vụ mang món ra bàn.';
                showToast({ title: `Đã hoàn tất ${res.completedCount} món hàng loạt`, message: msg, type: 'success' });
                render(true);
                return;
            }
            case 'kds-undo':
                kitchenService.undoCompleteItem(el.dataset.detailId, state.user);
                showToast({ title: 'Đã hoàn tác về Đang làm (BR-08)', type: 'warning' });
                render(true);
                return;
            case 'kds-out-of-stock': {
                const maMon = Number(el.dataset.monId);
                const db = storageRepository.load();
                const mon = db.mon_an.find((m) => m.ma_mon === maMon);
                openModal({
                    title: `Báo tạm hết món: ${mon?.ten_mon || ''}`,
                    subtitle: 'Đồng bộ khóa gọi món < 2s tới toàn bộ thiết bị Phục vụ (BR-09, UC-5 3a).',
                    bodyHtml: `
                    <form data-form="kds-out-of-stock-form" data-mon-id="${maMon}" class="space-y-3 text-xs">
                        <div>
                            <label for="oos-reason" class="block font-semibold text-slate-700 mb-1">Lý do hết món / thiếu nguyên liệu</label>
                            <select id="oos-reason" name="ly_do" class="h-10 w-full rounded-xl border border-slate-300 px-3 font-semibold">
                                ${OUT_OF_STOCK_REASONS.map((r) => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join('')}
                            </select>
                        </div>
                        <label class="flex items-center gap-2 cursor-pointer">
                            <input type="checkbox" name="cancel_in_progress" class="h-4 w-4 accent-rose-600" />
                            <span class="font-semibold text-slate-700">Hủy luôn các dòng đang Đang làm không đủ nguyên liệu (UC-5 3a)</span>
                        </label>
                        <div class="flex justify-end gap-2">
                            <button type="button" data-action="close-modal" class="touch-target rounded-xl border border-line px-4 py-2 font-bold text-slate-700 cursor-pointer">Đóng</button>
                            <button type="submit" class="touch-target rounded-xl bg-rose-600 px-4 py-2 font-extrabold text-white hover:bg-rose-700 cursor-pointer">Xác nhận báo hết</button>
                        </div>
                    </form>`
                });
                return;
            }
            case 'kds-restore-dish':
                kitchenService.restoreDishAvailable(el.dataset.monId, state.user);
                showToast({ title: 'Đã mở bán lại món', type: 'success' });
                render(true);
                return;

            // Cashier POS actions
            case 'cashier-tab':
                state.cashierTab = el.dataset.tab;
                render(true);
                return;
            case 'cashier-select-table': {
                state.cashierSelectedBanId = Number(el.dataset.tableId);
                state.cashierSelectedInvoiceId = null;
                state.cashierCashReceived = '';
                state.cashierPayAmount = '';
                state.cashierPromoInput = '';
                render(true);
                return;
            }
            case 'cashier-serve-all': {
                const ws = billingShiftService.getCashierWorkspaceData();
                const bill = ws.activeBills.find((b) => b.ban.ma_ban === Number(el.dataset.tableId));
                if (!bill) return;
                for (const item of bill.unfinishedItems) {
                    if (item.trang_thai_mon === 'ChoLam') kitchenService.startItem(item.ma_chi_tiet);
                    if (item.trang_thai_mon === 'ChoLam' || item.trang_thai_mon === 'DangLam') {
                        kitchenService.completeItem(item.ma_chi_tiet, state.user.ma_nhan_vien);
                    }
                    tableOrderService.markItemServed(item.ma_chi_tiet);
                }
                showToast({ title: `Đã xác nhận phục vụ hết món bàn ${bill.ban.so_ban}`, type: 'success' });
                render(true);
                return;
            }
            case 'create-temp-invoice': {
                const inv = billingShiftService.createOrRefreshTempInvoice(el.dataset.tableId, state.user.ma_nhan_vien);
                state.cashierSelectedInvoiceId = inv.ma_hoa_don;
                state.cashierPayAmount = String(inv.thanh_tien_cuoi);
                state.cashierCashReceived = String(inv.thanh_tien_cuoi);
                showToast({ title: `Đã lập hóa đơn tạm tính #${inv.ma_hoa_don}`, type: 'success' });
                render(true);
                return;
            }
            case 'cancel-temp-invoice': {
                billingShiftService.cancelTempInvoice(el.dataset.invoiceId, {
                    lyDo: 'Thu ngân hủy tạm tính mở lại đơn',
                    actorId: state.user.ma_nhan_vien
                });
                state.cashierSelectedInvoiceId = null;
                state.cashierPayAmount = '';
                state.cashierCashReceived = '';
                showToast({ title: 'Đã hủy hóa đơn tạm tính & mở lại bàn', type: 'info' });
                render(true);
                return;
            }
            case 'open-split-invoice':
                openSplitInvoiceModal(el.dataset.tableId);
                return;
            case 'adjust-unopened-qty': {
                const detailId = Number(el.dataset.detailId);
                const curQty = Number(el.dataset.qty);
                openModal({
                    title: 'Điều chỉnh kiểm đồ / hóa đơn trước chốt bill',
                    bodyHtml: `
                    <form data-form="adjust-unopened" data-detail-id="${detailId}" class="space-y-3 text-xs">
                        <div>
                            <label for="adj-qty" class="block font-semibold text-slate-700 mb-1">Số lượng thực dùng (0 = trả lại toàn bộ)</label>
                            <input id="adj-qty" name="so_luong" type="number" min="0" max="${curQty}" required value="${Math.max(0, curQty - 1)}" class="h-11 w-full rounded-xl border border-slate-300 px-3 text-sm font-bold tabular-nums" />
                        </div>
                        <label class="flex items-center gap-2 cursor-pointer">
                            <input type="checkbox" name="require_manager" class="h-4 w-4 accent-navy" />
                            <span class="font-semibold text-slate-700">Xác nhận điều chỉnh có phê duyệt Quản lý (1.2.4)</span>
                        </label>
                        <div class="grid grid-cols-2 gap-2">
                            <input name="manager_phone" type="tel" value="0901000001" placeholder="SĐT Quản lý" class="h-9 rounded-lg border border-slate-300 px-2.5 tabular-nums" />
                            <input name="manager_password" type="password" placeholder="MK Quản lý" class="h-9 rounded-lg border border-slate-300 px-2.5" />
                        </div>
                        <input name="ly_do" type="text" placeholder="Lý do điều chỉnh (vd: khách trả khăn lạnh chưa dùng)…" class="h-9 w-full rounded-lg border border-slate-300 px-2.5" />
                        <div class="flex justify-end gap-2">
                            <button type="button" data-action="close-modal" class="touch-target rounded-xl border border-line px-4 py-2 font-bold text-slate-700 cursor-pointer">Hủy</button>
                            <button type="submit" class="touch-target rounded-xl bg-navy px-4 py-2 font-bold text-white cursor-pointer">Xác nhận điều chỉnh</button>
                        </div>
                    </form>`
                });
                return;
            }
            case 'apply-promo': {
                const res = billingShiftService.applyPromoCode(el.dataset.invoiceId, state.cashierPromoInput);
                const detail = billingShiftService.getInvoiceDetail(el.dataset.invoiceId);
                state.cashierPayAmount = String(detail?.so_tien_con_lai ?? res.invoice.thanh_tien_cuoi);
                state.cashierCashReceived = state.cashierPayAmount;
                showToast({ title: `Đã áp mã ${res.promo?.ma_code || ''}`, type: 'success' });
                render(true);
                return;
            }
            case 'quick-promo': {
                state.cashierPromoInput = el.dataset.code;
                const res = billingShiftService.applyPromoCode(el.dataset.invoiceId, el.dataset.code);
                const detail = billingShiftService.getInvoiceDetail(el.dataset.invoiceId);
                state.cashierPayAmount = String(detail?.so_tien_con_lai ?? res.invoice.thanh_tien_cuoi);
                state.cashierCashReceived = state.cashierPayAmount;
                showToast({ title: `Đã áp dụng mã ${el.dataset.code}`, type: 'success' });
                render(true);
                return;
            }
            case 'remove-promo': {
                const res = billingShiftService.applyPromoCode(el.dataset.invoiceId, '');
                state.cashierPromoInput = '';
                const detail = billingShiftService.getInvoiceDetail(el.dataset.invoiceId);
                state.cashierPayAmount = String(detail?.so_tien_con_lai ?? res.invoice.thanh_tien_cuoi);
                state.cashierCashReceived = state.cashierPayAmount;
                showToast({ title: 'Đã gỡ mã khuyến mại', type: 'info' });
                render(true);
                return;
            }
            case 'quick-pay-split': {
                const amt = Math.max(1000, Number(el.dataset.amount || 0));
                state.cashierPayAmount = String(amt);
                state.cashierCashReceived = String(amt);
                render(true);
                return;
            }
            case 'select-pay-method': {
                state.cashierPayMethod = el.dataset.method;
                if (state.cashierPayMethod === PHUONG_THUC_TT.VIETQR && el.dataset.invoiceId) {
                    billingShiftService.initiateVietQrPayment(el.dataset.invoiceId, state.cashierPayAmount || null);
                }
                render(true);
                return;
            }
            case 'quick-cash': {
                const amt = Number(el.dataset.amount);
                const cur = Number(state.cashierCashReceived || 0);
                // Nếu bấm Vừa đủ (không phải mệnh giá tròn) thì gán trực tiếp, nếu mệnh giá 50/100/200/500k thì chọn hoặc cộng
                if (amt === 50000 || amt === 100000 || amt === 200000 || amt === 500000) {
                    state.cashierCashReceived = String(cur > 0 && cur !== amt ? cur + amt : amt);
                } else {
                    state.cashierCashReceived = String(amt);
                }
                render(true);
                return;
            }
            case 'confirm-cash-payment': {
                const res = billingShiftService.payCash({
                    maHoaDon: el.dataset.invoiceId,
                    tienKhachDua: state.cashierCashReceived,
                    soTienThu: state.cashierPayAmount || null,
                    staffId: state.user.ma_nhan_vien
                });
                if (res.isFullyPaid) {
                    state.cashierSelectedInvoiceId = null;
                    state.cashierCashReceived = '';
                    state.cashierPayAmount = '';
                    state.cashierPromoInput = '';
                    showToast({
                        title: `Thanh toán Tiền mặt thành công — Bàn ${res.ban?.so_ban || ''}`,
                        message: `Tiền thừa trả khách: ${formatVND(res.tx.tien_thua)}. Bàn đã chuyển sang Chờ dọn (BR-15).`,
                        type: 'success'
                    });
                } else {
                    state.cashierPayAmount = String(res.remaining);
                    state.cashierCashReceived = String(res.remaining);
                    showToast({
                        title: `Đã thu một phần ${formatVND(res.tx.so_tien_thanh_toan)}`,
                        message: `Còn phải thu ${formatVND(res.remaining)} cho hóa đơn #${res.invoice.ma_hoa_don}.`,
                        type: 'info'
                    });
                }
                render();
                return;
            }
            case 'generate-vietqr':
                billingShiftService.initiateVietQrPayment(el.dataset.invoiceId, state.cashierPayAmount || null);
                render(true);
                return;
            case 'simulate-qr-success': {
                const db = storageRepository.load();
                const tx = db.giao_dich.find((g) => g.ma_giao_dich === Number(el.dataset.txId));
                if (!tx) return;
                const sig = vietQrGateway.signWebhookPayload(tx.ma_tham_chieu_ngoai, tx.so_tien_thanh_toan, tx.ma_hoa_don);
                const res = billingShiftService.processVietQrWebhook({
                    maGiaoDich: tx.ma_giao_dich,
                    success: true,
                    hmacSignature: sig,
                    staffId: state.user.ma_nhan_vien
                });
                if (res.isFullyPaid) {
                    state.cashierSelectedInvoiceId = null;
                    state.cashierPayAmount = '';
                    state.cashierPromoInput = '';
                    showToast({
                        title: `Webhook VietQR Thành công — Bàn ${res.ban?.so_ban || ''}`,
                        message: `Đã thu ${formatVND(tx.so_tien_thanh_toan)}, khóa bất biến hóa đơn #${tx.ma_hoa_don}.`,
                        type: 'success'
                    });
                } else {
                    state.cashierPayAmount = String(res.remaining);
                    state.cashierCashReceived = String(res.remaining);
                    showToast({
                        title: `Đã nhận chuyển khoản phần ${formatVND(tx.so_tien_thanh_toan)}`,
                        message: `Còn phải thu ${formatVND(res.remaining)}.`,
                        type: 'info'
                    });
                }
                render();
                return;
            }
            case 'simulate-qr-fail': {
                const db = storageRepository.load();
                const tx = db.giao_dich.find((g) => g.ma_giao_dich === Number(el.dataset.txId));
                if (!tx) return;
                const sig = vietQrGateway.signWebhookPayload(tx.ma_tham_chieu_ngoai, tx.so_tien_thanh_toan, tx.ma_hoa_don);
                billingShiftService.processVietQrWebhook({
                    maGiaoDich: tx.ma_giao_dich,
                    success: false,
                    hmacSignature: sig,
                    staffId: state.user.ma_nhan_vien
                });
                showToast({ title: 'Đã hủy giao dịch VietQR (Thất bại)', type: 'warning' });
                render(true);
                return;
            }
            case 'simulate-qr-expire':
                billingShiftService.expireVietQrPayment(el.dataset.txId, state.user.ma_nhan_vien);
                showToast({ title: 'Mã VietQR đã hết hiệu lực (UC-6 5c)', type: 'warning' });
                render(true);
                return;
            case 'open-einvoice-modal':
                openEInvoiceModal(el.dataset.invoiceId);
                return;
            case 'download-einvoice-xml': {
                const eInv = billingShiftService.getEInvoice(el.dataset.invoiceId);
                if (!eInv) return;
                const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<HoaDonDienTu>\n  <KyHieu>${eInv.ky_hieu}</KyHieu>\n  <SoHoaDon>${eInv.so_hoa_don_dt}</SoHoaDon>\n  <MaCQT>${eInv.ma_co_quan_thue}</MaCQT>\n  <DonViMua>${eInv.ten_don_vi}</DonViMua>\n  <MaSoThue>${eInv.ma_so_thue}</MaSoThue>\n  <TongTruocThue>${eInv.tong_tien_truoc_thue}</TongTruocThue>\n  <ThueGTGT>${eInv.tien_thue_gtgt}</ThueGTGT>\n  <TongThanhToan>${eInv.tong_thanh_toan}</TongThanhToan>\n</HoaDonDienTu>`;
                triggerFileDownload(`HDDT_${eInv.ky_hieu}_${eInv.so_hoa_don_dt}.xml`, xml, 'application/xml;charset=utf-8');
                showToast({ title: 'Đã tải xuống XML Hóa đơn điện tử', type: 'success' });
                return;
            }
            case 'open-shift-report':
                openShiftReportModal(el.dataset.shiftId);
                return;
            case 'print-invoice': {
                const detail = billingShiftService.getInvoiceDetail(el.dataset.invoiceId);
                printThermalInvoice(detail);
                return;
            }
            case 'print-shift': {
                const summary = billingShiftService.getActiveShiftSummary();
                const s = summary.allShifts.find((x) => x.ma_ca === Number(el.dataset.shiftId));
                printShiftReport(s);
                return;
            }
            case 'export-shift-csv': {
                const rpt = billingShiftService.getShiftDetailReport(el.dataset.shiftId);
                if (!rpt) return;
                const rows = rpt.invoices.map((h) => [
                    `#${h.ma_hoa_don}`,
                    h.so_ban,
                    h.phuong_thuc,
                    h.tong_tien_hang,
                    h.tien_giam_gia,
                    h.thue_gtgt,
                    h.thanh_tien_cuoi,
                    formatDateTimeVN(h.thoi_gian_thanh_toan || h.thoi_gian_lap)
                ]);
                const csv = buildCsvString(
                    ['Ma hoa don', 'Ban', 'Phuong thuc', 'Tien hang', 'Giam gia', 'Thue GTGT', 'Thanh tien', 'Thoi gian'],
                    rows
                );
                triggerFileDownload(`bao-cao-ca-${rpt.shift.ma_ca}-${rpt.shift.ngay_lam_viec}.csv`, csv, 'text/csv;charset=utf-8');
                showToast({ title: `Đã xuất CSV Ca #${rpt.shift.ma_ca}`, type: 'success' });
                return;
            }

            // Inventory actions
            case 'inv-tab':
                state.invTab = el.dataset.tab;
                render(true);
                return;
            case 'quick-restock':
                state.invQuickImportNlId = Number(el.dataset.nlId);
                state.invTab = 'import';
                render(true);
                return;
            case 'mark-alert-viewed':
                inventoryMenuService.markAlertViewed(el.dataset.alertId);
                showToast({ title: 'Đã đánh dấu Đã xem cảnh báo tồn kho', type: 'info' });
                render(true);
                return;
            case 'open-ingredient-modal':
                openIngredientModal(el.dataset.nlId || null);
                return;
            case 'inv-import-remove-line':
                state.invImportDraftLines.splice(Number(el.dataset.idx), 1);
                render(true);
                return;
            case 'inv-export-remove-line':
                state.invExportDraftLines.splice(Number(el.dataset.idx), 1);
                render(true);
                return;
            case 'print-inv-receipt': {
                const ov = inventoryMenuService.getInventoryOverview();
                const type = el.dataset.type;
                const id = Number(el.dataset.id);
                const receipt =
                    type === 'import'
                        ? ov.importReceipts.find((p) => p.ma_phieu_nhap === id)
                        : type === 'export'
                          ? ov.exportReceipts.find((p) => p.ma_phieu_xuat === id)
                          : ov.stocktakes.find((p) => p.ma_phieu_kiem === id);
                printInventoryReceipt(type, receipt);
                return;
            }
            case 'open-supplier-modal': {
                const db = storageRepository.load();
                const sup = db.nha_cung_cap.find((c) => c.ma_nha_cung_cap === Number(el.dataset.supId));
                if (!sup) return;
                openModal({
                    title: `Sửa nhà cung cấp: ${sup.ten_nha_cung_cap}`,
                    bodyHtml: `
                    <form data-form="save-supplier" class="space-y-3 text-xs">
                        <input type="hidden" name="ma_nha_cung_cap" value="${sup.ma_nha_cung_cap}" />
                        <div>
                            <label class="block font-semibold text-slate-700 mb-1">Tên nhà cung cấp</label>
                            <input name="ten_nha_cung_cap" type="text" required value="${escapeHtml(sup.ten_nha_cung_cap)}" class="h-10 w-full rounded-xl border border-slate-300 px-3" />
                        </div>
                        <div>
                            <label class="block font-semibold text-slate-700 mb-1">Số điện thoại</label>
                            <input name="so_dien_thoai" type="tel" value="${escapeHtml(sup.so_dien_thoai || '')}" class="h-10 w-full rounded-xl border border-slate-300 px-3 tabular-nums" />
                        </div>
                        <div>
                            <label class="block font-semibold text-slate-700 mb-1">Địa chỉ</label>
                            <input name="dia_chi" type="text" value="${escapeHtml(sup.dia_chi || '')}" class="h-10 w-full rounded-xl border border-slate-300 px-3" />
                        </div>
                        <div class="flex justify-end gap-2">
                            <button type="button" data-action="close-modal" class="touch-target rounded-xl border border-line px-4 py-2 font-bold text-slate-700 cursor-pointer">Hủy</button>
                            <button type="submit" class="touch-target rounded-xl bg-navy px-4 py-2 font-extrabold text-white cursor-pointer">Cập nhật NCC</button>
                        </div>
                    </form>`
                });
                return;
            }
            case 'toggle-supplier-status':
                inventoryMenuService.toggleSupplierStatus(el.dataset.supId, state.user.ma_nhan_vien);
                showToast({ title: 'Đã cập nhật trạng thái hợp tác NCC', type: 'info' });
                render(true);
                return;

            // Manager actions
            case 'mgr-tab':
                state.mgrTab = el.dataset.tab;
                render(true);
                return;
            case 'export-db-json': {
                const json = storageRepository.exportJson();
                triggerFileDownload(`biahoi_pos_backup_${new Date().toISOString().slice(0, 10)}.json`, json, 'application/json;charset=utf-8');
                showToast({ title: 'Đã xuất tệp sao lưu JSON', type: 'success' });
                return;
            }
            case 'mgr-report-reset-filter':
                state.mgrReportShift = 'ALL';
                state.mgrReportFrom = '';
                state.mgrReportTo = '';
                render(true);
                return;
            case 'export-report-csv': {
                const analytics = inventoryMenuService.getDashboardAnalytics({
                    shiftId: state.mgrReportShift,
                    dateFrom: state.mgrReportFrom,
                    dateTo: state.mgrReportTo
                });
                const rptType = el.dataset.reportType;
                if (rptType === 'cancelled') {
                    const csv = buildCsvString(
                        ['Thời gian', 'Bàn', 'Món', 'SL', 'Giá trị ước tính', 'Lý do', 'Người duyệt'],
                        analytics.cancelledItemsReport.map((c) => [
                            c.thoi_gian_dat,
                            c.so_ban,
                            c.ten_mon,
                            c.so_luong,
                            c.gia_tri_uoc_tinh,
                            c.ly_do_huy,
                            c.nguoi_duyet
                        ])
                    );
                    triggerFileDownload(`baocao_mon_huy_${new Date().toISOString().slice(0, 10)}.csv`, csv, 'text/csv;charset=utf-8');
                } else if (rptType === 'audit') {
                    const csv = buildCsvString(
                        ['Thời gian', 'Người thực hiện', 'Hành động', 'Đối tượng', 'Chi tiết'],
                        analytics.auditLogs.map((l) => [l.thoi_gian, l.ten_nhan_vien, l.hanh_dong, l.doi_tuong, l.chi_tiet])
                    );
                    triggerFileDownload(`nhat_ky_kiem_toan_${new Date().toISOString().slice(0, 10)}.csv`, csv, 'text/csv;charset=utf-8');
                } else {
                    const csv = buildCsvString(
                        ['Ca', 'Ngày', 'Thu ngân', 'Số HĐ', 'Tiền mặt', 'VietQR', 'Tổng thu', 'Giảm giá'],
                        analytics.revenueByShift.map((s) => [
                            `#${s.ma_ca}`,
                            s.ngay_lam_viec,
                            s.ten_nhan_vien,
                            s.so_hoa_don,
                            s.tien_mat,
                            s.viet_qr,
                            s.tong_thu,
                            s.giam_gia
                        ])
                    );
                    triggerFileDownload(`baocao_doanh_thu_${new Date().toISOString().slice(0, 10)}.csv`, csv, 'text/csv;charset=utf-8');
                }
                showToast({ title: 'Đã xuất báo cáo CSV', type: 'success' });
                return;
            }
            case 'open-categories-modal':
                openCategoriesModal();
                return;
            case 'delete-category':
                inventoryMenuService.deleteCategory(el.dataset.id, state.user.ma_nhan_vien);
                openCategoriesModal();
                showToast({ title: 'Đã xóa danh mục', type: 'info' });
                render(true);
                return;
            case 'open-menu-modal':
                openMenuItemModal(el.dataset.monId || null);
                return;
            case 'toggle-dish-serving':
                inventoryMenuService.toggleDishServingStatus(el.dataset.monId, state.user.ma_nhan_vien);
                showToast({ title: 'Đã cập nhật trạng thái phục vụ món', type: 'info' });
                render(true);
                return;
            case 'restore-menu-item':
                inventoryMenuService.restoreDiscontinuedMenuItem(el.dataset.monId, state.user.ma_nhan_vien);
                showToast({ title: 'Đã mở bán lại món', type: 'success' });
                render(true);
                return;
            case 'delete-menu-item': {
                const res = inventoryMenuService.deleteOrDiscontinueMenuItem(el.dataset.monId);
                showToast({
                    title: res.trang_thai_phuc_vu === 'NgungKinhDoanh' ? 'Đã chuyển Ngừng kinh doanh (BR-25)' : 'Đã xóa món khỏi thực đơn',
                    type: 'info'
                });
                render(true);
                return;
            }
            case 'open-area-modal': {
                const db = storageRepository.load();
                const area = db.khu_vuc.find((k) => k.ma_khu_vuc === Number(el.dataset.areaId));
                if (!area) return;
                openModal({
                    title: `Sửa khu vực: ${area.ten_khu_vuc}`,
                    bodyHtml: `
                    <form data-form="save-area" class="space-y-3 text-xs">
                        <input type="hidden" name="ma_khu_vuc" value="${area.ma_khu_vuc}" />
                        <div>
                            <label class="block font-semibold text-slate-700 mb-1">Tên khu vực</label>
                            <input name="ten_khu_vuc" type="text" required value="${escapeHtml(area.ten_khu_vuc)}" class="h-10 w-full rounded-xl border border-slate-300 px-3" />
                        </div>
                        <div>
                            <label class="block font-semibold text-slate-700 mb-1">Mô tả</label>
                            <input name="mo_ta" type="text" value="${escapeHtml(area.mo_ta || '')}" class="h-10 w-full rounded-xl border border-slate-300 px-3" />
                        </div>
                        <div class="flex justify-end gap-2">
                            <button type="button" data-action="close-modal" class="touch-target rounded-xl border border-line px-4 py-2 font-bold text-slate-700 cursor-pointer">Hủy</button>
                            <button type="submit" class="touch-target rounded-xl bg-navy px-4 py-2 font-extrabold text-white cursor-pointer">Lưu khu vực</button>
                        </div>
                    </form>`
                });
                return;
            }
            case 'delete-area':
                tableOrderService.deleteArea(el.dataset.areaId, state.user.ma_nhan_vien);
                showToast({ title: 'Đã xóa khu vực', type: 'info' });
                render(true);
                return;
            case 'open-table-crud-modal': {
                const db = storageRepository.load();
                const table = el.dataset.tableId ? db.ban.find((b) => b.ma_ban === Number(el.dataset.tableId)) : null;
                openModal({
                    title: table ? `Sửa Bàn ${table.so_ban}` : 'Thêm Bàn mới (UC-3)',
                    bodyHtml: `
                    <form data-form="save-table-crud" class="space-y-3 text-xs">
                        <input type="hidden" name="ma_ban" value="${table?.ma_ban || ''}" />
                        <div>
                            <label class="block font-semibold text-slate-700 mb-1">Số / Mã bàn</label>
                            <input name="so_ban" type="text" required value="${escapeHtml(table?.so_ban || '')}" placeholder="Vd: B09 / VIP03…" class="h-10 w-full rounded-xl border border-slate-300 px-3 font-bold uppercase" />
                        </div>
                        <div class="grid grid-cols-2 gap-2">
                            <div>
                                <label class="block font-semibold text-slate-700 mb-1">Khu vực</label>
                                <select name="ma_khu_vuc" class="h-10 w-full rounded-xl border border-slate-300 px-3 font-semibold">
                                    ${db.khu_vuc.map((k) => `<option value="${k.ma_khu_vuc}" ${table?.ma_khu_vuc === k.ma_khu_vuc ? 'selected' : ''}>${escapeHtml(k.ten_khu_vuc)}</option>`).join('')}
                                </select>
                            </div>
                            <div>
                                <label class="block font-semibold text-slate-700 mb-1">Sức chứa (chỗ)</label>
                                <input name="suc_chua" type="number" min="1" max="50" required value="${table?.suc_chua || 6}" class="h-10 w-full rounded-xl border border-slate-300 px-3 font-bold tabular-nums" />
                            </div>
                        </div>
                        <div class="flex justify-end gap-2">
                            <button type="button" data-action="close-modal" class="touch-target rounded-xl border border-line px-4 py-2 font-bold text-slate-700 cursor-pointer">Hủy</button>
                            <button type="submit" class="touch-target rounded-xl bg-amberbrand px-4 py-2 font-extrabold text-white hover:bg-amberbrand-hover cursor-pointer">Lưu bàn</button>
                        </div>
                    </form>`
                });
                return;
            }
            case 'delete-table-crud':
                tableOrderService.deleteTable(el.dataset.tableId, state.user.ma_nhan_vien);
                showToast({ title: 'Đã xóa bàn khỏi sơ đồ', type: 'info' });
                render(true);
                return;
            case 'approve-stocktake': {
                const approve = el.dataset.approve === 'true';
                const noteEl = document.getElementById(`st-mgr-note-${el.dataset.id}`);
                const noteVal = noteEl?.value?.trim() || (approve ? 'Quản lý đã kiểm tra và duyệt' : 'Yêu cầu kiểm đếm lại');
                inventoryMenuService.reviewStocktake({
                    maPhieuKiem: el.dataset.id,
                    managerId: state.user.ma_nhan_vien,
                    approve,
                    note: noteVal
                });
                showToast({
                    title: approve ? 'Đã duyệt & điều chỉnh tồn kho' : 'Đã từ chối phiếu kiểm kho',
                    type: approve ? 'success' : 'warning'
                });
                render();
                return;
            }
            case 'approve-shift': {
                const noteEl = document.getElementById(`sh-mgr-note-${el.dataset.id}`);
                billingShiftService.approveShiftDiscrepancy(
                    el.dataset.id,
                    state.user.ma_nhan_vien,
                    noteEl?.value?.trim() || 'Đã xác minh quỹ'
                );
                showToast({ title: 'Đã phê duyệt chênh lệch và khóa ca (BR-32)', type: 'success' });
                render();
                return;
            }
            case 'reject-shift': {
                const noteEl = document.getElementById(`sh-mgr-note-${el.dataset.id}`);
                const reason = noteEl?.value?.trim() || 'Số liệu kiểm đếm chưa khớp, yêu cầu Thu ngân kiểm tra lại két.';
                billingShiftService.rejectShiftDiscrepancy(el.dataset.id, state.user.ma_nhan_vien, reason);
                showToast({ title: 'Đã từ chối chốt lệch & mở lại ca cho Thu ngân', type: 'warning' });
                render();
                return;
            }
            case 'open-promo-modal': {
                const p = billingShiftService.listPromos().find((k) => k.ma_khuyen_mai === Number(el.dataset.id));
                if (!p) return;
                openModal({
                    title: `Sửa khuyến mại: ${p.ma_code}`,
                    bodyHtml: `
                    <form data-form="save-promo" class="space-y-3 text-xs">
                        <input type="hidden" name="ma_khuyen_mai" value="${p.ma_khuyen_mai}" />
                        <div>
                            <label class="block font-semibold text-slate-700 mb-1">Mã Code</label>
                            <input name="ma_code" type="text" required value="${escapeHtml(p.ma_code)}" class="h-10 w-full rounded-xl border border-slate-300 px-3 font-bold uppercase" />
                        </div>
                        <div>
                            <label class="block font-semibold text-slate-700 mb-1">Tên chương trình</label>
                            <input name="ten_chuong_trinh" type="text" required value="${escapeHtml(p.ten_chuong_trinh)}" class="h-10 w-full rounded-xl border border-slate-300 px-3" />
                        </div>
                        <div class="grid grid-cols-2 gap-2">
                            <div>
                                <label class="block font-semibold text-slate-700 mb-1">Loại giảm</label>
                                <select name="loai_giam_gia" class="h-10 w-full rounded-xl border border-slate-300 px-3 font-semibold">
                                    <option value="PhanTram" ${p.loai_giam_gia === 'PhanTram' ? 'selected' : ''}>Phần trăm (%)</option>
                                    <option value="SoTienCoDinh" ${p.loai_giam_gia === 'SoTienCoDinh' ? 'selected' : ''}>Số tiền cố định (đ)</option>
                                </select>
                            </div>
                            <div>
                                <label class="block font-semibold text-slate-700 mb-1">Giá trị giảm</label>
                                <input name="gia_tri_giam" type="number" min="1" required value="${p.gia_tri_giam}" class="h-10 w-full rounded-xl border border-slate-300 px-3 font-bold tabular-nums" />
                            </div>
                        </div>
                        <div>
                            <label class="block font-semibold text-slate-700 mb-1">Đơn tối thiểu (VNĐ)</label>
                            <input name="dieu_kien_toi_thieu" type="number" min="0" step="10000" value="${p.dieu_kien_toi_thieu}" class="h-10 w-full rounded-xl border border-slate-300 px-3 font-bold tabular-nums" />
                        </div>
                        <div class="grid grid-cols-2 gap-2">
                            <div>
                                <label class="block font-semibold text-slate-700 mb-1">Ngày bắt đầu</label>
                                <input name="ngay_bat_dau" type="date" value="${escapeHtml(p.ngay_bat_dau)}" class="h-10 w-full rounded-xl border border-slate-300 px-3 tabular-nums" />
                            </div>
                            <div>
                                <label class="block font-semibold text-slate-700 mb-1">Ngày kết thúc</label>
                                <input name="ngay_ket_thuc" type="date" value="${escapeHtml(p.ngay_ket_thuc)}" class="h-10 w-full rounded-xl border border-slate-300 px-3 tabular-nums" />
                            </div>
                        </div>
                        <div class="flex justify-end gap-2">
                            <button type="button" data-action="close-modal" class="touch-target rounded-xl border border-line px-4 py-2 font-bold text-slate-700 cursor-pointer">Hủy</button>
                            <button type="submit" class="touch-target rounded-xl bg-amberbrand px-4 py-2 font-extrabold text-white cursor-pointer">Cập nhật KM</button>
                        </div>
                    </form>`
                });
                return;
            }
            case 'toggle-promo':
                billingShiftService.togglePromoStatus(el.dataset.id);
                showToast({ title: 'Đã cập nhật trạng thái khuyến mại', type: 'info' });
                render(true);
                return;
            case 'end-promo':
                billingShiftService.setPromoStatus(el.dataset.id, TRANG_THAI_KM.HET_HAN, state.user.ma_nhan_vien);
                showToast({ title: 'Đã kết thúc chương trình khuyến mại', type: 'info' });
                render(true);
                return;
            case 'open-staff-modal':
                openStaffEditModal(el.dataset.id);
                return;
            case 'toggle-staff-status':
                authAdminService.toggleStaffStatus(el.dataset.id, null, state.user.ma_nhan_vien);
                showToast({ title: 'Đã cập nhật trạng thái khóa/mở tài khoản nhân viên', type: 'info' });
                render(true);
                return;
            case 'delete-shift-schedule':
                authAdminService.deleteShiftSchedule(el.dataset.id, state.user.ma_nhan_vien);
                showToast({ title: 'Đã xóa lịch phân ca', type: 'info' });
                render(true);
                return;
            default:
                break;
        }
    } catch (err) {
        showToast({ title: 'Thao tác không hợp lệ', message: err.message, type: 'error', duration: 4800 });
    }
}

function handleFormSubmit(form, event) {
    event.preventDefault();
    const formType = form.dataset.form;
    const fd = new FormData(form);

    try {
        switch (formType) {
            case 'login': {
                const session = authAdminService.login(fd.get('so_dien_thoai'), fd.get('mat_khau'));
                applyUserContext(session);
                showToast({ title: `Chào mừng ${session.ho_ten}`, type: 'success' });
                render();
                return;
            }
            case 'switch-table':
                tableOrderService.switchTable(form.dataset.fromBan, fd.get('to_ban'), state.user.ma_nhan_vien);
                closeModal();
                showToast({ title: 'Đã đổi bàn thành công', type: 'success' });
                render(true);
                return;
            case 'merge-tables':
                tableOrderService.mergeTables(form.dataset.sourceBan, fd.get('target_ban'), state.user.ma_nhan_vien);
                closeModal();
                showToast({ title: 'Đã gộp bàn thành công', type: 'success' });
                render(true);
                return;
            case 'split-table': {
                const ids = fd.getAll('split_items').map(Number);
                tableOrderService.splitTable(form.dataset.sourceBan, fd.get('target_ban'), ids, state.user.ma_nhan_vien);
                closeModal();
                showToast({ title: 'Đã tách bàn thành công', type: 'success' });
                render(true);
                return;
            }
            case 'open-empty-table': {
                const res = tableOrderService.openTable({
                    maBan: form.dataset.tableId,
                    soLuongKhach: fd.get('so_luong_khach'),
                    staffId: state.user.ma_nhan_vien
                });
                showToast({ title: `Đã mở Bàn ${res.ban.so_ban} (${res.order.so_luong_khach} khách)`, type: 'success' });
                render(true);
                return;
            }
            case 'add-support-request': {
                const req = tableOrderService.addTableSupportRequest({
                    maBan: form.dataset.tableId,
                    loaiYeuCau: fd.get('loai_yeu_cau'),
                    ghiChu: fd.get('ghi_chu'),
                    staffId: state.user.ma_nhan_vien
                });
                closeModal();
                showToast({ title: `Đã ghi nhận: ${req.loai_yeu_cau}`, type: 'success' });
                render(true);
                return;
            }
            case 'request-remake-form': {
                const preset = String(fd.get('reason_preset') || '').trim();
                const custom = String(fd.get('note') || '').trim();
                const fullNote = custom ? `${preset} — ${custom}` : preset;
                tableOrderService.requestRemake(form.dataset.detailId, fullNote, state.user.ma_nhan_vien);
                closeModal();
                showToast({ title: 'Đã đẩy món ưu tiên làm lại lên đầu KDS (BR-07)', type: 'warning' });
                render(true);
                return;
            }
            case 'edit-sent-qty':
                tableOrderService.updateOrderItem(form.dataset.detailId, {
                    soLuong: fd.get('so_luong'),
                    ghiChuCheBien: fd.get('ghi_chu_che_bien')
                });
                closeModal();
                showToast({ title: 'Đã cập nhật số lượng & ghi chú món', type: 'success' });
                render(true);
                return;
            case 'replace-sent-item':
                tableOrderService.replaceOrderItem({
                    maChiTiet: form.dataset.detailId,
                    newMaMon: fd.get('new_ma_mon'),
                    newSoLuong: fd.get('new_so_luong'),
                    newGhiChu: fd.get('new_ghi_chu'),
                    actorId: state.user.ma_nhan_vien
                });
                closeModal();
                showToast({ title: 'Đã đổi món mới xuống Bếp / Quầy Bar', type: 'success' });
                render(true);
                return;
            case 'kds-out-of-stock-form': {
                const res = kitchenService.reportOutOfStock(form.dataset.monId, state.user.ma_nhan_vien, {
                    lyDo: fd.get('ly_do'),
                    cancelInProgress: Boolean(fd.get('cancel_in_progress')),
                    actorCtx: state.user
                });
                closeModal();
                showToast({
                    title: `Đã báo Tạm hết: ${res.mon.ten_mon}`,
                    message: res.affectedTables.length ? `Đã hủy ${res.cancelledCount} dòng tại bàn: ${res.affectedTables.join(', ')}` : 'Đã khóa nút gọi món trên máy Phục vụ.',
                    type: 'warning'
                });
                render(true);
                return;
            }
            case 'manager-cancel-item':
                tableOrderService.cancelOrderItem({
                    maChiTiet: form.dataset.detailId,
                    lyDoHuy: fd.get('ly_do_huy'),
                    managerPhone: fd.get('manager_phone'),
                    managerPassword: fd.get('manager_password'),
                    actorId: state.user.ma_nhan_vien
                });
                closeModal();
                showToast({ title: 'Quản lý đã duyệt hủy món & lưu Audit Log', type: 'success' });
                render(true);
                return;
            case 'split-invoice': {
                const ids = fd.getAll('split_ids').map(Number);
                const inv = billingShiftService.createOrRefreshTempInvoice(form.dataset.tableId, state.user.ma_nhan_vien, ids);
                state.cashierSelectedInvoiceId = inv.ma_hoa_don;
                state.cashierPayAmount = String(inv.thanh_tien_cuoi);
                state.cashierCashReceived = String(inv.thanh_tien_cuoi);
                closeModal();
                showToast({ title: `Đã lập hóa đơn tách #${inv.ma_hoa_don}`, type: 'success' });
                render(true);
                return;
            }
            case 'adjust-unopened': {
                const requireManager = Boolean(fd.get('require_manager'));
                billingShiftService.adjustUnopenedItemBeforeCheckout(
                    form.dataset.detailId,
                    fd.get('so_luong'),
                    state.user.ma_nhan_vien,
                    requireManager
                        ? {
                              requireManager: true,
                              managerPhone: fd.get('manager_phone'),
                              managerPassword: fd.get('manager_password'),
                              lyDo: fd.get('ly_do') || 'Điều chỉnh hóa đơn trước khi chốt'
                          }
                        : null
                );
                closeModal();
                showToast({ title: 'Đã cập nhật kiểm đồ trước chốt bill', type: 'success' });
                render(true);
                return;
            }
            case 'issue-einvoice': {
                const eInv = billingShiftService.issueEInvoice({
                    maHoaDon: form.dataset.invoiceId,
                    tenDonVi: fd.get('ten_don_vi'),
                    maSoThue: fd.get('ma_so_thue'),
                    diaChi: fd.get('dia_chi'),
                    email: fd.get('email'),
                    staffId: state.user.ma_nhan_vien
                });
                showToast({
                    title: `Đã phát hành HĐĐT ${eInv.ky_hieu}-${eInv.so_hoa_don_dt}`,
                    message: `Mã CQT: ${eInv.ma_co_quan_thue}`,
                    type: 'success'
                });
                openEInvoiceModal(form.dataset.invoiceId);
                render(true);
                return;
            }
            case 'open-shift':
                billingShiftService.openNewShift({
                    maNhanVien: state.user.ma_nhan_vien,
                    tienDauCa: fd.get('tien_dau_ca')
                });
                showToast({ title: 'Đã mở ca làm việc mới', type: 'success' });
                render(true);
                return;
            case 'close-shift': {
                const res = billingShiftService.closeShift({
                    tienCuoiCaThucTe: fd.get('tien_cuoi_ca_thuc_te'),
                    lyDoChenhLech: fd.get('ly_do_chenh_lech') || '',
                    noiDungBanGiao: fd.get('noi_dung_ban_giao') || '',
                    staffId: state.user.ma_nhan_vien
                });
                state.cashierActualShiftCash = '';
                showToast({
                    title:
                        res.shift.trang_thai_ca === 'DaChot'
                            ? `Đã chốt Ca #${res.shift.ma_ca} & Khóa bất biến`
                            : `Ca #${res.shift.ma_ca} chuyển Quản lý duyệt chênh lệch`,
                    type: res.shift.trang_thai_ca === 'DaChot' ? 'success' : 'warning'
                });
                render();
                return;
            }
            case 'inv-import-add-line': {
                const db = storageRepository.load();
                const nl = db.nguyen_lieu.find((n) => n.ma_nguyen_lieu === Number(fd.get('ma_nguyen_lieu')));
                if (!nl) throw new Error('Không tìm thấy nguyên liệu.');
                const qty = Number(fd.get('so_luong_nhap'));
                const price = Number(fd.get('don_gia_nhap'));
                const qtyStd = convertImportQuantity(qty, nl.he_so_quy_doi);
                state.invImportDraftLines.push({
                    ma_nguyen_lieu: nl.ma_nguyen_lieu,
                    ten_nguyen_lieu: nl.ten_nguyen_lieu,
                    don_vi_nhap: nl.don_vi_nhap,
                    don_vi_tinh_chuan: nl.don_vi_tinh_chuan,
                    so_luong_nhap: qty,
                    so_luong_quy_doi: qtyStd,
                    don_gia_nhap: price,
                    thanh_tien: Math.round(qty * price),
                    han_su_dung: fd.get('han_su_dung'),
                    so_lo: fd.get('so_lo')
                });
                showToast({ title: `Đã thêm ${nl.ten_nguyen_lieu} vào phiếu nháp`, type: 'info' });
                render(true);
                return;
            }
            case 'inventory-import': {
                let items = state.invImportDraftLines;
                if (!items || items.length === 0) {
                    const addForm = document.querySelector('form[data-form="inv-import-add-line"]');
                    if (!addForm) throw new Error('Vui lòng thêm ít nhất 1 dòng nguyên liệu.');
                    const afd = new FormData(addForm);
                    items = [
                        {
                            ma_nguyen_lieu: afd.get('ma_nguyen_lieu'),
                            so_luong_nhap: afd.get('so_luong_nhap'),
                            don_gia_nhap: afd.get('don_gia_nhap'),
                            han_su_dung: afd.get('han_su_dung'),
                            so_lo: afd.get('so_lo')
                        }
                    ];
                }
                inventoryMenuService.createImportReceipt({
                    maNhaCungCap: fd.get('ma_nha_cung_cap'),
                    maNhanVien: state.user.ma_nhan_vien,
                    ghiChu: fd.get('ghi_chu'),
                    items
                });
                state.invQuickImportNlId = null;
                state.invImportDraftLines = [];
                showToast({ title: `Đã lập phiếu nhập kho (${items.length} dòng) & quy đổi tồn chuẩn`, type: 'success' });
                render();
                return;
            }
            case 'inv-export-add-line': {
                const db = storageRepository.load();
                const nl = db.nguyen_lieu.find((n) => n.ma_nguyen_lieu === Number(fd.get('ma_nguyen_lieu')));
                if (!nl) throw new Error('Không tìm thấy nguyên liệu.');
                const qty = Number(fd.get('so_luong_xuat'));
                if (!(qty > 0)) throw new Error('Số lượng xuất phải > 0.');
                state.invExportDraftLines.push({
                    ma_nguyen_lieu: nl.ma_nguyen_lieu,
                    ten_nguyen_lieu: nl.ten_nguyen_lieu,
                    don_vi_tinh_chuan: nl.don_vi_tinh_chuan,
                    so_luong_xuat: qty
                });
                showToast({ title: `Đã thêm dòng xuất ${nl.ten_nguyen_lieu}`, type: 'info' });
                render(true);
                return;
            }
            case 'inventory-export': {
                let items = state.invExportDraftLines;
                if (!items || items.length === 0) {
                    const addForm = document.querySelector('form[data-form="inv-export-add-line"]');
                    if (!addForm) throw new Error('Vui lòng chọn ít nhất 1 nguyên liệu để xuất.');
                    const afd = new FormData(addForm);
                    items = [{ ma_nguyen_lieu: afd.get('ma_nguyen_lieu'), so_luong_xuat: afd.get('so_luong_xuat') }];
                }
                inventoryMenuService.createManualExport({
                    maNhanVien: state.user.ma_nhan_vien,
                    loaiXuat: fd.get('loai_xuat') || LOAI_XUAT.XUAT_SU_DUNG,
                    lyDoXuat: fd.get('ly_do_xuat'),
                    items
                });
                state.invExportDraftLines = [];
                showToast({ title: `Đã lập phiếu xuất kho thủ công (${items.length} dòng)`, type: 'success' });
                render();
                return;
            }
            case 'inventory-stocktake': {
                const db = storageRepository.load();
                const items = db.nguyen_lieu.map((nl) => ({
                    ma_nguyen_lieu: nl.ma_nguyen_lieu,
                    ton_thuc_te: fd.get(`actual_${nl.ma_nguyen_lieu}`),
                    ly_do_chenh_lech: fd.get(`reason_${nl.ma_nguyen_lieu}`) || ''
                }));
                const res = inventoryMenuService.createStocktake({
                    maNhanVienLap: state.user.ma_nhan_vien,
                    ghiChu: fd.get('ghi_chu'),
                    items
                });
                state.invStocktakeDraft = {};
                showToast({
                    title: res.evaluation.requiresApproval
                        ? `Phiếu kiểm #${res.phieu.ma_phieu_kiem} lệch ${res.evaluation.maxDeviationPercent}% (>3%) — Chờ Quản lý duyệt`
                        : `Phiếu kiểm #${res.phieu.ma_phieu_kiem} đã điều chỉnh tự động`,
                    type: res.evaluation.requiresApproval ? 'warning' : 'success'
                });
                render();
                return;
            }
            case 'save-ingredient':
                inventoryMenuService.saveIngredient(
                    {
                        ma_nguyen_lieu: fd.get('ma_nguyen_lieu') || null,
                        ten_nguyen_lieu: fd.get('ten_nguyen_lieu'),
                        loai_nguyen_lieu: fd.get('loai_nguyen_lieu'),
                        don_vi_tinh_chuan: fd.get('don_vi_tinh_chuan'),
                        don_vi_nhap: fd.get('don_vi_nhap'),
                        he_so_quy_doi: fd.get('he_so_quy_doi'),
                        nguong_toi_thieu: fd.get('nguong_toi_thieu'),
                        gia_nhap_binh_quan: fd.get('gia_nhap_binh_quan'),
                        so_luong_ton: fd.get('so_luong_ton')
                    },
                    state.user.ma_nhan_vien
                );
                closeModal();
                showToast({ title: 'Đã lưu thông tin nguyên liệu', type: 'success' });
                render(true);
                return;
            case 'save-supplier':
                inventoryMenuService.saveSupplier(
                    {
                        ma_nha_cung_cap: fd.get('ma_nha_cung_cap') || null,
                        ten_nha_cung_cap: fd.get('ten_nha_cung_cap'),
                        so_dien_thoai: fd.get('so_dien_thoai'),
                        dia_chi: fd.get('dia_chi')
                    },
                    state.user.ma_nhan_vien
                );
                closeModal();
                showToast({ title: 'Đã lưu nhà cung cấp', type: 'success' });
                render(true);
                return;
            case 'save-category':
                inventoryMenuService.saveCategory(
                    {
                        ma_danh_muc: fd.get('ma_danh_muc') || null,
                        ten_danh_muc: fd.get('ten_danh_muc'),
                        thu_tu_hien_thi: fd.get('thu_tu_hien_thi')
                    },
                    state.user.ma_nhan_vien
                );
                openCategoriesModal();
                showToast({ title: 'Đã lưu danh mục món ăn', type: 'success' });
                render(true);
                return;
            case 'save-area':
                tableOrderService.saveArea(
                    {
                        ma_khu_vuc: fd.get('ma_khu_vuc') || null,
                        ten_khu_vuc: fd.get('ten_khu_vuc'),
                        mo_ta: fd.get('mo_ta')
                    },
                    state.user.ma_nhan_vien
                );
                closeModal();
                showToast({ title: 'Đã lưu thông tin khu vực', type: 'success' });
                render(true);
                return;
            case 'save-table-crud':
                tableOrderService.saveTable(
                    {
                        ma_ban: fd.get('ma_ban') || null,
                        ma_khu_vuc: fd.get('ma_khu_vuc'),
                        so_ban: fd.get('so_ban'),
                        suc_chua: fd.get('suc_chua')
                    },
                    state.user.ma_nhan_vien
                );
                closeModal();
                showToast({ title: 'Đã lưu thông tin bàn', type: 'success' });
                render(true);
                return;
            case 'save-menu-item': {
                const db = storageRepository.load();
                const recipes = db.nguyen_lieu
                    .map((nl) => ({
                        ma_nguyen_lieu: nl.ma_nguyen_lieu,
                        so_luong_tieu_hao: Number(fd.get(`recipe_${nl.ma_nguyen_lieu}`) || 0)
                    }))
                    .filter((r) => r.so_luong_tieu_hao > 0);
                inventoryMenuService.saveMenuItem(
                    {
                        ma_mon: fd.get('ma_mon') || null,
                        ma_danh_muc: fd.get('ma_danh_muc'),
                        ten_mon: fd.get('ten_mon'),
                        bien_the: fd.get('bien_the'),
                        don_vi_tinh: fd.get('don_vi_tinh'),
                        don_gia: fd.get('don_gia'),
                        khu_che_bien: fd.get('khu_che_bien'),
                        mo_ta: fd.get('mo_ta')
                    },
                    recipes
                );
                closeModal();
                showToast({ title: 'Đã lưu món & công thức định lượng', type: 'success' });
                render(true);
                return;
            }
            case 'save-promo':
                billingShiftService.savePromo({
                    ma_khuyen_mai: fd.get('ma_khuyen_mai') || null,
                    ma_code: fd.get('ma_code'),
                    ten_chuong_trinh: fd.get('ten_chuong_trinh'),
                    loai_giam_gia: fd.get('loai_giam_gia'),
                    gia_tri_giam: fd.get('gia_tri_giam'),
                    dieu_kien_toi_thieu: fd.get('dieu_kien_toi_thieu'),
                    ngay_bat_dau: fd.get('ngay_bat_dau'),
                    ngay_ket_thuc: fd.get('ngay_ket_thuc')
                });
                closeModal();
                showToast({ title: 'Đã lưu chương trình khuyến mại', type: 'success' });
                render(true);
                return;
            case 'save-staff':
                authAdminService.saveStaff(
                    {
                        ma_nhan_vien: fd.get('ma_nhan_vien') || null,
                        ho_ten: fd.get('ho_ten'),
                        so_dien_thoai: fd.get('so_dien_thoai'),
                        vai_tro: fd.get('vai_tro'),
                        khu_vuc_phu_trach: fd.get('khu_vuc_phu_trach'),
                        trang_thai_lam_viec: fd.get('trang_thai_lam_viec') || undefined,
                        mat_khau: fd.get('mat_khau') || undefined
                    },
                    state.user.ma_nhan_vien
                );
                closeModal();
                showToast({ title: 'Đã lưu thông tin nhân viên', type: 'success' });
                render(true);
                return;
            case 'save-shift-schedule':
                authAdminService.saveShiftSchedule(
                    {
                        ngay_lam_viec: fd.get('ngay_lam_viec'),
                        ca_truc: fd.get('ca_truc'),
                        ma_nhan_vien: fd.get('ma_nhan_vien'),
                        khu_vuc_phan_cong: fd.get('khu_vuc_phan_cong'),
                        ghi_chu: fd.get('ghi_chu')
                    },
                    state.user.ma_nhan_vien
                );
                showToast({ title: 'Đã lưu lịch phân ca & khu vực phụ trách', type: 'success' });
                render(true);
                return;
            default:
                break;
        }
    } catch (err) {
        if (formType === 'login') {
            state.loginError = err.message;
            render();
        } else {
            showToast({ title: 'Không thể lưu', message: err.message, type: 'error', duration: 4800 });
        }
    }
}

async function bootstrap() {
    inventoryMenuService.initInventoryEventListeners();
    state.offlineCount = await offlineQueue.count();

    const currentUser = authAdminService.getCurrentUser();
    applyUserContext(currentUser);
    render();

    // Realtime sync across browser tabs via BroadcastChannel
    syncChannel.subscribe(() => {
        storageRepository.reloadFromStorage();
        render(true);
    });

    eventBus.on(DOMAIN_EVENTS.OFFLINE_QUEUE_CHANGED, async () => {
        state.offlineCount = await offlineQueue.count();
        render(false);
    });

    // Global Event Delegation (click)
    document.addEventListener('click', (event) => {
        const navBtn = event.target.closest('[data-nav]');
        if (navBtn) {
            const targetRoute = navBtn.dataset.nav;
            if (authAdminService.canAccessRoute(state.user, targetRoute)) {
                state.route = targetRoute;
                state.bellOpen = false;
                if (targetRoute === 'order' && !state.selectedTableId) {
                    const { tables } = tableOrderService.getAreasWithTables();
                    const openTable = tables.find((t) => t.trang_thai === TRANG_THAI_BAN.CO_KHACH) || tables[0];
                    if (openTable) state.selectedTableId = openTable.ma_ban;
                }
                render();
            }
            return;
        }

        const actionEl = event.target.closest('[data-action]');
        if (actionEl) {
            handleAction(actionEl, event);
            return;
        }

        if (event.target.dataset?.modalBackdrop === 'true') {
            closeModal();
        } else if (event.target.dataset?.drawerBackdrop === 'true') {
            state.drawerOpen = false;
            closeDrawer();
        }
    });

    // Global Event Delegation (change & input)
    document.addEventListener('change', (event) => {
        const el = event.target;
        const action = el.dataset.action;
        if (action === 'switch-demo-role') {
            const session = authAdminService.switchRoleDemo(el.value);
            applyUserContext(session);
            showToast({ title: `Chuyển vai trò: ${session.ho_ten}`, message: VAI_TRO_META[session.vai_tro]?.label, type: 'info' });
            render();
        } else if (action === 'inv-cat-filter') {
            state.invCategoryFilter = el.value;
            render(true);
        } else if (action === 'mgr-report-shift') {
            state.mgrReportShift = el.value;
            render(true);
        } else if (action === 'mgr-menu-status-filter') {
            state.mgrMenuStatus = el.value;
            render(true);
        } else if (action === 'audit-action-filter') {
            state.mgrAuditAction = el.value;
            render(true);
        } else if (action === 'import-db-json') {
            const file = el.files?.[0];
            if (!file) return;
            file.text()
                .then((txt) => {
                    storageRepository.importJson(txt);
                    showToast({ title: 'Đã nhập khôi phục dữ liệu JSON', type: 'success' });
                    render();
                })
                .catch((err) => {
                    showToast({ title: 'Lỗi nhập tệp JSON', message: err.message, type: 'error' });
                });
        }
    });

    document.addEventListener('input', (event) => {
        const el = event.target;
        const inputType = el.dataset.input;
        if (!inputType) return;

        switch (inputType) {
            case 'order-search':
                state.orderSearch = el.value;
                render(true);
                break;
            case 'cart-note': {
                const maMon = Number(el.dataset.monId);
                const c = state.cart.find((x) => x.ma_mon === maMon);
                if (c) c.ghi_chu_che_bien = el.value;
                break;
            }
            case 'cashier-table-search':
                state.cashierTableSearch = el.value;
                render(true);
                break;
            case 'pos-promo':
                state.cashierPromoInput = el.value.toUpperCase();
                break;
            case 'pos-pay-amount': {
                state.cashierPayAmount = el.value;
                state.cashierCashReceived = el.value;
                const cashEl = document.getElementById('pos-cash-received');
                if (cashEl) cashEl.value = el.value;
                break;
            }
            case 'pos-cash-received':
                state.cashierCashReceived = el.value;
                render(true);
                break;
            case 'close-shift-actual':
                state.cashierActualShiftCash = el.value;
                render(true);
                break;
            case 'inv-search':
                state.invSearch = el.value;
                render(true);
                break;
            case 'stocktake-actual':
                state.invStocktakeDraft[el.dataset.nlId] = el.value;
                render(true);
                break;
            case 'mgr-report-from':
                state.mgrReportFrom = el.value;
                render(true);
                break;
            case 'mgr-report-to':
                state.mgrReportTo = el.value;
                render(true);
                break;
            case 'mgr-menu-search':
                state.mgrMenuSearch = el.value;
                render(true);
                break;
            case 'audit-search':
                state.mgrAuditSearch = el.value;
                render(true);
                break;
            default:
                break;
        }
    });

    // Global Event Delegation (submit)
    document.addEventListener('submit', (event) => {
        const form = event.target.closest('form[data-form]');
        if (form) {
            handleFormSubmit(form, event);
        }
    });

    // Keyboard shortcuts: Esc closes modal/drawer, F2/F4/F8 for Cashier POS
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
            if (document.getElementById('modal-root')?.innerHTML.trim()) {
                closeModal();
            } else if (document.getElementById('drawer-root')?.innerHTML.trim()) {
                state.drawerOpen = false;
                closeDrawer();
            } else if (state.bellOpen) {
                state.bellOpen = false;
                render();
            }
            return;
        }

        if (state.route === 'cashier' && state.cashierTab === 'pos') {
            if (event.key === 'F2') {
                event.preventDefault();
                document.getElementById('cashier-table-search')?.focus();
            } else if (event.key === 'F4') {
                event.preventDefault();
                state.cashierPayMethod = PHUONG_THUC_TT.TIEN_MAT;
                render(true);
            } else if (event.key === 'F8') {
                event.preventDefault();
                state.cashierPayMethod = PHUONG_THUC_TT.VIETQR;
                const ws = billingShiftService.getCashierWorkspaceData();
                const bill = ws.activeBills.find((b) => b.ban.ma_ban === Number(state.cashierSelectedBanId));
                if (bill?.openInvoice) {
                    billingShiftService.initiateVietQrPayment(bill.openInvoice.ma_hoa_don);
                }
                render(true);
            }
        }
    });
}

window.__biaHoiApp = { state, render };
bootstrap();
