/**
 * Tầng 4 (Presentation — Components): Hệ thống UI Primitives chuẩn shadcn/Tailwind
 * (Badge, KPI Card, EmptyState, Modal, Drawer, Toast, Print 80mm).
 */
import { icons } from './icons.js';
import { formatVND, formatQty, formatDateTimeVN, formatDateVN, formatTimeHM } from '../../domain/rules.js';

export function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export function renderBadge(meta, overrideLabel = null) {
    const label = overrideLabel || meta?.label || 'Không rõ';
    const badgeClass = meta?.badgeClass || 'bg-slate-100 text-slate-700 border-slate-200';
    const dotClass = meta?.dotClass || 'bg-slate-500';
    return `<span class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${badgeClass}">
        <span class="h-1.5 w-1.5 rounded-full ${dotClass}" aria-hidden="true"></span>
        <span>${escapeHtml(label)}</span>
    </span>`;
}

export function renderKpiCard({ title, value, subtitle = '', iconHtml = '', tone = 'navy' }) {
    const iconBg =
        tone === 'amber'
            ? 'bg-amber-50 text-amberbrand border-amber-200'
            : tone === 'emerald'
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : tone === 'rose'
                ? 'bg-rose-50 text-rose-700 border-rose-200'
                : 'bg-navy-soft text-navy border-blue-200';

    return `<div class="rounded-xl border border-line bg-surface p-4 shadow-sm">
        <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
                <p class="text-xs font-medium text-slate-500">${escapeHtml(title)}</p>
                <p class="mt-1 text-lg lg:text-xl xl:text-2xl font-bold tracking-tight text-slate-900 tabular-nums whitespace-nowrap">${escapeHtml(value)}</p>
                ${subtitle ? `<p class="mt-1 text-xs text-slate-500">${escapeHtml(subtitle)}</p>` : ''}
            </div>
            ${iconHtml ? `<div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ${iconBg}">${iconHtml}</div>` : ''}
        </div>
    </div>`;
}

export function renderEmptyState({ title, description, actionHtml = '', iconHtml = icons.grid('w-7 h-7') }) {
    return `<div class="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
        <div class="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">${iconHtml}</div>
        <h3 class="mt-3 text-base font-semibold text-slate-800">${escapeHtml(title)}</h3>
        <p class="mt-1 max-w-md text-sm text-slate-500">${escapeHtml(description)}</p>
        ${actionHtml ? `<div class="mt-4">${actionHtml}</div>` : ''}
    </div>`;
}

// Toast Manager
let toastSeq = 0;
export function showToast({ title, message = '', type = 'info', duration = 3800 }) {
    const root = document.getElementById('toast-root');
    if (!root) return;

    toastSeq += 1;
    const id = `toast-${toastSeq}`;
    const styleMap = {
        success: 'border-emerald-300 bg-white text-slate-900',
        warning: 'border-amber-300 bg-amber-50 text-amber-950',
        error: 'border-rose-300 bg-rose-50 text-rose-950',
        info: 'border-blue-200 bg-white text-slate-900'
    };
    const accentMap = {
        success: 'bg-emerald-500',
        warning: 'bg-amber-500',
        error: 'bg-rose-600',
        info: 'bg-navy'
    };

    const el = document.createElement('div');
    el.id = id;
    el.setAttribute('role', 'status');
    el.className = `toast-item pointer-events-auto relative overflow-hidden rounded-xl border px-4 py-3 shadow-lg ${styleMap[type] || styleMap.info}`;
    el.innerHTML = `
        <div class="absolute inset-y-0 left-0 w-1 ${accentMap[type] || accentMap.info}" aria-hidden="true"></div>
        <div class="flex items-start justify-between gap-2 pl-2">
            <div class="min-w-0">
                <p class="text-sm font-semibold leading-snug">${escapeHtml(title)}</p>
                ${message ? `<p class="mt-0.5 text-xs opacity-85 leading-relaxed">${escapeHtml(message)}</p>` : ''}
            </div>
            <button type="button" data-close-toast="${id}" aria-label="Đóng thông báo" class="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                ${icons.x('w-4 h-4')}
            </button>
        </div>
    `;
    root.appendChild(el);
    while (root.children.length > 2) {
        root.firstElementChild?.remove();
    }

    const dismiss = () => {
        if (el.parentNode) el.remove();
    };
    el.querySelector(`[data-close-toast="${id}"]`)?.addEventListener('click', dismiss);
    if (duration > 0) {
        setTimeout(dismiss, duration);
    }
}

// Accessible Modal Manager
let lastFocusedBeforeModal = null;
export function openModal({ title, subtitle = '', bodyHtml, footerHtml = '', maxWidth = 'max-w-lg', onMount = null }) {
    const root = document.getElementById('modal-root');
    if (!root) return;
    lastFocusedBeforeModal = document.activeElement;

    root.innerHTML = `
        <div class="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4" data-modal-backdrop="true">
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="modal-title"
                class="modal-panel dialog-scroll-contain w-full ${maxWidth} max-h-[90vh] flex flex-col rounded-2xl border border-line bg-white shadow-2xl overflow-hidden"
            >
                <div class="flex items-start justify-between gap-3 border-b border-line bg-slate-50/80 px-5 py-4">
                    <div class="min-w-0">
                        <h2 id="modal-title" class="text-lg font-bold text-navy truncate">${escapeHtml(title)}</h2>
                        ${subtitle ? `<p class="mt-0.5 text-xs text-slate-500">${escapeHtml(subtitle)}</p>` : ''}
                    </div>
                    <button
                        type="button"
                        data-action="close-modal"
                        aria-label="Đóng hộp thoại"
                        class="touch-target -mr-2 -mt-1 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-800"
                    >
                        ${icons.x('w-5 h-5')}
                    </button>
                </div>
                <div class="flex-1 overflow-y-auto px-5 py-4 dialog-scroll-contain">
                    ${bodyHtml}
                </div>
                ${footerHtml ? `<div class="border-t border-line bg-slate-50 px-5 py-3 flex flex-wrap items-center justify-end gap-2">${footerHtml}</div>` : ''}
            </div>
        </div>
    `;

    const firstInput = root.querySelector('input:not([type="hidden"]), select, textarea, button:not([data-action="close-modal"])');
    if (firstInput) firstInput.focus();
    if (typeof onMount === 'function') onMount(root);
}

export function closeModal() {
    const root = document.getElementById('modal-root');
    if (!root) return;
    root.innerHTML = '';
    if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === 'function') {
        lastFocusedBeforeModal.focus();
    }
    lastFocusedBeforeModal = null;
}

// Accessible Slide-over Drawer Manager
let lastFocusedBeforeDrawer = null;
export function openDrawer({ title, subtitle = '', bodyHtml, footerHtml = '', widthClass = 'max-w-md', onMount = null }) {
    const root = document.getElementById('drawer-root');
    if (!root) return;
    lastFocusedBeforeDrawer = document.activeElement;

    root.innerHTML = `
        <div class="fixed inset-0 bg-slate-900/45 flex justify-end" data-drawer-backdrop="true">
            <aside
                role="dialog"
                aria-modal="true"
                aria-labelledby="drawer-title"
                class="drawer-panel dialog-scroll-contain w-full ${widthClass} h-full flex flex-col bg-white border-l border-line shadow-2xl"
            >
                <div class="flex items-start justify-between gap-3 border-b border-line bg-navy px-5 py-4 text-white">
                    <div class="min-w-0">
                        <h2 id="drawer-title" class="text-base font-bold truncate">${escapeHtml(title)}</h2>
                        ${subtitle ? `<p class="mt-0.5 text-xs text-blue-100">${escapeHtml(subtitle)}</p>` : ''}
                    </div>
                    <button
                        type="button"
                        data-action="close-drawer"
                        aria-label="Đóng ngăn kéo"
                        class="touch-target -mr-2 -mt-1 flex items-center justify-center rounded-lg text-blue-100 hover:bg-navy-light hover:text-white"
                    >
                        ${icons.x('w-5 h-5')}
                    </button>
                </div>
                <div class="flex-1 overflow-y-auto p-4 sm:p-5 dialog-scroll-contain">
                    ${bodyHtml}
                </div>
                ${footerHtml ? `<div class="border-t border-line bg-slate-50 px-4 py-3">${footerHtml}</div>` : ''}
            </aside>
        </div>
    `;

    if (typeof onMount === 'function') onMount(root);
}

export function closeDrawer() {
    const root = document.getElementById('drawer-root');
    if (!root) return;
    root.innerHTML = '';
    if (lastFocusedBeforeDrawer && typeof lastFocusedBeforeDrawer.focus === 'function') {
        lastFocusedBeforeDrawer.focus();
    }
    lastFocusedBeforeDrawer = null;
}

// Print Templates (80mm thermal invoice, order ticket, inventory receipt & shift handover report)
export function printThermalInvoice(detail) {
    const printRoot = document.getElementById('print-area');
    if (!printRoot || !detail) return;
    const { invoice, order, ban, staff, waiter, promo, lines, successfulTxs = [], successTx, eInvoice } = detail;
    const txsToShow = successfulTxs.length > 0 ? successfulTxs : successTx ? [successTx] : [];

    printRoot.innerHTML = `
        <div class="receipt-80mm">
            <div style="text-align:center;">
                <div style="font-size:15px;font-weight:800;">NHÀ HÀNG BIA HƠI HÀ NỘI</div>
                <div>183 Hoàng Hoa Thám, Ba Đình, Hà Nội</div>
                <div>Hotline: 024 3845 3843</div>
            </div>
            <div class="receipt-divider"></div>
            <div style="text-align:center;font-weight:700;font-size:13px;">
                ${invoice.trang_thai_hoa_don === 'DaThanhToan' ? 'HÓA ĐƠN THANH TOÁN' : 'PHIẾU TẠM TÍNH'}
            </div>
            <div style="margin-top:4px;">
                <div>Số HĐ: <strong>#${invoice.ma_hoa_don}</strong> · Bàn: <strong>${escapeHtml(ban?.so_ban || '?')}</strong></div>
                <div>Giờ vào: ${escapeHtml(formatTimeHM(order?.thoi_gian_mo || invoice.thoi_gian_lap))} · Giờ ra: ${escapeHtml(formatDateTimeVN(order?.thoi_gian_dong || invoice.thoi_gian_lap))}</div>
                <div>Thu ngân: ${escapeHtml(staff?.ho_ten || 'Thu ngân')} · NV phục vụ: ${escapeHtml(waiter?.ho_ten || 'Phục vụ')}</div>
            </div>
            <div class="receipt-divider"></div>
            <table>
                <thead>
                    <tr style="border-bottom:1px solid #000;text-align:left;">
                        <th style="width:18px;">STT</th>
                        <th>Món</th>
                        <th style="text-align:center;">SL</th>
                        <th style="text-align:right;">Đ.Giá</th>
                        <th style="text-align:right;">T.Tiền</th>
                    </tr>
                </thead>
                <tbody>
                    ${lines
                        .map(
                            (l, idx) => `
                        <tr>
                            <td>${idx + 1}</td>
                            <td>${escapeHtml(l.mon_an?.ten_mon || 'Món')}</td>
                            <td style="text-align:center;">${l.so_luong}</td>
                            <td style="text-align:right;">${escapeHtml(formatVND(l.don_gia_ap_dung))}</td>
                            <td style="text-align:right;">${escapeHtml(formatVND(l.so_luong * l.don_gia_ap_dung))}</td>
                        </tr>`
                        )
                        .join('')}
                </tbody>
            </table>
            <div class="receipt-divider"></div>
            <table>
                <tr><td>Tổng tiền hàng:</td><td style="text-align:right;">${escapeHtml(formatVND(invoice.tong_tien_hang))}</td></tr>
                ${
                    invoice.tien_giam_gia > 0
                        ? `<tr><td>Giảm giá (${escapeHtml(promo?.ma_code || 'KM')}):</td><td style="text-align:right;">-${escapeHtml(formatVND(invoice.tien_giam_gia))}</td></tr>`
                        : ''
                }
                <tr><td>Thuế GTGT (8%):</td><td style="text-align:right;">${escapeHtml(formatVND(invoice.thue_gtgt))}</td></tr>
                <tr style="font-size:13px;font-weight:800;">
                    <td>TỔNG THANH TOÁN:</td>
                    <td style="text-align:right;">${escapeHtml(formatVND(invoice.thanh_tien_cuoi))}</td>
                </tr>
                ${txsToShow
                    .map(
                        (tx, idx) => `
                    <tr>
                        <td>${txsToShow.length > 1 ? `Đợt ${idx + 1} (${escapeHtml(tx.phuong_thuc)}):` : 'Hình thức:'}</td>
                        <td style="text-align:right;">${escapeHtml(tx.phuong_thuc === 'TienMat' ? `Tiền mặt ${formatVND(tx.so_tien_thanh_toan)}` : `VietQR ${formatVND(tx.so_tien_thanh_toan)}`)}</td>
                    </tr>
                    ${
                        tx.phuong_thuc === 'TienMat'
                            ? `<tr><td>Khách đưa / Thừa:</td><td style="text-align:right;">${escapeHtml(formatVND(tx.tien_khach_dua))} / ${escapeHtml(formatVND(tx.tien_thua))}</td></tr>`
                            : ''
                    }`
                    )
                    .join('')}
            </table>
            ${
                eInvoice
                    ? `<div class="receipt-divider"></div>
                       <div style="font-size:10px;">
                           <div><strong>HÓA ĐƠN ĐIỆN TỬ</strong> (${escapeHtml(eInvoice.ky_hieu)}-${escapeHtml(eInvoice.so_hoa_don_dt)})</div>
                           <div>Đơn vị: ${escapeHtml(eInvoice.ten_don_vi)} ${eInvoice.ma_so_thue ? `· MST: ${escapeHtml(eInvoice.ma_so_thue)}` : ''}</div>
                           <div>Mã CQT: ${escapeHtml(eInvoice.ma_co_quan_thue)}</div>
                       </div>`
                    : ''
            }
            <div class="receipt-divider"></div>
            <div style="text-align:center;margin-top:6px;">Cảm ơn Quý khách — Hẹn gặp lại!</div>
        </div>
    `;
    window.print();
}

export function printOrderTicket(detail) {
    const printRoot = document.getElementById('print-area');
    if (!printRoot || !detail) return;
    const { ban, khuVuc, activeOrder, waiterName, items } = detail;
    const validLines = (items || []).filter((i) => i.trang_thai_mon !== 'DaHuy');

    printRoot.innerHTML = `
        <div class="receipt-80mm">
            <div style="text-align:center;font-weight:800;font-size:13px;">PHIẾU GỌI MÓN (ORDER)</div>
            <div style="text-align:center;font-size:10px;">Liên 1: Bếp / Quầy bar — Liên 2: Thu ngân</div>
            <div class="receipt-divider"></div>
            <div>Số phiếu: <strong>OD-${String(activeOrder?.ma_don || 0).padStart(5, '0')}</strong></div>
            <div>Bàn số: <strong>${escapeHtml(ban?.so_ban || '?')}</strong> (${escapeHtml(khuVuc?.ten_khu_vuc || '')})</div>
            <div>Giờ gọi: ${escapeHtml(formatDateTimeVN(activeOrder?.thoi_gian_mo || new Date().toISOString()))} · Số khách: ${activeOrder?.so_luong_khach || ban?.suc_chua || '?'}</div>
            <div>NV phục vụ: ${escapeHtml(waiterName || 'Phục vụ')}</div>
            <div class="receipt-divider"></div>
            <table>
                <thead>
                    <tr style="border-bottom:1px solid #000;text-align:left;">
                        <th>STT</th>
                        <th>Tên món / đồ uống</th>
                        <th style="text-align:center;">SL</th>
                        <th>Ghi chú</th>
                    </tr>
                </thead>
                <tbody>
                    ${validLines
                        .map(
                            (l, idx) => `
                        <tr>
                            <td>${idx + 1}</td>
                            <td>${escapeHtml(l.mon_an?.ten_mon || 'Món')}</td>
                            <td style="text-align:center;">${l.so_luong}</td>
                            <td>${escapeHtml(l.ghi_chu_che_bien || '')}</td>
                        </tr>`
                        )
                        .join('')}
                </tbody>
            </table>
            <div class="receipt-divider"></div>
            <div style="display:flex;justify-content:space-between;font-size:10px;">
                <span>Đã đọc lại cho khách: [ x ]</span>
                <span>NV ký: ................</span>
            </div>
        </div>
    `;
    window.print();
}

export function printInventoryReceipt(type, receipt) {
    const printRoot = document.getElementById('print-area');
    if (!printRoot || !receipt) return;
    const title =
        type === 'import'
            ? `PHIẾU NHẬP KHO #${receipt.ma_phieu_nhap}`
            : type === 'export'
              ? `PHIẾU XUẤT KHO #${receipt.ma_phieu_xuat}`
              : `PHIẾU KIỂM KHO #${receipt.ma_phieu_kiem}`;

    const rowsHtml =
        type === 'import'
            ? (receipt.chi_tiet || [])
                  .map(
                      (ct) => `<tr>
                          <td>${escapeHtml(ct.ten_nguyen_lieu)}</td>
                          <td style="text-align:right;">+${formatQty(ct.so_luong_nhap)} ${escapeHtml(ct.don_vi_nhap)} (${formatQty(ct.so_luong_quy_doi)})</td>
                          <td style="text-align:right;">${escapeHtml(formatVND(ct.thanh_tien))}</td>
                      </tr>`
                  )
                  .join('')
            : type === 'export'
              ? (receipt.chi_tiet || [])
                    .map(
                        (ct) => `<tr>
                            <td>${escapeHtml(ct.ten_nguyen_lieu)}</td>
                            <td style="text-align:right;">-${formatQty(ct.so_luong_xuat)} ${escapeHtml(ct.don_vi_tinh_chuan || '')}</td>
                        </tr>`
                    )
                    .join('')
              : (receipt.chi_tiet || [])
                    .map(
                        (ct) => `<tr>
                            <td>${escapeHtml(ct.ten_nguyen_lieu)}</td>
                            <td style="text-align:right;">${formatQty(ct.ton_so_sach)} → ${formatQty(ct.ton_thuc_te)} (${ct.deviation_percent || 0}%)</td>
                        </tr>`
                    )
                    .join('');

    printRoot.innerHTML = `
        <div class="receipt-80mm">
            <div style="text-align:center;font-weight:800;font-size:13px;">${escapeHtml(title)}</div>
            <div style="text-align:center;">Nhà hàng Bia Hơi Hà Nội</div>
            <div class="receipt-divider"></div>
            <div>Ngày lập: ${escapeHtml(formatDateTimeVN(receipt.ngay_nhap || receipt.ngay_xuat || receipt.ngay_kiem_ke))}</div>
            ${receipt.ten_ncc ? `<div>Nhà cung cấp: ${escapeHtml(receipt.ten_ncc)}</div>` : ''}
            <div>Người lập: ${escapeHtml(receipt.ten_nhan_vien || receipt.ten_nhan_vien_lap || 'Thủ kho')}</div>
            ${receipt.loai_xuat ? `<div>Loại xuất: ${escapeHtml(receipt.loai_xuat)}</div>` : ''}
            ${receipt.trang_thai_phieu ? `<div>Trạng thái: ${escapeHtml(receipt.trang_thai_phieu)}</div>` : ''}
            <div class="receipt-divider"></div>
            <table>
                <tbody>${rowsHtml}</tbody>
            </table>
            ${receipt.tong_gia_tri_nhap !== undefined ? `<div class="receipt-divider"></div><div><strong>Tổng giá trị: ${escapeHtml(formatVND(receipt.tong_gia_tri_nhap))}</strong></div>` : ''}
            ${receipt.ly_do_xuat || receipt.ghi_chu ? `<div style="margin-top:4px;">Ghi chú: ${escapeHtml(receipt.ly_do_xuat || receipt.ghi_chu)}</div>` : ''}
            <div class="receipt-divider"></div>
            <div style="text-align:center;">Ngày in: ${escapeHtml(formatDateVN(new Date().toISOString()))}</div>
        </div>
    `;
    window.print();
}

