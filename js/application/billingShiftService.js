/**
 * Tầng 3 (Application — Phân hệ 4): Thanh toán (UC-6: BR-10..BR-15),
 * Chốt ca làm việc (UC-8: BR-28..BR-32) và Khuyến mại (UC-10).
 */
import {
    VAT_RATE,
    TRANG_THAI_BAN,
    TRANG_THAI_DON,
    TRANG_THAI_MON,
    TRANG_THAI_HOA_DON,
    PHUONG_THUC_TT,
    TRANG_THAI_GIAO_DICH,
    TRANG_THAI_CA,
    TRANG_THAI_KM
} from '../domain/enums.js';
import {
    findUnfinishedOrderItems,
    calculateInvoiceTotals,
    computeShiftReconciliation,
    computeInvoicePaidSummary,
    roundMoney
} from '../domain/rules.js';
import { DOMAIN_EVENTS, eventBus } from '../domain/events.js';
import { storageRepository } from '../infrastructure/storageRepository.js';
import { vietQrGateway } from '../infrastructure/vietQrGateway.js';
import { authAdminService } from './authAdminService.js';

function isOrderOpen(don) {
    return don.trang_thai !== TRANG_THAI_DON.DA_THANH_TOAN && don.trang_thai !== TRANG_THAI_DON.DA_HUY;
}

function appendAudit(db, actor, action, target, detail) {
    db.nhat_ky_kiem_toan.unshift({
        id: storageRepository.nextId(db.nhat_ky_kiem_toan, 'id'),
        thoi_gian: new Date().toISOString(),
        ma_nhan_vien: actor?.ma_nhan_vien || null,
        ten_nhan_vien: actor?.ho_ten || 'Hệ thống',
        hanh_dong: action,
        doi_tuong: target,
        chi_tiet: detail
    });
}

function getPaidChiTietIdSet(db, maDon) {
    const paidIds = new Set();
    for (const hd of db.hoa_don) {
        if (hd.ma_don === maDon && hd.trang_thai_hoa_don === TRANG_THAI_HOA_DON.DA_THANH_TOAN) {
            for (const id of hd.chi_tiet_ids || []) paidIds.add(id);
        }
    }
    return paidIds;
}

function recomputeInvoiceInDb(db, invoice) {
    const menuMap = new Map(db.mon_an.map((m) => [m.ma_mon, m]));
    const paidSet = getPaidChiTietIdSet(db, invoice.ma_don);
    let lines = db.chi_tiet_don_goi_mon.filter(
        (ct) =>
            ct.ma_don === invoice.ma_don &&
            ct.trang_thai_mon === TRANG_THAI_MON.DA_PHUC_VU &&
            !paidSet.has(ct.ma_chi_tiet)
    );
    if (Array.isArray(invoice.chi_tiet_ids) && invoice.chi_tiet_ids.length > 0) {
        const targetSet = new Set(invoice.chi_tiet_ids);
        lines = lines.filter((ct) => targetSet.has(ct.ma_chi_tiet));
    } else {
        invoice.chi_tiet_ids = lines.map((l) => l.ma_chi_tiet);
    }

    const promo = invoice.ma_khuyen_mai
        ? db.khuyen_mai.find((k) => k.ma_khuyen_mai === invoice.ma_khuyen_mai) || null
        : null;

    const totals = calculateInvoiceTotals(lines, promo, VAT_RATE);
    if (totals.promoError) {
        invoice.ma_khuyen_mai = null;
    }
    invoice.tong_tien_hang = totals.tong_tien_hang;
    invoice.tien_giam_gia = totals.tien_giam_gia;
    invoice.thue_gtgt = totals.thue_gtgt;
    invoice.thanh_tien_cuoi = totals.thanh_tien_cuoi;

    return {
        invoice,
        lines: lines.map((l) => ({ ...l, mon_an: menuMap.get(l.ma_mon) || null })),
        promo: totals.appliedPromo
    };
}

function finalizeInvoicePaid(db, invoice, ban) {
    invoice.trang_thai_hoa_don = TRANG_THAI_HOA_DON.DA_THANH_TOAN;
    const order = db.don_goi_mon.find((d) => d.ma_don === invoice.ma_don);
    if (!order) return;

    const paidIds = getPaidChiTietIdSet(db, order.ma_don);
    const remainingBillable = db.chi_tiet_don_goi_mon.filter(
        (ct) =>
            ct.ma_don === order.ma_don &&
            ct.trang_thai_mon !== TRANG_THAI_MON.DA_HUY &&
            !paidIds.has(ct.ma_chi_tiet)
    );

    if (remainingBillable.length === 0) {
        order.trang_thai = TRANG_THAI_DON.DA_THANH_TOAN;
        order.thoi_gian_dong = new Date().toISOString();
        if (ban) {
            // BR-15: Thanh toán xong chuyển bàn sang ChoDon
            ban.trang_thai = TRANG_THAI_BAN.CHO_DON;
        }
    } else if (ban) {
        ban.trang_thai = TRANG_THAI_BAN.CO_KHACH;
    }
}

