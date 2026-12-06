/**
 * Tầng 3 (Application — Phân hệ 1): Xác thực, Phân quyền RBAC (UC-1),
 * Quản lý nhân viên & Mở ca làm việc (UC-9).
 */
import { VAI_TRO, ROUTE_PERMISSIONS, TRANG_THAI_CA } from '../domain/enums.js';
import { storageRepository } from '../infrastructure/storageRepository.js';

export const authAdminService = {
    login(soDienThoai, matKhau) {
        const phone = String(soDienThoai || '').trim();
        const pass = String(matKhau || '');
        if (!phone || !pass) {
            throw new Error('Vui lòng nhập đầy đủ số điện thoại và mật khẩu.');
        }

        const db = storageRepository.load();
        const staff = db.nhan_vien.find((nv) => nv.so_dien_thoai === phone);
        if (!staff) {
            throw new Error('Số điện thoại không tồn tại trong hệ thống.');
        }
        if (staff.mat_khau !== pass) {
            throw new Error('Mật khẩu không chính xác.');
        }
        if (staff.trang_thai_lam_viec !== 'DangLam') {
            throw new Error('Tài khoản nhân viên hiện không ở trạng thái Đang làm việc.');
        }

        const session = this._buildSession(staff, db);
        storageRepository.saveSession(session);
        return session;
    },

    switchRoleDemo(soDienThoai) {
        const db = storageRepository.load();
        const staff = db.nhan_vien.find((nv) => nv.so_dien_thoai === soDienThoai);
        if (!staff) {
            throw new Error('Không tìm thấy tài khoản demo.');
        }
        const session = this._buildSession(staff, db);
        storageRepository.saveSession(session);
        return session;
    },

    _buildSession(staff, db) {
        const openShift = db.ca_lam_viec.find((c) => c.trang_thai_ca === TRANG_THAI_CA.DANG_MO) || null;
        return {
            ma_nhan_vien: staff.ma_nhan_vien,
            ho_ten: staff.ho_ten,
            so_dien_thoai: staff.so_dien_thoai,
            vai_tro: staff.vai_tro,
            khu_vuc_phu_trach: staff.khu_vuc_phu_trach,
            active_shift_id: openShift ? openShift.ma_ca : null
        };
    },

    logout() {
        storageRepository.saveSession(null);
    },

    getCurrentUser() {
        const session = storageRepository.getSession();
        if (!session) return null;
        const db = storageRepository.load();
        const staff = db.nhan_vien.find((nv) => nv.ma_nhan_vien === session.ma_nhan_vien);
        if (!staff || staff.trang_thai_lam_viec !== 'DangLam') {
            storageRepository.saveSession(null);
            return null;
        }
        return this._buildSession(staff, db);
    },

    getDemoAccounts() {
        const db = storageRepository.load();
        return db.nhan_vien.filter((nv) => nv.trang_thai_lam_viec === 'DangLam');
    },

    canAccessRoute(user, route) {
        if (!user) return route === 'login';
        const allowed = ROUTE_PERMISSIONS[route];
        if (!allowed) return false;
        return allowed.includes(user.vai_tro);
    },

    /**
     * BR-03, BR-05: Xác thực tài khoản Quản lý để duyệt hủy món đang chế biến / đã xong.
     */
    verifyManagerCredentials(soDienThoai, matKhau) {
        const phone = String(soDienThoai || '').trim();
        const pass = String(matKhau || '');
        const db = storageRepository.load();
        const manager = db.nhan_vien.find(
            (nv) =>
                nv.so_dien_thoai === phone &&
                nv.mat_khau === pass &&
                nv.vai_tro === VAI_TRO.QUAN_LY &&
                nv.trang_thai_lam_viec === 'DangLam'
        );
        if (!manager) {
            throw new Error('Thông tin xác thực Quản lý không hợp lệ (gợi ý demo: 0901000001 / 123456).');
        }
        return manager;
    },

    listStaff() {
        const db = storageRepository.load();
        return db.nhan_vien;
    },

    saveStaff(data) {
        const ho_ten = String(data.ho_ten || '').trim();
        const so_dien_thoai = String(data.so_dien_thoai || '').trim();
        const vai_tro = data.vai_tro;
        const khu_vuc_phu_trach = String(data.khu_vuc_phu_trach || '').trim();
        const trang_thai_lam_viec = data.trang_thai_lam_viec || 'DangLam';
        const mat_khau = String(data.mat_khau || '123456');

        if (!ho_ten || !so_dien_thoai) {
            throw new Error('Họ tên và số điện thoại nhân viên không được để trống.');
        }
        if (!Object.values(VAI_TRO).includes(vai_tro)) {
            throw new Error('Vai trò nhân viên không hợp lệ.');
        }

        return storageRepository.mutate((db) => {
            const dup = db.nhan_vien.find(
                (nv) => nv.so_dien_thoai === so_dien_thoai && nv.ma_nhan_vien !== Number(data.ma_nhan_vien)
            );
            if (dup) {
                throw new Error(`Số điện thoại ${so_dien_thoai} đã được gán cho nhân viên khác.`);
            }

            if (data.ma_nhan_vien) {
                const idx = db.nhan_vien.findIndex((nv) => nv.ma_nhan_vien === Number(data.ma_nhan_vien));
                if (idx === -1) throw new Error('Không tìm thấy nhân viên.');
                db.nhan_vien[idx] = {
                    ...db.nhan_vien[idx],
                    ho_ten,
                    so_dien_thoai,
                    vai_tro,
                    khu_vuc_phu_trach,
                    trang_thai_lam_viec,
                    mat_khau: data.mat_khau ? mat_khau : db.nhan_vien[idx].mat_khau
                };
                return db.nhan_vien[idx];
            }

            const newStaff = {
                ma_nhan_vien: storageRepository.nextId(db.nhan_vien, 'ma_nhan_vien'),
                ho_ten,
                so_dien_thoai,
                mat_khau,
                vai_tro,
                khu_vuc_phu_trach,
                trang_thai_lam_viec
            };
            db.nhan_vien.push(newStaff);
            return newStaff;
        }, 'save_staff');
    },

    listNotifications(vaiTro) {
        const db = storageRepository.load();
        return [...(db.thong_bao || [])]
            .filter((n) => !vaiTro || !n.vai_tro_nhan || n.vai_tro_nhan.includes(vaiTro))
            .sort((a, b) => new Date(b.thoi_gian).getTime() - new Date(a.thoi_gian).getTime());
    },

    markAllNotificationsRead(vaiTro) {
        return storageRepository.mutate((db) => {
            for (const tb of db.thong_bao || []) {
                if (!vaiTro || !tb.vai_tro_nhan || tb.vai_tro_nhan.includes(vaiTro)) {
                    tb.da_doc = true;
                }
            }
        }, 'mark_notifications_read');
    }
};
