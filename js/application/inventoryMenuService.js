/**
 * Tầng 3 (Application — Phân hệ 5): Quản lý Thực đơn & Định lượng (UC-2: BR-23..BR-27),
 * Quản lý Kho & Tự động trừ tồn khi DaXong (UC-7: BR-16..BR-22), và Báo cáo KPI (UC-11).
 */
import {
    TRANG_THAI_PHUC_VU,
    TRANG_THAI_DON,
    TRANG_THAI_MON,
    TRANG_THAI_HOA_DON,
    TRANG_THAI_GIAO_DICH,
    PHUONG_THUC_TT,
    LOAI_XUAT,
    TRANG_THAI_PHIEU,
    TRANG_THAI_KIEM_KHO,
    MUC_DO_CANH_BAO,
    TRANG_THAI_CANH_BAO,
    TRANG_THAI_CA
} from '../domain/enums.js';
import {
    convertImportQuantity,
    computeWeightedAverageCost,
    validateExpiryDate,
    computeStockStatus,
    computeAlertSeverity,
    evaluateStocktakeDeviation,
    roundQty,
    roundMoney
} from '../domain/rules.js';
import { DOMAIN_EVENTS, eventBus } from '../domain/events.js';
import { storageRepository } from '../infrastructure/storageRepository.js';

let _listenersInitialized = false;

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

function syncIngredientStatusAndAlerts(db, ingredient, emittedAlerts) {
    ingredient.so_luong_ton = roundQty(ingredient.so_luong_ton);
    ingredient.trang_thai_ton = computeStockStatus(ingredient.so_luong_ton, ingredient.nguong_toi_thieu);
    const severity = computeAlertSeverity(ingredient.so_luong_ton, ingredient.nguong_toi_thieu);

    const openAlerts = db.canh_bao_ton_kho.filter(
        (a) => a.ma_nguyen_lieu === ingredient.ma_nguyen_lieu && a.trang_thai_xu_ly !== TRANG_THAI_CANH_BAO.DA_XU_LY
    );

    if (!severity) {
        // BR-21: Nhập đủ tồn vượt ngưỡng -> tự động đóng cảnh báo cũ sang DaXuLy
        for (const alert of openAlerts) {
            alert.trang_thai_xu_ly = TRANG_THAI_CANH_BAO.DA_XU_LY;
        }
        return;
    }

    if (openAlerts.length > 0) {
        const latest = openAlerts[0];
        latest.so_luong_hien_tai = ingredient.so_luong_ton;
        latest.nguong_toi_thieu = ingredient.nguong_toi_thieu;
        latest.muc_do_canh_bao = severity;
        latest.thoi_gian_phat_sinh = new Date().toISOString();
        latest.trang_thai_xu_ly = TRANG_THAI_CANH_BAO.MOI;
        emittedAlerts.push({ ...latest, ten_nguyen_lieu: ingredient.ten_nguyen_lieu });
    } else {
        const newAlert = {
            ma_canh_bao: storageRepository.nextId(db.canh_bao_ton_kho, 'ma_canh_bao'),
            ma_nguyen_lieu: ingredient.ma_nguyen_lieu,
            so_luong_hien_tai: ingredient.so_luong_ton,
            nguong_toi_thieu: ingredient.nguong_toi_thieu,
            muc_do_canh_bao: severity,
            thoi_gian_phat_sinh: new Date().toISOString(),
            trang_thai_xu_ly: TRANG_THAI_CANH_BAO.MOI
        };
        db.canh_bao_ton_kho.unshift(newAlert);
        emittedAlerts.push({ ...newAlert, ten_nguyen_lieu: ingredient.ten_nguyen_lieu });
    }

    db.thong_bao.unshift({
        id: storageRepository.nextId(db.thong_bao, 'id'),
        thoi_gian: new Date().toISOString(),
        muc_do: severity === MUC_DO_CANH_BAO.KHAN_CAP ? 'danger' : 'warning',
        tieu_de:
            severity === MUC_DO_CANH_BAO.KHAN_CAP
                ? `KHẨN CẤP: Hết ${ingredient.ten_nguyen_lieu}`
                : `Cần nhập: ${ingredient.ten_nguyen_lieu}`,
        noi_dung: `Tồn hiện tại: ${ingredient.so_luong_ton} ${ingredient.don_vi_tinh_chuan} (ngưỡng ${ingredient.nguong_toi_thieu} ${ingredient.don_vi_tinh_chuan}).`,
        vai_tro_nhan: ['ThuKho', 'QuanLy'],
        da_doc: false
    });
}

