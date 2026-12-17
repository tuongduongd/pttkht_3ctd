/**
 * Tầng 3 (Application — Phân hệ 2): Quản lý bàn (UC-3: Đổi/Gộp/Tách/Dọn bàn)
 * và Gọi món (UC-4: BR-01..BR-05, hàng đợi mạng yếu Offline Queue + Idempotency Key).
 */
import {
    TRANG_THAI_BAN,
    TRANG_THAI_DON,
    TRANG_THAI_MON,
    TRANG_THAI_PHUC_VU,
    TRANG_THAI_HOA_DON,
    VAT_RATE
} from '../domain/enums.js';
import {
    canCancelItemDirectly,
    requiresManagerApprovalToCancel,
    deriveOrderStatus,
    findUnfinishedOrderItems,
    calculateInvoiceTotals,
    roundMoney
} from '../domain/rules.js';
import { DOMAIN_EVENTS, eventBus } from '../domain/events.js';
import { storageRepository } from '../infrastructure/storageRepository.js';
import { offlineQueue, generateUuid } from '../infrastructure/offlineQueue.js';
import { authAdminService } from './authAdminService.js';

function isOrderOpen(don) {
    return (
        don.trang_thai !== TRANG_THAI_DON.DA_THANH_TOAN &&
        don.trang_thai !== TRANG_THAI_DON.DA_HUY
    );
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
    if (db.thong_bao.length > 60) {
        db.thong_bao.length = 60;
    }
}