export function triggerFileDownload(filename, content, mimeType = 'text/plain;charset=utf-8') {
    if (typeof document === 'undefined') return;
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function printShiftReport(shiftData) {
    const printRoot = document.getElementById('print-area');
    if (!printRoot || !shiftData) return;
    printRoot.innerHTML = `
        <div class="receipt-80mm">
            <div style="text-align:center;">
                <div style="font-size:14px;font-weight:800;">BIÊN BẢN BÀN GIAO & CHỐT CA</div>
                <div>Ca số #${shiftData.ma_ca} · Ngày ${escapeHtml(shiftData.ngay_lam_viec)}</div>
            </div>
            <div class="receipt-divider"></div>
            <table>
                <tr><td>Nhân viên:</td><td style="text-align:right;">${escapeHtml(shiftData.ten_nhan_vien || 'Thu ngân')}</td></tr>
                <tr><td>Trạng thái:</td><td style="text-align:right;">${escapeHtml(shiftData.trang_thai_ca)}</td></tr>
                <tr><td>Tiền đầu ca:</td><td style="text-align:right;">${escapeHtml(formatVND(shiftData.tien_dau_ca))}</td></tr>
                <tr><td>Thu Tiền mặt:</td><td style="text-align:right;">${escapeHtml(formatVND(shiftData.tong_tien_mat))}</td></tr>
                <tr><td>Thu VietQR:</td><td style="text-align:right;">${escapeHtml(formatVND(shiftData.tong_chuyen_khoan))}</td></tr>
                <tr><td>Tiền mặt lý thuyết:</td><td style="text-align:right;">${escapeHtml(formatVND(shiftData.tien_mat_ly_thuyet))}</td></tr>
                ${
                    shiftData.tien_cuoi_ca_thuc_te !== null
                        ? `<tr><td>Tiền thực tế đếm:</td><td style="text-align:right;">${escapeHtml(formatVND(shiftData.tien_cuoi_ca_thuc_te))}</td></tr>
                           <tr><td>Chênh lệch:</td><td style="text-align:right;">${escapeHtml(formatVND(shiftData.chenh_lech))}</td></tr>`
                        : ''
                }
            </table>
            <div class="receipt-divider"></div>
            <div><strong>Nội dung bàn giao:</strong></div>
            <div>${escapeHtml(shiftData.bien_ban?.noi_dung_ban_giao || 'Không có ghi chú')}</div>
        </div>
    `;
    window.print();
}
