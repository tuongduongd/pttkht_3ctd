/**
 * Tầng 1 (Domain): Định nghĩa toàn bộ Enum trạng thái cho 11 máy trạng thái,
 * 5 vai trò RBAC, bảng token hiển thị (tĩnh để Tailwind CDN compile đầy đủ)
 * và các hằng số nghiệp vụ cốt lõi.
 */

export const VAT_RATE = 0.08;
export const STOCKTAKE_APPROVAL_THRESHOLD = 0.03;

export const VAI_TRO = Object.freeze({
    PHUC_VU: 'PhucVu',
    BEP_PHA_CHE: 'BepPhaChe',
    THU_NGAN: 'ThuNgan',
    THU_KHO: 'ThuKho',
    QUAN_LY: 'QuanLy'
});

export const VAI_TRO_META = Object.freeze({
    [VAI_TRO.PHUC_VU]: {
        label: 'Nhân viên phục vụ',
        short: 'Phục vụ',
        defaultRoute: 'table-map',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        dotClass: 'bg-emerald-500'
    },
    [VAI_TRO.BEP_PHA_CHE]: {
        label: 'Bếp / Pha chế',
        short: 'Bếp & Bar',
        defaultRoute: 'kitchen',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
        dotClass: 'bg-amber-500'
    },
    [VAI_TRO.THU_NGAN]: {
        label: 'Thu ngân',
        short: 'Thu ngân',
        defaultRoute: 'cashier',
        badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
        dotClass: 'bg-blue-500'
    },
    [VAI_TRO.THU_KHO]: {
        label: 'Thủ kho',
        short: 'Thủ kho',
        defaultRoute: 'inventory',
        badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
        dotClass: 'bg-violet-500'
    },
    [VAI_TRO.QUAN_LY]: {
        label: 'Quản lý nhà hàng',
        short: 'Quản lý',
        defaultRoute: 'manager',
        badgeClass: 'bg-navy-soft text-navy border-blue-200',
        dotClass: 'bg-navy'
    }
});

// 1. Máy trạng thái Bàn (ban.trang_thai)
export const TRANG_THAI_BAN = Object.freeze({
    TRONG: 'Trong',
    CO_KHACH: 'CoKhach',
    CHO_THANH_TOAN: 'ChoThanhToan',
    CHO_DON: 'ChoDon'
});

export const TRANG_THAI_BAN_META = Object.freeze({
    [TRANG_THAI_BAN.TRONG]: {
        label: 'Bàn trống',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        dotClass: 'bg-emerald-500',
        cardBorderClass: 'border-emerald-300 bg-white hover:border-emerald-500',
        accentBarClass: 'bg-emerald-500'
    },
    [TRANG_THAI_BAN.CO_KHACH]: {
        label: 'Có khách',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-300',
        dotClass: 'bg-amber-500',
        cardBorderClass: 'border-amber-400 bg-amber-50/40 hover:border-amber-600',
        accentBarClass: 'bg-amber-500'
    },
    [TRANG_THAI_BAN.CHO_THANH_TOAN]: {
        label: 'Chờ thanh toán',
        badgeClass: 'bg-blue-50 text-blue-700 border-blue-300',
        dotClass: 'bg-blue-600',
        cardBorderClass: 'border-blue-400 bg-blue-50/40 hover:border-blue-600',
        accentBarClass: 'bg-blue-600'
    },
    [TRANG_THAI_BAN.CHO_DON]: {
        label: 'Chờ dọn',
        badgeClass: 'bg-violet-50 text-violet-700 border-violet-300',
        dotClass: 'bg-violet-500',
        cardBorderClass: 'border-violet-300 bg-violet-50/40 hover:border-violet-500',
        accentBarClass: 'bg-violet-500'
    }
});

// 2. Máy trạng thái Đơn gọi món (don_goi_mon.trang_thai)
export const TRANG_THAI_DON = Object.freeze({
    MOI: 'Moi',
    DA_GUI: 'DaGui',
    DANG_CHE_BIEN: 'DangCheBien',
    HOAN_TAT_CHE_BIEN: 'HoanTatCheBien',
    DA_PHUC_VU: 'DaPhucVu',
    DA_THANH_TOAN: 'DaThanhToan',
    DA_HUY: 'DaHuy'
});

