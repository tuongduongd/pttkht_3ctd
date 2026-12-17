/**
 * Tầng 1 (Domain): Các hàm thuần (Pure Functions) hiện thực hóa 32 Quy tắc Nghiệp vụ
 * (BR-01 đến BR-32) cho hệ thống Bia Hơi POS. Không phụ thuộc DOM hay Storage.
 */
import {
    VAT_RATE,
    STOCKTAKE_APPROVAL_THRESHOLD,
    VAI_TRO,
    TRANG_THAI_MON,
    TRANG_THAI_DON,
    TRANG_THAI_TON,
    MUC_DO_CANH_BAO,
    LOAI_NGUYEN_LIEU,
    TRANG_THAI_KM,
    PHUONG_THUC_TT,
    TRANG_THAI_GIAO_DICH
} from './enums.js';

const vndFormatter = new Intl.NumberFormat('vi-VN');
const qtyFormatter = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 0, maximumFractionDigits: 3 });

export function roundMoney(val) {
    return Math.round(Number(val) || 0);
}

export function roundQty(val) {
    return Math.round((Number(val) || 0) * 1000) / 1000;
}

export function formatVND(amount) {
    return `${vndFormatter.format(roundMoney(amount))}đ`;
}

export function formatQty(val) {
    return qtyFormatter.format(roundQty(val));
}

export function formatTimeHM(isoString) {
    if (!isoString) return '--:--';
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return '--:--';
    return new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit' }).format(d);
}

export function formatDateTimeVN(isoString) {
    if (!isoString) return '--';
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return '--';
    return new Intl.DateTimeFormat('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    }).format(d);
}

export function formatDateVN(isoOrDate) {
    if (!isoOrDate) return '--';
    const d = new Date(isoOrDate);
    if (Number.isNaN(d.getTime())) return '--';
    return new Intl.DateTimeFormat('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
    }).format(d);
}

/**
 * BR-03, BR-05: Chỉ hủy/sửa trực tiếp khi món còn ChoLam.
 * Khi DangLam hoặc DaXong bắt buộc xác thực Quản lý và ghi lý do.
 */
export function canCancelItemDirectly(trangThaiMon) {
    return trangThaiMon === TRANG_THAI_MON.CHO_LAM;
}

export function requiresManagerApprovalToCancel(trangThaiMon) {
    return trangThaiMon === TRANG_THAI_MON.DANG_LAM || trangThaiMon === TRANG_THAI_MON.DA_XONG;
}

/**
 * BR-08: Chỉ cho phép hoàn tác DaXong -> DangLam khi chưa DaPhucVu.
 */
export function canUndoCookedItem(trangThaiMon) {
    return trangThaiMon === TRANG_THAI_MON.DA_XONG;
}

/**
 * BR-07: Xếp hàng đợi FIFO tăng dần theo thoi_gian_dat; món Làm lại đẩy lên đầu.
 */
export function sortKdsQueue(items) {
    return [...items].sort((a, b) => {
        const prioA = a.uu_tien_lam_lai ? 1 : 0;
        const prioB = b.uu_tien_lam_lai ? 1 : 0;
        if (prioA !== prioB) return prioB - prioA;
        return new Date(a.thoi_gian_dat).getTime() - new Date(b.thoi_gian_dat).getTime();
    });
}

/**
 * Đồng bộ trạng thái đơn gọi món từ tập chi tiết món hiện tại.
 */
export function deriveOrderStatus(items, isPaid = false) {
    if (isPaid) return TRANG_THAI_DON.DA_THANH_TOAN;
    if (!items || items.length === 0) return TRANG_THAI_DON.MOI;

    const active = items.filter((i) => i.trang_thai_mon !== TRANG_THAI_MON.DA_HUY);
    if (active.length === 0) return TRANG_THAI_DON.DA_HUY;

    const allServed = active.every((i) => i.trang_thai_mon === TRANG_THAI_MON.DA_PHUC_VU);
    if (allServed) return TRANG_THAI_DON.DA_PHUC_VU;

    const allDoneOrServed = active.every(
        (i) => i.trang_thai_mon === TRANG_THAI_MON.DA_XONG || i.trang_thai_mon === TRANG_THAI_MON.DA_PHUC_VU
    );
    if (allDoneOrServed) return TRANG_THAI_DON.HOAN_TAT_CHE_BIEN;

    const anyCookingOrDone = active.some(
        (i) =>
            i.trang_thai_mon === TRANG_THAI_MON.DANG_LAM ||
            i.trang_thai_mon === TRANG_THAI_MON.DA_XONG ||
            i.trang_thai_mon === TRANG_THAI_MON.DA_PHUC_VU
    );
    if (anyCookingOrDone) return TRANG_THAI_DON.DANG_CHE_BIEN;

    return TRANG_THAI_DON.DA_GUI;
}

