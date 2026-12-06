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
    LOAI_XUAT
} from '../domain/enums.js';
import { formatVND, requiresManagerApprovalToCancel } from '../domain/rules.js';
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
    printShiftReport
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
    cashierPromoInput: '',
    cashierActualShiftCash: '',
    // Inventory state
    invTab: 'stock',
    invSearch: '',
    invQuickImportNlId: null,
    // Manager state
    mgrTab: 'reports'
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
            return renderTableMapView({
                areas,
                tables,
                areaFilter: state.tableAreaFilter,
                statusFilter: state.tableStatusFilter
            });
        }
        case 'order': {
            const { tables } = tableOrderService.getAreasWithTables();
            const tableDetail = state.selectedTableId ? tableOrderService.getTableDetail(state.selectedTableId) : null;
            const menu = inventoryMenuService.listMenuWithRecipes({ includeInactive: false });
            return renderOrderView({
                tableDetail,
                allTables: tables,
                categories: menu.categories,
                menuItems: menu.items,
                categoryFilter: state.orderCategoryFilter,
                searchQuery: state.orderSearch,
                cart: state.cart,
                isOffline: offlineQueue.isOffline()
            });
        }
        case 'kitchen': {
            const kdsData = kitchenService.getQueueByZone(state.kdsZone);
            return renderKitchenView({
                kdsData,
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
                quickImportNlId: state.invQuickImportNlId
            });
        }
        case 'manager': {
            const analytics = inventoryMenuService.getDashboardAnalytics();
            const menuData = inventoryMenuService.listMenuWithRecipes({ includeInactive: true });
            const promos = billingShiftService.listPromos();
            const staffList = authAdminService.listStaff();
            return renderManagerView({
                analytics,
                menuData,
                promos,
                staffList,
                activeSubTab: state.mgrTab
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
                        ${menuData.categories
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
                closeModal();
                showToast({ title: 'Đã khôi phục dữ liệu mẫu', type: 'success' });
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
            case 'open-cart-drawer':
                state.drawerOpen = true;
                refreshOrderDrawer();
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
                tableOrderService.requestRemake(el.dataset.detailId, 'Yêu cầu làm lại từ bàn');
                showToast({ title: 'Đã đẩy món ưu tiên làm lại lên đầu KDS (BR-07)', type: 'warning' });
                render(true);
                return;
            case 'edit-sent-qty': {
                const detailId = Number(el.dataset.detailId);
                const curQty = Number(el.dataset.qty || 1);
                openModal({
                    title: 'Sửa số lượng món (Chờ làm)',
                    bodyHtml: `
                    <form data-form="edit-sent-qty" data-detail-id="${detailId}" class="space-y-3 text-xs">
                        <div>
                            <label for="edit-qty-input" class="block font-semibold text-slate-700 mb-1">Số lượng mới (&gt; 0)</label>
                            <input id="edit-qty-input" name="so_luong" type="number" min="1" required value="${curQty}" class="h-11 w-full rounded-xl border border-slate-300 px-3 text-sm font-bold tabular-nums" />
                        </div>
                        <div class="flex justify-end gap-2">
                            <button type="button" data-action="close-modal" class="touch-target rounded-xl border border-line px-4 py-2 font-bold text-slate-700 cursor-pointer">Hủy</button>
                            <button type="submit" class="touch-target rounded-xl bg-navy px-4 py-2 font-bold text-white cursor-pointer">Cập nhật</button>
                        </div>
                    </form>`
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
                state.kdsZone = el.dataset.zone;
                render(true);
                return;
            case 'kds-mode':
                state.kdsMode = el.dataset.mode;
                render(true);
                return;
            case 'kds-start':
                kitchenService.startItem(el.dataset.detailId);
                showToast({ title: 'Đã chuyển món sang Đang làm', type: 'info' });
                render(true);
                return;
            case 'kds-complete': {
                const res = kitchenService.completeItem(el.dataset.detailId, state.user.ma_nhan_vien);
                const ded = res.deductionSummary?.deducted || [];
                const msg =
                    ded.length > 0
                        ? `Trừ kho tự động (BR-17): ${ded.map((d) => `${d.ten_nguyen_lieu} -${d.so_luong_xuat} ${d.don_vi_tinh_chuan}`).join(', ')}`
                        : 'Đã báo Phục vụ mang món ra bàn.';
                showToast({ title: `Đã xong: ${res.mon?.ten_mon || 'Món'}`, message: msg, type: 'success' });
                render(true);
                return;
            }
            case 'kds-undo':
                kitchenService.undoCompleteItem(el.dataset.detailId);
                showToast({ title: 'Đã hoàn tác về Đang làm (BR-08)', type: 'warning' });
                render(true);
                return;
            case 'kds-out-of-stock': {
                const res = kitchenService.reportOutOfStock(el.dataset.monId, state.user.ma_nhan_vien);
                showToast({
                    title: `Đã báo Tạm hết: ${res.mon.ten_mon}`,
                    message: res.affectedTables.length ? `Đã hủy dòng Chờ làm ở bàn: ${res.affectedTables.join(', ')}` : 'Đã khóa nút gọi món trên máy Phục vụ.',
                    type: 'warning'
                });
                render(true);
                return;
            }
            case 'kds-restore-dish':
                kitchenService.restoreDishAvailable(el.dataset.monId);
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
                state.cashierCashReceived = String(inv.thanh_tien_cuoi);
                showToast({ title: `Đã lập hóa đơn tạm tính #${inv.ma_hoa_don}`, type: 'success' });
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
                    title: 'Điều chỉnh kiểm đồ chưa dùng trước chốt bill',
                    bodyHtml: `
                    <form data-form="adjust-unopened" data-detail-id="${detailId}" class="space-y-3 text-xs">
                        <div>
                            <label for="adj-qty" class="block font-semibold text-slate-700 mb-1">Số lượng thực dùng (0 = trả lại toàn bộ)</label>
                            <input id="adj-qty" name="so_luong" type="number" min="0" max="${curQty}" required value="${Math.max(0, curQty - 1)}" class="h-11 w-full rounded-xl border border-slate-300 px-3 text-sm font-bold tabular-nums" />
                        </div>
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
                state.cashierCashReceived = String(res.invoice.thanh_tien_cuoi);
                showToast({ title: `Đã áp mã ${res.promo?.ma_code || ''}`, type: 'success' });
                render(true);
                return;
            }
            case 'quick-promo': {
                state.cashierPromoInput = el.dataset.code;
                const res = billingShiftService.applyPromoCode(el.dataset.invoiceId, el.dataset.code);
                state.cashierCashReceived = String(res.invoice.thanh_tien_cuoi);
                showToast({ title: `Đã áp dụng mã ${el.dataset.code}`, type: 'success' });
                render(true);
                return;
            }
            case 'remove-promo': {
                const res = billingShiftService.applyPromoCode(el.dataset.invoiceId, '');
                state.cashierPromoInput = '';
                state.cashierCashReceived = String(res.invoice.thanh_tien_cuoi);
                showToast({ title: 'Đã gỡ mã khuyến mại', type: 'info' });
                render(true);
                return;
            }
            case 'select-pay-method': {
                state.cashierPayMethod = el.dataset.method;
                if (state.cashierPayMethod === PHUONG_THUC_TT.VIETQR && el.dataset.invoiceId) {
                    billingShiftService.initiateVietQrPayment(el.dataset.invoiceId);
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
                    staffId: state.user.ma_nhan_vien
                });
                state.cashierSelectedInvoiceId = null;
                state.cashierCashReceived = '';
                state.cashierPromoInput = '';
                showToast({
                    title: `Thanh toán Tiền mặt thành công — Bàn ${res.ban?.so_ban || ''}`,
                    message: `Tiền thừa trả khách: ${formatVND(res.tx.tien_thua)}. Bàn đã chuyển sang Chờ dọn (BR-15).`,
                    type: 'success'
                });
                render();
                return;
            }
            case 'generate-vietqr':
                billingShiftService.initiateVietQrPayment(el.dataset.invoiceId);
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
                state.cashierSelectedInvoiceId = null;
                state.cashierPromoInput = '';
                showToast({
                    title: `Webhook VietQR Thành công — Bàn ${res.ban?.so_ban || ''}`,
                    message: `Đã thu ${formatVND(tx.so_tien_thanh_toan)}, khóa bất biến hóa đơn #${tx.ma_hoa_don}.`,
                    type: 'success'
                });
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

            // Manager actions
            case 'mgr-tab':
                state.mgrTab = el.dataset.tab;
                render(true);
                return;
            case 'open-menu-modal':
                openMenuItemModal(el.dataset.monId || null);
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
            case 'approve-stocktake': {
                const approve = el.dataset.approve === 'true';
                inventoryMenuService.reviewStocktake({
                    maPhieuKiem: el.dataset.id,
                    managerId: state.user.ma_nhan_vien,
                    approve,
                    note: approve ? 'Quản lý đã kiểm tra và duyệt' : 'Yêu cầu kiểm đếm lại'
                });
                showToast({
                    title: approve ? 'Đã duyệt & điều chỉnh tồn kho' : 'Đã từ chối phiếu kiểm kho',
                    type: approve ? 'success' : 'warning'
                });
                render();
                return;
            }
            case 'approve-shift':
                billingShiftService.approveShiftDiscrepancy(el.dataset.id, state.user.ma_nhan_vien, 'Đã xác minh quỹ');
                showToast({ title: 'Đã phê duyệt chênh lệch và khóa ca (BR-32)', type: 'success' });
                render();
                return;
            case 'toggle-promo':
                billingShiftService.togglePromoStatus(el.dataset.id);
                showToast({ title: 'Đã cập nhật trạng thái khuyến mại', type: 'info' });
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
            case 'edit-sent-qty':
                tableOrderService.updateItemQuantity(form.dataset.detailId, fd.get('so_luong'));
                closeModal();
                showToast({ title: 'Đã cập nhật số lượng món', type: 'success' });
                render(true);
                return;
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
                state.cashierCashReceived = String(inv.thanh_tien_cuoi);
                closeModal();
                showToast({ title: `Đã lập hóa đơn tách #${inv.ma_hoa_don}`, type: 'success' });
                render(true);
                return;
            }
            case 'adjust-unopened':
                billingShiftService.adjustUnopenedItemBeforeCheckout(form.dataset.detailId, fd.get('so_luong'), state.user.ma_nhan_vien);
                closeModal();
                showToast({ title: 'Đã cập nhật kiểm đồ trước chốt bill', type: 'success' });
                render(true);
                return;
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
            case 'inventory-import':
                inventoryMenuService.createImportReceipt({
                    maNhaCungCap: fd.get('ma_nha_cung_cap'),
                    maNhanVien: state.user.ma_nhan_vien,
                    ghiChu: fd.get('ghi_chu'),
                    items: [
                        {
                            ma_nguyen_lieu: fd.get('ma_nguyen_lieu'),
                            so_luong_nhap: fd.get('so_luong_nhap'),
                            don_gia_nhap: fd.get('don_gia_nhap'),
                            han_su_dung: fd.get('han_su_dung'),
                            so_lo: fd.get('so_lo')
                        }
                    ]
                });
                state.invQuickImportNlId = null;
                showToast({ title: 'Đã lập phiếu nhập kho & quy đổi tồn chuẩn', type: 'success' });
                render();
                return;
            case 'inventory-export':
                inventoryMenuService.createManualExport({
                    maNhanVien: state.user.ma_nhan_vien,
                    loaiXuat: fd.get('loai_xuat') || LOAI_XUAT.XUAT_SU_DUNG,
                    lyDoXuat: fd.get('ly_do_xuat'),
                    items: [{ ma_nguyen_lieu: fd.get('ma_nguyen_lieu'), so_luong_xuat: fd.get('so_luong_xuat') }]
                });
                showToast({ title: 'Đã lập phiếu xuất kho thủ công', type: 'success' });
                render();
                return;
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
                showToast({
                    title: res.evaluation.requiresApproval
                        ? `Phiếu kiểm #${res.phieu.ma_phieu_kiem} lệch ${res.evaluation.maxDeviationPercent}% (>3%) — Chờ Quản lý duyệt`
                        : `Phiếu kiểm #${res.phieu.ma_phieu_kiem} đã điều chỉnh tự động`,
                    type: res.evaluation.requiresApproval ? 'warning' : 'success'
                });
                render();
                return;
            }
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
                        khu_che_bien: fd.get('khu_che_bien')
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
                    ma_code: fd.get('ma_code'),
                    ten_chuong_trinh: fd.get('ten_chuong_trinh'),
                    loai_giam_gia: fd.get('loai_giam_gia'),
                    gia_tri_giam: fd.get('gia_tri_giam'),
                    dieu_kien_toi_thieu: fd.get('dieu_kien_toi_thieu')
                });
                showToast({ title: 'Đã tạo mã khuyến mại mới', type: 'success' });
                render(true);
                return;
            case 'save-staff':
                authAdminService.saveStaff({
                    ho_ten: fd.get('ho_ten'),
                    so_dien_thoai: fd.get('so_dien_thoai'),
                    vai_tro: fd.get('vai_tro'),
                    khu_vuc_phu_trach: fd.get('khu_vuc_phu_trach')
                });
                showToast({ title: 'Đã tạo tài khoản nhân viên mới', type: 'success' });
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
        if (el.dataset.action === 'switch-demo-role') {
            const session = authAdminService.switchRoleDemo(el.value);
            applyUserContext(session);
            showToast({ title: `Chuyển vai trò: ${session.ho_ten}`, message: VAI_TRO_META[session.vai_tro]?.label, type: 'info' });
            render();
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