export const billingShiftService = {
    getCashierWorkspaceData() {
        const db = storageRepository.load();
        const menuMap = new Map(db.mon_an.map((m) => [m.ma_mon, m]));
        const openTables = db.ban.filter(
            (b) => b.trang_thai === TRANG_THAI_BAN.CO_KHACH || b.trang_thai === TRANG_THAI_BAN.CHO_THANH_TOAN
        );

        const activeBills = openTables.map((ban) => {
            const order = db.don_goi_mon.find((d) => d.ma_ban === ban.ma_ban && isOrderOpen(d)) || null;
            const paidIds = order ? getPaidChiTietIdSet(db, order.ma_don) : new Set();
            const allItems = order
                ? db.chi_tiet_don_goi_mon
                      .filter((ct) => ct.ma_don === order.ma_don && ct.trang_thai_mon !== TRANG_THAI_MON.DA_HUY && !paidIds.has(ct.ma_chi_tiet))
                      .map((ct) => ({ ...ct, mon_an: menuMap.get(ct.ma_mon) || null }))
                : [];
            const unfinishedItems = findUnfinishedOrderItems(allItems);
            const servedItems = allItems.filter((i) => i.trang_thai_mon === TRANG_THAI_MON.DA_PHUC_VU);
            const openInvoice = order
                ? db.hoa_don.find(
                      (h) =>
                          h.ma_don === order.ma_don &&
                          (h.trang_thai_hoa_don === TRANG_THAI_HOA_DON.TAM_TINH ||
                              h.trang_thai_hoa_don === TRANG_THAI_HOA_DON.CHO_THANH_TOAN)
                  ) || null
                : null;
            const estimatedTotal = roundMoney(
                allItems.reduce((s, i) => s + Number(i.so_luong) * Number(i.don_gia_ap_dung), 0)
            );

            return {
                ban,
                order,
                allItems,
                servedItems,
                unfinishedItems,
                openInvoice,
                estimatedTotal
            };
        });

        const activeShift = db.ca_lam_viec.find((c) => c.trang_thai_ca === TRANG_THAI_CA.DANG_MO) || null;
        const paidInvoices = db.hoa_don
            .filter((h) => h.trang_thai_hoa_don === TRANG_THAI_HOA_DON.DA_THANH_TOAN)
            .sort((a, b) => new Date(b.thoi_gian_lap).getTime() - new Date(a.thoi_gian_lap).getTime())
            .map((h) => {
                const order = db.don_goi_mon.find((d) => d.ma_don === h.ma_don);
                const ban = db.ban.find((b) => b.ma_ban === order?.ma_ban);
                const txs = db.giao_dich.filter((g) => g.ma_hoa_don === h.ma_hoa_don && g.trang_thai_giao_dich === TRANG_THAI_GIAO_DICH.THANH_CONG);
                const eInvoice = (db.hoa_don_dien_tu || []).find((e) => e.ma_hoa_don === h.ma_hoa_don) || null;
                return {
                    ...h,
                    so_ban: ban?.so_ban || '?',
                    giao_dich: txs[0] || null,
                    giao_dich_list: txs,
                    eInvoice
                };
            });

        const activePromos = db.khuyen_mai.filter((k) => k.trang_thai === TRANG_THAI_KM.KICH_HOAT);

        return { activeBills, activeShift, paidInvoices, activePromos };
    },

    getInvoiceDetail(maHoaDon) {
        const db = storageRepository.load();
        const invoice = db.hoa_don.find((h) => h.ma_hoa_don === Number(maHoaDon));
        if (!invoice) return null;
        const order = db.don_goi_mon.find((d) => d.ma_don === invoice.ma_don);
        const ban = db.ban.find((b) => b.ma_ban === order?.ma_ban);
        const menuMap = new Map(db.mon_an.map((m) => [m.ma_mon, m]));
        const staff = db.nhan_vien.find((nv) => nv.ma_nhan_vien === invoice.ma_nhan_vien);
        const waiter = order ? db.nhan_vien.find((nv) => nv.ma_nhan_vien === order.ma_nhan_vien) : null;
        const promo = invoice.ma_khuyen_mai
            ? db.khuyen_mai.find((k) => k.ma_khuyen_mai === invoice.ma_khuyen_mai) || null
            : null;
        const idSet = new Set(invoice.chi_tiet_ids || []);
        const lines = db.chi_tiet_don_goi_mon
            .filter((ct) => ct.ma_don === invoice.ma_don && (idSet.size === 0 || idSet.has(ct.ma_chi_tiet)) && ct.trang_thai_mon === TRANG_THAI_MON.DA_PHUC_VU)
            .map((ct) => ({ ...ct, mon_an: menuMap.get(ct.ma_mon) || null }));
        const pendingQrTx = db.giao_dich.find(
            (g) =>
                g.ma_hoa_don === invoice.ma_hoa_don &&
                g.phuong_thuc === PHUONG_THUC_TT.VIETQR &&
                g.trang_thai_giao_dich === TRANG_THAI_GIAO_DICH.DANG_XU_LY
        ) || null;
        const successfulTxs = db.giao_dich.filter(
            (g) => g.ma_hoa_don === invoice.ma_hoa_don && g.trang_thai_giao_dich === TRANG_THAI_GIAO_DICH.THANH_CONG
        );
        const successTx = successfulTxs[0] || null;
        const paidSummary = computeInvoicePaidSummary(invoice.thanh_tien_cuoi, successfulTxs);
        const eInvoice = (db.hoa_don_dien_tu || []).find((e) => e.ma_hoa_don === invoice.ma_hoa_don) || null;

        return {
            invoice,
            order,
            ban,
            staff,
            waiter,
            promo,
            lines,
            pendingQrTx,
            successTx,
            successfulTxs,
            so_tien_da_thu: paidSummary.da_thu,
            so_tien_con_lai: paidSummary.con_lai,
            eInvoice
        };
    },

    /**
     * BR-10: Chặn lập hóa đơn chốt nếu còn món ChoLam/DangLam/DaXong.
     */
    createOrRefreshTempInvoice(maBan, staffId, selectedChiTietIds = null) {
        return storageRepository.mutate((db) => {
            const ban = db.ban.find((b) => b.ma_ban === Number(maBan));
            if (!ban) throw new Error('Không tìm thấy bàn.');
            const order = db.don_goi_mon.find((d) => d.ma_ban === ban.ma_ban && isOrderOpen(d));
            if (!order) throw new Error(`Bàn ${ban.so_ban} không có đơn gọi món đang mở.`);

            const paidIds = getPaidChiTietIdSet(db, order.ma_don);
            const activeLines = db.chi_tiet_don_goi_mon.filter(
                (ct) => ct.ma_don === order.ma_don && ct.trang_thai_mon !== TRANG_THAI_MON.DA_HUY && !paidIds.has(ct.ma_chi_tiet)
            );
            const targetLines = selectedChiTietIds
                ? activeLines.filter((ct) => selectedChiTietIds.includes(ct.ma_chi_tiet))
                : activeLines;

            const unfinished = findUnfinishedOrderItems(targetLines);
            if (unfinished.length > 0) {
                throw new Error(
                    `Bàn ${ban.so_ban} còn ${unfinished.length} món chưa phục vụ (Chờ làm/Đang làm/Đã xong). Vui lòng xác nhận Đã phục vụ hoặc hủy món chưa lên trước khi chốt hóa đơn (BR-10).`
                );
            }
            if (targetLines.length === 0) {
                throw new Error('Không có món đã phục vụ nào để lập hóa đơn.');
            }

            let invoice = db.hoa_don.find(
                (h) =>
                    h.ma_don === order.ma_don &&
                    (h.trang_thai_hoa_don === TRANG_THAI_HOA_DON.TAM_TINH ||
                        h.trang_thai_hoa_don === TRANG_THAI_HOA_DON.CHO_THANH_TOAN)
            );

            if (invoice && invoice.trang_thai_hoa_don === TRANG_THAI_HOA_DON.CHO_THANH_TOAN) {
                throw new Error('Hóa đơn đang Chờ thanh toán VietQR, không thể tạo mới.');
            }

            if (!invoice) {
                invoice = {
                    ma_hoa_don: storageRepository.nextId(db.hoa_don, 'ma_hoa_don'),
                    ma_don: order.ma_don,
                    ma_khuyen_mai: null,
                    ma_nhan_vien: Number(staffId) || 3,
                    thoi_gian_lap: new Date().toISOString(),
                    tong_tien_hang: 0,
                    tien_giam_gia: 0,
                    thue_gtgt: 0,
                    thanh_tien_cuoi: 0,
                    chi_tiet_ids: targetLines.map((l) => l.ma_chi_tiet),
                    trang_thai_hoa_don: TRANG_THAI_HOA_DON.TAM_TINH
                };
                db.hoa_don.push(invoice);
            } else if (selectedChiTietIds) {
                invoice.chi_tiet_ids = selectedChiTietIds;
            } else {
                invoice.chi_tiet_ids = targetLines.map((l) => l.ma_chi_tiet);
            }

            recomputeInvoiceInDb(db, invoice);
            ban.trang_thai = TRANG_THAI_BAN.CHO_THANH_TOAN;
            return invoice;
        }, 'create_temp_invoice');
    },

    /**
     * Điều chỉnh giảm số lượng đồ chưa khui/chưa dùng hoặc điều chỉnh hóa đơn (có thể yêu cầu Quản lý duyệt).
     */
    adjustUnopenedItemBeforeCheckout(maChiTiet, newQty, staffId, approval = null) {
        const qty = Number(newQty);
        if (qty < 0) throw new Error('Số lượng không hợp lệ.');

        let manager = null;
        if (approval && approval.requireManager) {
            if (!String(approval.lyDo || '').trim()) {
                throw new Error('Điều chỉnh hóa đơn cần ghi rõ lý do.');
            }
            manager = authAdminService.verifyManagerCredentials(approval.managerPhone, approval.managerPassword);
        }

        return storageRepository.mutate((db) => {
            const ct = db.chi_tiet_don_goi_mon.find((x) => x.ma_chi_tiet === Number(maChiTiet));
            if (!ct) throw new Error('Không tìm thấy dòng món.');

            const lockedInvoice = db.hoa_don.find(
                (h) =>
                    h.ma_don === ct.ma_don &&
                    (h.trang_thai_hoa_don === TRANG_THAI_HOA_DON.DA_THANH_TOAN ||
                        h.trang_thai_hoa_don === TRANG_THAI_HOA_DON.CHO_THANH_TOAN) &&
                    (h.chi_tiet_ids || []).includes(ct.ma_chi_tiet)
            );
            if (lockedInvoice) {
                throw new Error('Hóa đơn đã khóa hoặc đang chờ thanh toán, cấm chỉnh sửa (BR-14).');
            }

            const oldQty = ct.so_luong;
            const mon = db.mon_an.find((m) => m.ma_mon === ct.ma_mon);
            if (qty === 0) {
                ct.trang_thai_mon = TRANG_THAI_MON.DA_HUY;
                ct.ly_do_huy = approval?.lyDo || 'Thu ngân kiểm đồ trả lại đồ chưa dùng';
                if (manager) ct.ma_nguoi_duyet_huy = manager.ma_nhan_vien;
            } else {
                ct.so_luong = qty;
            }

            const staff = db.nhan_vien.find((nv) => nv.ma_nhan_vien === Number(staffId));
            appendAudit(
                db,
                manager || staff,
                manager ? 'DIEU_CHINH_HOA_DON' : 'KIEM_DO_TRUOC_CHOT',
                mon?.ten_mon || `Món #${ct.ma_mon}`,
                `Điều chỉnh số lượng từ ${oldQty} thành ${qty}${approval?.lyDo ? `. Lý do: ${approval.lyDo}` : '.'}`
            );

            const tempInvoice = db.hoa_don.find(
                (h) => h.ma_don === ct.ma_don && h.trang_thai_hoa_don === TRANG_THAI_HOA_DON.TAM_TINH
            );
            if (tempInvoice) {
                recomputeInvoiceInDb(db, tempInvoice);
            }
            return ct;
        }, 'adjust_unopened_item');
    },

    /**
     * 1.2.4 & 1.3.7: Hủy hóa đơn tạm tính để mở lại bàn cho khách gọi thêm hoặc điều chỉnh.
     */
    cancelTempInvoice(maHoaDon, { lyDo = '', managerPhone = null, managerPassword = null, actorId = null } = {}) {
        let manager = null;
        if (managerPhone || managerPassword) {
            manager = authAdminService.verifyManagerCredentials(managerPhone, managerPassword);
        }

        return storageRepository.mutate((db) => {
            const invoice = db.hoa_don.find((h) => h.ma_hoa_don === Number(maHoaDon));
            if (!invoice) throw new Error('Không tìm thấy hóa đơn.');
            if (invoice.trang_thai_hoa_don === TRANG_THAI_HOA_DON.DA_THANH_TOAN) {
                throw new Error('Hóa đơn đã thanh toán bị khóa bất biến (BR-14).');
            }
            const hasPaidOrPendingTx = db.giao_dich.some(
                (g) =>
                    g.ma_hoa_don === invoice.ma_hoa_don &&
                    (g.trang_thai_giao_dich === TRANG_THAI_GIAO_DICH.THANH_CONG ||
                        g.trang_thai_giao_dich === TRANG_THAI_GIAO_DICH.DANG_XU_LY)
            );
            if (hasPaidOrPendingTx) {
                throw new Error('Hóa đơn đã phát sinh giao dịch thu tiền hoặc QR đang xử lý, không thể hủy tạm tính.');
            }

            invoice.trang_thai_hoa_don = TRANG_THAI_HOA_DON.DA_HUY;
            const order = db.don_goi_mon.find((d) => d.ma_don === invoice.ma_don);
            const ban = db.ban.find((b) => b.ma_ban === order?.ma_ban);
            if (ban) {
                ban.trang_thai = TRANG_THAI_BAN.CO_KHACH;
            }
            const actor = manager || (actorId ? db.nhan_vien.find((nv) => nv.ma_nhan_vien === Number(actorId)) : null);
            appendAudit(
                db,
                actor,
                'HUY_HOA_DON_TAM_TINH',
                `Hóa đơn #${invoice.ma_hoa_don} (Bàn ${ban?.so_ban || '?'})`,
                lyDo ? `Mở lại đơn. Lý do: ${lyDo}` : 'Hủy hóa đơn tạm tính để mở lại gọi thêm / điều chỉnh.'
            );
            return { invoice, ban };
        }, 'cancel_temp_invoice');
    },

    /**
     * BR-12: Áp mã khuyến mại hợp lệ (tối đa 01 mã/hóa đơn).
     */
    applyPromoCode(maHoaDon, maCode) {
        const code = String(maCode || '').trim().toUpperCase();
        return storageRepository.mutate((db) => {
            const invoice = db.hoa_don.find((h) => h.ma_hoa_don === Number(maHoaDon));
            if (!invoice) throw new Error('Không tìm thấy hóa đơn.');
            if (invoice.trang_thai_hoa_don === TRANG_THAI_HOA_DON.DA_THANH_TOAN) {
                throw new Error('Hóa đơn đã thanh toán bị khóa bất biến (BR-14).');
            }

            if (!code) {
                invoice.ma_khuyen_mai = null;
                return recomputeInvoiceInDb(db, invoice);
            }

            const promo = db.khuyen_mai.find((k) => k.ma_code.toUpperCase() === code);
            if (!promo) throw new Error(`Không tìm thấy mã khuyến mại "${code}".`);

            const prevPromo = invoice.ma_khuyen_mai;
            invoice.ma_khuyen_mai = promo.ma_khuyen_mai;
            const check = calculateInvoiceTotals(
                db.chi_tiet_don_goi_mon.filter((ct) => (invoice.chi_tiet_ids || []).includes(ct.ma_chi_tiet)),
                promo,
                VAT_RATE
            );
            if (check.promoError) {
                invoice.ma_khuyen_mai = prevPromo;
                throw new Error(check.promoError);
            }
            return recomputeInvoiceInDb(db, invoice);
        }, 'apply_promo');
    },

    /**
     * UC-6 + BR-13, BR-14, BR-15 + UC-6 5b: Thanh toán tiền mặt (hỗ trợ thu toàn bộ hoặc tách phần).
     */
    payCash({ maHoaDon, tienKhachDua, soTienThu = null, staffId }) {
        const res = storageRepository.mutate((db) => {
            const invoice = db.hoa_don.find((h) => h.ma_hoa_don === Number(maHoaDon));
            if (!invoice) throw new Error('Không tìm thấy hóa đơn.');
            if (invoice.trang_thai_hoa_don === TRANG_THAI_HOA_DON.DA_THANH_TOAN) {
                throw new Error('Hóa đơn đã được thanh toán và khóa bất biến (BR-14).');
            }

            const activeShift = db.ca_lam_viec.find((c) => c.trang_thai_ca === TRANG_THAI_CA.DANG_MO);
            if (!activeShift) {
                throw new Error('Không có ca làm việc nào đang mở để ghi nhận giao dịch (BR-13).');
            }

            recomputeInvoiceInDb(db, invoice);
            const existingTxs = db.giao_dich.filter((g) => g.ma_hoa_don === invoice.ma_hoa_don);
            const paidSummary = computeInvoicePaidSummary(invoice.thanh_tien_cuoi, existingTxs);
            const remaining = paidSummary.con_lai;
            if (remaining <= 0) {
                throw new Error('Hóa đơn đã thu đủ tiền.');
            }

            const targetPay =
                soTienThu !== null && soTienThu !== undefined && soTienThu !== ''
                    ? roundMoney(soTienThu)
                    : remaining;
            if (!(targetPay > 0)) {
                throw new Error('Số tiền thu phải lớn hơn 0.');
            }
            if (targetPay > remaining) {
                throw new Error(
                    `Số tiền thu (${targetPay.toLocaleString('vi-VN')}đ) vượt quá số còn lại (${remaining.toLocaleString('vi-VN')}đ).`
                );
            }

            const paidAmount = roundMoney(tienKhachDua);
            if (paidAmount < targetPay) {
                throw new Error(
                    `Tiền khách đưa (${paidAmount.toLocaleString('vi-VN')}đ) nhỏ hơn số phải thu đợt này (${targetPay.toLocaleString('vi-VN')}đ).`
                );
            }

            const tienThua = roundMoney(paidAmount - targetPay);
            const tx = {
                ma_giao_dich: storageRepository.nextId(db.giao_dich, 'ma_giao_dich'),
                ma_hoa_don: invoice.ma_hoa_don,
                ma_ca: activeShift.ma_ca,
                phuong_thuc: PHUONG_THUC_TT.TIEN_MAT,
                so_tien_thanh_toan: targetPay,
                tien_khach_dua: paidAmount,
                tien_thua: tienThua,
                ma_tham_chieu_ngoai: null,
                thoi_gian_giao_dich: new Date().toISOString(),
                trang_thai_giao_dich: TRANG_THAI_GIAO_DICH.THANH_CONG
            };
            db.giao_dich.push(tx);

            const order = db.don_goi_mon.find((d) => d.ma_don === invoice.ma_don);
            const ban = db.ban.find((b) => b.ma_ban === order?.ma_ban);
            const afterSummary = computeInvoicePaidSummary(
                invoice.thanh_tien_cuoi,
                db.giao_dich.filter((g) => g.ma_hoa_don === invoice.ma_hoa_don)
            );
            if (afterSummary.is_fully_paid) {
                finalizeInvoicePaid(db, invoice, ban);
            } else {
                invoice.trang_thai_hoa_don = TRANG_THAI_HOA_DON.CHO_THANH_TOAN;
                if (ban) ban.trang_thai = TRANG_THAI_BAN.CHO_THANH_TOAN;
            }

            // Cập nhật tổng hợp ca làm việc
            const shiftTxs = db.giao_dich.filter((g) => g.ma_ca === activeShift.ma_ca);
            const recon = computeShiftReconciliation(activeShift.tien_dau_ca, shiftTxs);
            activeShift.tong_tien_mat = recon.tong_tien_mat;
            activeShift.tong_chuyen_khoan = recon.tong_chuyen_khoan;
            activeShift.tien_mat_ly_thuyet = recon.tien_mat_ly_thuyet;

            const staff = db.nhan_vien.find((nv) => nv.ma_nhan_vien === Number(staffId));
            appendAudit(
                db,
                staff,
                'THANH_TOAN_TIEN_MAT',
                `Hóa đơn #${invoice.ma_hoa_don} (Bàn ${ban?.so_ban || '?'})`,
                `Thu tiền mặt ${targetPay.toLocaleString('vi-VN')}đ (Khách đưa ${paidAmount.toLocaleString('vi-VN')}đ, thừa ${tienThua.toLocaleString('vi-VN')}đ${afterSummary.con_lai > 0 ? `, còn lại ${afterSummary.con_lai.toLocaleString('vi-VN')}đ` : ''}).`
            );

            return { invoice, tx, ban, remaining: afterSummary.con_lai, isFullyPaid: afterSummary.is_fully_paid };
        }, 'pay_cash');

        if (res.isFullyPaid) {
            eventBus.emit(DOMAIN_EVENTS.THANH_TOAN_COMPLETED, res);
        }
        return res;
    },

    /**
     * UC-6: Khởi tạo giao dịch VietQR động (hỗ trợ thu toàn bộ hoặc tách phần).
     */
    initiateVietQrPayment(maHoaDon, soTienThu = null) {
        return storageRepository.mutate((db) => {
            const invoice = db.hoa_don.find((h) => h.ma_hoa_don === Number(maHoaDon));
            if (!invoice) throw new Error('Không tìm thấy hóa đơn.');
            if (invoice.trang_thai_hoa_don === TRANG_THAI_HOA_DON.DA_THANH_TOAN) {
                throw new Error('Hóa đơn đã thanh toán (BR-14).');
            }
            const activeShift = db.ca_lam_viec.find((c) => c.trang_thai_ca === TRANG_THAI_CA.DANG_MO);
            if (!activeShift) {
                throw new Error('Không có ca làm việc đang mở để tạo giao dịch VietQR (BR-13).');
            }

            recomputeInvoiceInDb(db, invoice);
            const existingTxs = db.giao_dich.filter((g) => g.ma_hoa_don === invoice.ma_hoa_don);
            const paidSummary = computeInvoicePaidSummary(invoice.thanh_tien_cuoi, existingTxs);
            const remaining = paidSummary.con_lai;
            if (remaining <= 0) throw new Error('Hóa đơn đã được thu đủ tiền.');

            const targetPay =
                soTienThu !== null && soTienThu !== undefined && soTienThu !== ''
                    ? roundMoney(soTienThu)
                    : remaining;
            if (!(targetPay > 0) || targetPay > remaining) {
                throw new Error('Số tiền tạo mã VietQR phải lớn hơn 0 và không vượt quá số còn lại.');
            }

            const order = db.don_goi_mon.find((d) => d.ma_don === invoice.ma_don);
            const ban = db.ban.find((b) => b.ma_ban === order?.ma_ban);

            // Tái sử dụng hoặc tạo mới giao dịch VietQR DangXuLy
            let pendingTx = db.giao_dich.find(
                (g) =>
                    g.ma_hoa_don === invoice.ma_hoa_don &&
                    g.phuong_thuc === PHUONG_THUC_TT.VIETQR &&
                    g.trang_thai_giao_dich === TRANG_THAI_GIAO_DICH.DANG_XU_LY
            );

            if (!pendingTx) {
                const newId = storageRepository.nextId(db.giao_dich, 'ma_giao_dich');
                const qr = vietQrGateway.createQrPayment({
                    maHoaDon: invoice.ma_hoa_don,
                    maGiaoDich: newId,
                    soTien: targetPay,
                    soBan: ban?.so_ban || ''
                });
                pendingTx = {
                    ma_giao_dich: newId,
                    ma_hoa_don: invoice.ma_hoa_don,
                    ma_ca: activeShift.ma_ca,
                    phuong_thuc: PHUONG_THUC_TT.VIETQR,
                    so_tien_thanh_toan: targetPay,
                    tien_khach_dua: null,
                    tien_thua: 0,
                    ma_tham_chieu_ngoai: qr.ma_tham_chieu_ngoai,
                    thoi_gian_giao_dich: new Date().toISOString(),
                    trang_thai_giao_dich: TRANG_THAI_GIAO_DICH.DANG_XU_LY,
                    qr_payload: qr
                };
                db.giao_dich.push(pendingTx);
            } else {
                pendingTx.so_tien_thanh_toan = targetPay;
                pendingTx.qr_payload = vietQrGateway.createQrPayment({
                    maHoaDon: invoice.ma_hoa_don,
                    maGiaoDich: pendingTx.ma_giao_dich,
                    soTien: targetPay,
                    soBan: ban?.so_ban || ''
                });
                pendingTx.ma_tham_chieu_ngoai = pendingTx.qr_payload.ma_tham_chieu_ngoai;
            }

            invoice.trang_thai_hoa_don = TRANG_THAI_HOA_DON.CHO_THANH_TOAN;
            return { invoice, tx: pendingTx };
        }, 'init_vietqr');
    },

    /**
     * Nhận Webhook VietQR (xác thực HMAC-SHA256 & chống xử lý lặp qua ma_tham_chieu_ngoai).
     */
    processVietQrWebhook({ maGiaoDich, maThamChieuNgoai, success, hmacSignature, staffId }) {
        const res = storageRepository.mutate((db) => {
            const tx = db.giao_dich.find(
                (g) =>
                    (maGiaoDich && g.ma_giao_dich === Number(maGiaoDich)) ||
                    (maThamChieuNgoai && g.ma_tham_chieu_ngoai === maThamChieuNgoai)
            );
            if (!tx) throw new Error('Không tìm thấy giao dịch VietQR.');

            const validSig = vietQrGateway.verifyWebhookSignature(
                tx.ma_tham_chieu_ngoai,
                tx.so_tien_thanh_toan,
                tx.ma_hoa_don,
                hmacSignature
            );
            if (!validSig) {
                throw new Error('Chữ ký HMAC-SHA256 Webhook VietQR không hợp lệ.');
            }

            // Chống xử lý lặp (Idempotency)
            if (tx.trang_thai_giao_dich === TRANG_THAI_GIAO_DICH.THANH_CONG) {
                return { deduplicated: true, tx, invoice: db.hoa_don.find((h) => h.ma_hoa_don === tx.ma_hoa_don) };
            }

            const invoice = db.hoa_don.find((h) => h.ma_hoa_don === tx.ma_hoa_don);
            const order = db.don_goi_mon.find((d) => d.ma_don === invoice?.ma_don);
            const ban = db.ban.find((b) => b.ma_ban === order?.ma_ban);

            if (!success) {
                tx.trang_thai_giao_dich = TRANG_THAI_GIAO_DICH.THAT_BAI;
                const invTxs = db.giao_dich.filter((g) => g.ma_hoa_don === invoice.ma_hoa_don);
                const paidSummary = computeInvoicePaidSummary(invoice.thanh_tien_cuoi, invTxs);
                if (invoice && invoice.trang_thai_hoa_don === TRANG_THAI_HOA_DON.CHO_THANH_TOAN && paidSummary.da_thu === 0) {
                    invoice.trang_thai_hoa_don = TRANG_THAI_HOA_DON.TAM_TINH;
                }
                return { deduplicated: false, success: false, tx, invoice, ban };
            }

            tx.trang_thai_giao_dich = TRANG_THAI_GIAO_DICH.THANH_CONG;
            tx.thoi_gian_giao_dich = new Date().toISOString();

            const afterSummary = computeInvoicePaidSummary(
                invoice.thanh_tien_cuoi,
                db.giao_dich.filter((g) => g.ma_hoa_don === invoice.ma_hoa_don)
            );
            if (afterSummary.is_fully_paid) {
                finalizeInvoicePaid(db, invoice, ban);
            } else {
                invoice.trang_thai_hoa_don = TRANG_THAI_HOA_DON.CHO_THANH_TOAN;
            }

            const activeShift = db.ca_lam_viec.find((c) => c.ma_ca === tx.ma_ca);
            if (activeShift) {
                const shiftTxs = db.giao_dich.filter((g) => g.ma_ca === activeShift.ma_ca);
                const recon = computeShiftReconciliation(activeShift.tien_dau_ca, shiftTxs);
                activeShift.tong_tien_mat = recon.tong_tien_mat;
                activeShift.tong_chuyen_khoan = recon.tong_chuyen_khoan;
                activeShift.tien_mat_ly_thuyet = recon.tien_mat_ly_thuyet;
            }

            const staff = db.nhan_vien.find((nv) => nv.ma_nhan_vien === Number(staffId));
            appendAudit(
                db,
                staff,
                'THANH_TOAN_VIETQR',
                `Hóa đơn #${invoice.ma_hoa_don} (Bàn ${ban?.so_ban || '?'})`,
                `Webhook VietQR xác nhận thành công ${tx.so_tien_thanh_toan.toLocaleString('vi-VN')}đ (Ref: ${tx.ma_tham_chieu_ngoai}${afterSummary.con_lai > 0 ? `, còn lại ${afterSummary.con_lai.toLocaleString('vi-VN')}đ` : ''}).`
            );

            return { deduplicated: false, success: true, tx, invoice, ban, remaining: afterSummary.con_lai, isFullyPaid: afterSummary.is_fully_paid };
        }, 'vietqr_webhook');

        if (res.success && res.isFullyPaid) {
            eventBus.emit(DOMAIN_EVENTS.THANH_TOAN_COMPLETED, res);
        }
        return res;
    },

    /**
     * UC-6 Luồng ngoại lệ 5c: Giao dịch VietQR quá thời hạn hiệu lực.
     */
    expireVietQrPayment(maGiaoDich, staffId = null) {
        return storageRepository.mutate((db) => {
            const tx = db.giao_dich.find((g) => g.ma_giao_dich === Number(maGiaoDich));
            if (!tx) throw new Error('Không tìm thấy giao dịch VietQR.');
            if (tx.trang_thai_giao_dich !== TRANG_THAI_GIAO_DICH.DANG_XU_LY) {
                throw new Error('Chỉ có thể hủy/hết hạn giao dịch đang ở trạng thái Đang xử lý.');
            }
            tx.trang_thai_giao_dich = TRANG_THAI_GIAO_DICH.THAT_BAI;
            const invoice = db.hoa_don.find((h) => h.ma_hoa_don === tx.ma_hoa_don);
            if (invoice) {
                const invTxs = db.giao_dich.filter((g) => g.ma_hoa_don === invoice.ma_hoa_don);
                const paidSummary = computeInvoicePaidSummary(invoice.thanh_tien_cuoi, invTxs);
                if (paidSummary.da_thu === 0) {
                    invoice.trang_thai_hoa_don = TRANG_THAI_HOA_DON.TAM_TINH;
                }
            }
            const staff = staffId ? db.nhan_vien.find((nv) => nv.ma_nhan_vien === Number(staffId)) : null;
            appendAudit(
                db,
                staff,
                'VIETQR_QUA_HAN',
                `Giao dịch #${tx.ma_giao_dich} (HĐ #${tx.ma_hoa_don})`,
                'Mã VietQR quá thời gian hiệu lực chờ thanh toán.'
            );
            return { tx, invoice };
        }, 'expire_vietqr');
    },

    /**
     * NFR9 & 1.2.4: Xuất Hóa đơn điện tử khởi tạo từ máy tính tiền (NĐ 123/2020 & 70/2025).
     */
    issueEInvoice({ maHoaDon, tenDonVi, maSoThue = '', diaChi = '', email = '', staffId = null }) {
        const companyName = String(tenDonVi || '').trim();
        if (!companyName) throw new Error('Vui lòng nhập Tên đơn vị / Người mua hàng.');
        return storageRepository.mutate((db) => {
            const invoice = db.hoa_don.find((h) => h.ma_hoa_don === Number(maHoaDon));
            if (!invoice) throw new Error('Không tìm thấy hóa đơn.');
            if (invoice.trang_thai_hoa_don !== TRANG_THAI_HOA_DON.DA_THANH_TOAN) {
                throw new Error('Chỉ được phát hành hóa đơn điện tử cho hóa đơn Đã thanh toán.');
            }
            const existing = (db.hoa_don_dien_tu || []).find((e) => e.ma_hoa_don === invoice.ma_hoa_don);
            if (existing) return existing;

            const nextNum = storageRepository.nextId(db.hoa_don_dien_tu, 'id');
            const soHoaDonDt = String(nextNum).padStart(7, '0');
            const maCqt = `M1-26-BH-${String(invoice.ma_hoa_don).padStart(6, '0')}`;
            const eInv = {
                id: nextNum,
                ma_hoa_don: invoice.ma_hoa_don,
                ky_hieu: '1C26TBH',
                so_hoa_don_dt: soHoaDonDt,
                ma_co_quan_thue: maCqt,
                ten_don_vi: companyName,
                ma_so_thue: String(maSoThue || '').trim(),
                dia_chi: String(diaChi || '').trim(),
                email: String(email || '').trim(),
                tong_tien_truoc_thue: Math.max(0, invoice.tong_tien_hang - invoice.tien_giam_gia),
                tien_thue_gtgt: invoice.thue_gtgt,
                tong_thanh_toan: invoice.thanh_tien_cuoi,
                ngay_phat_hanh: new Date().toISOString(),
                trang_thai_cqt: 'DaCapMaCQT'
            };
            db.hoa_don_dien_tu.push(eInv);

            const staff = staffId ? db.nhan_vien.find((nv) => nv.ma_nhan_vien === Number(staffId)) : null;
            appendAudit(
                db,
                staff,
                'XUAT_HOA_DON_DIEN_TU',
                `HĐĐT ${eInv.ky_hieu}-${eInv.so_hoa_don_dt} (HĐ #${invoice.ma_hoa_don})`,
                `Phát hành cho "${companyName}"${eInv.ma_so_thue ? ` · MST: ${eInv.ma_so_thue}` : ''}. Mã CQT: ${maCqt}.`
            );
            return eInv;
        }, 'issue_e_invoice');
    },

    getEInvoice(maHoaDon) {
        const db = storageRepository.load();
        return (db.hoa_don_dien_tu || []).find((e) => e.ma_hoa_don === Number(maHoaDon)) || null;
    },

    /**
     * UC-8: Tổng hợp ca làm việc hiện tại & Mở ca mới.
     */
    getActiveShiftSummary() {
        const db = storageRepository.load();
        const activeShift = db.ca_lam_viec.find((c) => c.trang_thai_ca === TRANG_THAI_CA.DANG_MO) || null;
        const allShifts = [...db.ca_lam_viec].sort((a, b) => b.ma_ca - a.ma_ca).map((s) => {
            const staff = db.nhan_vien.find((nv) => nv.ma_nhan_vien === s.ma_nhan_vien);
            const bienBan = db.bien_ban_ban_giao_ca.find((bb) => bb.ma_ca === s.ma_ca) || null;
            return { ...s, ten_nhan_vien: staff?.ho_ten || 'Thu ngân', bien_ban: bienBan };
        });

        if (!activeShift) {
            return { activeShift: null, allShifts, blockers: [], openCustomerTables: [] };
        }

        const shiftTxs = db.giao_dich.filter((g) => g.ma_ca === activeShift.ma_ca);
        const recon = computeShiftReconciliation(activeShift.tien_dau_ca, shiftTxs);
        const shiftInvoices = db.hoa_don.filter((h) =>
            shiftTxs.some((tx) => tx.ma_hoa_don === h.ma_hoa_don && tx.trang_thai_giao_dich === TRANG_THAI_GIAO_DICH.THANH_CONG)
        );
        const tongGiamGia = roundMoney(shiftInvoices.reduce((s, h) => s + Number(h.tien_giam_gia || 0), 0));

        // BR-30: Kiểm tra điều kiện chặn chốt ca
        const pendingInvoices = db.hoa_don.filter(
            (h) => h.trang_thai_hoa_don === TRANG_THAI_HOA_DON.CHO_THANH_TOAN
        );
        const pendingTxs = db.giao_dich.filter(
            (g) => g.trang_thai_giao_dich === TRANG_THAI_GIAO_DICH.DANG_XU_LY
        );
        const blockers = [];
        if (pendingInvoices.length > 0) {
            blockers.push(`Còn ${pendingInvoices.length} hóa đơn ở trạng thái Chờ thanh toán (BR-30).`);
        }
        if (pendingTxs.length > 0) {
            blockers.push(`Còn ${pendingTxs.length} giao dịch VietQR đang xử lý (BR-30).`);
        }

        // Bàn đang CoKhach hoặc ChoThanhToan (tạm tính) được bàn giao sang ca sau
        const openCustomerTables = db.ban
            .filter((b) => b.trang_thai === TRANG_THAI_BAN.CO_KHACH || b.trang_thai === TRANG_THAI_BAN.CHO_THANH_TOAN)
            .map((b) => {
                const order = db.don_goi_mon.find((d) => d.ma_ban === b.ma_ban && isOrderOpen(d));
                const total = order
                    ? roundMoney(
                          db.chi_tiet_don_goi_mon
                              .filter((ct) => ct.ma_don === order.ma_don && ct.trang_thai_mon !== TRANG_THAI_MON.DA_HUY)
                              .reduce((s, ct) => s + ct.so_luong * ct.don_gia_ap_dung, 0)
                      )
                    : 0;
                return { ...b, so_luong_khach: order?.so_luong_khach || 0, running_total: total };
            });

        return {
            activeShift: {
                ...activeShift,
                ...recon,
                tong_so_hoa_don: shiftInvoices.length,
                tong_giam_gia: tongGiamGia
            },
            allShifts,
            blockers,
            openCustomerTables
        };
    },

    openNewShift({ maNhanVien, tienDauCa }) {
        const initialCash = roundMoney(tienDauCa);
        if (initialCash < 0) throw new Error('Tiền đầu ca không được âm.');
        return storageRepository.mutate((db) => {
            const existing = db.ca_lam_viec.find((c) => c.trang_thai_ca === TRANG_THAI_CA.DANG_MO);
            if (existing) throw new Error(`Hiện đang có Ca #${existing.ma_ca} mở, hãy chốt ca trước khi mở ca mới.`);

            const newShift = {
                ma_ca: storageRepository.nextId(db.ca_lam_viec, 'ma_ca'),
                ma_nhan_vien: Number(maNhanVien),
                ma_quan_ly_duyet: null,
                ngay_lam_viec: new Date().toISOString().slice(0, 10),
                thoi_gian_bat_dau: new Date().toISOString(),
                thoi_gian_ket_thuc: null,
                tien_dau_ca: initialCash,
                tong_tien_mat: 0,
                tong_chuyen_khoan: 0,
                tien_mat_ly_thuyet: initialCash,
                tien_cuoi_ca_thuc_te: null,
                chenh_lech: null,
                ly_do_chenh_lech: null,
                trang_thai_ca: TRANG_THAI_CA.DANG_MO
            };
            db.ca_lam_viec.push(newShift);
            return newShift;
        }, 'open_shift');
    },

    /**
     * BR-28..BR-32: Chốt ca làm việc & lập Biên bản bàn giao ca.
     */
    closeShift({ tienCuoiCaThucTe, lyDoChenhLech = '', noiDungBanGiao = '', staffId }) {
        const summary = this.getActiveShiftSummary();
        if (!summary.activeShift) throw new Error('Không có ca làm việc nào đang mở.');
        if (summary.blockers.length > 0) {
            throw new Error(summary.blockers.join(' '));
        }
        if (tienCuoiCaThucTe === '' || tienCuoiCaThucTe === null || tienCuoiCaThucTe === undefined || Number(tienCuoiCaThucTe) < 0) {
            throw new Error('Vui lòng nhập số tiền mặt thực tế kiểm đếm cuối ca (>= 0).');
        }

        const actualCash = roundMoney(tienCuoiCaThucTe);
        const reason = String(lyDoChenhLech || '').trim();

        return storageRepository.mutate((db) => {
            const shift = db.ca_lam_viec.find((c) => c.ma_ca === summary.activeShift.ma_ca);
            if (!shift || shift.trang_thai_ca === TRANG_THAI_CA.DA_CHOT) {
                throw new Error('Ca làm việc đã chốt và khóa bất biến (BR-32).');
            }

            const shiftTxs = db.giao_dich.filter((g) => g.ma_ca === shift.ma_ca);
            const recon = computeShiftReconciliation(shift.tien_dau_ca, shiftTxs, actualCash);

            if (recon.requiresManagerApproval && !reason) {
                throw new Error('Phát hiện chênh lệch tiền mặt so với lý thuyết, bắt buộc nhập lý do chênh lệch (BR-31).');
            }

            shift.tong_tien_mat = recon.tong_tien_mat;
            shift.tong_chuyen_khoan = recon.tong_chuyen_khoan;
            shift.tien_mat_ly_thuyet = recon.tien_mat_ly_thuyet;
            shift.tien_cuoi_ca_thuc_te = actualCash;
            shift.chenh_lech = recon.chenh_lech;
            shift.ly_do_chenh_lech = recon.chenh_lech !== 0 ? reason : null;
            shift.thoi_gian_ket_thuc = new Date().toISOString();
            shift.trang_thai_ca = recon.requiresManagerApproval
                ? TRANG_THAI_CA.CHO_DUYET_CHENH_LECH
                : TRANG_THAI_CA.DA_CHOT;

            const openTableNames = summary.openCustomerTables.map((b) => `${b.so_ban} (${b.so_luong_khach} khách)`).join(', ');
            const handoverText = [
                noiDungBanGiao.trim(),
                openTableNames ? `Bàn đang phục vụ bàn giao ca sau: ${openTableNames}.` : 'Không có bàn đang phục vụ dang dở.'
            ]
                .filter(Boolean)
                .join(' ');

            const bienBan = {
                ma_bien_ban: storageRepository.nextId(db.bien_ban_ban_giao_ca, 'ma_bien_ban'),
                ma_ca: shift.ma_ca,
                thoi_gian_lap: new Date().toISOString(),
                so_ban_dang_mo: summary.openCustomerTables.length,
                tong_so_hoa_don: summary.activeShift.tong_so_hoa_don,
                tong_giam_gia: summary.activeShift.tong_giam_gia,
                noi_dung_ban_giao: handoverText,
                trang_thai_xac_nhan: shift.trang_thai_ca === TRANG_THAI_CA.DA_CHOT ? 'DaXacNhan' : 'ChoXacNhan'
            };
            db.bien_ban_ban_giao_ca.push(bienBan);

            const staff = db.nhan_vien.find((nv) => nv.ma_nhan_vien === Number(staffId));
            appendAudit(
                db,
                staff,
                'CHOT_CA',
                `Ca #${shift.ma_ca}`,
                `Chốt ca (${shift.trang_thai_ca}). Lý thuyết: ${shift.tien_mat_ly_thuyet.toLocaleString('vi-VN')}đ, Thực tế: ${actualCash.toLocaleString('vi-VN')}đ, Chênh lệch: ${recon.chenh_lech.toLocaleString('vi-VN')}đ.`
            );

            if (shift.trang_thai_ca === TRANG_THAI_CA.CHO_DUYET_CHENH_LECH) {
                db.thong_bao.unshift({
                    id: storageRepository.nextId(db.thong_bao, 'id'),
                    thoi_gian: new Date().toISOString(),
                    muc_do: 'warning',
                    tieu_de: `Ca #${shift.ma_ca} chờ duyệt chênh lệch`,
                    noi_dung: `Lệch quỹ ${recon.chenh_lech.toLocaleString('vi-VN')}đ. Lý do: ${reason}`,
                    vai_tro_nhan: ['QuanLy'],
                    da_doc: false
                });
            }

            return { shift, bienBan };
        }, 'close_shift');
    },

    approveShiftDiscrepancy(maCa, managerId, note = '') {
        return storageRepository.mutate((db) => {
            const shift = db.ca_lam_viec.find((c) => c.ma_ca === Number(maCa));
            if (!shift) throw new Error('Không tìm thấy ca làm việc.');
            if (shift.trang_thai_ca !== TRANG_THAI_CA.CHO_DUYET_CHENH_LECH) {
                throw new Error('Ca làm việc không ở trạng thái Chờ duyệt chênh lệch.');
            }
            shift.ma_quan_ly_duyet = Number(managerId);
            shift.trang_thai_ca = TRANG_THAI_CA.DA_CHOT;
            if (note) {
                shift.ly_do_chenh_lech = `${shift.ly_do_chenh_lech || ''} [QL duyệt: ${note}]`.trim();
            }
            const bb = db.bien_ban_ban_giao_ca.find((x) => x.ma_ca === shift.ma_ca);
            if (bb) bb.trang_thai_xac_nhan = 'DaXacNhan';

            const manager = db.nhan_vien.find((nv) => nv.ma_nhan_vien === Number(managerId));
            appendAudit(
                db,
                manager,
                'DUYET_CHOT_CA_LECH',
                `Ca #${shift.ma_ca}`,
                `Quản lý phê duyệt chênh lệch ${Number(shift.chenh_lech).toLocaleString('vi-VN')}đ và khóa ca.`
            );
            return shift;
        }, 'approve_shift_discrepancy');
    },

    /**
     * 1.3.10 & BR-31: Quản lý từ chối chênh lệch chốt ca -> mở lại ca để thu ngân kiểm đếm lại.
     */
    rejectShiftDiscrepancy(maCa, managerId, note = '') {
        const reason = String(note || '').trim();
        if (!reason) throw new Error('Vui lòng nhập lý do từ chối duyệt chênh lệch ca.');
        return storageRepository.mutate((db) => {
            const shift = db.ca_lam_viec.find((c) => c.ma_ca === Number(maCa));
            if (!shift) throw new Error('Không tìm thấy ca làm việc.');
            if (shift.trang_thai_ca !== TRANG_THAI_CA.CHO_DUYET_CHENH_LECH) {
                throw new Error('Ca làm việc không ở trạng thái Chờ duyệt chênh lệch.');
            }
            const oldDiff = shift.chenh_lech;
            shift.ma_quan_ly_duyet = Number(managerId);
            shift.trang_thai_ca = TRANG_THAI_CA.DANG_MO;
            shift.thoi_gian_ket_thuc = null;
            shift.tien_cuoi_ca_thuc_te = null;
            shift.chenh_lech = null;
            shift.ly_do_chenh_lech = `[QL từ chối lần trước: ${reason}]`;

            const bb = db.bien_ban_ban_giao_ca.find((x) => x.ma_ca === shift.ma_ca);
            if (bb) {
                bb.trang_thai_xac_nhan = 'TuChoi';
                bb.noi_dung_ban_giao = `${bb.noi_dung_ban_giao} [Từ chối: ${reason}]`.trim();
            }

            const manager = db.nhan_vien.find((nv) => nv.ma_nhan_vien === Number(managerId));
            appendAudit(
                db,
                manager,
                'TU_CHOI_CHOT_CA',
                `Ca #${shift.ma_ca}`,
                `Từ chối duyệt chênh lệch ${Number(oldDiff || 0).toLocaleString('vi-VN')}đ: ${reason}`
            );
            db.thong_bao.unshift({
                id: storageRepository.nextId(db.thong_bao, 'id'),
                thoi_gian: new Date().toISOString(),
                muc_do: 'danger',
                tieu_de: `Ca #${shift.ma_ca} bị từ chối chốt lệch quỹ`,
                noi_dung: `Quản lý yêu cầu đếm lại quỹ: ${reason}`,
                vai_tro_nhan: ['ThuNgan'],
                da_doc: false
            });
            return shift;
        }, 'reject_shift_discrepancy');
    },

    /**
     * UC-11 (Thu ngân): Báo cáo chi tiết ca làm việc.
     */
    getShiftDetailReport(maCa) {
        const db = storageRepository.load();
        const shift = db.ca_lam_viec.find((c) => c.ma_ca === Number(maCa));
        if (!shift) return null;
        const staff = db.nhan_vien.find((nv) => nv.ma_nhan_vien === shift.ma_nhan_vien);
        const approver = shift.ma_quan_ly_duyet
            ? db.nhan_vien.find((nv) => nv.ma_nhan_vien === shift.ma_quan_ly_duyet)
            : null;
        const bienBan = db.bien_ban_ban_giao_ca.find((bb) => bb.ma_ca === shift.ma_ca) || null;
        const txs = db.giao_dich.filter((g) => g.ma_ca === shift.ma_ca);
        const successTxs = txs.filter((g) => g.trang_thai_giao_dich === TRANG_THAI_GIAO_DICH.THANH_CONG);
        const recon = computeShiftReconciliation(shift.tien_dau_ca, txs, shift.tien_cuoi_ca_thuc_te);

        const invoiceIds = new Set(successTxs.map((t) => t.ma_hoa_don));
        const invoices = db.hoa_don
            .filter((h) => invoiceIds.has(h.ma_hoa_don))
            .map((h) => {
                const order = db.don_goi_mon.find((d) => d.ma_don === h.ma_don);
                const ban = db.ban.find((b) => b.ma_ban === order?.ma_ban);
                const invTxs = successTxs.filter((t) => t.ma_hoa_don === h.ma_hoa_don);
                return {
                    ...h,
                    so_ban: ban?.so_ban || '?',
                    phuong_thuc: [...new Set(invTxs.map((t) => t.phuong_thuc))].join(' + ')
                };
            });

        const startMs = new Date(shift.thoi_gian_bat_dau).getTime();
        const endMs = shift.thoi_gian_ket_thuc ? new Date(shift.thoi_gian_ket_thuc).getTime() : Date.now();
        const menuMap = new Map(db.mon_an.map((m) => [m.ma_mon, m]));
        const cancelledItems = db.chi_tiet_don_goi_mon
            .filter((ct) => {
                if (ct.trang_thai_mon !== TRANG_THAI_MON.DA_HUY) return false;
                const tMs = new Date(ct.thoi_gian_dat).getTime();
                return tMs >= startMs - 3600000 && tMs <= endMs;
            })
            .map((ct) => {
                const order = db.don_goi_mon.find((d) => d.ma_don === ct.ma_don);
                const ban = db.ban.find((b) => b.ma_ban === order?.ma_ban);
                return {
                    ...ct,
                    ten_mon: menuMap.get(ct.ma_mon)?.ten_mon || 'Món',
                    so_ban: ban?.so_ban || '?'
                };
            });

        return {
            shift: { ...shift, ...recon, ten_nhan_vien: staff?.ho_ten || 'Thu ngân', ten_quan_ly: approver?.ho_ten || null },
            bienBan,
            invoices,
            transactions: txs,
            cancelledItems,
            tong_giam_gia: roundMoney(invoices.reduce((s, h) => s + Number(h.tien_giam_gia || 0), 0)),
            tong_gia_tri_huy: roundMoney(cancelledItems.reduce((s, c) => s + Number(c.so_luong) * Number(c.don_gia_ap_dung), 0))
        };
    },

    listPromos() {
        const db = storageRepository.load();
        const usageMap = new Map();
        for (const h of db.hoa_don) {
            if (h.ma_khuyen_mai && h.trang_thai_hoa_don === TRANG_THAI_HOA_DON.DA_THANH_TOAN) {
                usageMap.set(h.ma_khuyen_mai, (usageMap.get(h.ma_khuyen_mai) || 0) + 1);
            }
        }
        return db.khuyen_mai.map((k) => ({
            ...k,
            so_lan_su_dung: usageMap.get(k.ma_khuyen_mai) || 0
        }));
    },

    savePromo(data) {
        const ma_code = String(data.ma_code || '').trim().toUpperCase();
        const ten_chuong_trinh = String(data.ten_chuong_trinh || '').trim();
        const gia_tri_giam = Number(data.gia_tri_giam);
        const dieu_kien_toi_thieu = Number(data.dieu_kien_toi_thieu || 0);
        if (!ma_code || !ten_chuong_trinh || !(gia_tri_giam > 0)) {
            throw new Error('Vui lòng nhập mã code, tên chương trình và giá trị giảm hợp lệ.');
        }

        return storageRepository.mutate((db) => {
            const dup = db.khuyen_mai.find(
                (k) => k.ma_code.toUpperCase() === ma_code && k.ma_khuyen_mai !== Number(data.ma_khuyen_mai)
            );
            if (dup) throw new Error(`Mã khuyến mại ${ma_code} đã tồn tại.`);

            if (data.ma_khuyen_mai) {
                const idx = db.khuyen_mai.findIndex((k) => k.ma_khuyen_mai === Number(data.ma_khuyen_mai));
                if (idx === -1) throw new Error('Không tìm thấy chương trình khuyến mại.');
                db.khuyen_mai[idx] = {
                    ...db.khuyen_mai[idx],
                    ma_code,
                    ten_chuong_trinh,
                    loai_giam_gia: data.loai_giam_gia || 'PhanTram',
                    gia_tri_giam,
                    dieu_kien_toi_thieu,
                    ngay_bat_dau: data.ngay_bat_dau || db.khuyen_mai[idx].ngay_bat_dau,
                    ngay_ket_thuc: data.ngay_ket_thuc || db.khuyen_mai[idx].ngay_ket_thuc,
                    trang_thai: data.trang_thai || TRANG_THAI_KM.KICH_HOAT
                };
                return db.khuyen_mai[idx];
            }

            const newPromo = {
                ma_khuyen_mai: storageRepository.nextId(db.khuyen_mai, 'ma_khuyen_mai'),
                ma_code,
                ten_chuong_trinh,
                loai_giam_gia: data.loai_giam_gia || 'PhanTram',
                gia_tri_giam,
                dieu_kien_toi_thieu,
                ngay_bat_dau: data.ngay_bat_dau || new Date().toISOString().slice(0, 10),
                ngay_ket_thuc: data.ngay_ket_thuc || new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10),
                trang_thai: data.trang_thai || TRANG_THAI_KM.KICH_HOAT
            };
            db.khuyen_mai.push(newPromo);
            return newPromo;
        }, 'save_promo');
    },

    setPromoStatus(maKhuyenMai, trangThai, actorId = null) {
        if (!Object.values(TRANG_THAI_KM).includes(trangThai)) {
            throw new Error('Trạng thái khuyến mại không hợp lệ.');
        }
        return storageRepository.mutate((db) => {
            const p = db.khuyen_mai.find((k) => k.ma_khuyen_mai === Number(maKhuyenMai));
            if (!p) throw new Error('Không tìm thấy mã khuyến mại.');
            p.trang_thai = trangThai;
            const actor = actorId ? db.nhan_vien.find((nv) => nv.ma_nhan_vien === Number(actorId)) : null;
            appendAudit(db, actor, 'CAP_NHAT_KHUYEN_MAI', p.ma_code, `Chuyển trạng thái sang ${trangThai}.`);
            return p;
        }, 'set_promo_status');
    },

    togglePromoStatus(maKhuyenMai) {
        return storageRepository.mutate((db) => {
            const p = db.khuyen_mai.find((k) => k.ma_khuyen_mai === Number(maKhuyenMai));
            if (!p) throw new Error('Không tìm thấy mã khuyến mại.');
            p.trang_thai = p.trang_thai === TRANG_THAI_KM.KICH_HOAT ? TRANG_THAI_KM.TAM_NGUNG : TRANG_THAI_KM.KICH_HOAT;
            return p;
        }, 'toggle_promo');
    }
};