/**
 * BR-10: Tìm các dòng món còn dang dở chưa cho phép chốt hóa đơn.
 */
export function findUnfinishedOrderItems(items) {
    return (items || []).filter(
        (i) =>
            i.trang_thai_mon === TRANG_THAI_MON.CHO_LAM ||
            i.trang_thai_mon === TRANG_THAI_MON.DANG_LAM ||
            i.trang_thai_mon === TRANG_THAI_MON.DA_XONG
    );
}

/**
 * BR-11, BR-12: Tính tiền hóa đơn VNĐ và kiểm tra điều kiện khuyến mại.
 * thanh_tien_cuoi = (tong_tien_hang - tien_giam_gia) + thue_gtgt
 */
export function validatePromoForSubtotal(promo, tongTienHang, now = new Date()) {
    if (!promo) return { valid: false, reason: 'Mã khuyến mại không tồn tại.' };
    if (promo.trang_thai !== TRANG_THAI_KM.KICH_HOAT) {
        return { valid: false, reason: `Mã ${promo.ma_code} đang tạm ngừng hoặc hết hạn.` };
    }
    const start = new Date(promo.ngay_bat_dau);
    const end = new Date(promo.ngay_ket_thuc);
    if (now < start || now > end) {
        return { valid: false, reason: `Mã ${promo.ma_code} ngoài thời gian áp dụng.` };
    }
    if (tongTienHang < Number(promo.dieu_kien_toi_thieu || 0)) {
        return {
            valid: false,
            reason: `Đơn tối thiểu ${formatVND(promo.dieu_kien_toi_thieu)} mới áp dụng được mã ${promo.ma_code}.`
        };
    }
    return { valid: true };
}

export function calculateInvoiceTotals(servedItems, promo = null, vatRate = VAT_RATE, now = new Date()) {
    const validLines = (servedItems || []).filter((i) => i.trang_thai_mon === TRANG_THAI_MON.DA_PHUC_VU);
    const tong_tien_hang = roundMoney(
        validLines.reduce((sum, item) => sum + Number(item.so_luong) * Number(item.don_gia_ap_dung), 0)
    );

    let tien_giam_gia = 0;
    let appliedPromo = null;
    let promoError = null;

    if (promo) {
        const check = validatePromoForSubtotal(promo, tong_tien_hang, now);
        if (check.valid) {
            appliedPromo = promo;
            if (promo.loai_giam_gia === 'PhanTram') {
                tien_giam_gia = roundMoney((tong_tien_hang * Number(promo.gia_tri_giam)) / 100);
            } else {
                tien_giam_gia = roundMoney(promo.gia_tri_giam);
            }
            if (tien_giam_gia > tong_tien_hang) tien_giam_gia = tong_tien_hang;
        } else {
            promoError = check.reason;
        }
    }

    const subtotalAfterDiscount = Math.max(0, tong_tien_hang - tien_giam_gia);
    const thue_gtgt = roundMoney(subtotalAfterDiscount * vatRate);
    const thanh_tien_cuoi = subtotalAfterDiscount + thue_gtgt;

    return {
        tong_tien_hang,
        tien_giam_gia,
        thue_gtgt,
        thanh_tien_cuoi,
        appliedPromo,
        promoError
    };
}

/**
 * BR-16: Quy đổi đơn vị nhập sang đơn vị chuẩn theo he_so_quy_doi.
 */
export function convertImportQuantity(soLuongNhap, heSoQuyDoi) {
    const qty = Number(soLuongNhap);
    const factor = Number(heSoQuyDoi);
    if (!(qty > 0) || !(factor > 0)) {
        throw new Error('Số lượng nhập và hệ số quy đổi phải lớn hơn 0.');
    }
    return roundQty(qty * factor);
}