export const inventoryMenuService = {
    initInventoryEventListeners() {
        if (_listenersInitialized) return;
        _listenersInitialized = true;
        eventBus.on(DOMAIN_EVENTS.MON_AN_DA_XONG, ({ ma_chi_tiet, staffId }) => {
            return this.deductStockForCookedItem(ma_chi_tiet, staffId);
        });
    },

    /**
     * BR-17 (Chốt GĐ-4), BR-18, BR-21: Tự động trừ tồn kho theo dinh_luong_mon
     * ngay khi món chuyển sang DaXong. Không chặn bếp nếu tồn <= 0 mà phát cảnh báo KhanCap.
     */
    deductStockForCookedItem(maChiTiet, staffId) {
        const res = storageRepository.mutate((db) => {
            const ct = db.chi_tiet_don_goi_mon.find((x) => x.ma_chi_tiet === Number(maChiTiet));
            if (!ct || ct.da_tru_ton_kho) {
                return { deducted: [], alerts: [] };
            }

            const recipes = db.dinh_luong_mon.filter((dl) => dl.ma_mon === ct.ma_mon);
            ct.da_tru_ton_kho = true;

            if (recipes.length === 0) {
                return { deducted: [], alerts: [] };
            }

            const mon = db.mon_an.find((m) => m.ma_mon === ct.ma_mon);
            const phieuXuat = {
                ma_phieu_xuat: storageRepository.nextId(db.phieu_xuat_kho, 'ma_phieu_xuat'),
                ma_nhan_vien: Number(staffId) || 4,
                ma_chi_tiet_don: ct.ma_chi_tiet,
                ngay_xuat: new Date().toISOString(),
                loai_xuat: LOAI_XUAT.TU_DONG_THEO_MON,
                ly_do_xuat: `Xuất tự động khi hoàn tất chế biến món: ${mon?.ten_mon || 'Món'} x${ct.so_luong}`,
                trang_thai_phieu: TRANG_THAI_PHIEU.DA_XAC_NHAN
            };
            db.phieu_xuat_kho.unshift(phieuXuat);

            const deducted = [];
            const alerts = [];

            for (const dl of recipes) {
                const nl = db.nguyen_lieu.find((n) => n.ma_nguyen_lieu === dl.ma_nguyen_lieu);
                if (!nl) continue;
                const amount = roundQty(Number(ct.so_luong) * Number(dl.so_luong_tieu_hao));
                nl.so_luong_ton = roundQty(Number(nl.so_luong_ton) - amount);

                db.chi_tiet_phieu_xuat.push({
                    ma_chi_tiet_xuat: storageRepository.nextId(db.chi_tiet_phieu_xuat, 'ma_chi_tiet_xuat'),
                    ma_phieu_xuat: phieuXuat.ma_phieu_xuat,
                    ma_nguyen_lieu: nl.ma_nguyen_lieu,
                    so_luong_xuat: amount,
                    ghi_chu: `Định lượng ${dl.so_luong_tieu_hao} ${nl.don_vi_tinh_chuan} × ${ct.so_luong}`
                });

                syncIngredientStatusAndAlerts(db, nl, alerts);
                deducted.push({
                    ten_nguyen_lieu: nl.ten_nguyen_lieu,
                    so_luong_xuat: amount,
                    don_vi_tinh_chuan: nl.don_vi_tinh_chuan,
                    ton_con_lai: nl.so_luong_ton
                });
            }

            return { phieuXuat, deducted, alerts };
        }, 'auto_deduct_stock');

        if (res.alerts && res.alerts.length > 0) {
            eventBus.emit(DOMAIN_EVENTS.CANH_BAO_TON_KHO, res.alerts);
        }
        return res;
    },

    getInventoryOverview() {
        const db = storageRepository.load();
        const nlMap = new Map(db.nguyen_lieu.map((n) => [n.ma_nguyen_lieu, n]));
        const nccMap = new Map(db.nha_cung_cap.map((c) => [c.ma_nha_cung_cap, c]));
        const staffMap = new Map(db.nhan_vien.map((nv) => [nv.ma_nhan_vien, nv]));

        const alerts = db.canh_bao_ton_kho
            .filter((a) => a.trang_thai_xu_ly !== TRANG_THAI_CANH_BAO.DA_XU_LY)
            .map((a) => ({ ...a, nguyen_lieu: nlMap.get(a.ma_nguyen_lieu) || null }))
            .sort((a, b) => new Date(b.thoi_gian_phat_sinh).getTime() - new Date(a.thoi_gian_phat_sinh).getTime());

        const importReceipts = db.phieu_nhap_kho
            .map((p) => ({
                ...p,
                ten_ncc: nccMap.get(p.ma_nha_cung_cap)?.ten_nha_cung_cap || 'NCC',
                ten_nhan_vien: staffMap.get(p.ma_nhan_vien)?.ho_ten || 'Thủ kho',
                chi_tiet: db.chi_tiet_phieu_nhap
                    .filter((ct) => ct.ma_phieu_nhap === p.ma_phieu_nhap)
                    .map((ct) => ({ ...ct, ten_nguyen_lieu: nlMap.get(ct.ma_nguyen_lieu)?.ten_nguyen_lieu || '' }))
            }))
            .sort((a, b) => new Date(b.ngay_nhap).getTime() - new Date(a.ngay_nhap).getTime());

        const exportReceipts = db.phieu_xuat_kho
            .map((p) => ({
                ...p,
                ten_nhan_vien: staffMap.get(p.ma_nhan_vien)?.ho_ten || 'Hệ thống',
                chi_tiet: db.chi_tiet_phieu_xuat
                    .filter((ct) => ct.ma_phieu_xuat === p.ma_phieu_xuat)
                    .map((ct) => {
                        const nl = nlMap.get(ct.ma_nguyen_lieu);
                        return {
                            ...ct,
                            ten_nguyen_lieu: nl?.ten_nguyen_lieu || '',
                            don_vi_tinh_chuan: nl?.don_vi_tinh_chuan || ''
                        };
                    })
            }))
            .sort((a, b) => new Date(b.ngay_xuat).getTime() - new Date(a.ngay_xuat).getTime());

        const stocktakes = db.phieu_kiem_kho
            .map((p) => ({
                ...p,
                ten_nhan_vien_lap: staffMap.get(p.ma_nhan_vien_lap)?.ho_ten || 'Thủ kho',
                ten_quan_ly_duyet: p.ma_quan_ly_duyet ? staffMap.get(p.ma_quan_ly_duyet)?.ho_ten || 'Quản lý' : null,
                chi_tiet: db.chi_tiet_kiem_kho
                    .filter((ct) => ct.ma_phieu_kiem === p.ma_phieu_kiem)
                    .map((ct) => {
                        const nl = nlMap.get(ct.ma_nguyen_lieu);
                        return {
                            ...ct,
                            ten_nguyen_lieu: nl?.ten_nguyen_lieu || '',
                            don_vi_tinh_chuan: nl?.don_vi_tinh_chuan || ''
                        };
                    })
            }))
            .sort((a, b) => new Date(b.ngay_kiem_ke).getTime() - new Date(a.ngay_kiem_ke).getTime());

        return {
            ingredients: db.nguyen_lieu,
            suppliers: db.nha_cung_cap,
            alerts,
            importReceipts,
            exportReceipts,
            stocktakes
        };
    },

    /**
     * BR-16, BR-19, BR-20, BR-21: Nhập kho quy đổi đơn vị nhập -> chuẩn, kiểm tra hạn sử dụng,
     * tính giá bình quân gia quyền, khóa bất biến phiếu và tự đóng cảnh báo tồn thấp.
     */
    createImportReceipt({ maNhaCungCap, maNhanVien, ghiChu = '', items }) {
        if (!items || items.length === 0) {
            throw new Error('Phiếu nhập kho cần ít nhất 1 dòng nguyên liệu.');
        }

        const todayIso = new Date().toISOString().slice(0, 10);

        return storageRepository.mutate((db) => {
            const ncc = db.nha_cung_cap.find((c) => c.ma_nha_cung_cap === Number(maNhaCungCap));
            if (!ncc) throw new Error('Vui lòng chọn nhà cung cấp hợp lệ.');

            const phieu = {
                ma_phieu_nhap: storageRepository.nextId(db.phieu_nhap_kho, 'ma_phieu_nhap'),
                ma_nha_cung_cap: ncc.ma_nha_cung_cap,
                ma_nhan_vien: Number(maNhanVien) || 6,
                ngay_nhap: new Date().toISOString(),
                tong_gia_tri_nhap: 0,
                ghi_chu: String(ghiChu || '').trim(),
                trang_thai_phieu: TRANG_THAI_PHIEU.DA_XAC_NHAN
            };

            let totalValue = 0;
            const emittedAlerts = [];

            for (const line of items) {
                const nl = db.nguyen_lieu.find((n) => n.ma_nguyen_lieu === Number(line.ma_nguyen_lieu));
                if (!nl) throw new Error(`Không tìm thấy nguyên liệu #${line.ma_nguyen_lieu}.`);

                const qtyImport = Number(line.so_luong_nhap);
                const unitPriceImport = roundMoney(line.don_gia_nhap);
                if (!(qtyImport > 0) || unitPriceImport < 0) {
                    throw new Error(`Số lượng và đơn giá nhập của "${nl.ten_nguyen_lieu}" không hợp lệ.`);
                }

                // BR-20: Kiểm tra hạn sử dụng >= hôm nay đối với bia hơi và thực phẩm tươi sống
                const expiryCheck = validateExpiryDate(nl.loai_nguyen_lieu, line.han_su_dung, todayIso);
                if (!expiryCheck.valid) {
                    throw new Error(`${nl.ten_nguyen_lieu}: ${expiryCheck.reason} (BR-20).`);
                }

                // BR-16: Quy đổi đơn vị nhập sang đơn vị chuẩn
                const qtyStd = convertImportQuantity(qtyImport, nl.he_so_quy_doi);
                const lineTotal = roundMoney(qtyImport * unitPriceImport);
                totalValue += lineTotal;

                nl.gia_nhap_binh_quan = computeWeightedAverageCost(
                    nl.so_luong_ton,
                    nl.gia_nhap_binh_quan,
                    qtyStd,
                    lineTotal
                );
                nl.so_luong_ton = roundQty(Number(nl.so_luong_ton) + qtyStd);
                if (line.han_su_dung) {
                    nl.han_su_dung_gan_nhat = line.han_su_dung;
                }

                syncIngredientStatusAndAlerts(db, nl, emittedAlerts);

                db.chi_tiet_phieu_nhap.push({
                    ma_chi_tiet_nhap: storageRepository.nextId(db.chi_tiet_phieu_nhap, 'ma_chi_tiet_nhap'),
                    ma_phieu_nhap: phieu.ma_phieu_nhap,
                    ma_nguyen_lieu: nl.ma_nguyen_lieu,
                    so_luong_nhap: qtyImport,
                    don_vi_nhap: nl.don_vi_nhap,
                    so_luong_quy_doi: qtyStd,
                    don_gia_nhap: unitPriceImport,
                    thanh_tien: lineTotal,
                    so_lo: String(line.so_lo || '').trim() || `LO-${todayIso}`,
                    han_su_dung: line.han_su_dung || null
                });
            }

            phieu.tong_gia_tri_nhap = roundMoney(totalValue);
            db.phieu_nhap_kho.unshift(phieu);

            const staff = db.nhan_vien.find((nv) => nv.ma_nhan_vien === Number(maNhanVien));
            appendAudit(
                db,
                staff,
                'NHAP_KHO',
                `Phiếu nhập #${phieu.ma_phieu_nhap} (${ncc.ten_nha_cung_cap})`,
                `Nhập ${items.length} loại nguyên liệu, tổng giá trị ${phieu.tong_gia_tri_nhap.toLocaleString('vi-VN')}đ.`
            );

            return { phieu };
        }, 'create_import_receipt');
    },

    /**
     * BR-18, BR-19: Xuất kho thủ công (XuatSuDung / XuatHuy) cấm vượt quá tồn kho hiện tại.
     */
    createManualExport({ maNhanVien, loaiXuat, lyDoXuat, items }) {
        if (loaiXuat !== LOAI_XUAT.XUAT_SU_DUNG && loaiXuat !== LOAI_XUAT.XUAT_HUY) {
            throw new Error('Loại xuất thủ công phải là XuatSuDung hoặc XuatHuy.');
        }
        if (!String(lyDoXuat || '').trim()) {
            throw new Error('Vui lòng nhập lý do xuất kho.');
        }
        if (!items || items.length === 0) {
            throw new Error('Vui lòng chọn ít nhất 1 nguyên liệu để xuất.');
        }

        return storageRepository.mutate((db) => {
            const phieu = {
                ma_phieu_xuat: storageRepository.nextId(db.phieu_xuat_kho, 'ma_phieu_xuat'),
                ma_nhan_vien: Number(maNhanVien) || 6,
                ma_chi_tiet_don: null,
                ngay_xuat: new Date().toISOString(),
                loai_xuat: loaiXuat,
                ly_do_xuat: String(lyDoXuat).trim(),
                trang_thai_phieu: TRANG_THAI_PHIEU.DA_XAC_NHAN
            };

            const emittedAlerts = [];

            for (const line of items) {
                const nl = db.nguyen_lieu.find((n) => n.ma_nguyen_lieu === Number(line.ma_nguyen_lieu));
                if (!nl) throw new Error('Không tìm thấy nguyên liệu.');
                const qty = roundQty(line.so_luong_xuat);
                if (!(qty > 0)) throw new Error('Số lượng xuất phải > 0.');
                if (qty > Number(nl.so_luong_ton)) {
                    throw new Error(
                        `Xuất kho thủ công "${nl.ten_nguyen_lieu}" (${qty} ${nl.don_vi_tinh_chuan}) vượt quá tồn hiện tại (${nl.so_luong_ton} ${nl.don_vi_tinh_chuan}) (BR-18).`
                    );
                }

                nl.so_luong_ton = roundQty(Number(nl.so_luong_ton) - qty);
                syncIngredientStatusAndAlerts(db, nl, emittedAlerts);

                db.chi_tiet_phieu_xuat.push({
                    ma_chi_tiet_xuat: storageRepository.nextId(db.chi_tiet_phieu_xuat, 'ma_chi_tiet_xuat'),
                    ma_phieu_xuat: phieu.ma_phieu_xuat,
                    ma_nguyen_lieu: nl.ma_nguyen_lieu,
                    so_luong_xuat: qty,
                    ghi_chu: String(line.ghi_chu || lyDoXuat).trim()
                });
            }

            db.phieu_xuat_kho.unshift(phieu);
            const staff = db.nhan_vien.find((nv) => nv.ma_nhan_vien === Number(maNhanVien));
            appendAudit(
                db,
                staff,
                'XUAT_KHO_THU_CONG',
                `Phiếu xuất #${phieu.ma_phieu_xuat} (${loaiXuat})`,
                `Lý do: ${phieu.ly_do_xuat}`
            );

            return { phieu, emittedAlerts };
        }, 'create_manual_export');
    },

    /**
     * BR-19, BR-22: Kiểm kho thực tế. Lệch <= 3% tự động DaDieuChinh; lệch > 3% chuyển ChoDuyet.
     */
    createStocktake({ maNhanVienLap, ghiChu = '', items }) {
        if (!items || items.length === 0) {
            throw new Error('Phiếu kiểm kho cần ít nhất 1 nguyên liệu.');
        }

        return storageRepository.mutate((db) => {
            const prepared = items.map((line) => {
                const nl = db.nguyen_lieu.find((n) => n.ma_nguyen_lieu === Number(line.ma_nguyen_lieu));
                if (!nl) throw new Error('Không tìm thấy nguyên liệu.');
                const actual = Number(line.ton_thuc_te);
                if (actual < 0 || Number.isNaN(actual)) {
                    throw new Error(`Tồn thực tế của "${nl.ten_nguyen_lieu}" không được âm.`);
                }
                return {
                    ma_nguyen_lieu: nl.ma_nguyen_lieu,
                    ton_so_sach: nl.so_luong_ton,
                    ton_thuc_te: actual,
                    ly_do_chenh_lech: String(line.ly_do_chenh_lech || '').trim(),
                    gia_nhap_binh_quan: nl.gia_nhap_binh_quan
                };
            });

            const evaluation = evaluateStocktakeDeviation(prepared);
            const tongChenhLechGiaTri = roundMoney(
                evaluation.items.reduce((s, it) => s + it.chenh_lech * (it.gia_nhap_binh_quan || 0), 0)
            );

            const phieu = {
                ma_phieu_kiem: storageRepository.nextId(db.phieu_kiem_kho, 'ma_phieu_kiem'),
                ma_nhan_vien_lap: Number(maNhanVienLap) || 6,
                ma_quan_ly_duyet: null,
                ngay_kiem_ke: new Date().toISOString(),
                tong_chenh_lech_gia_tri: tongChenhLechGiaTri,
                ghi_chu: String(ghiChu || '').trim(),
                trang_thai_phieu: evaluation.requiresApproval
                    ? TRANG_THAI_KIEM_KHO.CHO_DUYET
                    : TRANG_THAI_KIEM_KHO.DA_DIEU_CHINH
            };
            db.phieu_kiem_kho.unshift(phieu);

            const emittedAlerts = [];
            for (const row of evaluation.items) {
                db.chi_tiet_kiem_kho.push({
                    ma_chi_tiet_kiem: storageRepository.nextId(db.chi_tiet_kiem_kho, 'ma_chi_tiet_kiem'),
                    ma_phieu_kiem: phieu.ma_phieu_kiem,
                    ma_nguyen_lieu: row.ma_nguyen_lieu,
                    ton_so_sach: row.ton_so_sach,
                    ton_thuc_te: row.ton_thuc_te,
                    chenh_lech: row.chenh_lech,
                    deviation_percent: row.deviation_percent,
                    ly_do_chenh_lech: row.ly_do_chenh_lech
                });

                // Chỉ điều chỉnh tồn kho ngay nếu <= 3%
                if (!evaluation.requiresApproval) {
                    const nl = db.nguyen_lieu.find((n) => n.ma_nguyen_lieu === row.ma_nguyen_lieu);
                    if (nl) {
                        nl.so_luong_ton = row.ton_thuc_te;
                        syncIngredientStatusAndAlerts(db, nl, emittedAlerts);
                    }
                }
            }

            if (evaluation.requiresApproval) {
                db.thong_bao.unshift({
                    id: storageRepository.nextId(db.thong_bao, 'id'),
                    thoi_gian: new Date().toISOString(),
                    muc_do: 'warning',
                    tieu_de: `Phiếu kiểm kho #${phieu.ma_phieu_kiem} chờ duyệt`,
                    noi_dung: `Độ lệch tối đa ${evaluation.maxDeviationPercent}% (> 3%), chờ Quản lý phê duyệt (BR-22).`,
                    vai_tro_nhan: ['QuanLy'],
                    da_doc: false
                });
            }

            return { phieu, evaluation };
        }, 'create_stocktake');
    },

    /**
     * BR-22: Quản lý duyệt / từ chối phiếu kiểm kho có độ lệch > 3%.
     */
    reviewStocktake({ maPhieuKiem, managerId, approve, note = '' }) {
        return storageRepository.mutate((db) => {
            const phieu = db.phieu_kiem_kho.find((p) => p.ma_phieu_kiem === Number(maPhieuKiem));
            if (!phieu) throw new Error('Không tìm thấy phiếu kiểm kho.');
            if (phieu.trang_thai_phieu !== TRANG_THAI_KIEM_KHO.CHO_DUYET) {
                throw new Error('Phiếu kiểm kho không ở trạng thái Chờ duyệt.');
            }

            phieu.ma_quan_ly_duyet = Number(managerId);
            if (note) {
                phieu.ghi_chu = `${phieu.ghi_chu || ''} [QL: ${note}]`.trim();
            }

            const manager = db.nhan_vien.find((nv) => nv.ma_nhan_vien === Number(managerId));

            if (!approve) {
                phieu.trang_thai_phieu = TRANG_THAI_KIEM_KHO.TU_CHOI;
                appendAudit(db, manager, 'TU_CHOI_KIEM_KHO', `Phiếu kiểm kho #${phieu.ma_phieu_kiem}`, note || 'Từ chối điều chỉnh tồn kho.');
                return phieu;
            }

            phieu.trang_thai_phieu = TRANG_THAI_KIEM_KHO.DA_DIEU_CHINH;
            const lines = db.chi_tiet_kiem_kho.filter((ct) => ct.ma_phieu_kiem === phieu.ma_phieu_kiem);
            const emittedAlerts = [];
            for (const line of lines) {
                const nl = db.nguyen_lieu.find((n) => n.ma_nguyen_lieu === line.ma_nguyen_lieu);
                if (nl) {
                    nl.so_luong_ton = line.ton_thuc_te;
                    syncIngredientStatusAndAlerts(db, nl, emittedAlerts);
                }
            }

            appendAudit(
                db,
                manager,
                'DUYET_KIEM_KHO',
                `Phiếu kiểm kho #${phieu.ma_phieu_kiem}`,
                `Duyệt điều chỉnh tồn kho theo số liệu kiểm thực tế. ${note}`.trim()
            );
            return phieu;
        }, 'review_stocktake');
    },

    markAlertViewed(maCanhBao) {
        return storageRepository.mutate((db) => {
            const alert = db.canh_bao_ton_kho.find((a) => a.ma_canh_bao === Number(maCanhBao));
            if (alert && alert.trang_thai_xu_ly === TRANG_THAI_CANH_BAO.MOI) {
                alert.trang_thai_xu_ly = TRANG_THAI_CANH_BAO.DA_XEM;
            }
            return alert;
        }, 'mark_alert_viewed');
    },

    /**
     * UC-2: Quản lý thực đơn & định lượng (BR-23..BR-27).
     */
    listMenuWithRecipes({ includeInactive = false } = {}) {
        const db = storageRepository.load();
        const catMap = new Map(db.danh_muc_mon.map((c) => [c.ma_danh_muc, c]));
        const nlMap = new Map(db.nguyen_lieu.map((n) => [n.ma_nguyen_lieu, n]));

        const items = db.mon_an
            .filter((m) =>
                includeInactive
                    ? m.trang_thai_phuc_vu !== TRANG_THAI_PHUC_VU.DA_XOA
                    : m.trang_thai_phuc_vu === TRANG_THAI_PHUC_VU.CON_MON || m.trang_thai_phuc_vu === TRANG_THAI_PHUC_VU.TAM_HET
            )
            .map((m) => {
                const recipes = db.dinh_luong_mon
                    .filter((dl) => dl.ma_mon === m.ma_mon)
                    .map((dl) => ({
                        ...dl,
                        ten_nguyen_lieu: nlMap.get(dl.ma_nguyen_lieu)?.ten_nguyen_lieu || '',
                        don_vi_tinh_chuan: nlMap.get(dl.ma_nguyen_lieu)?.don_vi_tinh_chuan || dl.don_vi_tinh_chuan
                    }));
                return {
                    ...m,
                    ten_danh_muc: catMap.get(m.ma_danh_muc)?.ten_danh_muc || '',
                    recipes
                };
            });

        return {
            categories: db.danh_muc_mon.filter((c) => c.trang_thai === 'HoatDong'),
            items,
            ingredients: db.nguyen_lieu
        };
    },

    saveMenuItem(itemData, recipes = []) {
        const ten_mon = String(itemData.ten_mon || '').trim();
        const don_gia = roundMoney(itemData.don_gia);
        const khu_che_bien = itemData.khu_che_bien;
        if (!ten_mon) throw new Error('Tên món không được để trống.');
        if (!(don_gia > 0)) throw new Error('Đơn giá món phải lớn hơn 0 (BR-23).');
        if (khu_che_bien !== 'Bep' && khu_che_bien !== 'QuayBar') {
            throw new Error('Mọi món bắt buộc gắn khu chế biến Bep hoặc QuayBar (BR-24).');
        }

        return storageRepository.mutate((db) => {
            let mon;
            if (itemData.ma_mon) {
                const idx = db.mon_an.findIndex((m) => m.ma_mon === Number(itemData.ma_mon));
                if (idx === -1) throw new Error('Không tìm thấy món ăn.');
                // BR-23: Cập nhật đơn giá mới KHÔNG hồi tố các chi_tiet_don_goi_mon cũ (chúng giữ nguyên don_gia_ap_dung)
                db.mon_an[idx] = {
                    ...db.mon_an[idx],
                    ma_danh_muc: Number(itemData.ma_danh_muc),
                    ten_mon,
                    bien_the: String(itemData.bien_the || '').trim(),
                    don_vi_tinh: String(itemData.don_vi_tinh || 'Phần').trim(),
                    don_gia,
                    khu_che_bien,
                    mo_ta: String(itemData.mo_ta || '').trim(),
                    trang_thai_phuc_vu: itemData.trang_thai_phuc_vu || db.mon_an[idx].trang_thai_phuc_vu
                };
                mon = db.mon_an[idx];
            } else {
                mon = {
                    ma_mon: storageRepository.nextId(db.mon_an, 'ma_mon'),
                    ma_danh_muc: Number(itemData.ma_danh_muc),
                    ten_mon,
                    bien_the: String(itemData.bien_the || '').trim(),
                    don_vi_tinh: String(itemData.don_vi_tinh || 'Phần').trim(),
                    don_gia,
                    khu_che_bien,
                    mo_ta: String(itemData.mo_ta || '').trim(),
                    trang_thai_phuc_vu: itemData.trang_thai_phuc_vu || TRANG_THAI_PHUC_VU.CON_MON
                };
                db.mon_an.push(mon);
            }

            // Cập nhật định lượng nguyên liệu (BR-26)
            db.dinh_luong_mon = db.dinh_luong_mon.filter((dl) => dl.ma_mon !== mon.ma_mon);
            const seenNl = new Set();
            for (const r of recipes) {
                const maNl = Number(r.ma_nguyen_lieu);
                const qty = roundQty(r.so_luong_tieu_hao);
                if (!maNl || !(qty > 0) || seenNl.has(maNl)) continue;
                seenNl.add(maNl);
                const nl = db.nguyen_lieu.find((n) => n.ma_nguyen_lieu === maNl);
                if (!nl) continue;
                db.dinh_luong_mon.push({
                    ma_dinh_luong: storageRepository.nextId(db.dinh_luong_mon, 'ma_dinh_luong'),
                    ma_mon: mon.ma_mon,
                    ma_nguyen_lieu: maNl,
                    so_luong_tieu_hao: qty,
                    don_vi_tinh_chuan: nl.don_vi_tinh_chuan,
                    ghi_chu: String(r.ghi_chu || '').trim()
                });
            }
            return mon;
        }, 'save_menu_item');
    },

    /**
     * BR-25: Cấm ngừng/xóa món đang nằm trong đơn chưa thanh toán.
     * Xóa mềm NgungKinhDoanh nếu đã có lịch sử; DaXoa nếu chưa phát sinh giao dịch.
     */
    deleteOrDiscontinueMenuItem(maMon) {
        return storageRepository.mutate((db) => {
            const mon = db.mon_an.find((m) => m.ma_mon === Number(maMon));
            if (!mon) throw new Error('Không tìm thấy món ăn.');

            const openOrderIds = new Set(
                db.don_goi_mon
                    .filter((d) => d.trang_thai !== TRANG_THAI_DON.DA_THANH_TOAN && d.trang_thai !== TRANG_THAI_DON.DA_HUY)
                    .map((d) => d.ma_don)
            );
            const inOpenOrder = db.chi_tiet_don_goi_mon.some(
                (ct) => ct.ma_mon === mon.ma_mon && ct.trang_thai_mon !== TRANG_THAI_MON.DA_HUY && openOrderIds.has(ct.ma_don)
            );
            if (inOpenOrder) {
                throw new Error(`Không thể ngừng/xóa "${mon.ten_mon}" vì đang có trong đơn chưa thanh toán (BR-25).`);
            }

            const hasHistory = db.chi_tiet_don_goi_mon.some((ct) => ct.ma_mon === mon.ma_mon);
            mon.trang_thai_phuc_vu = hasHistory ? TRANG_THAI_PHUC_VU.NGUNG_KINH_DOANH : TRANG_THAI_PHUC_VU.DA_XOA;
            return mon;
        }, 'delete_menu_item');
    },

    /**
     * UC-11: Báo cáo thống kê & Trung tâm phê duyệt của Quản lý.
     */
    getDashboardAnalytics() {
        const db = storageRepository.load();
        const paidInvoices = db.hoa_don.filter((h) => h.trang_thai_hoa_don === TRANG_THAI_HOA_DON.DA_THANH_TOAN);
        const successTxs = db.giao_dich.filter((g) => g.trang_thai_giao_dich === TRANG_THAI_GIAO_DICH.THANH_CONG);

        const cashRevenue = roundMoney(
            successTxs
                .filter((g) => g.phuong_thuc === PHUONG_THUC_TT.TIEN_MAT)
                .reduce((s, g) => s + Number(g.so_tien_thanh_toan), 0)
        );
        const qrRevenue = roundMoney(
            successTxs
                .filter((g) => g.phuong_thuc === PHUONG_THUC_TT.VIETQR || g.phuong_thuc === PHUONG_THUC_TT.THE)
                .reduce((s, g) => s + Number(g.so_tien_thanh_toan), 0)
        );
        const totalRevenue = cashRevenue + qrRevenue;
        const avgTicket = paidInvoices.length > 0 ? roundMoney(totalRevenue / paidInvoices.length) : 0;

        // Top món bán chạy (tính từ chi_tiet không hủy trong hóa đơn đã thanh toán hoặc đã phục vụ)
        const dishStatsMap = new Map();
        const menuMap = new Map(db.mon_an.map((m) => [m.ma_mon, m]));
        for (const ct of db.chi_tiet_don_goi_mon) {
            if (ct.trang_thai_mon === TRANG_THAI_MON.DA_HUY) continue;
            const mon = menuMap.get(ct.ma_mon);
            if (!mon) continue;
            if (!dishStatsMap.has(mon.ma_mon)) {
                dishStatsMap.set(mon.ma_mon, {
                    ma_mon: mon.ma_mon,
                    ten_mon: mon.ten_mon,
                    khu_che_bien: mon.khu_che_bien,
                    so_luong: 0,
                    doanh_thu: 0
                });
            }
            const entry = dishStatsMap.get(mon.ma_mon);
            entry.so_luong += Number(ct.so_luong);
            entry.doanh_thu += roundMoney(Number(ct.so_luong) * Number(ct.don_gia_ap_dung));
        }
        const topDishes = [...dishStatsMap.values()].sort((a, b) => b.doanh_thu - a.doanh_thu).slice(0, 6);

        const pendingStocktakes = db.phieu_kiem_kho
            .filter((p) => p.trang_thai_phieu === TRANG_THAI_KIEM_KHO.CHO_DUYET)
            .map((p) => {
                const staff = db.nhan_vien.find((nv) => nv.ma_nhan_vien === p.ma_nhan_vien_lap);
                const nlMap = new Map(db.nguyen_lieu.map((n) => [n.ma_nguyen_lieu, n]));
                const lines = db.chi_tiet_kiem_kho
                    .filter((ct) => ct.ma_phieu_kiem === p.ma_phieu_kiem)
                    .map((ct) => ({ ...ct, ten_nguyen_lieu: nlMap.get(ct.ma_nguyen_lieu)?.ten_nguyen_lieu || '' }));
                return { ...p, ten_nhan_vien_lap: staff?.ho_ten || 'Thủ kho', chi_tiet: lines };
            });

        const pendingShifts = db.ca_lam_viec
            .filter((c) => c.trang_thai_ca === TRANG_THAI_CA.CHO_DUYET_CHENH_LECH)
            .map((c) => {
                const staff = db.nhan_vien.find((nv) => nv.ma_nhan_vien === c.ma_nhan_vien);
                return { ...c, ten_nhan_vien: staff?.ho_ten || 'Thu ngân' };
            });

        const openAlertsCount = db.canh_bao_ton_kho.filter(
            (a) => a.trang_thai_xu_ly !== TRANG_THAI_CANH_BAO.DA_XU_LY
        ).length;

        return {
            totalRevenue,
            cashRevenue,
            qrRevenue,
            invoiceCount: paidInvoices.length,
            avgTicket,
            openAlertsCount,
            pendingApprovalCount: pendingStocktakes.length + pendingShifts.length,
            topDishes,
            pendingStocktakes,
            pendingShifts,
            auditLogs: db.nhat_ky_kiem_toan.slice(0, 30)
        };
    }
};
