/**
 * Tầng 4 (Presentation — Shell): Khung điều hướng toàn cục (Topbar #1B365D,
 * Sidebar Desktop/Tablet, Bottom Bar Mobile, Demo Role Switcher, Offline Toggle, Bell).
 */
import { VAI_TRO, VAI_TRO_META, ROUTE_PERMISSIONS } from '../../domain/enums.js';
import { formatTimeHM } from '../../domain/rules.js';
import { icons } from './icons.js';
import { escapeHtml, renderBadge } from './uiPrimitives.js';

const NAV_ITEMS = [
    { id: 'table-map', label: 'Sơ đồ bàn', icon: () => icons.grid('w-5 h-5') },
    { id: 'order', label: 'Gọi món', icon: () => icons.utensils('w-5 h-5') },
    { id: 'kitchen', label: 'Bếp & Bar', icon: () => icons.flame('w-5 h-5') },
    { id: 'cashier', label: 'Thu ngân', icon: () => icons.receipt('w-5 h-5') },
    { id: 'inventory', label: 'Kho hàng', icon: () => icons.boxes('w-5 h-5') },
    { id: 'manager', label: 'Quản trị', icon: () => icons.chart('w-5 h-5') }
];

export function renderAppShell({
    user,
    activeRoute,
    demoAccounts,
    isOffline,
    offlineCount,
    notifications,
    bellOpen,
    mainContentHtml
}) {
    const allowedNav = NAV_ITEMS.filter((item) => {
        const roles = ROUTE_PERMISSIONS[item.id] || [];
        return roles.includes(user.vai_tro);
    });
    const mobileNav = allowedNav.slice(0, 5);
    const roleMeta = VAI_TRO_META[user.vai_tro] || VAI_TRO_META[VAI_TRO.PHUC_VU];
    const unreadCount = notifications.filter((n) => !n.da_doc).length;

    return `
    <div class="min-h-screen flex flex-col bg-canvas">
        <!-- Global Topbar -->
        <header class="sticky top-0 z-30 bg-navy text-white border-b border-navy-dark shadow-sm">
            <div class="flex items-center justify-between gap-2 px-3 sm:px-5 h-14">
                <!-- Left: Brand & Role -->
                <div class="flex items-center gap-2.5 min-w-0">
                    <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amberbrand text-white shadow-sm">
                        ${icons.beer('w-5 h-5')}
                    </div>
                    <div class="min-w-0">
                        <div class="flex items-center gap-2">
                            <span class="font-bold tracking-tight text-sm sm:text-base truncate" translate="no">Bia Hơi POS</span>
                            <span class="hidden md:inline-flex items-center rounded-md bg-navy-light px-2 py-0.5 text-[11px] font-medium text-blue-100">
                                ${escapeHtml(roleMeta.short)}
                            </span>
                        </div>
                        <p class="text-[11px] text-blue-200 truncate hidden sm:block">
                            ${escapeHtml(user.ho_ten)} · ${escapeHtml(user.khu_vuc_phu_trach || roleMeta.label)}
                        </p>
                    </div>
                </div>

                <!-- Right: Demo Switcher, Offline Toggle, Bell, Reset, Logout -->
                <div class="flex items-center gap-1.5 sm:gap-2 shrink-0">
                    <!-- Demo Role Switcher -->
                    <label for="demo-role-select" class="sr-only">Chuyển nhanh vai trò demo</label>
                    <select
                        id="demo-role-select"
                        data-action="switch-demo-role"
                        aria-label="Chuyển nhanh vai trò demo"
                        class="h-9 max-w-[92px] sm:max-w-[185px] rounded-lg border border-blue-400/30 bg-navy-dark px-2 sm:px-2.5 text-xs font-medium text-white hover:bg-navy-light cursor-pointer"
                    >
                        ${demoAccounts
                            .map((acc) => {
                                const rm = VAI_TRO_META[acc.vai_tro];
                                return `<option value="${escapeHtml(acc.so_dien_thoai)}" ${acc.ma_nhan_vien === user.ma_nhan_vien ? 'selected' : ''}>
                                    ${escapeHtml(rm?.short || acc.vai_tro)} — ${escapeHtml(acc.ho_ten)}
                                </option>`;
                            })
                            .join('')}
                    </select>

                    <!-- Online / Offline Mode Toggle -->
                    <button
                        type="button"
                        data-action="toggle-offline-mode"
                        aria-label="${isOffline ? 'Đang chế độ Mạng yếu, nhấn để bật lại Online' : 'Đang Online, nhấn để giả lập Mạng yếu'}"
                        class="h-9 inline-flex items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold btn-transition cursor-pointer ${
                            isOffline
                                ? 'border-amber-400 bg-amberbrand text-white'
                                : 'border-emerald-400/40 bg-emerald-600/20 text-emerald-100 hover:bg-emerald-600/35'
                        }"
                    >
                        ${isOffline ? icons.wifiOff('w-4 h-4') : icons.wifi('w-4 h-4')}
                        <span class="hidden sm:inline">${isOffline ? 'Mạng yếu' : 'Online'}</span>
                        ${
                            offlineCount > 0
                                ? `<span class="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-white px-1 text-[11px] font-bold text-amberbrand-dark tabular-nums">${offlineCount}</span>`
                                : ''
                        }
                    </button>

                    <!-- Notification Bell -->
                    <div class="relative">
                        <button
                            type="button"
                            data-action="toggle-bell"
                            aria-label="Thông báo thời gian thực"
                            aria-expanded="${bellOpen ? 'true' : 'false'}"
                            class="relative h-9 w-9 inline-flex items-center justify-center rounded-lg border border-blue-400/30 bg-navy-light/50 text-white hover:bg-navy-light cursor-pointer"
                        >
                            ${icons.bell('w-4 h-4')}
                            ${
                                unreadCount > 0
                                    ? `<span class="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amberbrand px-1 text-[10px] font-bold text-white tabular-nums">${unreadCount}</span>`
                                    : ''
                            }
                        </button>
                        ${
                            bellOpen
                                ? `
                            <div class="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl border border-line bg-white text-slate-900 shadow-xl z-50 overflow-hidden">
                                <div class="flex items-center justify-between border-b border-line bg-slate-50 px-4 py-2.5">
                                    <span class="text-xs font-bold text-navy">Thông báo hệ thống</span>
                                    <button type="button" data-action="mark-notifications-read" class="text-xs font-semibold text-amberbrand hover:text-amberbrand-hover cursor-pointer">
                                        Đánh dấu đã đọc
                                    </button>
                                </div>
                                <div class="max-h-80 overflow-y-auto divide-y divide-slate-100">
                                    ${
                                        notifications.length === 0
                                            ? '<p class="px-4 py-6 text-center text-xs text-slate-500">Chưa có thông báo nào.</p>'
                                            : notifications
                                                  .slice(0, 12)
                                                  .map(
                                                      (n) => `
                                                <div class="px-4 py-2.5 ${n.da_doc ? 'bg-white' : 'bg-amber-50/40'}">
                                                    <div class="flex items-center justify-between gap-2">
                                                        <span class="text-xs font-semibold text-slate-900 truncate">${escapeHtml(n.tieu_de)}</span>
                                                        <span class="text-[11px] text-slate-400 shrink-0 tabular-nums">${escapeHtml(formatTimeHM(n.thoi_gian))}</span>
                                                    </div>
                                                    <p class="mt-0.5 text-xs text-slate-600">${escapeHtml(n.noi_dung)}</p>
                                                </div>`
                                                  )
                                                  .join('')
                                    }
                                </div>
                            </div>`
                                : ''
                        }
                    </div>

                    <!-- Reset Seed Data -->
                    <button
                        type="button"
                        data-action="confirm-reset-seed"
                        title="Khôi phục dữ liệu mẫu"
                        aria-label="Khôi phục dữ liệu mẫu"
                        class="h-9 inline-flex items-center gap-1.5 rounded-lg border border-blue-400/30 bg-navy-light/40 px-2.5 text-xs font-medium text-blue-100 hover:bg-navy-light cursor-pointer"
                    >
                        ${icons.refresh('w-4 h-4')}
                        <span class="hidden xl:inline">Reset mẫu</span>
                    </button>

                    <!-- Logout -->
                    <button
                        type="button"
                        data-action="logout"
                        title="Đăng xuất"
                        aria-label="Đăng xuất khỏi tài khoản"
                        class="h-9 inline-flex items-center gap-1 rounded-lg border border-blue-400/30 bg-navy-dark/70 px-2.5 text-xs font-medium text-blue-100 hover:bg-rose-600 hover:border-rose-500 hover:text-white cursor-pointer"
                    >
                        ${icons.logout('w-4 h-4')}
                    </button>
                </div>
            </div>
        </header>

        <!-- Offline Banner -->
        ${
            isOffline
                ? `<div class="bg-amberbrand text-white px-4 py-2 text-xs font-medium flex flex-wrap items-center justify-between gap-2">
                    <div class="flex items-center gap-2">
                        ${icons.wifiOff('w-4 h-4')}
                        <span>Chế độ Mạng yếu (Offline): Đơn gọi món sẽ được lưu vào hàng đợi IndexedDB kèm Idempotency Key (${offlineCount} đơn chờ).</span>
                    </div>
                    <div class="flex items-center gap-2">
                        <button type="button" data-action="open-offline-queue-modal" class="rounded-md bg-white/20 px-2.5 py-1 text-xs font-semibold hover:bg-white/30 cursor-pointer">
                            Xem hàng đợi (${offlineCount})
                        </button>
                        <button type="button" data-action="toggle-offline-mode" class="rounded-md bg-white/20 px-2.5 py-1 text-xs font-semibold hover:bg-white/30 cursor-pointer">
                            Bật lại Online &amp; Đồng bộ
                        </button>
                    </div>
                </div>`
                : ''
        }

        <div class="flex-1 flex min-w-0">
            <!-- Desktop Left Sidebar -->
            <aside class="hidden lg:flex lg:w-56 lg:flex-col border-r border-line bg-white shrink-0">
                <nav aria-label="Điều hướng chính" class="flex-1 p-3 space-y-1">
                    ${allowedNav
                        .map((item) => {
                            const active = item.id === activeRoute;
                            return `<button
                                type="button"
                                data-nav="${item.id}"
                                class="w-full touch-target flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold btn-transition cursor-pointer ${
                                    active
                                        ? 'bg-navy text-white shadow-sm'
                                        : 'text-slate-700 hover:bg-slate-100 hover:text-navy'
                                }"
                            >
                                ${item.icon()}
                                <span>${escapeHtml(item.label)}</span>
                            </button>`;
                        })
                        .join('')}
                </nav>
                <div class="p-3 border-t border-line bg-slate-50/70">
                    <div class="text-[11px] font-semibold text-slate-500">Tài khoản hiện tại</div>
                    <div class="mt-1 text-xs font-bold text-navy truncate">${escapeHtml(user.ho_ten)}</div>
                    <div class="mt-1">${renderBadge(roleMeta)}</div>
                </div>
            </aside>

            <!-- Main View Container -->
            <main id="main-content" class="flex-1 min-w-0 pb-20 lg:pb-6">
                <div id="view-root" class="mx-auto max-w-[1440px] p-3 sm:p-5">
                    ${mainContentHtml}
                </div>
            </main>
        </div>

        <!-- Mobile / Tablet Bottom Navigation -->
        <nav
            aria-label="Điều hướng di động"
            class="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-line bg-white/95 backdrop-blur-sm grid"
            style="grid-template-columns: repeat(${Math.max(1, mobileNav.length)}, minmax(0, 1fr));"
        >
            ${mobileNav
                .map((item) => {
                    const active = item.id === activeRoute;
                    return `<button
                        type="button"
                        data-nav="${item.id}"
                        class="touch-target flex flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-semibold cursor-pointer ${
                            active ? 'text-amberbrand-hover bg-amber-50/60' : 'text-slate-600 hover:text-navy'
                        }"
                    >
                        ${item.icon()}
                        <span class="truncate max-w-[72px]">${escapeHtml(item.label)}</span>
                    </button>`;
                })
                .join('')}
        </nav>
    </div>
    `;
}