/**
 * Tính giá nhập bình quân gia quyền khi nhập kho mới.
 */
export function computeWeightedAverageCost(oldQty, oldAvgPrice, addedStdQty, addedTotalCost) {
    const safeOldQty = Math.max(0, Number(oldQty) || 0);
    const totalQty = safeOldQty + Number(addedStdQty);
    if (totalQty <= 0) return roundMoney(oldAvgPrice);
    const oldVal = safeOldQty * (Number(oldAvgPrice) || 0);
    return roundMoney((oldVal + Number(addedTotalCost)) / totalQty);
}

/**
 * BR-20: Bia hơi tươi và thực phẩm tươi sống bắt buộc có han_su_dung >= CURRENT_DATE.
 */
export function validateExpiryDate(loaiNguyenLieu, hanSuDung, todayIsoDate = new Date().toISOString().slice(0, 10)) {
    const requiresFreshCheck =
        loaiNguyenLieu === LOAI_NGUYEN_LIEU.BIA_HOI ||
        loaiNguyenLieu === LOAI_NGUYEN_LIEU.THUC_PHAM_TUOI;

    if (!requiresFreshCheck) {
        if (!hanSuDung) return { valid: true };
    } else if (!hanSuDung) {
        return { valid: false, reason: 'Bia hơi tươi và thực phẩm tươi sống bắt buộc phải nhập hạn sử dụng.' };
    }

    if (hanSuDung < todayIsoDate) {
        return { valid: false, reason: `Hạn sử dụng (${hanSuDung}) không được nhỏ hơn ngày hôm nay (${todayIsoDate}).` };
    }
    return { valid: true };
}

/**
 * BR-18, BR-21: Tính trạng thái tồn kho & mức độ cảnh báo.
 */
export function computeStockStatus(soLuongTon, nguongToiThieu) {
    const ton = roundQty(soLuongTon);
    const nguong = roundQty(nguongToiThieu);
    if (ton <= 0) return TRANG_THAI_TON.HET_HANG;
    if (ton <= nguong) return TRANG_THAI_TON.SAP_HET;
    return TRANG_THAI_TON.DU_TON;
}

export function computeAlertSeverity(soLuongTon, nguongToiThieu) {
    const ton = roundQty(soLuongTon);
    const nguong = roundQty(nguongToiThieu);
    if (ton <= 0) return MUC_DO_CANH_BAO.KHAN_CAP;
    if (ton <= nguong) return MUC_DO_CANH_BAO.CAN_NHAP;
    return null;
}

/**
 * BR-22: Kiểm kho thực tế có độ lệch > 3% bắt buộc chuyển ChoDuyet chờ Quản lý.
 */
export function evaluateStocktakeDeviation(items) {
    let maxDeviationRatio = 0;
    let requiresApproval = false;
    const evaluated = (items || []).map((item) => {
        const book = roundQty(item.ton_so_sach);
        const actual = roundQty(item.ton_thuc_te);
        const diff = roundQty(actual - book);
        let ratio = 0;
        if (book <= 0) {
            ratio = Math.abs(diff) > 0 ? 1 : 0;
        } else {
            ratio = Math.abs(diff) / Math.abs(book);
        }
        if (ratio > STOCKTAKE_APPROVAL_THRESHOLD) {
            requiresApproval = true;
        }
        if (ratio > maxDeviationRatio) {
            maxDeviationRatio = ratio;
        }
        return {
            ...item,
            ton_so_sach: book,
            ton_thuc_te: actual,
            chenh_lech: diff,
            deviation_percent: Math.round(ratio * 10000) / 100
        };
    });

    return {
        items: evaluated,
        requiresApproval,
        maxDeviationPercent: Math.round(maxDeviationRatio * 10000) / 100
    };
}

/**
 * BR-28, BR-29, BR-31: Tính đối soát chốt ca làm việc.
 * Tách bạch hoàn toàn Tiền mặt vs VietQR.
 */
