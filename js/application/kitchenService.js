/**
 * Tầng 3 (Application — Phân hệ 3): Chế biến món KDS (UC-5: BR-06..BR-09, BR-17).
 * Phát MonAnDaXongEvent để inventoryMenuService tự động trừ tồn kho.
 */
import {
    TRANG_THAI_MON,
    TRANG_THAI_PHUC_VU,
    KHU_CHE_BIEN
} from '../domain/enums.js';
import {
    sortKdsQueue,
    canUndoCookedItem,
    deriveOrderStatus
} from '../domain/rules.js';
import { DOMAIN_EVENTS, eventBus } from '../domain/events.js';
import { storageRepository } from '../infrastructure/storageRepository.js';

function pushNotification(db, { muc_do = 'info', tieu_de, noi_dung, vai_tro_nhan }) {
    db.thong_bao.unshift({
        id: storageRepository.nextId(db.thong_bao, 'id'),
        thoi_gian: new Date().toISOString(),
        muc_do,
        tieu_de,
        noi_dung,
        vai_tro_nhan,
        da_doc: false
    });
    if (db.thong_bao.length > 60) db.thong_bao.length = 60;
}

export const kitchenService = {
    /**
     * BR-06, BR-07: Lấy hàng đợi KDS lọc đúng khu_che_bien, sắp xếp FIFO + ưu tiên Làm lại.
     */
    getQueueByZone(khuCheBien = 'ALL') {
        const db = storageRepository.load();
        const menuMap = new Map(db.mon_an.map((m) => [m.ma_mon, m]));
        const orderMap = new Map(db.don_goi_mon.map((d) => [d.ma_don, d]));
        const banMap = new Map(db.ban.map((b) => [b.ma_ban, b]));

        const matchZone = (item) =>
            khuCheBien === 'ALL' || item.khu_che_bien === khuCheBien;

        const pendingRaw = db.chi_tiet_don_goi_mon.filter(
            (ct) =>
                matchZone(ct) &&
                (ct.trang_thai_mon === TRANG_THAI_MON.CHO_LAM ||
                    ct.trang_thai_mon === TRANG_THAI_MON.DANG_LAM)
        );

        const enrich = (ct) => {
            const order = orderMap.get(ct.ma_don);
            const ban = order ? banMap.get(order.ma_ban) : null;
            const mon = menuMap.get(ct.ma_mon);
            return {
                ...ct,
                mon_an: mon || null,
                so_ban: ban ? ban.so_ban : '?',
                ma_ban: ban ? ban.ma_ban : null
            };
        };

        const queue = sortKdsQueue(pendingRaw).map(enrich);

        const recentlyDone = db.chi_tiet_don_goi_mon
            .filter((ct) => matchZone(ct) && ct.trang_thai_mon === TRANG_THAI_MON.DA_XONG)
            .sort((a, b) => new Date(b.thoi_gian_hoan_tat).getTime() - new Date(a.thoi_gian_hoan_tat).getTime())
            .map(enrich);

        // Nhóm phiếu theo bàn để hiển thị chế độ "Phiếu theo bàn"
        const ticketsByTableMap = new Map();
        for (const item of queue) {
            const key = item.ma_don;
            if (!ticketsByTableMap.has(key)) {
                ticketsByTableMap.set(key, {
                    ma_don: item.ma_don,
                    so_ban: item.so_ban,
                    oldest_time: item.thoi_gian_dat,
                    has_remake: false,
                    items: []
                });
            }
            const ticket = ticketsByTableMap.get(key);
            ticket.items.push(item);
            if (item.uu_tien_lam_lai) ticket.has_remake = true;
            if (new Date(item.thoi_gian_dat) < new Date(ticket.oldest_time)) {
                ticket.oldest_time = item.thoi_gian_dat;
            }
        }
        const ticketsByTable = [...ticketsByTableMap.values()].sort((a, b) => {
            if (a.has_remake !== b.has_remake) return a.has_remake ? -1 : 1;
            return new Date(a.oldest_time).getTime() - new Date(b.oldest_time).getTime();
        });

        // Gom nhóm theo món để nấu mẻ lớn
        const groupedMap = new Map();
        for (const item of queue) {
            const key = `${item.ma_mon}|${item.ghi_chu_che_bien || ''}`;
            if (!groupedMap.has(key)) {
                groupedMap.set(key, {
                    ma_mon: item.ma_mon,
                    ten_mon: item.mon_an?.ten_mon || 'Món',
                    don_vi_tinh: item.mon_an?.don_vi_tinh || '',
                    khu_che_bien: item.khu_che_bien,
                    ghi_chu_che_bien: item.ghi_chu_che_bien,
                    tong_so_luong: 0,
                    has_remake: false,
                    lines: []
                });
            }
            const g = groupedMap.get(key);
            g.tong_so_luong += Number(item.so_luong);
            if (item.uu_tien_lam_lai) g.has_remake = true;
            g.lines.push(item);
        }
        const groupedByDish = [...groupedMap.values()].sort((a, b) =>
            a.has_remake === b.has_remake ? 0 : a.has_remake ? -1 : 1
        );

        const menuInZone = db.mon_an.filter(
            (m) =>
                (khuCheBien === 'ALL' || m.khu_che_bien === khuCheBien) &&
                m.trang_thai_phuc_vu !== TRANG_THAI_PHUC_VU.NGUNG_KINH_DOANH &&
                m.trang_thai_phuc_vu !== TRANG_THAI_PHUC_VU.DA_XOA
        );

        return {
            queue,
            ticketsByTable,
            groupedByDish,
            recentlyDone,
            menuInZone
        };
    },

    startItem(maChiTiet) {
        return storageRepository.mutate((db) => {
            const ct = db.chi_tiet_don_goi_mon.find((x) => x.ma_chi_tiet === Number(maChiTiet));
            if (!ct) throw new Error('Không tìm thấy món cần chế biến.');
            if (ct.trang_thai_mon !== TRANG_THAI_MON.CHO_LAM) {
                throw new Error('Chỉ có thể bắt đầu làm món đang ở trạng thái Chờ làm.');
            }
            ct.trang_thai_mon = TRANG_THAI_MON.DANG_LAM;

            const order = db.don_goi_mon.find((d) => d.ma_don === ct.ma_don);
            if (order) {
                order.trang_thai = deriveOrderStatus(
                    db.chi_tiet_don_goi_mon.filter((x) => x.ma_don === order.ma_don),
                    false
                );
            }
            return ct;
        }, 'kds_start_item');
    },

    /**
     * UC-5 + BR-17: Chuyển món sang DaXong, phát MonAnDaXongEvent để trừ tồn kho tự động.
     */
    completeItem(maChiTiet, staffId) {
        const res = storageRepository.mutate((db) => {
            const ct = db.chi_tiet_don_goi_mon.find((x) => x.ma_chi_tiet === Number(maChiTiet));
            if (!ct) throw new Error('Không tìm thấy món.');
            if (ct.trang_thai_mon !== TRANG_THAI_MON.CHO_LAM && ct.trang_thai_mon !== TRANG_THAI_MON.DANG_LAM) {
                throw new Error('Món không ở trạng thái có thể hoàn tất.');
            }
            ct.trang_thai_mon = TRANG_THAI_MON.DA_XONG;
            ct.thoi_gian_hoan_tat = new Date().toISOString();
            ct.uu_tien_lam_lai = false;

            const order = db.don_goi_mon.find((d) => d.ma_don === ct.ma_don);
            const ban = db.ban.find((b) => b.ma_ban === order?.ma_ban);
            const mon = db.mon_an.find((m) => m.ma_mon === ct.ma_mon);
            if (order) {
                order.trang_thai = deriveOrderStatus(
                    db.chi_tiet_don_goi_mon.filter((x) => x.ma_don === order.ma_don),
                    false
                );
            }

            pushNotification(db, {
                muc_do: 'success',
                tieu_de: `Món sẵn sàng phục vụ — Bàn ${ban?.so_ban || '?'}`,
                noi_dung: `${ct.so_luong}× ${mon?.ten_mon || 'Món'} (${ct.khu_che_bien === KHU_CHE_BIEN.QUAY_BAR ? 'Quầy Bar' : 'Khu Bếp'}) đã xong.`,
                vai_tro_nhan: ['PhucVu', 'QuanLy']
            });

            return { chiTiet: ct, mon, ban };
        }, 'kds_complete_item');

        const eventResults = eventBus.emit(DOMAIN_EVENTS.MON_AN_DA_XONG, {
            ma_chi_tiet: res.chiTiet.ma_chi_tiet,
            staffId: Number(staffId) || 4
        });

        const deductionSummary = eventResults.find((r) => r && Array.isArray(r.deducted)) || { deducted: [], alerts: [] };
        return { ...res, deductionSummary };
    },

    /**
     * BR-08: Hoàn tác DaXong -> DangLam khi phục vụ chưa mang ra bàn (chưa DaPhucVu).
     */
    undoCompleteItem(maChiTiet) {
        return storageRepository.mutate((db) => {
            const ct = db.chi_tiet_don_goi_mon.find((x) => x.ma_chi_tiet === Number(maChiTiet));
            if (!ct) throw new Error('Không tìm thấy món.');
            if (!canUndoCookedItem(ct.trang_thai_mon)) {
                throw new Error('Không thể hoàn tác vì món đã phục vụ hoặc không ở trạng thái Đã xong (BR-08).');
            }
            ct.trang_thai_mon = TRANG_THAI_MON.DANG_LAM;
            ct.thoi_gian_hoan_tat = null;

            const order = db.don_goi_mon.find((d) => d.ma_don === ct.ma_don);
            if (order) {
                order.trang_thai = deriveOrderStatus(
                    db.chi_tiet_don_goi_mon.filter((x) => x.ma_don === order.ma_don),
                    false
                );
            }
            return ct;
        }, 'kds_undo_item');
    },

    /**
     * BR-09: Bếp/Quầy bar báo tạm hết món -> khóa nút đặt trên thiết bị phục vụ và hủy các dòng ChoLam.
     */
    reportOutOfStock(maMon, staffId) {
        const res = storageRepository.mutate((db) => {
            const mon = db.mon_an.find((m) => m.ma_mon === Number(maMon));
            if (!mon) throw new Error('Không tìm thấy món.');
            mon.trang_thai_phuc_vu = TRANG_THAI_PHUC_VU.TAM_HET;

            const affectedTables = [];
            for (const ct of db.chi_tiet_don_goi_mon) {
                if (ct.ma_mon === mon.ma_mon && ct.trang_thai_mon === TRANG_THAI_MON.CHO_LAM) {
                    ct.trang_thai_mon = TRANG_THAI_MON.DA_HUY;
                    ct.ly_do_huy = 'Bếp/Quầy bar báo tạm hết nguyên liệu';
                    const order = db.don_goi_mon.find((d) => d.ma_don === ct.ma_don);
                    const ban = db.ban.find((b) => b.ma_ban === order?.ma_ban);
                    if (ban && !affectedTables.includes(ban.so_ban)) {
                        affectedTables.push(ban.so_ban);
                    }
                    if (order) {
                        order.trang_thai = deriveOrderStatus(
                            db.chi_tiet_don_goi_mon.filter((x) => x.ma_don === order.ma_don),
                            false
                        );
                    }
                }
            }

            const staff = db.nhan_vien.find((nv) => nv.ma_nhan_vien === Number(staffId));
            pushNotification(db, {
                muc_do: 'danger',
                tieu_de: `BÁO TẠM HẾT MÓN: ${mon.ten_mon}`,
                noi_dung:
                    affectedTables.length > 0
                        ? `${staff?.ho_ten || 'Bếp'} báo hết món. Đã tự hủy dòng Chờ làm tại bàn: ${affectedTables.join(', ')}.`
                        : `${staff?.ho_ten || 'Bếp'} đã chuyển "${mon.ten_mon}" sang trạng thái Tạm hết.`,
                vai_tro_nhan: ['PhucVu', 'ThuNgan', 'QuanLy']
            });

            return { mon, affectedTables };
        }, 'kds_out_of_stock');

        eventBus.emit(DOMAIN_EVENTS.MON_AN_TAM_HET, res);
        return res;
    },

    restoreDishAvailable(maMon) {
        return storageRepository.mutate((db) => {
            const mon = db.mon_an.find((m) => m.ma_mon === Number(maMon));
            if (!mon) throw new Error('Không tìm thấy món.');
            mon.trang_thai_phuc_vu = TRANG_THAI_PHUC_VU.CON_MON;
            return mon;
        }, 'kds_restore_dish');
    }
};