export const tableOrderService = {
    getAreasWithTables() {
        const db = storageRepository.load();
        const menuMap = new Map(db.mon_an.map((m) => [m.ma_mon, m]));
        const staffMap = new Map(db.nhan_vien.map((nv) => [nv.ma_nhan_vien, nv]));
        const nowMs = Date.now();

        const tablesEnriched = db.ban.map((b) => {
            const activeOrder = db.don_goi_mon.find((d) => d.ma_ban === b.ma_ban && isOrderOpen(d)) || null;
            let items = [];
            let runningTotal = 0;
            let readyCount = 0;
            let cookingCount = 0;
            let longestWaitMinutes = 0;

            if (activeOrder) {
                items = db.chi_tiet_don_goi_mon
                    .filter((ct) => ct.ma_don === activeOrder.ma_don && ct.trang_thai_mon !== TRANG_THAI_MON.DA_HUY)
                    .map((ct) => ({ ...ct, mon_an: menuMap.get(ct.ma_mon) || null }));

                runningTotal = roundMoney(
                    items.reduce((s, ct) => s + Number(ct.so_luong) * Number(ct.don_gia_ap_dung), 0)
                );
                readyCount = items.filter((ct) => ct.trang_thai_mon === TRANG_THAI_MON.DA_XONG).length;
                const pendingItems = items.filter(
                    (ct) => ct.trang_thai_mon === TRANG_THAI_MON.CHO_LAM || ct.trang_thai_mon === TRANG_THAI_MON.DANG_LAM
                );
                cookingCount = pendingItems.length;
                if (pendingItems.length > 0) {
                    const oldestMs = Math.min(...pendingItems.map((ct) => new Date(ct.thoi_gian_dat).getTime()));
                    longestWaitMinutes = Math.max(0, Math.floor((nowMs - oldestMs) / 60000));
                }
            }

            const supportRequests = (db.yeu_cau_ho_tro || []).filter(
                (req) => req.ma_ban === b.ma_ban && req.trang_thai !== 'DaXuLy'
            );

            return {
                ...b,
                activeOrder,
                waiterName: activeOrder ? staffMap.get(activeOrder.ma_nhan_vien)?.ho_ten || 'Phục vụ' : null,
                itemCount: items.reduce((s, i) => s + Number(i.so_luong), 0),
                runningTotal,
                readyCount,
                cookingCount,
                longestWaitMinutes,
                supportRequests
            };
        });

        return {
            areas: db.khu_vuc,
            tables: tablesEnriched
        };
    },

    getTableDetail(maBan) {
        const db = storageRepository.load();
        const ban = db.ban.find((b) => b.ma_ban === Number(maBan));
        if (!ban) return null;
        const khuVuc = db.khu_vuc.find((k) => k.ma_khu_vuc === ban.ma_khu_vuc);
        const activeOrder = db.don_goi_mon.find((d) => d.ma_ban === ban.ma_ban && isOrderOpen(d)) || null;
        const menuMap = new Map(db.mon_an.map((m) => [m.ma_mon, m]));
        const staffMap = new Map(db.nhan_vien.map((nv) => [nv.ma_nhan_vien, nv]));

        let items = [];
        if (activeOrder) {
            items = db.chi_tiet_don_goi_mon
                .filter((ct) => ct.ma_don === activeOrder.ma_don)
                .map((ct) => ({
                    ...ct,
                    mon_an: menuMap.get(ct.ma_mon) || null,
                    ten_nguoi_duyet_huy: ct.ma_nguoi_duyet_huy ? staffMap.get(ct.ma_nguoi_duyet_huy)?.ho_ten || 'Quản lý' : null
                }))
                .sort((a, b) => new Date(b.thoi_gian_dat).getTime() - new Date(a.thoi_gian_dat).getTime());
        }

        const cancelledItems = items.filter((ct) => ct.trang_thai_mon === TRANG_THAI_MON.DA_HUY);
        const activeTotal = roundMoney(
            items
                .filter((ct) => ct.trang_thai_mon !== TRANG_THAI_MON.DA_HUY)
                .reduce((s, ct) => s + Number(ct.so_luong) * Number(ct.don_gia_ap_dung), 0)
        );
        const supportRequests = (db.yeu_cau_ho_tro || [])
            .filter((req) => req.ma_ban === ban.ma_ban && req.trang_thai !== 'DaXuLy')
            .sort((a, b) => new Date(b.thoi_gian).getTime() - new Date(a.thoi_gian).getTime());

        const openInvoice = activeOrder
            ? db.hoa_don.find(
                  (h) =>
                      h.ma_don === activeOrder.ma_don &&
                      (h.trang_thai_hoa_don === TRANG_THAI_HOA_DON.TAM_TINH ||
                          h.trang_thai_hoa_don === TRANG_THAI_HOA_DON.CHO_THANH_TOAN)
              ) || null
            : null;

        return {
            ban,
            khuVuc,
            activeOrder,
            waiterName: activeOrder ? staffMap.get(activeOrder.ma_nhan_vien)?.ho_ten || 'Phục vụ' : null,
            items,
            cancelledItems,
            activeTotal,
            supportRequests,
            openInvoice
        };
    },

    /**
     * UC-3 «crud»: Quản lý khu vực và sơ đồ bàn.
     */
    saveArea({ ma_khu_vuc = null, ten_khu_vuc, mo_ta = '' }, actorId = null) {
        const name = String(ten_khu_vuc || '').trim();
        if (!name) throw new Error('Tên khu vực không được để trống.');
        return storageRepository.mutate((db) => {
            const dup = db.khu_vuc.find(
                (k) => k.ten_khu_vuc.toLowerCase() === name.toLowerCase() && k.ma_khu_vuc !== Number(ma_khu_vuc)
            );
            if (dup) throw new Error(`Khu vực "${name}" đã tồn tại.`);
            const actor = actorId ? db.nhan_vien.find((nv) => nv.ma_nhan_vien === Number(actorId)) : null;

            if (ma_khu_vuc) {
                const idx = db.khu_vuc.findIndex((k) => k.ma_khu_vuc === Number(ma_khu_vuc));
                if (idx === -1) throw new Error('Không tìm thấy khu vực.');
                db.khu_vuc[idx] = { ...db.khu_vuc[idx], ten_khu_vuc: name, mo_ta: String(mo_ta || '').trim() };
                appendAudit(db, actor, 'CAP_NHAT_KHU_VUC', name, `Cập nhật thông tin khu vực #${ma_khu_vuc}.`);
                return db.khu_vuc[idx];
            }

            const area = {
                ma_khu_vuc: storageRepository.nextId(db.khu_vuc, 'ma_khu_vuc'),
                ten_khu_vuc: name,
                mo_ta: String(mo_ta || '').trim()
            };
            db.khu_vuc.push(area);
            appendAudit(db, actor, 'TAO_KHU_VUC', name, `Thêm khu vực mới #${area.ma_khu_vuc}.`);
            return area;
        }, 'save_area');
    },

    deleteArea(maKhuVuc, actorId = null) {
        return storageRepository.mutate((db) => {
            const idx = db.khu_vuc.findIndex((k) => k.ma_khu_vuc === Number(maKhuVuc));
            if (idx === -1) throw new Error('Không tìm thấy khu vực.');
            const hasTables = db.ban.some((b) => b.ma_khu_vuc === Number(maKhuVuc));
            if (hasTables) {
                throw new Error('Không thể xóa khu vực đang có bàn trực thuộc. Hãy xóa hoặc chuyển bàn sang khu vực khác trước.');
            }
            const removed = db.khu_vuc.splice(idx, 1)[0];
            const actor = actorId ? db.nhan_vien.find((nv) => nv.ma_nhan_vien === Number(actorId)) : null;
            appendAudit(db, actor, 'XOA_KHU_VUC', removed.ten_khu_vuc, `Xóa khu vực #${removed.ma_khu_vuc}.`);
            return removed;
        }, 'delete_area');
    },

    saveTable({ ma_ban = null, ma_khu_vuc, so_ban, suc_chua }, actorId = null) {
        const code = String(so_ban || '').trim().toUpperCase();
        const cap = Number(suc_chua);
        const areaId = Number(ma_khu_vuc);
        if (!code) throw new Error('Số/mã bàn không được để trống.');
        if (!(cap >= 1)) throw new Error('Sức chứa của bàn phải từ 1 chỗ trở lên.');

        return storageRepository.mutate((db) => {
            const area = db.khu_vuc.find((k) => k.ma_khu_vuc === areaId);
            if (!area) throw new Error('Khu vực bàn không hợp lệ.');
            const dup = db.ban.find(
                (b) => b.so_ban.toUpperCase() === code && b.ma_ban !== Number(ma_ban)
            );
            if (dup) throw new Error(`Mã bàn "${code}" đã tồn tại.`);
            const actor = actorId ? db.nhan_vien.find((nv) => nv.ma_nhan_vien === Number(actorId)) : null;

            if (ma_ban) {
                const idx = db.ban.findIndex((b) => b.ma_ban === Number(ma_ban));
                if (idx === -1) throw new Error('Không tìm thấy bàn.');
                db.ban[idx] = { ...db.ban[idx], ma_khu_vuc: areaId, so_ban: code, suc_chua: cap };
                appendAudit(db, actor, 'CAP_NHAT_BAN', code, `Khu: ${area.ten_khu_vuc}, Sức chứa: ${cap} chỗ.`);
                return db.ban[idx];
            }

            const newTable = {
                ma_ban: storageRepository.nextId(db.ban, 'ma_ban'),
                ma_khu_vuc: areaId,
                so_ban: code,
                suc_chua: cap,
                trang_thai: TRANG_THAI_BAN.TRONG
            };
            db.ban.push(newTable);
            appendAudit(db, actor, 'TAO_BAN', code, `Thêm bàn mới ở ${area.ten_khu_vuc} (${cap} chỗ).`);
            return newTable;
        }, 'save_table');
    },

    deleteTable(maBan, actorId = null) {
        return storageRepository.mutate((db) => {
            const idx = db.ban.findIndex((b) => b.ma_ban === Number(maBan));
            if (idx === -1) throw new Error('Không tìm thấy bàn.');
            const ban = db.ban[idx];
            if (ban.trang_thai !== TRANG_THAI_BAN.TRONG) {
                throw new Error(`Không thể xóa bàn ${ban.so_ban} khi không ở trạng thái Trống.`);
            }
            const hasHistory = db.don_goi_mon.some((d) => d.ma_ban === ban.ma_ban);
            if (hasHistory) {
                throw new Error(`Không thể xóa bàn ${ban.so_ban} vì đã có lịch sử đơn gọi món.`);
            }
            db.ban.splice(idx, 1);
            const actor = actorId ? db.nhan_vien.find((nv) => nv.ma_nhan_vien === Number(actorId)) : null;
            appendAudit(db, actor, 'XOA_BAN', ban.so_ban, `Xóa bàn #${ban.ma_ban} chưa phát sinh giao dịch.`);
            return ban;
        }, 'delete_table');
    },

    /**
     * 1.3.1 & UC-4 Bước 3–4: Mở bàn trực tiếp (Trong -> CoKhach, khởi tạo DonGoiMon trạng thái Moi).
     */
    openTable({ maBan, soLuongKhach, staffId }) {
        const res = storageRepository.mutate((db) => {
            const ban = db.ban.find((b) => b.ma_ban === Number(maBan));
            if (!ban) throw new Error('Không tìm thấy bàn.');
            if (ban.trang_thai !== TRANG_THAI_BAN.TRONG) {
                throw new Error(`Bàn ${ban.so_ban} hiện đang ở trạng thái ${ban.trang_thai}, không thể mở mới.`);
            }
            const existingOpen = db.don_goi_mon.find((d) => d.ma_ban === ban.ma_ban && isOrderOpen(d));
            if (existingOpen) {
                throw new Error(`Bàn ${ban.so_ban} đã có đơn mở #${existingOpen.ma_don} (BR-01).`);
            }
            const guests = Math.max(1, Number(soLuongKhach) || ban.suc_chua);
            const order = {
                ma_don: storageRepository.nextId(db.don_goi_mon, 'ma_don'),
                ma_ban: ban.ma_ban,
                ma_nhan_vien: Number(staffId) || 2,
                thoi_gian_mo: new Date().toISOString(),
                thoi_gian_dong: null,
                so_luong_khach: guests,
                trang_thai: TRANG_THAI_DON.MOI
            };
            db.don_goi_mon.push(order);
            ban.trang_thai = TRANG_THAI_BAN.CO_KHACH;

            const actor = db.nhan_vien.find((nv) => nv.ma_nhan_vien === Number(staffId));
            appendAudit(db, actor, 'MO_BAN', `Bàn ${ban.so_ban}`, `Đón ${guests} khách, khởi tạo đơn #${order.ma_don} (Moi).`);
            return { ban, order };
        }, 'open_table');
        eventBus.emit(DOMAIN_EVENTS.BAN_TRANG_THAI_CHANGED, res.ban);
        return res;
    },

    updateGuestCount(maBan, soLuongKhach) {
        const guests = Number(soLuongKhach);
        if (!(guests >= 1)) throw new Error('Số lượng khách phải từ 1 trở lên.');
        return storageRepository.mutate((db) => {
            const order = db.don_goi_mon.find((d) => d.ma_ban === Number(maBan) && isOrderOpen(d));
            if (!order) throw new Error('Bàn chưa có đơn đang mở.');
            order.so_luong_khach = guests;
            return order;
        }, 'update_guest_count');
    },

    /**
     * BR-01, BR-02, BR-04: Mở bàn & gửi lượt gọi món (hoặc gọi bổ sung nếu bàn đã có đơn).
     * Hỗ trợ chế độ Mạng yếu (Offline Queue) + Idempotency Key chống trùng đơn.
     */
    async submitOrder({ maBan, soLuongKhach = 4, items, staffId, idempotencyKey, forceOnline = false }) {
        if (!items || items.length === 0) {
            throw new Error('Giỏ gọi món đang trống.');
        }
        for (const line of items) {
            if (!(Number(line.so_luong) > 0)) {
                throw new Error('Số lượng mỗi món phải lớn hơn 0 (BR-04).');
            }
        }

        const key = idempotencyKey || generateUuid();

        if (!forceOnline && offlineQueue.isOffline()) {
            const entry = await offlineQueue.enqueue('SUBMIT_ORDER', {
                maBan: Number(maBan),
                soLuongKhach: Number(soLuongKhach) || 4,
                items,
                staffId: Number(staffId),
                idempotencyKey: key
            });
            return { queued: true, idempotencyKey: entry.idempotencyKey };
        }

        return this._executeSubmitOrder({
            maBan: Number(maBan),
            soLuongKhach: Number(soLuongKhach) || 4,
            items,
            staffId: Number(staffId),
            idempotencyKey: key
        });
    },

    _executeSubmitOrder({ maBan, soLuongKhach, items, staffId, idempotencyKey }) {
        const result = storageRepository.mutate((db) => {
            if (idempotencyKey && db.processed_idempotency_keys.includes(idempotencyKey)) {
                const existingOrder = db.don_goi_mon.find((d) => d.ma_ban === maBan && isOrderOpen(d)) || null;
                return { deduplicated: true, order: existingOrder, addedCount: 0 };
            }

            const ban = db.ban.find((b) => b.ma_ban === maBan);
            if (!ban) throw new Error('Không tìm thấy bàn.');
            if (ban.trang_thai === TRANG_THAI_BAN.CHO_DON) {
                throw new Error(`Bàn ${ban.so_ban} đang ở trạng thái Chờ dọn, hãy xác nhận dọn sạch trước khi mở bàn.`);
            }
            if (ban.trang_thai === TRANG_THAI_BAN.CHO_THANH_TOAN) {
                throw new Error(
                    `Bàn ${ban.so_ban} đang ở trạng thái Chờ thanh toán, không thể gọi thêm món (UC-4 3b). Hãy hủy hóa đơn tạm tính nếu khách muốn gọi thêm.`
                );
            }

            let order = db.don_goi_mon.find((d) => d.ma_ban === maBan && isOrderOpen(d));
            const nowIso = new Date().toISOString();

            if (!order) {
                // BR-01: Tối đa 01 đơn mở tại một thời điểm
                order = {
                    ma_don: storageRepository.nextId(db.don_goi_mon, 'ma_don'),
                    ma_ban: maBan,
                    ma_nhan_vien: staffId || 2,
                    thoi_gian_mo: nowIso,
                    thoi_gian_dong: null,
                    so_luong_khach: Math.max(1, Number(soLuongKhach) || ban.suc_chua),
                    trang_thai: TRANG_THAI_DON.DA_GUI
                };
                db.don_goi_mon.push(order);
                ban.trang_thai = TRANG_THAI_BAN.CO_KHACH;
            } else if (ban.trang_thai === TRANG_THAI_BAN.TRONG) {
                ban.trang_thai = TRANG_THAI_BAN.CO_KHACH;
            }

            const createdItems = [];
            for (const req of items) {
                const mon = db.mon_an.find((m) => m.ma_mon === Number(req.ma_mon));
                if (!mon) throw new Error(`Không tìm thấy món #${req.ma_mon}.`);
                if (mon.trang_thai_phuc_vu !== TRANG_THAI_PHUC_VU.CON_MON) {
                    throw new Error(`Món "${mon.ten_mon}" hiện đang tạm hết hoặc ngừng phục vụ (BR-09).`);
                }

                // BR-02: Phân tuyến tự động theo mon_an.khu_che_bien
                // BR-04: Chốt cứng don_gia_ap_dung tại thời điểm gọi
                const chiTiet = {
                    ma_chi_tiet: storageRepository.nextId(db.chi_tiet_don_goi_mon, 'ma_chi_tiet'),
                    ma_don: order.ma_don,
                    ma_mon: mon.ma_mon,
                    ma_nguoi_duyet_huy: null,
                    so_luong: Number(req.so_luong),
                    bien_the_chon: req.bien_the_chon || mon.bien_the || mon.don_vi_tinh,
                    don_gia_ap_dung: Number(mon.don_gia),
                    ghi_chu_che_bien: String(req.ghi_chu_che_bien || '').trim(),
                    khu_che_bien: mon.khu_che_bien,
                    trang_thai_mon: TRANG_THAI_MON.CHO_LAM,
                    thoi_gian_dat: nowIso,
                    thoi_gian_hoan_tat: null,
                    thoi_gian_phuc_vu: null,
                    ly_do_huy: null,
                    da_tru_ton_kho: false,
                    uu_tien_lam_lai: false
                };
                db.chi_tiet_don_goi_mon.push(chiTiet);
                createdItems.push(chiTiet);
            }

            const orderItems = db.chi_tiet_don_goi_mon.filter((ct) => ct.ma_don === order.ma_don);
            order.trang_thai = deriveOrderStatus(orderItems, false);

            if (idempotencyKey) {
                db.processed_idempotency_keys.push(idempotencyKey);
            }

            const hasBep = createdItems.some((c) => c.khu_che_bien === 'Bep');
            const hasBar = createdItems.some((c) => c.khu_che_bien === 'QuayBar');
            const zones = [hasBep ? 'Bếp' : null, hasBar ? 'Quầy bar' : null].filter(Boolean).join(' & ');
            pushNotification(db, {
                muc_do: 'info',
                tieu_de: `Phiếu order mới — Bàn ${ban.so_ban}`,
                noi_dung: `${createdItems.length} dòng món vừa chuyển xuống ${zones}.`,
                vai_tro_nhan: ['BepPhaChe', 'QuanLy']
            });

            return { deduplicated: false, order, ban, createdItems, addedCount: createdItems.length };
        }, 'submit_order');

        eventBus.emit(DOMAIN_EVENTS.DON_GOI_MON_CHANGED, result);
        return result;
    },

    async flushOfflineQueue() {
        const results = await offlineQueue.flush(async (entry) => {
            if (entry.action === 'SUBMIT_ORDER') {
                return this._executeSubmitOrder(entry.payload);
            }
            return null;
        });
        return results;
    },

    /**
     * BR-03, BR-04: Sửa số lượng và ghi chú món khi còn ChoLam.
     */
    updateOrderItem(maChiTiet, { soLuong, ghiChuCheBien = undefined }) {
        const qty = Number(soLuong);
        if (!(qty > 0)) {
            throw new Error('Số lượng món phải lớn hơn 0 (BR-04).');
        }
        return storageRepository.mutate((db) => {
            const ct = db.chi_tiet_don_goi_mon.find((x) => x.ma_chi_tiet === Number(maChiTiet));
            if (!ct) throw new Error('Không tìm thấy dòng món.');
            if (!canCancelItemDirectly(ct.trang_thai_mon)) {
                throw new Error('Chỉ được sửa trực tiếp số lượng khi món ở trạng thái Chờ làm (BR-03).');
            }
            ct.so_luong = qty;
            if (ghiChuCheBien !== undefined) {
                ct.ghi_chu_che_bien = String(ghiChuCheBien || '').trim();
            }
            return ct;
        }, 'update_order_item');
    },

    updateItemQuantity(maChiTiet, newQty) {
        return this.updateOrderItem(maChiTiet, { soLuong: newQty });
    },

    /**
     * 1.3.5 & FR-4: Đổi món khi món cũ còn ở trạng thái ChoLam.
     */
    replaceOrderItem({ maChiTiet, newMaMon, newSoLuong = 1, newGhiChu = '', actorId = null }) {
        const qty = Number(newSoLuong);
        if (!(qty > 0)) throw new Error('Số lượng món mới phải lớn hơn 0 (BR-04).');

        return storageRepository.mutate((db) => {
            const oldCt = db.chi_tiet_don_goi_mon.find((x) => x.ma_chi_tiet === Number(maChiTiet));
            if (!oldCt) throw new Error('Không tìm thấy dòng món cần đổi.');
            if (!canCancelItemDirectly(oldCt.trang_thai_mon)) {
                throw new Error('Chỉ được đổi trực tiếp khi món còn ở trạng thái Chờ làm (BR-03).');
            }
            const newMon = db.mon_an.find((m) => m.ma_mon === Number(newMaMon));
            if (!newMon) throw new Error('Không tìm thấy món thay thế.');
            if (newMon.trang_thai_phuc_vu !== TRANG_THAI_PHUC_VU.CON_MON) {
                throw new Error(`Món thay thế "${newMon.ten_mon}" hiện đang tạm hết hoặc ngừng kinh doanh.`);
            }

            const oldMon = db.mon_an.find((m) => m.ma_mon === oldCt.ma_mon);
            const order = db.don_goi_mon.find((d) => d.ma_don === oldCt.ma_don);
            const ban = db.ban.find((b) => b.ma_ban === order?.ma_ban);
            const nowIso = new Date().toISOString();

            oldCt.trang_thai_mon = TRANG_THAI_MON.DA_HUY;
            oldCt.ly_do_huy = `Đổi sang món: ${newMon.ten_mon}`;

            const newCt = {
                ma_chi_tiet: storageRepository.nextId(db.chi_tiet_don_goi_mon, 'ma_chi_tiet'),
                ma_don: oldCt.ma_don,
                ma_mon: newMon.ma_mon,
                ma_nguoi_duyet_huy: null,
                so_luong: qty,
                bien_the_chon: newMon.bien_the || newMon.don_vi_tinh,
                don_gia_ap_dung: Number(newMon.don_gia),
                ghi_chu_che_bien: String(newGhiChu || '').trim(),
                khu_che_bien: newMon.khu_che_bien,
                trang_thai_mon: TRANG_THAI_MON.CHO_LAM,
                thoi_gian_dat: nowIso,
                thoi_gian_hoan_tat: null,
                thoi_gian_phuc_vu: null,
                ly_do_huy: null,
                da_tru_ton_kho: false,
                uu_tien_lam_lai: false
            };
            db.chi_tiet_don_goi_mon.push(newCt);

            if (order) {
                order.trang_thai = deriveOrderStatus(
                    db.chi_tiet_don_goi_mon.filter((x) => x.ma_don === order.ma_don),
                    false
                );
            }

            const actor = actorId ? db.nhan_vien.find((nv) => nv.ma_nhan_vien === Number(actorId)) : null;
            appendAudit(
                db,
                actor,
                'DOI_MON',
                `Bàn ${ban?.so_ban || '?'}`,
                `Đổi ${oldCt.so_luong}× ${oldMon?.ten_mon || 'Món cũ'} sang ${qty}× ${newMon.ten_mon}.`
            );
            pushNotification(db, {
                muc_do: 'info',
                tieu_de: `Đổi món — Bàn ${ban?.so_ban || '?'}`,
                noi_dung: `${oldMon?.ten_mon || 'Món cũ'} → ${qty}× ${newMon.ten_mon}.`,
                vai_tro_nhan: ['BepPhaChe', 'QuanLy']
            });
            return { oldCt, newCt };
        }, 'replace_order_item');
    },

    /**
     * 1.3.3 Bước 7 & NV12: Nhắc bếp/quầy bar khi món chờ quá lâu.
     */
    nudgeKitchenItem(maChiTiet, staffId = null) {
        return storageRepository.mutate((db) => {
            const ct = db.chi_tiet_don_goi_mon.find((x) => x.ma_chi_tiet === Number(maChiTiet));
            if (!ct) throw new Error('Không tìm thấy dòng món.');
            if (ct.trang_thai_mon !== TRANG_THAI_MON.CHO_LAM && ct.trang_thai_mon !== TRANG_THAI_MON.DANG_LAM) {
                throw new Error('Chỉ có thể nhắc bếp với món đang Chờ làm hoặc Đang làm.');
            }
            ct.da_nhac_bep = true;
            ct.thoi_gian_nhac_bep = new Date().toISOString();

            const order = db.don_goi_mon.find((d) => d.ma_don === ct.ma_don);
            const ban = db.ban.find((b) => b.ma_ban === order?.ma_ban);
            const mon = db.mon_an.find((m) => m.ma_mon === ct.ma_mon);
            const staff = staffId ? db.nhan_vien.find((nv) => nv.ma_nhan_vien === Number(staffId)) : null;

            pushNotification(db, {
                muc_do: 'warning',
                tieu_de: `GIỤC MÓN — Bàn ${ban?.so_ban || '?'}`,
                noi_dung: `${staff?.ho_ten || 'Phục vụ'} nhắc ${ct.khu_che_bien === 'QuayBar' ? 'Quầy Bar' : 'Bếp'}: ${ct.so_luong}× ${mon?.ten_mon || 'Món'}.`,
                vai_tro_nhan: ['BepPhaChe', 'QuanLy']
            });
            return ct;
        }, 'nudge_kitchen_item');
    },

    /**
     * BR-03, BR-05: Hủy món.
     * - ChoLam: Phục vụ tự hủy trực tiếp.
     * - DangLam hoặc DaXong: Bắt buộc xác thực Quản lý + lý do hủy + ghi Audit Log.
     */
    cancelOrderItem({ maChiTiet, lyDoHuy, managerPhone, managerPassword, actorId }) {
        const reason = String(lyDoHuy || '').trim();
        const dbSnapshot = storageRepository.load();
        const target = dbSnapshot.chi_tiet_don_goi_mon.find((x) => x.ma_chi_tiet === Number(maChiTiet));
        if (!target) throw new Error('Không tìm thấy dòng món cần hủy.');
        if (target.trang_thai_mon === TRANG_THAI_MON.DA_HUY) {
            throw new Error('Món này đã được hủy trước đó.');
        }
        if (target.trang_thai_mon === TRANG_THAI_MON.DA_PHUC_VU) {
            throw new Error('Món đã phục vụ lên bàn không thể hủy tại màn hình order.');
        }

        let manager = null;
        if (requiresManagerApprovalToCancel(target.trang_thai_mon)) {
            if (!reason) {
                throw new Error('Hủy món đang làm / đã xong bắt buộc phải nhập lý do hủy (BR-03, BR-05).');
            }
            manager = authAdminService.verifyManagerCredentials(managerPhone, managerPassword);
        }

        return storageRepository.mutate((db) => {
            const ct = db.chi_tiet_don_goi_mon.find((x) => x.ma_chi_tiet === Number(maChiTiet));
            const order = db.don_goi_mon.find((d) => d.ma_don === ct.ma_don);
            const ban = db.ban.find((b) => b.ma_ban === order.ma_ban);
            const mon = db.mon_an.find((m) => m.ma_mon === ct.ma_mon);
            const prevStatus = ct.trang_thai_mon;

            ct.trang_thai_mon = TRANG_THAI_MON.DA_HUY;
            ct.ly_do_huy = reason || 'Khách đổi món trước khi chế biến';
            if (manager) {
                ct.ma_nguoi_duyet_huy = manager.ma_nhan_vien;
                appendAudit(
                    db,
                    manager,
                    'DUYET_HUY_MON',
                    `Bàn ${ban?.so_ban || '?'} · ${mon?.ten_mon || 'Món'}`,
                    `Duyệt hủy món từ trạng thái ${prevStatus} (SL: ${ct.so_luong}). Lý do: ${ct.ly_do_huy}`
                );
            } else {
                const actor = db.nhan_vien.find((nv) => nv.ma_nhan_vien === Number(actorId));
                appendAudit(
                    db,
                    actor,
                    'HUY_MON_CHO_LAM',
                    `Bàn ${ban?.so_ban || '?'} · ${mon?.ten_mon || 'Món'}`,
                    `Hủy món còn Chờ làm (SL: ${ct.so_luong}). Lý do: ${ct.ly_do_huy}`
                );
            }

            const orderItems = db.chi_tiet_don_goi_mon.filter((x) => x.ma_don === order.ma_don);
            order.trang_thai = deriveOrderStatus(orderItems, false);
            if (order.trang_thai === TRANG_THAI_DON.DA_HUY && ban) {
                order.thoi_gian_dong = new Date().toISOString();
                ban.trang_thai = TRANG_THAI_BAN.TRONG;
            }
            return { ct, order };
        }, 'cancel_order_item');
    },

    /**
     * Phục vụ xác nhận đã mang món ra bàn (DaXong -> DaPhucVu).
     */
    markItemServed(maChiTiet) {
        return storageRepository.mutate((db) => {
            const ct = db.chi_tiet_don_goi_mon.find((x) => x.ma_chi_tiet === Number(maChiTiet));
            if (!ct) throw new Error('Không tìm thấy chi tiết món.');
            if (ct.trang_thai_mon !== TRANG_THAI_MON.DA_XONG) {
                throw new Error('Chỉ xác nhận Đã phục vụ cho món ở trạng thái Đã xong.');
            }
            ct.trang_thai_mon = TRANG_THAI_MON.DA_PHUC_VU;
            ct.thoi_gian_phuc_vu = new Date().toISOString();
            ct.uu_tien_lam_lai = false;

            const order = db.don_goi_mon.find((d) => d.ma_don === ct.ma_don);
            if (order) {
                const orderItems = db.chi_tiet_don_goi_mon.filter((x) => x.ma_don === order.ma_don);
                order.trang_thai = deriveOrderStatus(orderItems, false);
            }
            return ct;
        }, 'mark_item_served');
    },

    /**
     * BR-07: Phục vụ yêu cầu làm lại/làm bù -> chuyển về DangLam và gắn cờ uu_tien_lam_lai lên đầu KDS.
     */
    requestRemake(maChiTiet, note = 'Khách báo làm lại', actorId = null) {
        return storageRepository.mutate((db) => {
            const ct = db.chi_tiet_don_goi_mon.find((x) => x.ma_chi_tiet === Number(maChiTiet));
            if (!ct) throw new Error('Không tìm thấy dòng món.');
            if (ct.trang_thai_mon !== TRANG_THAI_MON.DA_XONG && ct.trang_thai_mon !== TRANG_THAI_MON.DA_PHUC_VU) {
                throw new Error('Chỉ yêu cầu làm lại khi món đã làm xong hoặc đã phục vụ.');
            }
            ct.trang_thai_mon = TRANG_THAI_MON.DANG_LAM;
            ct.uu_tien_lam_lai = true;
            ct.thoi_gian_hoan_tat = null;
            ct.thoi_gian_phuc_vu = null;
            ct.ghi_chu_che_bien = ct.ghi_chu_che_bien
                ? `${ct.ghi_chu_che_bien} | LÀM LẠI: ${note}`
                : `LÀM LẠI: ${note}`;

            const order = db.don_goi_mon.find((d) => d.ma_don === ct.ma_don);
            const ban = db.ban.find((b) => b.ma_ban === order?.ma_ban);
            const mon = db.mon_an.find((m) => m.ma_mon === ct.ma_mon);
            if (order) {
                const orderItems = db.chi_tiet_don_goi_mon.filter((x) => x.ma_don === order.ma_don);
                order.trang_thai = deriveOrderStatus(orderItems, false);
            }

            const actor = actorId ? db.nhan_vien.find((nv) => nv.ma_nhan_vien === Number(actorId)) : null;
            appendAudit(
                db,
                actor,
                'YEU_CAU_LAM_LAI',
                `Bàn ${ban?.so_ban || '?'} · ${mon?.ten_mon || 'Món'}`,
                `Yêu cầu làm lại/làm bù (SL: ${ct.so_luong}). Lý do: ${note}`
            );
            pushNotification(db, {
                muc_do: 'danger',
                tieu_de: `ƯU TIÊN LÀM LẠI — Bàn ${ban?.so_ban || '?'}`,
                noi_dung: `${ct.so_luong}× ${mon?.ten_mon || 'Món'}: ${note}`,
                vai_tro_nhan: ['BepPhaChe', 'QuanLy']
            });
            return ct;
        }, 'request_remake');
    },

    /**
     * NV08: Chăm sóc bàn (yêu cầu thêm đá, cốc, bát đũa, khăn giấy...).
     */
    addTableSupportRequest({ maBan, loaiYeuCau, ghiChu = '', staffId = null }) {
        const type = String(loaiYeuCau || '').trim();
        if (!type) throw new Error('Vui lòng chọn nội dung hỗ trợ bàn.');
        return storageRepository.mutate((db) => {
            const ban = db.ban.find((b) => b.ma_ban === Number(maBan));
            if (!ban) throw new Error('Không tìm thấy bàn.');
            const staff = staffId ? db.nhan_vien.find((nv) => nv.ma_nhan_vien === Number(staffId)) : null;
            const entry = {
                id: storageRepository.nextId(db.yeu_cau_ho_tro, 'id'),
                ma_ban: ban.ma_ban,
                so_ban: ban.so_ban,
                loai_yeu_cau: type,
                ghi_chu: String(ghiChu || '').trim(),
                ma_nhan_vien: staff?.ma_nhan_vien || null,
                ten_nhan_vien: staff?.ho_ten || 'Phục vụ',
                thoi_gian: new Date().toISOString(),
                trang_thai: 'Moi'
            };
            db.yeu_cau_ho_tro.unshift(entry);
            pushNotification(db, {
                muc_do: 'info',
                tieu_de: `Chăm sóc bàn ${ban.so_ban}: ${type}`,
                noi_dung: entry.ghi_chu || `${entry.ten_nhan_vien} ghi nhận yêu cầu tại bàn ${ban.so_ban}.`,
                vai_tro_nhan: ['PhucVu', 'BepPhaChe', 'QuanLy']
            });
            return entry;
        }, 'add_support_request');
    },

    resolveTableSupportRequest(id, staffId = null) {
        return storageRepository.mutate((db) => {
            const req = (db.yeu_cau_ho_tro || []).find((x) => x.id === Number(id));
            if (!req) throw new Error('Không tìm thấy yêu cầu hỗ trợ.');
            req.trang_thai = 'DaXuLy';
            req.thoi_gian_xu_ly = new Date().toISOString();
            req.nguoi_xu_ly = staffId ? Number(staffId) : null;
            return req;
        }, 'resolve_support_request');
    },

    /**
     * NV13 & UC-6 Bước 1: Phục vụ kiểm đồ và yêu cầu Thu ngân lập hóa đơn tạm tính.
     */
    requestBillForTable(maBan, staffId = null) {
        const res = storageRepository.mutate((db) => {
            const ban = db.ban.find((b) => b.ma_ban === Number(maBan));
            if (!ban) throw new Error('Không tìm thấy bàn.');
            const order = db.don_goi_mon.find((d) => d.ma_ban === ban.ma_ban && isOrderOpen(d));
            if (!order) throw new Error(`Bàn ${ban.so_ban} chưa có đơn gọi món mở.`);

            const paidIds = new Set();
            for (const hd of db.hoa_don) {
                if (hd.ma_don === order.ma_don && hd.trang_thai_hoa_don === TRANG_THAI_HOA_DON.DA_THANH_TOAN) {
                    for (const id of hd.chi_tiet_ids || []) paidIds.add(id);
                }
            }
            const activeLines = db.chi_tiet_don_goi_mon.filter(
                (ct) => ct.ma_don === order.ma_don && ct.trang_thai_mon !== TRANG_THAI_MON.DA_HUY && !paidIds.has(ct.ma_chi_tiet)
            );
            const unfinished = findUnfinishedOrderItems(activeLines);
            if (unfinished.length > 0) {
                throw new Error(
                    `Bàn ${ban.so_ban} còn ${unfinished.length} món chưa phục vụ xong (Chờ làm/Đang làm/Đã xong). Vui lòng xác nhận Đã phục vụ hoặc hủy món trước khi yêu cầu thanh toán (BR-10).`
                );
            }
            if (activeLines.length === 0) {
                throw new Error(`Bàn ${ban.so_ban} chưa có món đã phục vụ để lập hóa đơn.`);
            }

            let invoice = db.hoa_don.find(
                (h) =>
                    h.ma_don === order.ma_don &&
                    (h.trang_thai_hoa_don === TRANG_THAI_HOA_DON.TAM_TINH ||
                        h.trang_thai_hoa_don === TRANG_THAI_HOA_DON.CHO_THANH_TOAN)
            );
            const totals = calculateInvoiceTotals(activeLines, null, VAT_RATE);
            if (!invoice) {
                invoice = {
                    ma_hoa_don: storageRepository.nextId(db.hoa_don, 'ma_hoa_don'),
                    ma_don: order.ma_don,
                    ma_khuyen_mai: null,
                    ma_nhan_vien: Number(staffId) || order.ma_nhan_vien,
                    thoi_gian_lap: new Date().toISOString(),
                    tong_tien_hang: totals.tong_tien_hang,
                    tien_giam_gia: totals.tien_giam_gia,
                    thue_gtgt: totals.thue_gtgt,
                    thanh_tien_cuoi: totals.thanh_tien_cuoi,
                    chi_tiet_ids: activeLines.map((l) => l.ma_chi_tiet),
                    trang_thai_hoa_don: TRANG_THAI_HOA_DON.TAM_TINH
                };
                db.hoa_don.push(invoice);
            }

            ban.trang_thai = TRANG_THAI_BAN.CHO_THANH_TOAN;
            const staff = staffId ? db.nhan_vien.find((nv) => nv.ma_nhan_vien === Number(staffId)) : null;
            pushNotification(db, {
                muc_do: 'info',
                tieu_de: `Yêu cầu thanh toán — Bàn ${ban.so_ban}`,
                noi_dung: `${staff?.ho_ten || 'Phục vụ'} đã kiểm đồ và lập tạm tính HĐ #${invoice.ma_hoa_don} (${invoice.thanh_tien_cuoi.toLocaleString('vi-VN')}đ).`,
                vai_tro_nhan: ['ThuNgan', 'QuanLy']
            });
            return { ban, invoice };
        }, 'request_bill_for_table');

        eventBus.emit(DOMAIN_EVENTS.BAN_TRANG_THAI_CHANGED, res.ban);
        return res;
    },

    /**
     * UC-3: Đổi bàn (chuyển toàn bộ đơn đang mở sang bàn trống khác).
     */
    switchTable(fromMaBan, toMaBan, actorId) {
        return storageRepository.mutate((db) => {
            const fromBan = db.ban.find((b) => b.ma_ban === Number(fromMaBan));
            const toBan = db.ban.find((b) => b.ma_ban === Number(toMaBan));
            if (!fromBan || !toBan) throw new Error('Không tìm thấy thông tin bàn.');
            if (fromBan.ma_ban === toBan.ma_ban) throw new Error('Vui lòng chọn bàn đích khác bàn hiện tại.');
            if (toBan.trang_thai !== TRANG_THAI_BAN.TRONG) {
                throw new Error(`Bàn đích ${toBan.so_ban} không ở trạng thái Trống.`);
            }
            const order = db.don_goi_mon.find((d) => d.ma_ban === fromBan.ma_ban && isOrderOpen(d));
            if (!order) throw new Error('Bàn nguồn không có đơn đang mở.');

            order.ma_ban = toBan.ma_ban;
            toBan.trang_thai = fromBan.trang_thai;
            fromBan.trang_thai = TRANG_THAI_BAN.TRONG;

            const actor = db.nhan_vien.find((nv) => nv.ma_nhan_vien === Number(actorId));
            appendAudit(
                db,
                actor,
                'DOI_BAN',
                `${fromBan.so_ban} → ${toBan.so_ban}`,
                `Chuyển đơn #${order.ma_don} sang bàn ${toBan.so_ban}.`
            );
            return { fromBan, toBan, order };
        }, 'switch_table');
    },

    /**
     * UC-3: Gộp bàn (gộp các món từ bàn nguồn vào bàn đích đều đang CoKhach).
     */
    mergeTables(sourceMaBan, targetMaBan, actorId) {
        return storageRepository.mutate((db) => {
            const sourceBan = db.ban.find((b) => b.ma_ban === Number(sourceMaBan));
            const targetBan = db.ban.find((b) => b.ma_ban === Number(targetMaBan));
            if (!sourceBan || !targetBan) throw new Error('Không tìm thấy bàn.');
            if (sourceBan.ma_ban === targetBan.ma_ban) throw new Error('Hai bàn gộp phải khác nhau.');

            const sourceOrder = db.don_goi_mon.find((d) => d.ma_ban === sourceBan.ma_ban && isOrderOpen(d));
            const targetOrder = db.don_goi_mon.find((d) => d.ma_ban === targetBan.ma_ban && isOrderOpen(d));
            if (!sourceOrder || !targetOrder) {
                throw new Error('Cả 2 bàn gộp phải đều đang có đơn gọi món mở.');
            }

            const hasUnpaidInvoice = db.hoa_don.some(
                (h) =>
                    (h.ma_don === sourceOrder.ma_don || h.ma_don === targetOrder.ma_don) &&
                    h.trang_thai_hoa_don === TRANG_THAI_HOA_DON.CHO_THANH_TOAN
            );
            if (hasUnpaidInvoice) {
                throw new Error('Không thể gộp bàn khi đang có hóa đơn Chờ thanh toán VietQR.');
            }

            for (const ct of db.chi_tiet_don_goi_mon) {
                if (ct.ma_don === sourceOrder.ma_don) {
                    ct.ma_don = targetOrder.ma_don;
                }
            }
            targetOrder.so_luong_khach += sourceOrder.so_luong_khach;
            sourceOrder.trang_thai = TRANG_THAI_DON.DA_HUY;
            sourceOrder.thoi_gian_dong = new Date().toISOString();
            sourceBan.trang_thai = TRANG_THAI_BAN.TRONG;

            const mergedItems = db.chi_tiet_don_goi_mon.filter((x) => x.ma_don === targetOrder.ma_don);
            targetOrder.trang_thai = deriveOrderStatus(mergedItems, false);

            const actor = db.nhan_vien.find((nv) => nv.ma_nhan_vien === Number(actorId));
            appendAudit(
                db,
                actor,
                'GOP_BAN',
                `${sourceBan.so_ban} → ${targetBan.so_ban}`,
                `Gộp đơn #${sourceOrder.ma_don} vào đơn #${targetOrder.ma_don}.`
            );
            return { sourceBan, targetBan, targetOrder };
        }, 'merge_tables');
    },

    /**
     * UC-3: Tách bàn (chuyển các dòng món đã chọn sang 1 bàn Trống).
     */
    splitTable(sourceMaBan, targetMaBan, chiTietIds, actorId) {
        if (!chiTietIds || chiTietIds.length === 0) {
            throw new Error('Hãy chọn ít nhất 1 món để tách sang bàn mới.');
        }
        return storageRepository.mutate((db) => {
            const sourceBan = db.ban.find((b) => b.ma_ban === Number(sourceMaBan));
            const targetBan = db.ban.find((b) => b.ma_ban === Number(targetMaBan));
            if (!sourceBan || !targetBan) throw new Error('Không tìm thấy bàn.');
            if (targetBan.trang_thai !== TRANG_THAI_BAN.TRONG) {
                throw new Error(`Bàn tách sang (${targetBan.so_ban}) phải ở trạng thái Trống.`);
            }

            const sourceOrder = db.don_goi_mon.find((d) => d.ma_ban === sourceBan.ma_ban && isOrderOpen(d));
            if (!sourceOrder) throw new Error('Bàn nguồn không có đơn đang mở.');

            const sourceActiveLines = db.chi_tiet_don_goi_mon.filter(
                (ct) => ct.ma_don === sourceOrder.ma_don && ct.trang_thai_mon !== TRANG_THAI_MON.DA_HUY
            );
            if (chiTietIds.length >= sourceActiveLines.length) {
                throw new Error('Không thể tách toàn bộ món (hãy dùng chức năng Đổi bàn).');
            }

            const newOrder = {
                ma_don: storageRepository.nextId(db.don_goi_mon, 'ma_don'),
                ma_ban: targetBan.ma_ban,
                ma_nhan_vien: Number(actorId) || sourceOrder.ma_nhan_vien,
                thoi_gian_mo: new Date().toISOString(),
                thoi_gian_dong: null,
                so_luong_khach: Math.max(1, Math.floor(sourceOrder.so_luong_khach / 2)),
                trang_thai: TRANG_THAI_DON.DA_GUI
            };
            db.don_goi_mon.push(newOrder);
            targetBan.trang_thai = TRANG_THAI_BAN.CO_KHACH;

            const idSet = new Set(chiTietIds.map(Number));
            for (const ct of db.chi_tiet_don_goi_mon) {
                if (ct.ma_don === sourceOrder.ma_don && idSet.has(ct.ma_chi_tiet)) {
                    ct.ma_don = newOrder.ma_don;
                }
            }

            sourceOrder.trang_thai = deriveOrderStatus(
                db.chi_tiet_don_goi_mon.filter((x) => x.ma_don === sourceOrder.ma_don),
                false
            );
            newOrder.trang_thai = deriveOrderStatus(
                db.chi_tiet_don_goi_mon.filter((x) => x.ma_don === newOrder.ma_don),
                false
            );

            const actor = db.nhan_vien.find((nv) => nv.ma_nhan_vien === Number(actorId));
            appendAudit(
                db,
                actor,
                'TACH_BAN',
                `${sourceBan.so_ban} → ${targetBan.so_ban}`,
                `Tách ${idSet.size} dòng món sang bàn ${targetBan.so_ban} (Đơn #${newOrder.ma_don}).`
            );
            return { sourceBan, targetBan, newOrder };
        }, 'split_table');
    },

    /**
     * UC-3: Xác nhận dọn bàn sạch (ChoDon -> Trong).
     */
    confirmTableCleaned(maBan) {
        const res = storageRepository.mutate((db) => {
            const ban = db.ban.find((b) => b.ma_ban === Number(maBan));
            if (!ban) throw new Error('Không tìm thấy bàn.');
            if (ban.trang_thai !== TRANG_THAI_BAN.CHO_DON) {
                throw new Error(`Bàn ${ban.so_ban} không ở trạng thái Chờ dọn.`);
            }
            ban.trang_thai = TRANG_THAI_BAN.TRONG;
            return ban;
        }, 'confirm_table_cleaned');
        eventBus.emit(DOMAIN_EVENTS.BAN_TRANG_THAI_CHANGED, res);
        return res;
    }
};