export function computeShiftReconciliation(tienDauCa, transactions, tienCuoiCaThucTe = null) {
    const successful = (transactions || []).filter((tx) => tx.trang_thai_giao_dich === TRANG_THAI_GIAO_DICH.THANH_CONG);
    const tong_tien_mat = roundMoney(
        successful
            .filter((tx) => tx.phuong_thuc === PHUONG_THUC_TT.TIEN_MAT)
            .reduce((sum, tx) => sum + Number(tx.so_tien_thanh_toan), 0)
    );
    const tong_chuyen_khoan = roundMoney(
        successful
            .filter((tx) => tx.phuong_thuc === PHUONG_THUC_TT.VIETQR || tx.phuong_thuc === PHUONG_THUC_TT.THE)
            .reduce((sum, tx) => sum + Number(tx.so_tien_thanh_toan), 0)
    );
    const tien_mat_ly_thuyet = roundMoney(Number(tienDauCa) + tong_tien_mat);

    let chenh_lech = null;
    let requiresManagerApproval = false;
    if (tienCuoiCaThucTe !== null && tienCuoiCaThucTe !== undefined && tienCuoiCaThucTe !== '') {
        chenh_lech = roundMoney(Number(tienCuoiCaThucTe) - tien_mat_ly_thuyet);
        requiresManagerApproval = chenh_lech !== 0;
    }

    return {
        tong_tien_mat,
        tong_chuyen_khoan,
        tong_doanh_thu: roundMoney(tong_tien_mat + tong_chuyen_khoan),
        tien_mat_ly_thuyet,
        chenh_lech,
        requiresManagerApproval
    };
}

/**
 * BR-06: Kiểm tra quyền truy cập khu chế biến (Bep / QuayBar) theo vai trò và khu phân công.
 */
export function canAccessKitchenZone(vaiTro, staffZone, targetZone) {
    if (vaiTro === VAI_TRO.QUAN_LY) return true;
    if (vaiTro === VAI_TRO.BEP_PHA_CHE) {
        return Boolean(staffZone) && staffZone === targetZone;
    }
    return false;
}

/**
 * UC-6 Luồng phụ 5b: Tính tổng số tiền đã thu (ThanhCong) và số tiền còn lại của hóa đơn khi thanh toán tách phần.
 */
export function computeInvoicePaidSummary(thanhTienCuoi, transactions) {
    const total = roundMoney(thanhTienCuoi);
    const da_thu = roundMoney(
        (transactions || [])
            .filter((tx) => tx.trang_thai_giao_dich === TRANG_THAI_GIAO_DICH.THANH_CONG)
            .reduce((sum, tx) => sum + Number(tx.so_tien_thanh_toan || 0), 0)
    );
    const con_lai = Math.max(0, roundMoney(total - da_thu));
    return {
        da_thu,
        con_lai,
        is_fully_paid: con_lai <= 0 && total >= 0
    };
}

/**
 * BR-20: Kiểm tra nguyên liệu sắp hết hạn hoặc đã quá hạn.
 */
export function isIngredientExpiringSoon(
    hanSuDung,
    warnDays = 2,
    todayIso = new Date().toISOString().slice(0, 10)
) {
    if (!hanSuDung) {
        return { expired: false, expiringSoon: false, daysLeft: null };
    }
    const expDate = new Date(`${String(hanSuDung).slice(0, 10)}T00:00:00Z`);
    const todayDate = new Date(`${String(todayIso).slice(0, 10)}T00:00:00Z`);
    if (Number.isNaN(expDate.getTime()) || Number.isNaN(todayDate.getTime())) {
        return { expired: false, expiringSoon: false, daysLeft: null };
    }
    const daysLeft = Math.floor((expDate.getTime() - todayDate.getTime()) / 86400000);
    return {
        expired: daysLeft < 0,
        expiringSoon: daysLeft >= 0 && daysLeft <= warnDays,
        daysLeft
    };
}

/**
 * UC-11: Sinh chuỗi CSV có UTF-8 BOM để mở chuẩn tiếng Việt trong Excel.
 */
export function buildCsvString(headers, rows) {
    const escapeCell = (cell) => {
        const str = String(cell ?? '');
        if (/[",\r\n]/.test(str)) {
            return `"${str.replace(/"/g, '""')}"`;
        }
        return str;
    };
    const lines = [headers.map(escapeCell).join(',')];
    for (const row of rows || []) {
        lines.push((row || []).map(escapeCell).join(','));
    }
    return `\uFEFF${lines.join('\r\n')}`;
}
