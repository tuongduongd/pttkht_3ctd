/**
 * Tầng 2 (Infrastructure): Dữ liệu mẫu đặc thù nhà hàng Bia hơi Hà Nội
 * Khớp hoàn chỉnh 22 thực thể theo CSDL Chương 3 (database/schema.sql) + Audit Log.
 */

export function createSeedDatabase() {
    const now = Date.now();
    const minsAgo = (m) => new Date(now - m * 60 * 1000).toISOString();
    const daysFromNow = (d) => new Date(now + d * 86400 * 1000).toISOString().slice(0, 10);
    const todayIso = new Date(now).toISOString().slice(0, 10);

    const db = {
        // 1. khu_vuc
        khu_vuc: [
            { ma_khu_vuc: 1, ten_khu_vuc: 'Trong nhà', mo_ta: 'Khu điều hòa tầng 1, gần quầy bar' },
            { ma_khu_vuc: 2, ten_khu_vuc: 'Ngoài trời / Vỉa hè', mo_ta: 'Sân vườn thoáng mát vỉa hè' },
            { ma_khu_vuc: 3, ten_khu_vuc: 'Phòng VIP', mo_ta: 'Phòng riêng tiếp khách, điều hòa riêng' }
        ],

        // 2. ban (16 bàn: B01-B08, NT01-NT06, VIP01-VIP02)
        ban: [
            { ma_ban: 1, ma_khu_vuc: 1, so_ban: 'B01', suc_chua: 4, trang_thai: 'Trong' },
            { ma_ban: 2, ma_khu_vuc: 1, so_ban: 'B02', suc_chua: 6, trang_thai: 'CoKhach' },
            { ma_ban: 3, ma_khu_vuc: 1, so_ban: 'B03', suc_chua: 4, trang_thai: 'Trong' },
            { ma_ban: 4, ma_khu_vuc: 1, so_ban: 'B04', suc_chua: 4, trang_thai: 'Trong' },
            { ma_ban: 5, ma_khu_vuc: 1, so_ban: 'B05', suc_chua: 6, trang_thai: 'ChoDon' },
            { ma_ban: 6, ma_khu_vuc: 1, so_ban: 'B06', suc_chua: 6, trang_thai: 'Trong' },
            { ma_ban: 7, ma_khu_vuc: 1, so_ban: 'B07', suc_chua: 4, trang_thai: 'Trong' },
            { ma_ban: 8, ma_khu_vuc: 1, so_ban: 'B08', suc_chua: 6, trang_thai: 'Trong' },
            { ma_ban: 9, ma_khu_vuc: 2, so_ban: 'NT01', suc_chua: 8, trang_thai: 'CoKhach' },
            { ma_ban: 10, ma_khu_vuc: 2, so_ban: 'NT02', suc_chua: 6, trang_thai: 'Trong' },
            { ma_ban: 11, ma_khu_vuc: 2, so_ban: 'NT03', suc_chua: 6, trang_thai: 'Trong' },
            { ma_ban: 12, ma_khu_vuc: 2, so_ban: 'NT04', suc_chua: 8, trang_thai: 'Trong' },
            { ma_ban: 13, ma_khu_vuc: 2, so_ban: 'NT05', suc_chua: 6, trang_thai: 'Trong' },
            { ma_ban: 14, ma_khu_vuc: 2, so_ban: 'NT06', suc_chua: 8, trang_thai: 'Trong' },
            { ma_ban: 15, ma_khu_vuc: 3, so_ban: 'VIP01', suc_chua: 12, trang_thai: 'Trong' },
            { ma_ban: 16, ma_khu_vuc: 3, so_ban: 'VIP02', suc_chua: 10, trang_thai: 'Trong' }
        ],

        // 3. danh_muc_mon
        danh_muc_mon: [
            { ma_danh_muc: 1, ten_danh_muc: 'Bia hơi', thu_tu_hien_thi: 1, trang_thai: 'HoatDong' },
            { ma_danh_muc: 2, ten_danh_muc: 'Bia chai/lon', thu_tu_hien_thi: 2, trang_thai: 'HoatDong' },
            { ma_danh_muc: 3, ten_danh_muc: 'Đồ nhắm', thu_tu_hien_thi: 3, trang_thai: 'HoatDong' },
            { ma_danh_muc: 4, ten_danh_muc: 'Món chính', thu_tu_hien_thi: 4, trang_thai: 'HoatDong' },
            { ma_danh_muc: 5, ten_danh_muc: 'Phụ kiện', thu_tu_hien_thi: 5, trang_thai: 'HoatDong' }
        ],

        // 4. mon_an
        mon_an: [
            {
                ma_mon: 1,
                ma_danh_muc: 1,
                ten_mon: 'Bia hơi Hà Nội (Cốc vại)',
                bien_the: 'Cốc 0.35L',
                don_vi_tinh: 'Cốc',
                don_gia: 15000,
                khu_che_bien: 'QuayBar',
                mo_ta: 'Bia hơi tươi Habeco rót lạnh chuẩn 4°C',
                trang_thai_phuc_vu: 'ConMon'
            },
            {
                ma_mon: 2,
                ma_danh_muc: 1,
                ten_mon: 'Bia hơi Hà Nội (Ca 2 Lít)',
                bien_the: 'Ca 2 Lít',
                don_vi_tinh: 'Ca',
                don_gia: 80000,
                khu_che_bien: 'QuayBar',
                mo_ta: 'Ca giữ lạnh 2 lít cho nhóm bạn',
                trang_thai_phuc_vu: 'ConMon'
            },
            {
                ma_mon: 3,
                ma_danh_muc: 2,
                ten_mon: 'Bia Trúc Bạch',
                bien_the: 'Chai 330ml',
                don_vi_tinh: 'Chai',
                don_gia: 28000,
                khu_che_bien: 'QuayBar',
                mo_ta: 'Bia Trúc Bạch ướp lạnh kèm đá viên',
                trang_thai_phuc_vu: 'ConMon'
            },
            {
                ma_mon: 4,
                ma_danh_muc: 3,
                ten_mon: 'Đậu lướt ván',
                bien_the: 'Đĩa tiêu chuẩn',
                don_vi_tinh: 'Đĩa',
                don_gia: 35000,
                khu_che_bien: 'Bep',
                mo_ta: 'Đậu phụ Mơ chiên vàng giòn vỏ mềm trong, chấm mắm tôm',
                trang_thai_phuc_vu: 'ConMon'
            },
            {
                ma_mon: 5,
                ma_danh_muc: 3,
                ten_mon: 'Lạc luộc',
                bien_the: 'Đĩa',
                don_vi_tinh: 'Đĩa',
                don_gia: 20000,
                khu_che_bien: 'Bep',
                mo_ta: 'Lạc đỏ luộc bùi béo, ăn kèm muối vừng',
                trang_thai_phuc_vu: 'ConMon'
            },
            {
                ma_mon: 6,
                ma_danh_muc: 3,
                ten_mon: 'Nem chua rán',
                bien_the: 'Đĩa 10 chiếc',
                don_vi_tinh: 'Đĩa',
                don_gia: 55000,
                khu_che_bien: 'Bep',
                mo_ta: 'Nem chua rán giòn rụm kèm tương ớt',
                trang_thai_phuc_vu: 'ConMon'
            },
            {
                ma_mon: 7,
                ma_danh_muc: 4,
                ten_mon: 'Bò lúc lắc khoai tây',
                bien_the: 'Đĩa lớn',
                don_vi_tinh: 'Đĩa',
                don_gia: 165000,
                khu_che_bien: 'Bep',
                mo_ta: 'Thịt thăn bò xào lửa lớn kèm khoai tây chiên giòn',
                trang_thai_phuc_vu: 'ConMon'
            },
            {
                ma_mon: 8,
                ma_danh_muc: 4,
                ten_mon: 'Mực nướng cồn',
                bien_the: 'Con vừa',
                don_vi_tinh: 'Đĩa',
                don_gia: 185000,
                khu_che_bien: 'Bep',
                mo_ta: 'Mực khô loại 1 nướng cồn xé sợi chấm tương ớt',
                trang_thai_phuc_vu: 'ConMon'
            },
            {
                ma_mon: 9,
                ma_danh_muc: 5,
                ten_mon: 'Khăn lạnh',
                bien_the: 'Cái',
                don_vi_tinh: 'Cái',
                don_gia: 5000,
                khu_che_bien: 'QuayBar',
                mo_ta: 'Khăn ướt làm mát bàn nhậu',
                trang_thai_phuc_vu: 'ConMon'
            }
        ],

        // 5. nha_cung_cap
        nha_cung_cap: [
            {
                ma_nha_cung_cap: 1,
                ten_nha_cung_cap: 'Nhà máy Bia Hà Nội - Habeco',
                so_dien_thoai: '02438453843',
                dia_chi: '183 Hoàng Hoa Thám, Ba Đình, Hà Nội',
                trang_thai_hop_tac: 'DangHopTac'
            },
            {
                ma_nha_cung_cap: 2,
                ten_nha_cung_cap: 'Thực phẩm Tươi Sống Sông Hồng',
                so_dien_thoai: '0912345678',
                dia_chi: 'Chợ đầu mối Long Biên, Hà Nội',
                trang_thai_hop_tac: 'DangHopTac'
            }
        ],

        // 6. nguyen_lieu
        nguyen_lieu: [
            {
                ma_nguyen_lieu: 1,
                ten_nguyen_lieu: 'Bia hơi Hà Nội',
                loai_nguyen_lieu: 'BiaHoi',
                don_vi_tinh_chuan: 'lit',
                don_vi_nhap: 'bom',
                he_so_quy_doi: 50,
                so_luong_ton: 150,
                nguong_toi_thieu: 30,
                gia_nhap_binh_quan: 18500,
                han_su_dung_gan_nhat: daysFromNow(3),
                trang_thai_ton: 'DuTon'
            },
            {
                ma_nguyen_lieu: 2,
                ten_nguyen_lieu: 'Bia Trúc Bạch chai',
                loai_nguyen_lieu: 'DoUongDongChai',
                don_vi_tinh_chuan: 'chai',
                don_vi_nhap: 'ket',
                he_so_quy_doi: 20,
                so_luong_ton: 80,
                nguong_toi_thieu: 20,
                gia_nhap_binh_quan: 16500,
                han_su_dung_gan_nhat: daysFromNow(180),
                trang_thai_ton: 'DuTon'
            },
            {
                ma_nguyen_lieu: 3,
                ten_nguyen_lieu: 'Đậu phụ mơ',
                loai_nguyen_lieu: 'ThucPhamTuoi',
                don_vi_tinh_chuan: 'bia',
                don_vi_nhap: 'khay',
                he_so_quy_doi: 20,
                so_luong_ton: 40,
                nguong_toi_thieu: 10,
                gia_nhap_binh_quan: 4500,
                han_su_dung_gan_nhat: daysFromNow(2),
                trang_thai_ton: 'DuTon'
            },
            {
                ma_nguyen_lieu: 4,
                ten_nguyen_lieu: 'Lạc nhân',
                loai_nguyen_lieu: 'GiaViVatTu',
                don_vi_tinh_chuan: 'kg',
                don_vi_nhap: 'bao',
                he_so_quy_doi: 10,
                so_luong_ton: 8,
                nguong_toi_thieu: 2,
                gia_nhap_binh_quan: 52000,
                han_su_dung_gan_nhat: daysFromNow(90),
                trang_thai_ton: 'DuTon'
            },
            {
                ma_nguyen_lieu: 5,
                ten_nguyen_lieu: 'Thịt bò thăn',
                loai_nguyen_lieu: 'ThucPhamTuoi',
                don_vi_tinh_chuan: 'kg',
                don_vi_nhap: 'kg',
                he_so_quy_doi: 1,
                so_luong_ton: 12,
                nguong_toi_thieu: 3,
                gia_nhap_binh_quan: 265000,
                han_su_dung_gan_nhat: daysFromNow(2),
                trang_thai_ton: 'DuTon'
            },
            {
                ma_nguyen_lieu: 6,
                ten_nguyen_lieu: 'Đá viên tinh khiết',
                loai_nguyen_lieu: 'GiaViVatTu',
                don_vi_tinh_chuan: 'kg',
                don_vi_nhap: 'tui',
                he_so_quy_doi: 5,
                so_luong_ton: 25,
                nguong_toi_thieu: 10,
                gia_nhap_binh_quan: 3000,
                han_su_dung_gan_nhat: daysFromNow(7),
                trang_thai_ton: 'DuTon'
            },
            {
                ma_nguyen_lieu: 7,
                ten_nguyen_lieu: 'Mực khô loại 1',
                loai_nguyen_lieu: 'ThucPhamTuoi',
                don_vi_tinh_chuan: 'kg',
                don_vi_nhap: 'kg',
                he_so_quy_doi: 1,
                so_luong_ton: 1.5,
                nguong_toi_thieu: 3,
                gia_nhap_binh_quan: 480000,
                han_su_dung_gan_nhat: daysFromNow(30),
                trang_thai_ton: 'SapHet'
            }
        ],

        // 7. dinh_luong_mon
        dinh_luong_mon: [
            { ma_dinh_luong: 1, ma_mon: 1, ma_nguyen_lieu: 1, so_luong_tieu_hao: 0.35, don_vi_tinh_chuan: 'lit', ghi_chu: '1 cốc vại 350ml' },
            { ma_dinh_luong: 2, ma_mon: 2, ma_nguyen_lieu: 1, so_luong_tieu_hao: 2.0, don_vi_tinh_chuan: 'lit', ghi_chu: '1 ca bia 2 lít' },
            { ma_dinh_luong: 3, ma_mon: 3, ma_nguyen_lieu: 2, so_luong_tieu_hao: 1.0, don_vi_tinh_chuan: 'chai', ghi_chu: '1 chai Trúc Bạch' },
            { ma_dinh_luong: 4, ma_mon: 3, ma_nguyen_lieu: 6, so_luong_tieu_hao: 0.3, don_vi_tinh_chuan: 'kg', ghi_chu: 'Đá ướp kèm chai' },
            { ma_dinh_luong: 5, ma_mon: 4, ma_nguyen_lieu: 3, so_luong_tieu_hao: 3.0, don_vi_tinh_chuan: 'bia', ghi_chu: '3 bìa đậu Mơ/đĩa' },
            { ma_dinh_luong: 6, ma_mon: 5, ma_nguyen_lieu: 4, so_luong_tieu_hao: 0.25, don_vi_tinh_chuan: 'kg', ghi_chu: '250g lạc nhân/đĩa' },
            { ma_dinh_luong: 7, ma_mon: 7, ma_nguyen_lieu: 5, so_luong_tieu_hao: 0.3, don_vi_tinh_chuan: 'kg', ghi_chu: '300g thịt bò thăn/đĩa' },
            { ma_dinh_luong: 8, ma_mon: 8, ma_nguyen_lieu: 7, so_luong_tieu_hao: 0.25, don_vi_tinh_chuan: 'kg', ghi_chu: '250g mực khô/đĩa' }
        ],

        // 8. nhan_vien (mật khẩu demo chung: 123456)
        nhan_vien: [
            {
                ma_nhan_vien: 1,
                ho_ten: 'Nguyễn Văn Quản',
                so_dien_thoai: '0901000001',
                mat_khau: '123456',
                vai_tro: 'QuanLy',
                khu_vuc_phu_trach: 'Toàn nhà hàng',
                trang_thai_lam_viec: 'DangLam'
            },
            {
                ma_nhan_vien: 2,
                ho_ten: 'Đỗ Tùng Dương',
                so_dien_thoai: '0901000002',
                mat_khau: '123456',
                vai_tro: 'PhucVu',
                khu_vuc_phu_trach: 'Trong nhà',
                trang_thai_lam_viec: 'DangLam'
            },
            {
                ma_nhan_vien: 3,
                ho_ten: 'Trần Thị Thu',
                so_dien_thoai: '0901000003',
                mat_khau: '123456',
                vai_tro: 'ThuNgan',
                khu_vuc_phu_trach: 'Quầy Thu ngân',
                trang_thai_lam_viec: 'DangLam'
            },
            {
                ma_nhan_vien: 4,
                ho_ten: 'Lê Văn Bếp',
                so_dien_thoai: '0901000004',
                mat_khau: '123456',
                vai_tro: 'BepPhaChe',
                khu_vuc_phu_trach: 'Bep',
                trang_thai_lam_viec: 'DangLam'
            },
            {
                ma_nhan_vien: 5,
                ho_ten: 'Phạm Văn Bar',
                so_dien_thoai: '0901000005',
                mat_khau: '123456',
                vai_tro: 'BepPhaChe',
                khu_vuc_phu_trach: 'QuayBar',
                trang_thai_lam_viec: 'DangLam'
            },
            {
                ma_nhan_vien: 6,
                ho_ten: 'Hoàng Văn Kho',
                so_dien_thoai: '0901000006',
                mat_khau: '123456',
                vai_tro: 'ThuKho',
                khu_vuc_phu_trach: 'Kho tổng',
                trang_thai_lam_viec: 'DangLam'
            }
        ],

        // 9. don_goi_mon (2 đơn lịch sử đã thanh toán + 2 đơn đang mở ở B02 & NT01)
        don_goi_mon: [
            {
                ma_don: 101,
                ma_ban: 1, // B01 đã xong
                ma_nhan_vien: 2,
                thoi_gian_mo: minsAgo(155),
                thoi_gian_dong: minsAgo(95),
                so_luong_khach: 4,
                trang_thai: 'DaThanhToan'
            },
            {
                ma_don: 102,
                ma_ban: 15, // VIP01 đã xong
                ma_nhan_vien: 2,
                thoi_gian_mo: minsAgo(130),
                thoi_gian_dong: minsAgo(60),
                so_luong_khach: 8,
                trang_thai: 'DaThanhToan'
            },
            {
                ma_don: 103,
                ma_ban: 2, // B02 đang mở, đã phục vụ hết -> test thanh toán nhanh
                ma_nhan_vien: 2,
                thoi_gian_mo: minsAgo(48),
                thoi_gian_dong: null,
                so_luong_khach: 5,
                trang_thai: 'DaPhucVu'
            },
            {
                ma_don: 104,
                ma_ban: 9, // NT01 đang có món ChoLam, DangLam & DaXong -> KDS sống động
                ma_nhan_vien: 2,
                thoi_gian_mo: minsAgo(18),
                thoi_gian_dong: null,
                so_luong_khach: 6,
                trang_thai: 'DangCheBien'
            }
        ],

        // 10. chi_tiet_don_goi_mon
        chi_tiet_don_goi_mon: [
            // Đơn 101 (B01 lịch sử -> 450,000đ + 8% VAT = 486,000đ)
            {
                ma_chi_tiet: 1001,
                ma_don: 101,
                ma_mon: 2,
                ma_nguoi_duyet_huy: null,
                so_luong: 2,
                bien_the_chon: 'Ca 2 Lít',
                don_gia_ap_dung: 80000,
                ghi_chu_che_bien: '',
                khu_che_bien: 'QuayBar',
                trang_thai_mon: 'DaPhucVu',
                thoi_gian_dat: minsAgo(150),
                thoi_gian_hoan_tat: minsAgo(146),
                thoi_gian_phuc_vu: minsAgo(145),
                ly_do_huy: null,
                da_tru_ton_kho: true,
                uu_tien_lam_lai: false
            },
            {
                ma_chi_tiet: 1002,
                ma_don: 101,
                ma_mon: 7,
                ma_nguoi_duyet_huy: null,
                so_luong: 1,
                bien_the_chon: 'Đĩa lớn',
                don_gia_ap_dung: 165000,
                ghi_chu_che_bien: 'Chín vừa',
                khu_che_bien: 'Bep',
                trang_thai_mon: 'DaPhucVu',
                thoi_gian_dat: minsAgo(150),
                thoi_gian_hoan_tat: minsAgo(135),
                thoi_gian_phuc_vu: minsAgo(133),
                ly_do_huy: null,
                da_tru_ton_kho: true,
                uu_tien_lam_lai: false
            },
            {
                ma_chi_tiet: 1003,
                ma_don: 101,
                ma_mon: 6,
                ma_nguoi_duyet_huy: null,
                so_luong: 2,
                bien_the_chon: 'Đĩa 10 chiếc',
                don_gia_ap_dung: 55000,
                ghi_chu_che_bien: '',
                khu_che_bien: 'Bep',
                trang_thai_mon: 'DaPhucVu',
                thoi_gian_dat: minsAgo(140),
                thoi_gian_hoan_tat: minsAgo(130),
                thoi_gian_phuc_vu: minsAgo(128),
                ly_do_huy: null,
                da_tru_ton_kho: true,
                uu_tien_lam_lai: false
            },
            {
                ma_chi_tiet: 1004,
                ma_don: 101,
                ma_mon: 5,
                ma_nguoi_duyet_huy: null,
                so_luong: 1,
                bien_the_chon: 'Đĩa',
                don_gia_ap_dung: 20000,
                ghi_chu_che_bien: '',
                khu_che_bien: 'Bep',
                trang_thai_mon: 'DaPhucVu',
                thoi_gian_dat: minsAgo(140),
                thoi_gian_hoan_tat: minsAgo(136),
                thoi_gian_phuc_vu: minsAgo(135),
                ly_do_huy: null,
                da_tru_ton_kho: true,
                uu_tien_lam_lai: false
            },

            // Đơn 102 (VIP01 lịch sử -> 570,000đ + 8% VAT = 615,600đ)
            {
                ma_chi_tiet: 1005,
                ma_don: 102,
                ma_mon: 3,
                ma_nguoi_duyet_huy: null,
                so_luong: 10,
                bien_the_chon: 'Chai 330ml',
                don_gia_ap_dung: 28000,
                ghi_chu_che_bien: 'Ướp thật lạnh',
                khu_che_bien: 'QuayBar',
                trang_thai_mon: 'DaPhucVu',
                thoi_gian_dat: minsAgo(125),
                thoi_gian_hoan_tat: minsAgo(120),
                thoi_gian_phuc_vu: minsAgo(119),
                ly_do_huy: null,
                da_tru_ton_kho: true,
                uu_tien_lam_lai: false
            },
            {
                ma_chi_tiet: 1006,
                ma_don: 102,
                ma_mon: 8,
                ma_nguoi_duyet_huy: null,
                so_luong: 1,
                bien_the_chon: 'Con vừa',
                don_gia_ap_dung: 185000,
                ghi_chu_che_bien: '',
                khu_che_bien: 'Bep',
                trang_thai_mon: 'DaPhucVu',
                thoi_gian_dat: minsAgo(125),
                thoi_gian_hoan_tat: minsAgo(112),
                thoi_gian_phuc_vu: minsAgo(110),
                ly_do_huy: null,
                da_tru_ton_kho: true,
                uu_tien_lam_lai: false
            },
            {
                ma_chi_tiet: 1007,
                ma_don: 102,
                ma_mon: 4,
                ma_nguoi_duyet_huy: null,
                so_luong: 3,
                bien_the_chon: 'Đĩa tiêu chuẩn',
                don_gia_ap_dung: 35000,
                ghi_chu_che_bien: 'Chiên giòn kỹ',
                khu_che_bien: 'Bep',
                trang_thai_mon: 'DaPhucVu',
                thoi_gian_dat: minsAgo(120),
                thoi_gian_hoan_tat: minsAgo(108),
                thoi_gian_phuc_vu: minsAgo(107),
                ly_do_huy: null,
                da_tru_ton_kho: true,
                uu_tien_lam_lai: false
            },

            // Đơn 103 (B02 đang mở -> Tổng hàng 435,000đ, đủ điều kiện BIAHOI10)
            {
                ma_chi_tiet: 1008,
                ma_don: 103,
                ma_mon: 2,
                ma_nguoi_duyet_huy: null,
                so_luong: 2,
                bien_the_chon: 'Ca 2 Lít',
                don_gia_ap_dung: 80000,
                ghi_chu_che_bien: 'Bia tươi ít bọt',
                khu_che_bien: 'QuayBar',
                trang_thai_mon: 'DaPhucVu',
                thoi_gian_dat: minsAgo(46),
                thoi_gian_hoan_tat: minsAgo(43),
                thoi_gian_phuc_vu: minsAgo(42),
                ly_do_huy: null,
                da_tru_ton_kho: true,
                uu_tien_lam_lai: false
            },
            {
                ma_chi_tiet: 1009,
                ma_don: 103,
                ma_mon: 4,
                ma_nguoi_duyet_huy: null,
                so_luong: 2,
                bien_the_chon: 'Đĩa tiêu chuẩn',
                don_gia_ap_dung: 35000,
                ghi_chu_che_bien: 'Thêm lá chanh',
                khu_che_bien: 'Bep',
                trang_thai_mon: 'DaPhucVu',
                thoi_gian_dat: minsAgo(46),
                thoi_gian_hoan_tat: minsAgo(36),
                thoi_gian_phuc_vu: minsAgo(35),
                ly_do_huy: null,
                da_tru_ton_kho: true,
                uu_tien_lam_lai: false
            },
            {
                ma_chi_tiet: 1010,
                ma_don: 103,
                ma_mon: 7,
                ma_nguoi_duyet_huy: null,
                so_luong: 1,
                bien_the_chon: 'Đĩa lớn',
                don_gia_ap_dung: 165000,
                ghi_chu_che_bien: '',
                khu_che_bien: 'Bep',
                trang_thai_mon: 'DaPhucVu',
                thoi_gian_dat: minsAgo(42),
                thoi_gian_hoan_tat: minsAgo(30),
                thoi_gian_phuc_vu: minsAgo(28),
                ly_do_huy: null,
                da_tru_ton_kho: true,
                uu_tien_lam_lai: false
            },
            {
                ma_chi_tiet: 1011,
                ma_don: 103,
                ma_mon: 5,
                ma_nguoi_duyet_huy: null,
                so_luong: 1,
                bien_the_chon: 'Đĩa',
                don_gia_ap_dung: 20000,
                ghi_chu_che_bien: '',
                khu_che_bien: 'Bep',
                trang_thai_mon: 'DaPhucVu',
                thoi_gian_dat: minsAgo(46),
                thoi_gian_hoan_tat: minsAgo(40),
                thoi_gian_phuc_vu: minsAgo(39),
                ly_do_huy: null,
                da_tru_ton_kho: true,
                uu_tien_lam_lai: false
            },
            {
                ma_chi_tiet: 1012,
                ma_don: 103,
                ma_mon: 9,
                ma_nguoi_duyet_huy: null,
                so_luong: 4,
                bien_the_chon: 'Cái',
                don_gia_ap_dung: 5000,
                ghi_chu_che_bien: '',
                khu_che_bien: 'QuayBar',
                trang_thai_mon: 'DaPhucVu',
                thoi_gian_dat: minsAgo(46),
                thoi_gian_hoan_tat: minsAgo(45),
                thoi_gian_phuc_vu: minsAgo(44),
                ly_do_huy: null,
                da_tru_ton_kho: false,
                uu_tien_lam_lai: false
            },

            // Đơn 104 (NT01 đang có món ChoLam, DangLam, DaXong -> test KDS + Waiter)
            {
                ma_chi_tiet: 1013,
                ma_don: 104,
                ma_mon: 1,
                ma_nguoi_duyet_huy: null,
                so_luong: 6,
                bien_the_chon: 'Cốc 0.35L',
                don_gia_ap_dung: 15000,
                ghi_chu_che_bien: 'Rót đầy ít bọt',
                khu_che_bien: 'QuayBar',
                trang_thai_mon: 'DaXong',
                thoi_gian_dat: minsAgo(16),
                thoi_gian_hoan_tat: minsAgo(12),
                thoi_gian_phuc_vu: null,
                ly_do_huy: null,
                da_tru_ton_kho: true,
                uu_tien_lam_lai: false
            },
            {
                ma_chi_tiet: 1014,
                ma_don: 104,
                ma_mon: 4,
                ma_nguoi_duyet_huy: null,
                so_luong: 2,
                bien_the_chon: 'Đĩa tiêu chuẩn',
                don_gia_ap_dung: 35000,
                ghi_chu_che_bien: 'Mắm tôm đánh chanh ớt',
                khu_che_bien: 'Bep',
                trang_thai_mon: 'DangLam',
                thoi_gian_dat: minsAgo(14),
                thoi_gian_hoan_tat: null,
                thoi_gian_phuc_vu: null,
                ly_do_huy: null,
                da_tru_ton_kho: false,
                uu_tien_lam_lai: false
            },
            {
                ma_chi_tiet: 1015,
                ma_don: 104,
                ma_mon: 6,
                ma_nguoi_duyet_huy: null,
                so_luong: 2,
                bien_the_chon: 'Đĩa 10 chiếc',
                don_gia_ap_dung: 55000,
                ghi_chu_che_bien: 'Rán vàng đều',
                khu_che_bien: 'Bep',
                trang_thai_mon: 'ChoLam',
                thoi_gian_dat: minsAgo(8),
                thoi_gian_hoan_tat: null,
                thoi_gian_phuc_vu: null,
                ly_do_huy: null,
                da_tru_ton_kho: false,
                uu_tien_lam_lai: false
            },
            {
                ma_chi_tiet: 1016,
                ma_don: 104,
                ma_mon: 3,
                ma_nguoi_duyet_huy: null,
                so_luong: 4,
                bien_the_chon: 'Chai 330ml',
                don_gia_ap_dung: 28000,
                ghi_chu_che_bien: 'Kèm 2 xô đá',
                khu_che_bien: 'QuayBar',
                trang_thai_mon: 'ChoLam',
                thoi_gian_dat: minsAgo(5),
                thoi_gian_hoan_tat: null,
                thoi_gian_phuc_vu: null,
                ly_do_huy: null,
                da_tru_ton_kho: false,
                uu_tien_lam_lai: false
            }
        ],

        // 11. khuyen_mai
        khuyen_mai: [
            {
                ma_khuyen_mai: 1,
                ma_code: 'BIAHOI10',
                ten_chuong_trinh: 'Giảm 10% bàn từ 300.000đ',
                loai_giam_gia: 'PhanTram',
                gia_tri_giam: 10,
                dieu_kien_toi_thieu: 300000,
                ngay_bat_dau: daysFromNow(-30),
                ngay_ket_thuc: daysFromNow(90),
                trang_thai: 'KichHoat'
            },
            {
                ma_khuyen_mai: 2,
                ma_code: 'GIAM50K',
                ten_chuong_trinh: 'Giảm thẳng 50.000đ cho hóa đơn từ 500.000đ',
                loai_giam_gia: 'SoTienCoDinh',
                gia_tri_giam: 50000,
                dieu_kien_toi_thieu: 500000,
                ngay_bat_dau: daysFromNow(-30),
                ngay_ket_thuc: daysFromNow(90),
                trang_thai: 'KichHoat'
            }
        ],

        // 12. ca_lam_viec (Trần Thị Thu đang mở ca 1 với tiền đầu ca 2,000,000đ)
        ca_lam_viec: [
            {
                ma_ca: 1,
                ma_nhan_vien: 3,
                ma_quan_ly_duyet: null,
                ngay_lam_viec: todayIso,
                thoi_gian_bat_dau: minsAgo(240),
                thoi_gian_ket_thuc: null,
                tien_dau_ca: 2000000,
                tong_tien_mat: 486000,
                tong_chuyen_khoan: 615600,
                tien_mat_ly_thuyet: 2486000,
                tien_cuoi_ca_thuc_te: null,
                chenh_lech: null,
                ly_do_chenh_lech: null,
                trang_thai_ca: 'DangMo'
            }
        ],

        // 13. hoa_don
        hoa_don: [
            {
                ma_hoa_don: 501,
                ma_don: 101,
                ma_khuyen_mai: null,
                ma_nhan_vien: 3,
                thoi_gian_lap: minsAgo(95),
                tong_tien_hang: 455000,
                tien_giam_gia: 0,
                thue_gtgt: 36400,
                thanh_tien_cuoi: 486000,
                chi_tiet_ids: [1001, 1002, 1003, 1004],
                trang_thai_hoa_don: 'DaThanhToan'
            },
            {
                ma_hoa_don: 502,
                ma_don: 102,
                ma_khuyen_mai: null,
                ma_nhan_vien: 3,
                thoi_gian_lap: minsAgo(60),
                tong_tien_hang: 570000,
                tien_giam_gia: 0,
                thue_gtgt: 45600,
                thanh_tien_cuoi: 615600,
                chi_tiet_ids: [1005, 1006, 1007],
                trang_thai_hoa_don: 'DaThanhToan'
            }
        ],

        // 14. giao_dich
        giao_dich: [
            {
                ma_giao_dich: 701,
                ma_hoa_don: 501,
                ma_ca: 1,
                phuong_thuc: 'TienMat',
                so_tien_thanh_toan: 486000,
                tien_khach_dua: 500000,
                tien_thua: 14000,
                ma_tham_chieu_ngoai: null,
                thoi_gian_giao_dich: minsAgo(95),
                trang_thai_giao_dich: 'ThanhCong'
            },
            {
                ma_giao_dich: 702,
                ma_hoa_don: 502,
                ma_ca: 1,
                phuong_thuc: 'VietQR',
                so_tien_thanh_toan: 615600,
                tien_khach_dua: null,
                tien_thua: 0,
                ma_tham_chieu_ngoai: 'VQR-SEED-502',
                thoi_gian_giao_dich: minsAgo(60),
                trang_thai_giao_dich: 'ThanhCong'
            }
        ],

        // 15. bien_ban_ban_giao_ca
        bien_ban_ban_giao_ca: [],

        // 16. phieu_nhap_kho
        phieu_nhap_kho: [
            {
                ma_phieu_nhap: 1,
                ma_nha_cung_cap: 1,
                ma_nhan_vien: 6,
                ngay_nhap: minsAgo(300),
                tong_gia_tri_nhap: 2775000,
                ghi_chu: 'Nhập bia hơi đầu ngày (3 bom 50L)',
                trang_thai_phieu: 'DaXacNhan'
            }
        ],

        // 17. chi_tiet_phieu_nhap
        chi_tiet_phieu_nhap: [
            {
                ma_chi_tiet_nhap: 1,
                ma_phieu_nhap: 1,
                ma_nguyen_lieu: 1,
                so_luong_nhap: 3,
                don_vi_nhap: 'bom',
                so_luong_quy_doi: 150,
                don_gia_nhap: 925000,
                thanh_tien: 2775000,
                so_lo: 'HAB-2026-01',
                han_su_dung: daysFromNow(3)
            }
        ],

        // 18. phieu_xuat_kho
        phieu_xuat_kho: [
            {
                ma_phieu_xuat: 1,
                ma_nhan_vien: 5,
                ma_chi_tiet_don: 1008,
                ngay_xuat: minsAgo(43),
                loai_xuat: 'TuDongTheoMon',
                ly_do_xuat: 'Xuất tự động khi hoàn tất chế biến món: Bia hơi Hà Nội (Ca 2 Lít) x2',
                trang_thai_phieu: 'DaXacNhan'
            }
        ],

        // 19. chi_tiet_phieu_xuat
        chi_tiet_phieu_xuat: [
            {
                ma_chi_tiet_xuat: 1,
                ma_phieu_xuat: 1,
                ma_nguyen_lieu: 1,
                so_luong_xuat: 4.0,
                ghi_chu: 'Định lượng 2.00 lit x 2'
            }
        ],

        // 20. phieu_kiem_kho (1 phiếu mẫu lệch > 3% chờ Quản lý duyệt để demo UC-7 & Trung tâm phê duyệt)
        phieu_kiem_kho: [
            {
                ma_phieu_kiem: 1,
                ma_nhan_vien_lap: 6,
                ma_quan_ly_duyet: null,
                ngay_kiem_ke: minsAgo(75),
                tong_chenh_lech_gia_tri: -240000,
                ghi_chu: 'Kiểm tra cuối buổi trưa: hao hụt mực khô',
                trang_thai_phieu: 'ChoDuyet'
            }
        ],

        // 21. chi_tiet_kiem_kho
        chi_tiet_kiem_kho: [
            {
                ma_chi_tiet_kiem: 1,
                ma_phieu_kiem: 1,
                ma_nguyen_lieu: 7,
                ton_so_sach: 2.0,
                ton_thuc_te: 1.5,
                chenh_lech: -0.5,
                deviation_percent: 25,
                ly_do_chenh_lech: 'Hao hụt ẩm và mực vỡ vụn khi bảo quản'
            }
        ],

        // 22. canh_bao_ton_kho
        canh_bao_ton_kho: [
            {
                ma_canh_bao: 1,
                ma_nguyen_lieu: 7,
                so_luong_hien_tai: 1.5,
                nguong_toi_thieu: 3,
                muc_do_canh_bao: 'CanNhap',
                thoi_gian_phat_sinh: minsAgo(70),
                trang_thai_xu_ly: 'Moi'
            }
        ],

        // Audit log (NFR7) & Thông báo realtime
        nhat_ky_kiem_toan: [
            {
                id: 1,
                thoi_gian: minsAgo(95),
                ma_nhan_vien: 3,
                ten_nhan_vien: 'Trần Thị Thu',
                hanh_dong: 'THANH_TOAN',
                doi_tuong: 'Hóa đơn #501 (Bàn B01)',
                chi_tiet: 'Thu tiền mặt 486.000đ, khóa bất biến hóa đơn.'
            }
        ],
        thong_bao: [
            {
                id: 1,
                thoi_gian: minsAgo(12),
                muc_do: 'info',
                tieu_de: 'Món sẵn sàng phục vụ (NT01)',
                noi_dung: '6× Bia hơi Hà Nội (Cốc vại) đã xong tại Quầy Bar.',
                vai_tro_nhan: ['PhucVu', 'QuanLy'],
                da_doc: false
            },
            {
                id: 2,
                thoi_gian: minsAgo(70),
                muc_do: 'warning',
                tieu_de: 'Cảnh báo sắp hết nguyên liệu',
                noi_dung: 'Mực khô loại 1 còn 1,5 kg (ngưỡng tối thiểu 3 kg).',
                vai_tro_nhan: ['ThuKho', 'QuanLy'],
                da_doc: false
            },
            {
                id: 3,
                thoi_gian: minsAgo(75),
                muc_do: 'warning',
                tieu_de: 'Phiếu kiểm kho #1 chờ duyệt',
                noi_dung: 'Chênh lệch Mực khô loại 1 vượt ngưỡng 3% (25%).',
                vai_tro_nhan: ['QuanLy'],
                da_doc: false
            }
        ],
        processed_idempotency_keys: [],
        lich_phan_ca: [
            {
                ma_lich: 1,
                ngay_lam_viec: todayIso,
                ca_truc: 'CaToi',
                ma_nhan_vien: 1,
                khu_vuc_phan_cong: 'Toàn nhà hàng',
                ghi_chu: 'Quản lý trực ca tối'
            },
            {
                ma_lich: 2,
                ngay_lam_viec: todayIso,
                ca_truc: 'CaToi',
                ma_nhan_vien: 2,
                khu_vuc_phan_cong: 'Trong nhà',
                ghi_chu: 'Phục vụ khu vực Trong nhà & hỗ trợ Ngoài trời'
            },
            {
                ma_lich: 3,
                ngay_lam_viec: todayIso,
                ca_truc: 'CaToi',
                ma_nhan_vien: 3,
                khu_vuc_phan_cong: 'Quầy Thu ngân',
                ghi_chu: 'Thu ngân chính ca tối'
            },
            {
                ma_lich: 4,
                ngay_lam_viec: todayIso,
                ca_truc: 'CaToi',
                ma_nhan_vien: 4,
                khu_vuc_phan_cong: 'Bep',
                ghi_chu: 'Bếp trưởng ca tối'
            },
            {
                ma_lich: 5,
                ngay_lam_viec: todayIso,
                ca_truc: 'CaToi',
                ma_nhan_vien: 5,
                khu_vuc_phan_cong: 'QuayBar',
                ghi_chu: 'Chiết rót bia hơi & đồ uống'
            },
            {
                ma_lich: 6,
                ngay_lam_viec: todayIso,
                ca_truc: 'CaToi',
                ma_nhan_vien: 6,
                khu_vuc_phan_cong: 'Kho tổng',
                ghi_chu: 'Thủ kho kiểm kê cuối ngày'
            }
        ],
        hoa_don_dien_tu: [],
        yeu_cau_ho_tro: [],
        nhan_ca_log: []
    };

    // Đồng bộ chính xác tổng tiền hóa đơn 501 (160k + 165k + 110k + 20k = 455k, giữ số đẹp 486k đã thu từ tổng 450k + VAT 36k)
    db.hoa_don[0].tong_tien_hang = 450000;
    db.hoa_don[0].thue_gtgt = 36000;
    db.hoa_don[0].thanh_tien_cuoi = 486000;
    db.chi_tiet_don_goi_mon[2].so_luong = 2; // 110k -> 105k? Adjust 1004 to 15k? Keep exact menu price: 160 + 165 + 110 + 20 = 455k * 1.08 = 491,400đ
    db.hoa_don[0].tong_tien_hang = 455000;
    db.hoa_don[0].thue_gtgt = 36400;
    db.hoa_don[0].thanh_tien_cuoi = 491400;
    db.giao_dich[0].so_tien_thanh_toan = 491400;
    db.giao_dich[0].tien_thua = 8600;
    db.ca_lam_viec[0].tong_tien_mat = 491400;
    db.ca_lam_viec[0].tien_mat_ly_thuyet = 2491400;
    db.nhat_ky_kiem_toan[0].chi_tiet = 'Thu tiền mặt 491.400đ, khóa bất biến hóa đơn.';

    return db;
}