export const TRANG_THAI_DON_META = Object.freeze({
    [TRANG_THAI_DON.MOI]: { label: 'Đơn mới', badgeClass: 'bg-slate-100 text-slate-700 border-slate-200', dotClass: 'bg-slate-500' },
    [TRANG_THAI_DON.DA_GUI]: { label: 'Đã gửi bếp', badgeClass: 'bg-blue-50 text-blue-700 border-blue-200', dotClass: 'bg-blue-500' },
    [TRANG_THAI_DON.DANG_CHE_BIEN]: { label: 'Đang chế biến', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200', dotClass: 'bg-amber-500' },
    [TRANG_THAI_DON.HOAN_TAT_CHE_BIEN]: { label: 'Hoàn tất chế biến', badgeClass: 'bg-teal-50 text-teal-700 border-teal-200', dotClass: 'bg-teal-500' },
    [TRANG_THAI_DON.DA_PHUC_VU]: { label: 'Đã phục vụ hết', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200', dotClass: 'bg-emerald-500' },
    [TRANG_THAI_DON.DA_THANH_TOAN]: { label: 'Đã thanh toán', badgeClass: 'bg-navy-soft text-navy border-blue-200', dotClass: 'bg-navy' },
    [TRANG_THAI_DON.DA_HUY]: { label: 'Đã hủy', badgeClass: 'bg-rose-50 text-rose-700 border-rose-200', dotClass: 'bg-rose-500' }
});

// 3. Máy trạng thái Chi tiết món (chi_tiet_don_goi_mon.trang_thai_mon)
export const TRANG_THAI_MON = Object.freeze({
    CHO_LAM: 'ChoLam',
    DANG_LAM: 'DangLam',
    DA_XONG: 'DaXong',
    DA_PHUC_VU: 'DaPhucVu',
    DA_HUY: 'DaHuy'
});

export const TRANG_THAI_MON_META = Object.freeze({
    [TRANG_THAI_MON.CHO_LAM]: {
        label: 'Chờ làm',
        badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
        dotClass: 'bg-blue-500'
    },
    [TRANG_THAI_MON.DANG_LAM]: {
        label: 'Đang làm',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-300',
        dotClass: 'bg-amber-500'
    },
    [TRANG_THAI_MON.DA_XONG]: {
        label: 'Đã xong (Chờ ra đồ)',
        badgeClass: 'bg-teal-50 text-teal-800 border-teal-300',
        dotClass: 'bg-teal-500'
    },
    [TRANG_THAI_MON.DA_PHUC_VU]: {
        label: 'Đã phục vụ',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        dotClass: 'bg-emerald-500'
    },
    [TRANG_THAI_MON.DA_HUY]: {
        label: 'Đã hủy',
        badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
        dotClass: 'bg-rose-500'
    }
});

// 4. Máy trạng thái Món ăn (mon_an.trang_thai_phuc_vu)
export const TRANG_THAI_PHUC_VU = Object.freeze({
    CON_MON: 'ConMon',
    TAM_HET: 'TamHet',
    NGUNG_KINH_DOANH: 'NgungKinhDoanh',
    DA_XOA: 'DaXoa'
});

export const TRANG_THAI_PHUC_VU_META = Object.freeze({
    [TRANG_THAI_PHUC_VU.CON_MON]: { label: 'Còn món', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200', dotClass: 'bg-emerald-500' },
    [TRANG_THAI_PHUC_VU.TAM_HET]: { label: 'Tạm hết', badgeClass: 'bg-rose-50 text-rose-700 border-rose-200', dotClass: 'bg-rose-500' },
    [TRANG_THAI_PHUC_VU.NGUNG_KINH_DOANH]: { label: 'Ngừng kinh doanh', badgeClass: 'bg-slate-100 text-slate-600 border-slate-300', dotClass: 'bg-slate-500' },
    [TRANG_THAI_PHUC_VU.DA_XOA]: { label: 'Đã xóa', badgeClass: 'bg-slate-100 text-slate-400 border-slate-200', dotClass: 'bg-slate-400' }
});

export const KHU_CHE_BIEN = Object.freeze({
    BEP: 'Bep',
    QUAY_BAR: 'QuayBar'
});

export const KHU_CHE_BIEN_META = Object.freeze({
    [KHU_CHE_BIEN.BEP]: { label: 'Khu Bếp', badgeClass: 'bg-orange-50 text-orange-800 border-orange-200', dotClass: 'bg-orange-500' },
    [KHU_CHE_BIEN.QUAY_BAR]: { label: 'Quầy Bar / Bia', badgeClass: 'bg-sky-50 text-sky-800 border-sky-200', dotClass: 'bg-sky-500' }
});

// 5. Máy trạng thái Hóa đơn (hoa_don.trang_thai_hoa_don)
export const TRANG_THAI_HOA_DON = Object.freeze({
    TAM_TINH: 'TamTinh',
    CHO_THANH_TOAN: 'ChoThanhToan',
    DA_THANH_TOAN: 'DaThanhToan',
    DA_HUY: 'DaHuy'
});

export const TRANG_THAI_HOA_DON_META = Object.freeze({
    [TRANG_THAI_HOA_DON.TAM_TINH]: { label: 'Tạm tính', badgeClass: 'bg-slate-100 text-slate-700 border-slate-200', dotClass: 'bg-slate-500' },
    [TRANG_THAI_HOA_DON.CHO_THANH_TOAN]: { label: 'Chờ thanh toán', badgeClass: 'bg-blue-50 text-blue-700 border-blue-200', dotClass: 'bg-blue-500' },
    [TRANG_THAI_HOA_DON.DA_THANH_TOAN]: { label: 'Đã thanh toán (Khóa)', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200', dotClass: 'bg-emerald-500' },
    [TRANG_THAI_HOA_DON.DA_HUY]: { label: 'Đã hủy', badgeClass: 'bg-rose-50 text-rose-700 border-rose-200', dotClass: 'bg-rose-500' }
});

// 6. Giao dịch
export const PHUONG_THUC_TT = Object.freeze({
    TIEN_MAT: 'TienMat',
    VIETQR: 'VietQR',
    THE: 'The'
});

export const TRANG_THAI_GIAO_DICH = Object.freeze({
    DANG_XU_LY: 'DangXuLy',
    THANH_CONG: 'ThanhCong',
    THAT_BAI: 'ThatBai'
});

export const TRANG_THAI_GIAO_DICH_META = Object.freeze({
    [TRANG_THAI_GIAO_DICH.DANG_XU_LY]: { label: 'Đang xử lý', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200', dotClass: 'bg-amber-500' },
    [TRANG_THAI_GIAO_DICH.THANH_CONG]: { label: 'Thành công', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200', dotClass: 'bg-emerald-500' },
    [TRANG_THAI_GIAO_DICH.THAT_BAI]: { label: 'Thất bại', badgeClass: 'bg-rose-50 text-rose-700 border-rose-200', dotClass: 'bg-rose-500' }
});

// 7. Nguyên liệu
export const LOAI_NGUYEN_LIEU = Object.freeze({
    BIA_HOI: 'BiaHoi',
    DO_UONG_DONG_CHAI: 'DoUongDongChai',
    THUC_PHAM_TUOI: 'ThucPhamTuoi',
    GIA_VI_VAT_TU: 'GiaViVatTu'
});

export const LOAI_NGUYEN_LIEU_LABEL = Object.freeze({
    [LOAI_NGUYEN_LIEU.BIA_HOI]: 'Bia hơi tươi',
    [LOAI_NGUYEN_LIEU.DO_UONG_DONG_CHAI]: 'Đồ uống đóng chai',
    [LOAI_NGUYEN_LIEU.THUC_PHAM_TUOI]: 'Thực phẩm tươi',
    [LOAI_NGUYEN_LIEU.GIA_VI_VAT_TU]: 'Gia vị & Vật tư'
});

export const TRANG_THAI_TON = Object.freeze({
    DU_TON: 'DuTon',
    SAP_HET: 'SapHet',
    HET_HANG: 'HetHang',
    NGUNG_SU_DUNG: 'NgungSuDung'
});

export const TRANG_THAI_TON_META = Object.freeze({
    [TRANG_THAI_TON.DU_TON]: { label: 'Đủ tồn', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200', dotClass: 'bg-emerald-500' },
    [TRANG_THAI_TON.SAP_HET]: { label: 'Sắp hết', badgeClass: 'bg-amber-50 text-amber-800 border-amber-300', dotClass: 'bg-amber-500' },
    [TRANG_THAI_TON.HET_HANG]: { label: 'Hết hàng', badgeClass: 'bg-rose-50 text-rose-700 border-rose-300', dotClass: 'bg-rose-600' },
    [TRANG_THAI_TON.NGUNG_SU_DUNG]: { label: 'Ngừng sử dụng', badgeClass: 'bg-slate-100 text-slate-600 border-slate-200', dotClass: 'bg-slate-400' }
});

// 8. Phiếu nhập / xuất
export const LOAI_XUAT = Object.freeze({
    XUAT_SU_DUNG: 'XuatSuDung',
    XUAT_HUY: 'XuatHuy',
    TU_DONG_THEO_MON: 'TuDongTheoMon'
});

export const TRANG_THAI_PHIEU = Object.freeze({
    NHAP: 'Nhap',
    DA_XAC_NHAN: 'DaXacNhan',
    DA_HUY: 'DaHuy'
});

// 9. Phiếu kiểm kho
export const TRANG_THAI_KIEM_KHO = Object.freeze({
    CHO_KIEM_TRA: 'ChoKiemTra',
    CHO_DUYET: 'ChoDuyet',
    DA_DIEU_CHINH: 'DaDieuChinh',
    TU_CHOI: 'TuChoi'
});

export const TRANG_THAI_KIEM_KHO_META = Object.freeze({
    [TRANG_THAI_KIEM_KHO.CHO_KIEM_TRA]: { label: 'Chờ kiểm tra', badgeClass: 'bg-slate-100 text-slate-700 border-slate-200', dotClass: 'bg-slate-500' },
    [TRANG_THAI_KIEM_KHO.CHO_DUYET]: { label: 'Chờ Quản lý duyệt (>3%)', badgeClass: 'bg-amber-50 text-amber-800 border-amber-300', dotClass: 'bg-amber-500' },
    [TRANG_THAI_KIEM_KHO.DA_DIEU_CHINH]: { label: 'Đã điều chỉnh (Khóa)', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200', dotClass: 'bg-emerald-500' },
    [TRANG_THAI_KIEM_KHO.TU_CHOI]: { label: 'Từ chối', badgeClass: 'bg-rose-50 text-rose-700 border-rose-200', dotClass: 'bg-rose-500' }
});

// 10. Cảnh báo tồn kho
export const MUC_DO_CANH_BAO = Object.freeze({
    CAN_NHAP: 'CanNhap',
    KHAN_CAP: 'KhanCap'
});

export const TRANG_THAI_CANH_BAO = Object.freeze({
    MOI: 'Moi',
    DA_XEM: 'DaXem',
    DA_XU_LY: 'DaXuLy'
});

// 11. Ca làm việc
export const TRANG_THAI_CA = Object.freeze({
    DANG_MO: 'DangMo',
    CHO_DUYET_CHENH_LECH: 'ChoDuyetChenhLech',
    DA_CHOT: 'DaChot'
});

export const TRANG_THAI_CA_META = Object.freeze({
    [TRANG_THAI_CA.DANG_MO]: { label: 'Đang mở ca', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200', dotClass: 'bg-emerald-500' },
    [TRANG_THAI_CA.CHO_DUYET_CHENH_LECH]: { label: 'Chờ duyệt chênh lệch', badgeClass: 'bg-amber-50 text-amber-800 border-amber-300', dotClass: 'bg-amber-500' },
    [TRANG_THAI_CA.DA_CHOT]: { label: 'Đã chốt ca (Khóa)', badgeClass: 'bg-navy-soft text-navy border-blue-200', dotClass: 'bg-navy' }
});

export const TRANG_THAI_KM = Object.freeze({
    KICH_HOAT: 'KichHoat',
    TAM_NGUNG: 'TamNgung',
    HET_HAN: 'HetHan'
});

export const TRANG_THAI_KM_META = Object.freeze({
    [TRANG_THAI_KM.KICH_HOAT]: {
        label: 'Đang kích hoạt',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        dotClass: 'bg-emerald-500'
    },
    [TRANG_THAI_KM.TAM_NGUNG]: {
        label: 'Tạm ngừng',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
        dotClass: 'bg-amber-500'
    },
    [TRANG_THAI_KM.HET_HAN]: {
        label: 'Đã kết thúc / Hết hạn',
        badgeClass: 'bg-slate-100 text-slate-600 border-slate-300',
        dotClass: 'bg-slate-400'
    }
});

export const TRANG_THAI_NHAN_VIEN = Object.freeze({
    DANG_LAM: 'DangLam',
    TAM_NGHI: 'TamNghi',
    DA_NGHI: 'DaNghi'
});

export const TRANG_THAI_NHAN_VIEN_META = Object.freeze({
    [TRANG_THAI_NHAN_VIEN.DANG_LAM]: {
        label: 'Đang làm',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        dotClass: 'bg-emerald-500'
    },
    [TRANG_THAI_NHAN_VIEN.TAM_NGHI]: {
        label: 'Tạm nghỉ / Khóa',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
        dotClass: 'bg-amber-500'
    },
    [TRANG_THAI_NHAN_VIEN.DA_NGHI]: {
        label: 'Đã nghỉ việc',
        badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
        dotClass: 'bg-rose-500'
    }
});

export const TRANG_THAI_CANH_BAO_META = Object.freeze({
    [TRANG_THAI_CANH_BAO.MOI]: {
        label: 'Mới',
        badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
        dotClass: 'bg-rose-500'
    },
    [TRANG_THAI_CANH_BAO.DA_XEM]: {
        label: 'Đã xem',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
        dotClass: 'bg-amber-500'
    },
    [TRANG_THAI_CANH_BAO.DA_XU_LY]: {
        label: 'Đã xử lý',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        dotClass: 'bg-emerald-500'
    }
});

export const CA_TRUC_TYPE = Object.freeze({
    CA_SANG: 'CaSang',
    CA_CHIEU: 'CaChieu',
    CA_TOI: 'CaToi'
});

export const CA_TRUC_LABEL = Object.freeze({
    [CA_TRUC_TYPE.CA_SANG]: 'Ca sáng (09:00–14:00)',
    [CA_TRUC_TYPE.CA_CHIEU]: 'Ca chiều (14:00–18:00)',
    [CA_TRUC_TYPE.CA_TOI]: 'Ca tối (18:00–23:00)'
});

export const KHU_VUC_PHAN_CONG_OPTIONS = Object.freeze([
    'Trong nhà',
    'Ngoài trời / Vỉa hè',
    'Phòng VIP',
    'Bep',
    'QuayBar',
    'Quầy Thu ngân',
    'Kho tổng',
    'Toàn nhà hàng'
]);

export const QUICK_ORDER_NOTES = Object.freeze([
    'Ít bọt',
    'Thêm đá',
    'Không đá',
    'Ít cay',
    'Không hành',
    'Chín kỹ',
    'Ra trước'
]);

export const REMAKE_REASONS = Object.freeze([
    'Sai ghi chú chế biến',
    'Thiếu số lượng',
    'Món nguội / Không đạt chất lượng',
    'Bia không đủ lạnh'
]);

export const OUT_OF_STOCK_REASONS = Object.freeze([
    'Hết bia hơi tươi trong bom',
    'Hết nguyên liệu tươi sống',
    'Sự cố thiết bị bếp/bar'
]);

export const SUPPORT_REQUEST_TYPES = Object.freeze([
    'Thêm đá viên',
    'Thêm cốc / bát đũa',
    'Thêm khăn giấy / gia vị',
    'Thu dọn bát đĩa bẩn',
    'Hỗ trợ khác'
]);

export const ROUTE_PERMISSIONS = Object.freeze({
    'table-map': [VAI_TRO.PHUC_VU, VAI_TRO.THU_NGAN, VAI_TRO.QUAN_LY],
    order: [VAI_TRO.PHUC_VU, VAI_TRO.THU_NGAN, VAI_TRO.QUAN_LY],
    kitchen: [VAI_TRO.BEP_PHA_CHE, VAI_TRO.QUAN_LY],
    cashier: [VAI_TRO.THU_NGAN, VAI_TRO.QUAN_LY],
    inventory: [VAI_TRO.THU_KHO, VAI_TRO.QUAN_LY],
    manager: [VAI_TRO.QUAN_LY]
});
