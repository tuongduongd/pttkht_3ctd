/**
 * Tầng 3 (Application — Phân hệ 1): Xác thực, Phân quyền RBAC (UC-1),
 * Quản lý nhân viên & Mở ca làm việc (UC-9).
 */
import { VAI_TRO, ROUTE_PERMISSIONS, TRANG_THAI_CA, TRANG_THAI_NHAN_VIEN, CA_TRUC_TYPE } from '../domain/enums.js';
import { storageRepository } from '../infrastructure/storageRepository.js';

function appendAudit(db, actor, action, target, detail) {
    db.nhat_ky_kiem_toan.unshift({
        id: storageRepository.nextId(db.nhat_ky_kiem_toan, 'id'),
        thoi_gian: new Date().toISOString(),
        ma_nhan_vien: actor?.ma_nhan_vien || null,
        ten_nhan_vien: actor?.ho_ten || 'Quản lý',
        hanh_dong: action,
        doi_tuong: target,
        chi_tiet: detail
    });
}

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

    saveStaff(data, actorId = null) {
        const ho_ten = String(data.ho_ten || '').trim();
        const so_dien_thoai = String(data.so_dien_thoai || '').trim();
        const vai_tro = data.vai_tro;
        const khu_vuc_phu_trach = String(data.khu_vuc_phu_trach || '').trim();
        const trang_thai_lam_viec = data.trang_thai_lam_viec || TRANG_THAI_NHAN_VIEN.DANG_LAM;
        const mat_khau = String(data.mat_khau || '123456');

        if (!ho_ten || !so_dien_thoai) {
            throw new Error('Họ tên và số điện thoại nhân viên không được để trống.');
        }
        if (!Object.values(VAI_TRO).includes(vai_tro)) {
            throw new Error('Vai trò nhân viên không hợp lệ.');
        }
        if (!Object.values(TRANG_THAI_NHAN_VIEN).includes(trang_thai_lam_viec)) {
            throw new Error('Trạng thái làm việc không hợp lệ.');
        }

        return storageRepository.mutate((db) => {
            const dup = db.nhan_vien.find(
                (nv) => nv.so_dien_thoai === so_dien_thoai && nv.ma_nhan_vien !== Number(data.ma_nhan_vien)
            );
            if (dup) {
                throw new Error(`Số điện thoại ${so_dien_thoai} đã được gán cho nhân viên khác.`);
            }

            const actor = actorId ? db.nhan_vien.find((nv) => nv.ma_nhan_vien === Number(actorId)) : null;

            if (data.ma_nhan_vien) {
                const idx = db.nhan_vien.findIndex((nv) => nv.ma_nhan_vien === Number(data.ma_nhan_vien));
                if (idx === -1) throw new Error('Không tìm thấy nhân viên.');
                const cur = db.nhan_vien[idx];
                if (cur.vai_tro === VAI_TRO.QUAN_LY && (vai_tro !== VAI_TRO.QUAN_LY || trang_thai_lam_viec !== TRANG_THAI_NHAN_VIEN.DANG_LAM)) {
                    const otherManagers = db.nhan_vien.filter(
                        (nv) => nv.ma_nhan_vien !== cur.ma_nhan_vien && nv.vai_tro === VAI_TRO.QUAN_LY && nv.trang_thai_lam_viec === TRANG_THAI_NHAN_VIEN.DANG_LAM
                    );
                    if (otherManagers.length === 0) {
                        throw new Error('Không thể hạ quyền hoặc khóa tài khoản Quản lý cuối cùng đang hoạt động.');
                    }
                }
                db.nhan_vien[idx] = {
                    ...cur,
                    ho_ten,
                    so_dien_thoai,
                    vai_tro,
                    khu_vuc_phu_trach,
                    trang_thai_lam_viec,
                    mat_khau: data.mat_khau ? mat_khau : cur.mat_khau
                };
                appendAudit(
                    db,
                    actor,
                    'CAP_NHAT_NHAN_VIEN',
                    `${ho_ten} (${so_dien_thoai})`,
                    `Vai trò: ${vai_tro}, Khu: ${khu_vuc_phu_trach || '—'}, Trạng thái: ${trang_thai_lam_viec}.`
                );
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
            appendAudit(
                db,
                actor,
                'TAO_NHAN_VIEN',
                `${ho_ten} (${so_dien_thoai})`,
                `Vai trò: ${vai_tro}, Khu: ${khu_vuc_phu_trach || '—'}.`
            );
            return newStaff;
        }, 'save_staff');
    },

    toggleStaffStatus(maNhanVien, nextStatus = null, actorId = null) {
        return storageRepository.mutate((db) => {
            const target = db.nhan_vien.find((nv) => nv.ma_nhan_vien === Number(maNhanVien));
            if (!target) throw new Error('Không tìm thấy nhân viên.');
            if (actorId && Number(actorId) === target.ma_nhan_vien) {
                throw new Error('Không thể tự khóa tài khoản đang đăng nhập.');
            }
            const resolvedStatus =
                nextStatus ||
                (target.trang_thai_lam_viec === TRANG_THAI_NHAN_VIEN.DANG_LAM
                    ? TRANG_THAI_NHAN_VIEN.TAM_NGHI
                    : TRANG_THAI_NHAN_VIEN.DANG_LAM);
            if (!Object.values(TRANG_THAI_NHAN_VIEN).includes(resolvedStatus)) {
                throw new Error('Trạng thái tài khoản không hợp lệ.');
            }
            if (target.vai_tro === VAI_TRO.QUAN_LY && resolvedStatus !== TRANG_THAI_NHAN_VIEN.DANG_LAM) {
                const otherManagers = db.nhan_vien.filter(
                    (nv) => nv.ma_nhan_vien !== target.ma_nhan_vien && nv.vai_tro === VAI_TRO.QUAN_LY && nv.trang_thai_lam_viec === TRANG_THAI_NHAN_VIEN.DANG_LAM
                );
                if (otherManagers.length === 0) {
                    throw new Error('Không thể khóa tài khoản Quản lý cuối cùng đang hoạt động.');
                }
            }
            target.trang_thai_lam_viec = resolvedStatus;
            const actor = actorId ? db.nhan_vien.find((nv) => nv.ma_nhan_vien === Number(actorId)) : null;
            const isUnlock = resolvedStatus === TRANG_THAI_NHAN_VIEN.DANG_LAM;
            appendAudit(
                db,
                actor,
                isUnlock ? 'MO_KHOA_TAI_KHOAN' : 'KHOA_TAI_KHOAN',
                `${target.ho_ten} (${target.so_dien_thoai})`,
                `Chuyển trạng thái tài khoản sang ${resolvedStatus}.`
            );
            return target;
        }, 'toggle_staff_status');
    },

    listShiftSchedules(ngayLamViec = null) {
        const db = storageRepository.load();
        const staffMap = new Map(db.nhan_vien.map((nv) => [nv.ma_nhan_vien, nv]));
        return [...(db.lich_phan_ca || [])]
            .filter((s) => !ngayLamViec || s.ngay_lam_viec === ngayLamViec)
            .map((s) => {
                const nv = staffMap.get(s.ma_nhan_vien);
                return {
                    ...s,
                    ho_ten: nv?.ho_ten || 'Nhân viên',
                    vai_tro: nv?.vai_tro || null,
                    so_dien_thoai: nv?.so_dien_thoai || ''
                };
            })
            .sort((a, b) => {
                if (a.ngay_lam_viec !== b.ngay_lam_viec) return b.ngay_lam_viec.localeCompare(a.ngay_lam_viec);
                return a.ma_lich - b.ma_lich;
            });
    },

    saveShiftSchedule(data, actorId = null) {
        const ngay_lam_viec = String(data.ngay_lam_viec || new Date().toISOString().slice(0, 10)).slice(0, 10);
        const ca_truc = data.ca_truc || CA_TRUC_TYPE.CA_TOI;
        const ma_nhan_vien = Number(data.ma_nhan_vien);
        const khu_vuc_phan_cong = String(data.khu_vuc_phan_cong || '').trim();
        const ghi_chu = String(data.ghi_chu || '').trim();
        if (!ma_nhan_vien) throw new Error('Vui lòng chọn nhân viên phân ca.');
        if (!Object.values(CA_TRUC_TYPE).includes(ca_truc)) {
            throw new Error('Ca trực không hợp lệ.');
        }

        return storageRepository.mutate((db) => {
            const staff = db.nhan_vien.find((nv) => nv.ma_nhan_vien === ma_nhan_vien);
            if (!staff) throw new Error('Không tìm thấy nhân viên.');

            const todayIso = new Date().toISOString().slice(0, 10);
            const actor = actorId ? db.nhan_vien.find((nv) => nv.ma_nhan_vien === Number(actorId)) : null;

            let entry;
            if (data.ma_lich) {
                const idx = db.lich_phan_ca.findIndex((s) => s.ma_lich === Number(data.ma_lich));
                if (idx === -1) throw new Error('Không tìm thấy lịch phân ca.');
                db.lich_phan_ca[idx] = {
                    ...db.lich_phan_ca[idx],
                    ngay_lam_viec,
                    ca_truc,
                    ma_nhan_vien,
                    khu_vuc_phan_cong: khu_vuc_phan_cong || staff.khu_vuc_phu_trach,
                    ghi_chu
                };
                entry = db.lich_phan_ca[idx];
            } else {
                const dup = db.lich_phan_ca.find(
                    (s) => s.ngay_lam_viec === ngay_lam_viec && s.ca_truc === ca_truc && s.ma_nhan_vien === ma_nhan_vien
                );
                if (dup) {
                    dup.khu_vuc_phan_cong = khu_vuc_phan_cong || staff.khu_vuc_phu_trach;
                    dup.ghi_chu = ghi_chu;
                    entry = dup;
                } else {
                    entry = {
                        ma_lich: storageRepository.nextId(db.lich_phan_ca, 'ma_lich'),
                        ngay_lam_viec,
                        ca_truc,
                        ma_nhan_vien,
                        khu_vuc_phan_cong: khu_vuc_phan_cong || staff.khu_vuc_phu_trach,
                        ghi_chu
                    };
                    db.lich_phan_ca.push(entry);
                }
            }

            if (ngay_lam_viec === todayIso && khu_vuc_phan_cong) {
                staff.khu_vuc_phu_trach = khu_vuc_phan_cong;
            }
            appendAudit(
                db,
                actor,
                'PHAN_CONG_CA',
                `${staff.ho_ten} (${ngay_lam_viec})`,
                `Ca: ${ca_truc}, Khu vực: ${entry.khu_vuc_phan_cong || '—'}.`
            );
            return entry;
        }, 'save_shift_schedule');
    },

    deleteShiftSchedule(maLich, actorId = null) {
        return storageRepository.mutate((db) => {
            const idx = db.lich_phan_ca.findIndex((s) => s.ma_lich === Number(maLich));
            if (idx === -1) throw new Error('Không tìm thấy lịch phân ca.');
            const removed = db.lich_phan_ca.splice(idx, 1)[0];
            const actor = actorId ? db.nhan_vien.find((nv) => nv.ma_nhan_vien === Number(actorId)) : null;
            appendAudit(db, actor, 'XOA_LICH_CA', `Lịch #${removed.ma_lich}`, `Xóa phân công ngày ${removed.ngay_lam_viec}.`);
            return removed;
        }, 'delete_shift_schedule');
    },

    getShiftCheckInContext(user) {
        if (!user) return null;
        const db = storageRepository.load();
        const todayIso = new Date().toISOString().slice(0, 10);
        const todaySchedules = (db.lich_phan_ca || []).filter(
            (s) => s.ma_nhan_vien === user.ma_nhan_vien && s.ngay_lam_viec === todayIso
        );
        const latestHandover = [...(db.bien_ban_ban_giao_ca || [])].sort(
            (a, b) => new Date(b.thoi_gian_lap).getTime() - new Date(a.thoi_gian_lap).getTime()
        )[0] || null;
        const todayLogs = (db.nhan_ca_log || []).filter(
            (l) => l.ma_nhan_vien === user.ma_nhan_vien && l.ngay_lam_viec === todayIso
        );
        const latestCheckIn = todayLogs[todayLogs.length - 1] || null;

        return {
            todayIso,
            todaySchedules,
            assignedZone: todaySchedules[0]?.khu_vuc_phan_cong || user.khu_vuc_phu_trach || '',
            latestHandover,
            checkedInToday: Boolean(latestCheckIn),
            latestCheckIn
        };
    },

    confirmStaffCheckIn(maNhanVien, ghiChu = '') {
        return storageRepository.mutate((db) => {
            const staff = db.nhan_vien.find((nv) => nv.ma_nhan_vien === Number(maNhanVien));
            if (!staff) throw new Error('Không tìm thấy nhân viên.');
            const todayIso = new Date().toISOString().slice(0, 10);
            const schedule = (db.lich_phan_ca || []).find(
                (s) => s.ma_nhan_vien === staff.ma_nhan_vien && s.ngay_lam_viec === todayIso
            );
            const log = {
                id: storageRepository.nextId(db.nhan_ca_log, 'id'),
                ma_nhan_vien: staff.ma_nhan_vien,
                ho_ten: staff.ho_ten,
                ngay_lam_viec: todayIso,
                khu_vuc_phu_trach: schedule?.khu_vuc_phan_cong || staff.khu_vuc_phu_trach,
                thoi_gian_nhan_ca: new Date().toISOString(),
                ghi_chu: String(ghiChu || '').trim()
            };
            db.nhan_ca_log.push(log);
            appendAudit(
                db,
                staff,
                'NHAN_CA',
                `${staff.ho_ten} (${log.khu_vuc_phu_trach || 'Chung'})`,
                `Xác nhận nhận ca ngày ${todayIso}${log.ghi_chu ? `: ${log.ghi_chu}` : '.'}`
            );
            return log;
        }, 'confirm_staff_checkin');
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
