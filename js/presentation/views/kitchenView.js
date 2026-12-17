/**
 * Mục 3.7.3: Màn hình KDS — Bếp & Quầy bar (UC-5: BR-06..BR-09, BR-17).
 * Giao diện tương phản cao tối ưu Tablet (1024x768), xếp hàng FIFO, chuyển chế độ Phiếu bàn <-> Gom nhóm món.
 */
import {
    KHU_CHE_BIEN,
    TRANG_THAI_MON,
    TRANG_THAI_MON_META,
    TRANG_THAI_PHUC_VU,
    TRANG_THAI_TON_META
} from '../../domain/enums.js';
import { formatTimeHM, formatQty, formatDateVN } from '../../domain/rules.js';
import { icons } from '../components/icons.js';
import { escapeHtml, renderBadge, renderEmptyState } from '../components/uiPrimitives.js';

function minutesSince(isoStr) {
    const mins = Math.max(0, Math.floor((Date.now() - new Date(isoStr).getTime()) / 60000));
    return `${mins} phút`;
}

export function renderKitchenView({
    kdsData,
    zoneStockCheck = [],
    zoneFilter = 'Bep',
    displayMode = 'tickets', // 'tickets' | 'grouped' | 'undo' | 'stock-status' | 'shift-check'
    isManager = false
}) {
    const { queue, ticketsByTable, groupedByDish, recentlyDone, menuInZone } = kdsData;
    const choLamCount = queue.filter((i) => i.trang_thai_mon === TRANG_THAI_MON.CHO_LAM).length;
    const dangLamCount = queue.filter((i) => i.trang_thai_mon === TRANG_THAI_MON.DANG_LAM).length;

    return `
    <div class="space-y-4">
        <!-- Header & Zone Selector -->
        <div class="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div>
                <h1 class="text-xl font-extrabold text-navy">Màn hình Chế biến KDS (Bếp &amp; Quầy Bar)</h1>
                <p class="text-xs sm:text-sm text-slate-500">
                    Sắp xếp FIFO theo thời gian gọi (BR-07). Bấm <strong>Báo xong</strong> sẽ tự động trừ tồn kho theo định lượng (BR-17).
                </p>
            </div>

            <div class="flex flex-wrap items-center gap-2">
                ${
                    isManager
                        ? `
                    <button
                        type="button"
                        data-action="kds-zone"
                        data-zone="${KHU_CHE_BIEN.BEP}"
                        class="touch-target rounded-xl border px-3.5 py-2 text-xs font-bold cursor-pointer ${
                            zoneFilter === KHU_CHE_BIEN.BEP ? 'bg-navy text-white border-navy' : 'bg-white text-slate-700 border-line hover:bg-slate-50'
                        }"
                    >
                        Khu Bếp (Đồ nhắm/Món)
                    </button>
                    <button
                        type="button"
                        data-action="kds-zone"
                        data-zone="${KHU_CHE_BIEN.QUAY_BAR}"
                        class="touch-target rounded-xl border px-3.5 py-2 text-xs font-bold cursor-pointer ${
                            zoneFilter === KHU_CHE_BIEN.QUAY_BAR ? 'bg-navy text-white border-navy' : 'bg-white text-slate-700 border-line hover:bg-slate-50'
                        }"
                    >
                        Quầy Bar (Bia hơi/Đồ uống)
                    </button>
                    <button
                        type="button"
                        data-action="kds-zone"
                        data-zone="ALL"
                        class="touch-target rounded-xl border px-3.5 py-2 text-xs font-bold cursor-pointer ${
                            zoneFilter === 'ALL' ? 'bg-navy text-white border-navy' : 'bg-white text-slate-700 border-line hover:bg-slate-50'
                        }"
                    >
                        Tất cả khu
                    </button>`
                        : `<div class="inline-flex items-center gap-2 rounded-xl border border-navy/20 bg-navy-soft px-3.5 py-2 text-xs font-extrabold text-navy">
                            ${icons.shield('w-4 h-4')}
                            <span>Khóa khu phân công (BR-06): ${zoneFilter === KHU_CHE_BIEN.QUAY_BAR ? 'Quầy Bar (Bia hơi / Đồ uống)' : 'Khu Bếp (Đồ nhắm / Món)'}</span>
                        </div>`
                }
            </div>
        </div>

        <!-- Mode Tabs & Live Queue Counters -->
        <div class="rounded-2xl border border-line bg-white p-3 flex flex-wrap items-center justify-between gap-3 shadow-sm">
            <div class="flex flex-wrap items-center gap-2">
                <button type="button" data-action="kds-mode" data-mode="tickets" class="touch-target rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer ${displayMode === 'tickets' ? 'bg-amberbrand text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}">
                    Phiếu theo bàn (${ticketsByTable.length})
                </button>
                <button type="button" data-action="kds-mode" data-mode="grouped" class="touch-target rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer ${displayMode === 'grouped' ? 'bg-amberbrand text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}">
                    Gom nhóm theo món (${groupedByDish.length})
                </button>
                <button type="button" data-action="kds-mode" data-mode="undo" class="touch-target rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer ${displayMode === 'undo' ? 'bg-amberbrand text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}">
                    Vừa xong / Hoàn tác (${recentlyDone.length})
                </button>
                <button type="button" data-action="kds-mode" data-mode="stock-status" class="touch-target rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer ${displayMode === 'stock-status' ? 'bg-amberbrand text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}">
                    Báo hết món (${menuInZone.filter((m) => m.trang_thai_phuc_vu === TRANG_THAI_PHUC_VU.TAM_HET).length})
                </button>
                <button type="button" data-action="kds-mode" data-mode="shift-check" class="touch-target rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer ${displayMode === 'shift-check' ? 'bg-amberbrand text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}">
                    Kiểm tra đầu ca (${zoneStockCheck.length})
                </button>
            </div>

            <div class="flex items-center gap-3 text-xs font-bold tabular-nums">
                <span class="rounded-lg bg-blue-50 border border-blue-200 px-2.5 py-1.5 text-blue-800">Chờ làm: ${choLamCount}</span>
                <span class="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-amber-800">Đang làm: ${dangLamCount}</span>
            </div>
        </div>

        <!-- Mode Content -->
        ${
            displayMode === 'tickets'
                ? ticketsByTable.length === 0
                    ? renderEmptyState({
                          title: 'Hàng đợi chế biến đang trống',
                          description: 'Tất cả món trong khu vực đã được hoàn tất. Món mới từ Phục vụ sẽ xuất hiện tại đây.',
                          iconHtml: icons.flame('w-7 h-7')
                      })
                    : `<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                        ${ticketsByTable
                            .map((ticket) => {
                                return `
                                <article class="rounded-2xl border-2 ${ticket.has_remake ? 'border-rose-500 bg-rose-50/30' : 'border-line bg-white'} shadow-sm overflow-hidden flex flex-col">
                                    <div class="px-4 py-3 flex items-center justify-between gap-2 ${ticket.has_remake ? 'bg-rose-600 text-white' : 'bg-navy text-white'}">
                                        <div>
                                            <div class="flex items-center gap-2">
                                                <span class="text-base font-extrabold">Bàn ${escapeHtml(ticket.so_ban)}</span>
                                                ${ticket.has_remake ? '<span class="rounded bg-white px-1.5 py-0.5 text-[10px] font-extrabold text-rose-700">ƯU TIÊN LÀM LẠI</span>' : ''}
                                            </div>
                                            <p class="text-[11px] opacity-85 tabular-nums">Đơn #${ticket.ma_don} · Gọi lúc ${escapeHtml(formatTimeHM(ticket.oldest_time))}</p>
                                        </div>
                                        <span class="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 text-xs font-bold tabular-nums">
                                            ${icons.clock('w-3.5 h-3.5')}
                                            ${escapeHtml(minutesSince(ticket.oldest_time))}
                                        </span>
                                    </div>

                                    <div class="p-3.5 divide-y divide-slate-100 flex-1 space-y-2.5">
                                        ${ticket.items
                                            .map((ct) => {
                                                const meta = TRANG_THAI_MON_META[ct.trang_thai_mon];
                                                const isQuickBar = ct.khu_che_bien === KHU_CHE_BIEN.QUAY_BAR && ct.trang_thai_mon === TRANG_THAI_MON.CHO_LAM;
                                                return `
                                                <div class="pt-2.5 first:pt-0 space-y-2">
                                                    <div class="flex items-start justify-between gap-2">
                                                        <div class="min-w-0">
                                                            <div class="text-base font-extrabold text-slate-900 leading-snug tabular-nums">
                                                                <span class="text-amberbrand-dark">${ct.so_luong}×</span> ${escapeHtml(ct.mon_an?.ten_mon || 'Món')}
                                                            </div>
                                                            <div class="mt-1 flex flex-wrap items-center gap-1.5">
                                                                ${renderBadge(meta)}
                                                                ${ct.da_nhac_bep ? '<span class="rounded bg-amberbrand px-1.5 py-0.5 text-[10px] font-extrabold text-white">PHỤC VỤ GIỤC MÓN</span>' : ''}
                                                                <span class="text-[11px] text-slate-400 tabular-nums">${escapeHtml(formatTimeHM(ct.thoi_gian_dat))}</span>
                                                            </div>
                                                            ${
                                                                ct.ghi_chu_che_bien
                                                                    ? `<p class="mt-1.5 rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1 text-xs font-semibold text-amber-900">Ghi chú: ${escapeHtml(ct.ghi_chu_che_bien)}</p>`
                                                                    : ''
                                                            }
                                                        </div>
                                                    </div>

                                                    <div class="flex items-center gap-2">
                                                        ${
                                                            ct.trang_thai_mon === TRANG_THAI_MON.CHO_LAM
                                                                ? `<button type="button" data-action="kds-start" data-detail-id="${ct.ma_chi_tiet}" class="touch-target flex-1 rounded-xl bg-navy px-3 py-2 text-xs font-bold text-white hover:bg-navy-dark cursor-pointer">
                                                                    Bắt đầu làm
                                                                </button>`
                                                                : ''
                                                        }
                                                        <button type="button" data-action="kds-complete" data-detail-id="${ct.ma_chi_tiet}" class="touch-target flex-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer">
                                                            ${isQuickBar ? 'Rót xong / Giao ngay' : 'Báo xong'}
                                                        </button>
                                                        <button type="button" data-action="kds-out-of-stock" data-mon-id="${ct.ma_mon}" title="Báo tạm hết món này" class="touch-target rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer">
                                                            Hết món
                                                        </button>
                                                    </div>
                                                </div>`;
                                            })
                                            .join('')}
                                    </div>
                                    ${
                                        ticket.items.length > 1
                                            ? `<div class="border-t border-line bg-slate-50 px-3.5 py-2.5 flex items-center gap-2">
                                                ${
                                                    ticket.items.some((i) => i.trang_thai_mon === TRANG_THAI_MON.CHO_LAM)
                                                        ? `<button type="button" data-action="kds-start-batch" data-ids="${ticket.items.filter((i) => i.trang_thai_mon === TRANG_THAI_MON.CHO_LAM).map((i) => i.ma_chi_tiet).join(',')}" class="touch-target flex-1 rounded-lg border border-navy bg-white px-2.5 py-1.5 text-xs font-bold text-navy hover:bg-navy-soft cursor-pointer">
                                                            Bắt đầu cả phiếu
                                                        </button>`
                                                        : ''
                                                }
                                                <button type="button" data-action="kds-complete-batch" data-ids="${ticket.items.map((i) => i.ma_chi_tiet).join(',')}" class="touch-target flex-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer">
                                                    Xong cả phiếu (${ticket.items.length})
                                                </button>
                                            </div>`
                                            : ''
                                    }
                                </article>`;
                            })
                            .join('')}
                    </div>`
                : displayMode === 'grouped'
                  ? groupedByDish.length === 0
                      ? renderEmptyState({ title: 'Không có món đang chờ', description: 'Hàng đợi gom nhóm theo món hiện đang trống.' })
                      : `<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                            ${groupedByDish
                                .map(
                                    (g) => `
                                <div class="rounded-2xl border ${g.has_remake ? 'border-rose-400 bg-rose-50/30' : 'border-line bg-white'} p-4 shadow-sm space-y-3">
                                    <div class="flex items-start justify-between gap-2">
                                        <div>
                                            <h3 class="text-base font-extrabold text-navy">${escapeHtml(g.ten_mon)}</h3>
                                            ${g.ghi_chu_che_bien ? `<p class="text-xs font-semibold text-amber-800 mt-0.5">Lưu ý: ${escapeHtml(g.ghi_chu_che_bien)}</p>` : ''}
                                        </div>
                                        <span class="rounded-xl bg-amberbrand px-3 py-1.5 text-sm font-extrabold text-white tabular-nums">Tổng ${g.tong_so_luong}</span>
                                    </div>
                                    <div class="space-y-1.5 border-t border-slate-100 pt-2.5">
                                        ${g.lines
                                            .map(
                                                (l) => `
                                            <div class="flex items-center justify-between gap-2 text-xs">
                                                <span class="font-semibold text-slate-700 tabular-nums">Bàn ${escapeHtml(l.so_ban)} · ${l.so_luong} phần (${escapeHtml(formatTimeHM(l.thoi_gian_dat))})</span>
                                                <button type="button" data-action="kds-complete" data-detail-id="${l.ma_chi_tiet}" class="touch-target rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer">
                                                    Báo xong
                                                </button>
                                            </div>`
                                            )
                                            .join('')}
                                    </div>
                                    ${
                                        g.lines.length > 1
                                            ? `<div class="pt-1 flex gap-2">
                                                ${
                                                    g.lines.some((l) => l.trang_thai_mon === TRANG_THAI_MON.CHO_LAM)
                                                        ? `<button type="button" data-action="kds-start-batch" data-ids="${g.lines.filter((l) => l.trang_thai_mon === TRANG_THAI_MON.CHO_LAM).map((l) => l.ma_chi_tiet).join(',')}" class="touch-target flex-1 rounded-xl border border-navy bg-white px-3 py-2 text-xs font-bold text-navy hover:bg-navy-soft cursor-pointer">
                                                            Bắt đầu tất cả
                                                        </button>`
                                                        : ''
                                                }
                                                <button type="button" data-action="kds-complete-batch" data-ids="${g.lines.map((l) => l.ma_chi_tiet).join(',')}" class="touch-target flex-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer">
                                                    Xong tất cả (${g.tong_so_luong})
                                                </button>
                                            </div>`
                                            : ''
                                    }
                                </div>`
                                )
                                .join('')}
                        </div>`
                  : displayMode === 'undo'
                    ? recentlyDone.length === 0
                        ? renderEmptyState({ title: 'Chưa có món vừa hoàn tất', description: 'Các món mới báo xong (chưa mang ra bàn) sẽ hiển thị ở đây để hoàn tác nếu cần (BR-08).' })
                        : `<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                            ${recentlyDone
                                .map(
                                    (ct) => `
                                <div class="rounded-2xl border border-teal-200 bg-white p-4 shadow-sm flex items-center justify-between gap-3">
                                    <div>
                                        <p class="text-sm font-extrabold text-navy tabular-nums">Bàn ${escapeHtml(ct.so_ban)} · ${ct.so_luong}× ${escapeHtml(ct.mon_an?.ten_mon || 'Món')}</p>
                                        <p class="text-xs text-slate-500 mt-0.5 tabular-nums">Xong lúc ${escapeHtml(formatTimeHM(ct.thoi_gian_hoan_tat))}</p>
                                    </div>
                                    <button type="button" data-action="kds-undo" data-detail-id="${ct.ma_chi_tiet}" class="touch-target rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100 cursor-pointer">
                                        Hoàn tác
                                    </button>
                                </div>`
                                )
                                .join('')}
                        </div>`
                    : displayMode === 'stock-status'
                      ? `<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                            ${menuInZone
                                .map((m) => {
                                    const isOut = m.trang_thai_phuc_vu === TRANG_THAI_PHUC_VU.TAM_HET;
                                    return `
                                    <div class="rounded-2xl border ${isOut ? 'border-rose-300 bg-rose-50/50' : 'border-line bg-white'} p-4 flex items-center justify-between gap-3 shadow-sm">
                                        <div class="min-w-0">
                                            <p class="text-sm font-bold text-slate-900 truncate">${escapeHtml(m.ten_mon)}</p>
                                            <p class="text-xs text-slate-500">${isOut ? 'Đang khóa nút gọi trên máy Phục vụ' : 'Đang phục vụ bình thường'}</p>
                                        </div>
                                        ${
                                            isOut
                                                ? `<button type="button" data-action="kds-restore-dish" data-mon-id="${m.ma_mon}" class="touch-target rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer">
                                                    Mở bán lại
                                                </button>`
                                                : `<button type="button" data-action="kds-out-of-stock" data-mon-id="${m.ma_mon}" class="touch-target rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer">
                                                    Báo tạm hết
                                                </button>`
                                        }
                                    </div>`;
                                })
                                .join('')}
                        </div>`
                      : `<section class="rounded-2xl border border-line bg-white p-5 shadow-sm space-y-3">
                            <div>
                                <h2 class="text-sm font-extrabold text-navy">Kiểm tra nguyên liệu &amp; bia tươi đầu ca (1.2.3)</h2>
                                <p class="text-xs text-slate-500">Kiểm tra lượng tồn hiện tại, hạn sử dụng và chủ động báo tạm hết các món thiếu nguyên liệu.</p>
                            </div>
                            <div class="overflow-x-auto">
                                <table class="w-full text-left text-xs">
                                    <thead class="border-b border-line text-slate-500">
                                        <tr>
                                            <th class="py-2 pr-2 font-semibold">Nguyên liệu</th>
                                            <th class="py-2 px-2 text-right font-semibold">Tồn hiện tại</th>
                                            <th class="py-2 px-2 font-semibold">Hạn SD</th>
                                            <th class="py-2 px-2 font-semibold">Trạng thái</th>
                                            <th class="py-2 pl-2 font-semibold">Món sử dụng nguyên liệu</th>
                                        </tr>
                                    </thead>
                                    <tbody class="divide-y divide-slate-100">
                                        ${zoneStockCheck
                                            .map(
                                                (nl) => `
                                            <tr>
                                                <td class="py-2.5 pr-2 font-bold text-slate-900">${escapeHtml(nl.ten_nguyen_lieu)}</td>
                                                <td class="py-2.5 px-2 text-right font-extrabold tabular-nums text-navy">${escapeHtml(formatQty(nl.so_luong_ton))} ${escapeHtml(nl.don_vi_tinh_chuan)}</td>
                                                <td class="py-2.5 px-2 tabular-nums ${nl.expiryInfo?.expired ? 'text-rose-700 font-bold' : nl.expiryInfo?.expiringSoon ? 'text-amber-700 font-bold' : 'text-slate-600'}">
                                                    ${escapeHtml(formatDateVN(nl.han_su_dung_gan_nhat))}
                                                    ${nl.expiryInfo?.expired ? ' (Quá hạn)' : nl.expiryInfo?.expiringSoon ? ' (Sắp hết hạn)' : ''}
                                                </td>
                                                <td class="py-2.5 px-2">${renderBadge(TRANG_THAI_TON_META[nl.trang_thai_ton])}</td>
                                                <td class="py-2.5 pl-2">
                                                    <div class="flex flex-wrap gap-1.5">
                                                        ${nl.affectedDishes
                                                            .map((d) => {
                                                                const isOut = d.trang_thai_phuc_vu === TRANG_THAI_PHUC_VU.TAM_HET;
                                                                return isOut
                                                                    ? `<span class="inline-flex items-center gap-1 rounded-lg bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700">${escapeHtml(d.ten_mon)} (Tạm hết)</span>`
                                                                    : `<button type="button" data-action="kds-out-of-stock" data-mon-id="${d.ma_mon}" class="rounded-lg border border-line bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-navy hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 cursor-pointer">${escapeHtml(d.ten_mon)} · Báo hết</button>`;
                                                            })
                                                            .join('')}
                                                    </div>
                                                </td>
                                            </tr>`
                                            )
                                            .join('')}
                                    </tbody>
                                </table>
                            </div>
                        </section>`
        }
    </div>
    `;
}
