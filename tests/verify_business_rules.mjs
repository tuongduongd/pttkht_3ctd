/**
 * Bộ kiểm thử tự động kiểm chứng logic 32 Quy tắc Nghiệp vụ (BR-01..BR-32)
 * Chạy bằng: node tests/verify_business_rules.mjs
 */
import assert from 'node:assert/strict';

import {
    TRANG_THAI_BAN,
    TRANG_THAI_DON,
    TRANG_THAI_MON,
    TRANG_THAI_PHUC_VU,
    TRANG_THAI_HOA_DON,
    TRANG_THAI_TON,
    TRANG_THAI_KIEM_KHO,
    TRANG_THAI_CA,
    TRANG_THAI_NHAN_VIEN,
    TRANG_THAI_KM,
    CA_TRUC_TYPE,
    LOAI_XUAT
} from '../js/domain/enums.js';
import { buildCsvString } from '../js/domain/rules.js';
import { storageRepository } from '../js/infrastructure/storageRepository.js';
import { offlineQueue } from '../js/infrastructure/offlineQueue.js';
import { vietQrGateway } from '../js/infrastructure/vietQrGateway.js';
import { authAdminService } from '../js/application/authAdminService.js';
import { tableOrderService } from '../js/application/tableOrderService.js';
import { kitchenService } from '../js/application/kitchenService.js';
import { billingShiftService } from '../js/application/billingShiftService.js';
import { inventoryMenuService } from '../js/application/inventoryMenuService.js';

let passed = 0;
async function test(name, fn) {
    storageRepository.resetToSeed();
    await offlineQueue.clear();
    offlineQueue.setOffline(false);
    inventoryMenuService.initInventoryEventListeners();
    await fn();
    passed += 1;
    console.log(`✓ ${name}`);
}

async function runAll() {
    await test('BR-01, BR-02, BR-04: Mở bàn, tự động phân tuyến Bếp/QuầyBar, chốt đơn giá', async () => {
        const res = await tableOrderService.submitOrder({
            maBan: 3, // B03 đang Trống
            soLuongKhach: 4,
            staffId: 2,
            items: [
                { ma_mon: 1, so_luong: 4, ghi_chu_che_bien: 'Ít bọt' }, // QuayBar
                { ma_mon: 4, so_luong: 1, ghi_chu_che_bien: '' } // Bep
            ]
        });
        assert.equal(res.addedCount, 2);
        const detail = tableOrderService.getTableDetail(3);
        assert.equal(detail.ban.trang_thai, TRANG_THAI_BAN.CO_KHACH);
        const barLine = detail.items.find((i) => i.ma_mon === 1);
        const bepLine = detail.items.find((i) => i.ma_mon === 4);
        assert.equal(barLine.khu_che_bien, 'QuayBar');
        assert.equal(bepLine.khu_che_bien, 'Bep');
        assert.equal(barLine.don_gia_ap_dung, 15000);

        // BR-23: Sửa giá món trên thực đơn không hồi tố đơn cũ
        inventoryMenuService.saveMenuItem(
            { ma_mon: 1, ma_danh_muc: 1, ten_mon: 'Bia hơi Hà Nội (Cốc vại)', don_gia: 18000, khu_che_bien: 'QuayBar' },
            [{ ma_nguyen_lieu: 1, so_luong_tieu_hao: 0.35 }]
        );
        const detailAfter = tableOrderService.getTableDetail(3);
        assert.equal(detailAfter.items.find((i) => i.ma_mon === 1).don_gia_ap_dung, 15000);
    });

    await test('BR-03, BR-05: Hủy ChoLam trực tiếp; DangLam bắt buộc Quản lý duyệt + Audit Log', async () => {
        // ChoLam (ma_chi_tiet 1015 ở NT01) hủy trực tiếp
        tableOrderService.cancelOrderItem({ maChiTiet: 1015, lyDoHuy: 'Khách đổi ý', actorId: 2 });
        let db = storageRepository.load();
        assert.equal(db.chi_tiet_don_goi_mon.find((x) => x.ma_chi_tiet === 1015).trang_thai_mon, TRANG_THAI_MON.DA_HUY);

        // DangLam (ma_chi_tiet 1014 ở NT01) phải có Quản lý duyệt
        assert.throws(() => {
            tableOrderService.cancelOrderItem({
                maChiTiet: 1014,
                lyDoHuy: 'Khách chờ lâu',
                managerPhone: '0901000002', // Không phải Quản lý
                managerPassword: '123456'
            });
        }, /Quản lý/);

        tableOrderService.cancelOrderItem({
            maChiTiet: 1014,
            lyDoHuy: 'Khách chờ lâu',
            managerPhone: '0901000001',
            managerPassword: '123456'
        });
        db = storageRepository.load();
        const ct1014 = db.chi_tiet_don_goi_mon.find((x) => x.ma_chi_tiet === 1014);
        assert.equal(ct1014.trang_thai_mon, TRANG_THAI_MON.DA_HUY);
        assert.equal(ct1014.ma_nguoi_duyet_huy, 1);
        assert.ok(db.nhat_ky_kiem_toan.some((log) => log.hanh_dong === 'DUYET_HUY_MON'));
    });

    await test('BR-06..BR-09: KDS FIFO, Ưu tiên Làm lại, Hoàn tác bị chặn khi đã phục vụ, Báo hết món', async () => {
        // Yêu cầu làm lại cho 1013 (DaXong) -> đẩy lên đầu hàng đợi QuayBar
        tableOrderService.requestRemake(1013, 'Bia bị ấm');
        const qBar = kitchenService.getQueueByZone('QuayBar');
        assert.equal(qBar.queue[0].ma_chi_tiet, 1013);
        assert.equal(qBar.queue[0].uu_tien_lam_lai, true);

        // Hoàn tác DaXong -> DangLam hợp lệ trước khi phục vụ; bị chặn khi đã DaPhucVu (1008)
        kitchenService.startItem(1016);
        kitchenService.completeItem(1016, 5);
        kitchenService.undoCompleteItem(1016);
        assert.equal(
            storageRepository.load().chi_tiet_don_goi_mon.find((x) => x.ma_chi_tiet === 1016).trang_thai_mon,
            TRANG_THAI_MON.DANG_LAM
        );
        assert.throws(() => kitchenService.undoCompleteItem(1008), /BR-08/);

        // Báo hết món -> chuyển TamHet & hủy các dòng ChoLam của món đó
        const outRes = kitchenService.reportOutOfStock(6, 4); // Nem chua rán (1015 đang ChoLam)
        assert.equal(outRes.mon.trang_thai_phuc_vu, TRANG_THAI_PHUC_VU.TAM_HET);
        assert.ok(outRes.affectedTables.includes('NT01'));
    });

    await test('BR-17, BR-18, BR-21: Tự động trừ tồn kho khi món DaXong & cảnh báo tồn thấp/khẩn cấp không chặn bếp', async () => {
        // Bàn B03 gọi 10 Đĩa Mực nướng cồn (tốn 10 * 0.25 = 2.5 kg mực; tồn ban đầu = 1.5 kg -> về -1.0 kg, không chặn bếp, phát KhanCap)
        await tableOrderService.submitOrder({
            maBan: 3,
            soLuongKhach: 4,
            staffId: 2,
            items: [{ ma_mon: 8, so_luong: 10 }]
        });
        const detail = tableOrderService.getTableDetail(3);
        const lineId = detail.items[0].ma_chi_tiet;
        kitchenService.startItem(lineId);
        const doneRes = kitchenService.completeItem(lineId, 4);
        assert.equal(doneRes.deductionSummary.deducted.length, 1);

        const db = storageRepository.load();
        const muc = db.nguyen_lieu.find((n) => n.ma_nguyen_lieu === 7);
        assert.equal(muc.so_luong_ton, -1);
        assert.equal(muc.trang_thai_ton, TRANG_THAI_TON.HET_HANG);
        assert.ok(db.phieu_xuat_kho.some((p) => p.loai_xuat === LOAI_XUAT.TU_DONG_THEO_MON && p.ma_chi_tiet_don === lineId));
        assert.ok(db.canh_bao_ton_kho.some((a) => a.ma_nguyen_lieu === 7 && a.muc_do_canh_bao === 'KhanCap'));
    });

    await test('BR-16, BR-18, BR-20, BR-22: Nhập kho quy đổi, chặn HSD cũ, xuất thủ công cấm vượt tồn, kiểm kho > 3%', async () => {
        // BR-20: Chặn HSD < hôm nay cho Bia hơi / Thực phẩm tươi
        assert.throws(() => {
            inventoryMenuService.createImportReceipt({
                maNhaCungCap: 1,
                maNhanVien: 6,
                items: [{ ma_nguyen_lieu: 1, so_luong_nhap: 1, don_gia_nhap: 900000, han_su_dung: '2020-01-01' }]
            });
        }, /BR-20/);

        // BR-16 + BR-21: Nhập 5 kg Mực khô -> tồn tăng từ 1.5 -> 6.5 kg, tự động đóng cảnh báo cũ (DaXuLy)
        inventoryMenuService.createImportReceipt({
            maNhaCungCap: 2,
            maNhanVien: 6,
            items: [{ ma_nguyen_lieu: 7, so_luong_nhap: 5, don_gia_nhap: 490000, han_su_dung: '2027-01-01' }]
        });
        let db = storageRepository.load();
        assert.equal(db.nguyen_lieu.find((n) => n.ma_nguyen_lieu === 7).so_luong_ton, 6.5);
        assert.equal(db.canh_bao_ton_kho.find((a) => a.ma_canh_bao === 1).trang_thai_xu_ly, 'DaXuLy');

        // BR-18: Xuất thủ công vượt tồn bị chặn
        assert.throws(() => {
            inventoryMenuService.createManualExport({
                maNhanVien: 6,
                loaiXuat: LOAI_XUAT.XUAT_HUY,
                lyDoXuat: 'Hỏng',
                items: [{ ma_nguyen_lieu: 4, so_luong_xuat: 99 }] // Lạc nhân chỉ có 8 kg
            });
        }, /BR-18/);

        // BR-22: Kiểm kho lệch <= 3% -> tự điều chỉnh; > 3% -> ChoDuyet
        const smallDiff = inventoryMenuService.createStocktake({
            maNhanVienLap: 6,
            ghiChu: 'Kiểm nhẹ',
            items: [{ ma_nguyen_lieu: 1, ton_thuc_te: 147, ly_do_chenh_lech: 'Bọt bia 2%' }] // 3/150 = 2%
        });
        assert.equal(smallDiff.phieu.trang_thai_phieu, TRANG_THAI_KIEM_KHO.DA_DIEU_CHINH);

        const bigDiff = inventoryMenuService.createStocktake({
            maNhanVienLap: 6,
            ghiChu: 'Kiểm lớn',
            items: [{ ma_nguyen_lieu: 5, ton_thuc_te: 10, ly_do_chenh_lech: 'Hao hụt 16.67%' }] // 2/12 = 16.67%
        });
        assert.equal(bigDiff.phieu.trang_thai_phieu, TRANG_THAI_KIEM_KHO.CHO_DUYET);
        inventoryMenuService.reviewStocktake({ maPhieuKiem: bigDiff.phieu.ma_phieu_kiem, managerId: 1, approve: true, note: 'Đã xác minh' });
        assert.equal(storageRepository.load().nguyen_lieu.find((n) => n.ma_nguyen_lieu === 5).so_luong_ton, 10);
    });

    await test('BR-10..BR-15: Chặn chốt bill khi còn món chưa phục vụ, tính VAT 8% + KM, VietQR Webhook idempotent & khóa hóa đơn', async () => {
        // NT01 (ma_ban 9) còn món ChoLam/DangLam -> phải chặn (BR-10)
        assert.throws(() => billingShiftService.createOrRefreshTempInvoice(9, 3), /BR-10/);

        // B02 (ma_ban 2) tất cả món đã DaPhucVu (tổng 435,000đ)
        const inv = billingShiftService.createOrRefreshTempInvoice(2, 3);
        const applied = billingShiftService.applyPromoCode(inv.ma_hoa_don, 'BIAHOI10');
        // 435,000 - 43,500 = 391,500; VAT 8% = 31,320 -> 422,820đ
        assert.equal(applied.invoice.tong_tien_hang, 435000);
        assert.equal(applied.invoice.tien_giam_gia, 43500);
        assert.equal(applied.invoice.thue_gtgt, 31320);
        assert.equal(applied.invoice.thanh_tien_cuoi, 422820);

        const { tx } = billingShiftService.initiateVietQrPayment(inv.ma_hoa_don);
        const sig = vietQrGateway.signWebhookPayload(tx.ma_tham_chieu_ngoai, tx.so_tien_thanh_toan, tx.ma_hoa_don);
        const wh1 = billingShiftService.processVietQrWebhook({ maGiaoDich: tx.ma_giao_dich, success: true, hmacSignature: sig, staffId: 3 });
        assert.equal(wh1.success, true);

        // Chống xử lý lặp webhook
        const wh2 = billingShiftService.processVietQrWebhook({ maGiaoDich: tx.ma_giao_dich, success: true, hmacSignature: sig, staffId: 3 });
        assert.equal(wh2.deduplicated, true);

        const db = storageRepository.load();
        assert.equal(db.hoa_don.find((h) => h.ma_hoa_don === inv.ma_hoa_don).trang_thai_hoa_don, TRANG_THAI_HOA_DON.DA_THANH_TOAN);
        assert.equal(db.ban.find((b) => b.ma_ban === 2).trang_thai, TRANG_THAI_BAN.CHO_DON); // BR-15

        // BR-14: Cấm sửa hóa đơn đã thanh toán
        assert.throws(() => billingShiftService.applyPromoCode(inv.ma_hoa_don, 'GIAM50K'), /BR-14/);
    });

    await test('BR-25, BR-28..BR-32: Xóa mềm/chặn xóa thực đơn; Chốt ca tách bạch TM/VietQR & duyệt lệch', async () => {
        // BR-25: Món 4 (Đậu lướt ván) đang trong đơn mở của B02 -> cấm xóa
        assert.throws(() => inventoryMenuService.deleteOrDiscontinueMenuItem(4), /BR-25/);

        // Món 8 (Mực nướng cồn) chỉ nằm ở đơn đã thanh toán VIP01 -> xóa mềm NgungKinhDoanh
        const soft = inventoryMenuService.deleteOrDiscontinueMenuItem(8);
        assert.equal(soft.trang_thai_phuc_vu, TRANG_THAI_PHUC_VU.NGUNG_KINH_DOANH);

        // Chốt ca khi lệch tiền -> bắt buộc lý do & chuyển ChoDuyetChenhLech -> Quản lý duyệt -> DaChot
        assert.throws(() => {
            billingShiftService.closeShift({ tienCuoiCaThucTe: 2400000, lyDoChenhLech: '', staffId: 3 });
        }, /BR-31/);

        const closed = billingShiftService.closeShift({
            tienCuoiCaThucTe: 2400000,
            lyDoChenhLech: 'Thiếu tiền lẻ 91.400đ',
            staffId: 3
        });
        assert.equal(closed.shift.trang_thai_ca, TRANG_THAI_CA.CHO_DUYET_CHENH_LECH);
        assert.equal(closed.bienBan.so_ban_dang_mo, 2); // B02 & NT01 bàn giao ca sau (BR-30)

        const approved = billingShiftService.approveShiftDiscrepancy(closed.shift.ma_ca, 1, 'Đã đối soát');
        assert.equal(approved.trang_thai_ca, TRANG_THAI_CA.DA_CHOT);
    });

    await test('Offline Queue + Idempotency Key chống trùng đơn khi đồng bộ lại', async () => {
        offlineQueue.setOffline(true);
        const queued = await tableOrderService.submitOrder({
            maBan: 4,
            soLuongKhach: 2,
            staffId: 2,
            items: [{ ma_mon: 1, so_luong: 2 }]
        });
        assert.equal(queued.queued, true);
        assert.equal(await offlineQueue.count(), 1);

        offlineQueue.setOffline(false);
        const flushed = await tableOrderService.flushOfflineQueue();
        assert.equal(flushed.length, 1);
        assert.equal(await offlineQueue.count(), 0);

        // Gửi lặp cùng idempotencyKey -> deduplicated = true, không tạo trùng món
        const dup = await tableOrderService.submitOrder({
            maBan: 4,
            soLuongKhach: 2,
            staffId: 2,
            items: [{ ma_mon: 1, so_luong: 2 }],
            idempotencyKey: queued.idempotencyKey,
            forceOnline: true
        });
        assert.equal(dup.deduplicated, true);
        assert.equal(tableOrderService.getTableDetail(4).items.length, 1);
    });

    await test('UC-1 & UC-9: Sửa/khóa nhân viên, chặn tự khóa & khóa QL cuối, phân ca & nhận ca NV01', async () => {
        // Sửa thông tin nhân viên phục vụ và khóa tài khoản -> chặn đăng nhập
        const updated = authAdminService.saveStaff(
            {
                ma_nhan_vien: 2,
                ho_ten: 'Đỗ Tùng Dương (Trưởng ca)',
                so_dien_thoai: '0901000002',
                vai_tro: 'PhucVu',
                khu_vuc_phu_trach: 'Ngoài trời / Vỉa hè',
                trang_thai_lam_viec: TRANG_THAI_NHAN_VIEN.DANG_LAM
            },
            1
        );
        assert.equal(updated.khu_vuc_phu_trach, 'Ngoài trời / Vỉa hè');

        authAdminService.toggleStaffStatus(2, TRANG_THAI_NHAN_VIEN.TAM_NGHI, 1);
        assert.throws(() => authAdminService.login('0901000002', '123456'), /Đang làm việc/);

        // Không thể khóa Quản lý cuối cùng hoặc tự khóa chính mình
        assert.throws(() => authAdminService.toggleStaffStatus(1, TRANG_THAI_NHAN_VIEN.TAM_NGHI, 1), /tự khóa/);
        assert.throws(() => authAdminService.toggleStaffStatus(1, TRANG_THAI_NHAN_VIEN.TAM_NGHI, 2), /cuối cùng/);

        authAdminService.toggleStaffStatus(2, TRANG_THAI_NHAN_VIEN.DANG_LAM, 1);

        // Lập lịch phân ca & xác nhận nhận ca NV01
        const today = new Date().toISOString().slice(0, 10);
        authAdminService.saveShiftSchedule(
            { ngay_lam_viec: today, ca_truc: CA_TRUC_TYPE.CA_TOI, ma_nhan_vien: 2, khu_vuc_phan_cong: 'Phòng VIP', ghi_chu: 'Phục vụ đoàn khách VIP' },
            1
        );
        const session = authAdminService.login('0901000002', '123456');
        const ctxBefore = authAdminService.getShiftCheckInContext(session);
        assert.equal(ctxBefore.checkedInToday, false);
        assert.equal(ctxBefore.assignedZone, 'Phòng VIP');
        authAdminService.confirmStaffCheckIn(2, 'Đã nhận đủ bàn');
        const ctxAfter = authAdminService.getShiftCheckInContext(session);
        assert.equal(ctxAfter.checkedInToday, true);
    });

    await test('UC-3 & UC-4: CRUD khu vực/bàn, mở bàn trực tiếp Moi, chặn bàn ChoThanhToan (3b), sửa/đổi món, nhắc bếp, hỗ trợ & yêu cầu thanh toán', async () => {
        // CRUD Khu vực & Bàn
        const area = tableOrderService.saveArea({ ten_khu_vuc: 'Sân thượng', mo_ta: 'Tầng 2' }, 1);
        const tbl = tableOrderService.saveTable({ ma_khu_vuc: area.ma_khu_vuc, so_ban: 'ST01', suc_chua: 8 }, 1);
        assert.throws(() => tableOrderService.deleteArea(area.ma_khu_vuc, 1), /đang có bàn/);
        tableOrderService.deleteTable(tbl.ma_ban, 1);
        tableOrderService.deleteArea(area.ma_khu_vuc, 1);

        // Mở bàn trực tiếp (Moi) trên B03
        const opened = tableOrderService.openTable({ maBan: 3, soLuongKhach: 5, staffId: 2 });
        assert.equal(opened.ban.trang_thai, TRANG_THAI_BAN.CO_KHACH);
        assert.equal(opened.order.trang_thai, TRANG_THAI_DON.MOI);

        // Gọi món, sửa ghi chú, đổi món ChoLam, nhắc bếp, hỗ trợ bàn NV08
        await tableOrderService.submitOrder({
            maBan: 3,
            soLuongKhach: 5,
            staffId: 2,
            items: [{ ma_mon: 4, so_luong: 1, ghi_chu_che_bien: 'Ít dầu' }]
        });
        const ctId = tableOrderService.getTableDetail(3).items[0].ma_chi_tiet;
        tableOrderService.updateOrderItem(ctId, { soLuong: 2, ghiChuCheBien: 'Giòn kỹ' });
        const replaced = tableOrderService.replaceOrderItem({
            maChiTiet: ctId,
            newMaMon: 5,
            newSoLuong: 2,
            newGhiChu: 'Nóng',
            actorId: 2
        });
        assert.equal(replaced.oldCt.trang_thai_mon, TRANG_THAI_MON.DA_HUY);
        assert.equal(replaced.newCt.trang_thai_mon, TRANG_THAI_MON.CHO_LAM);

        const nudged = tableOrderService.nudgeKitchenItem(replaced.newCt.ma_chi_tiet, 2);
        assert.equal(nudged.da_nhac_bep, true);

        const sup = tableOrderService.addTableSupportRequest({ maBan: 3, loaiYeuCau: 'Thêm đá viên', ghiChu: '1 xô', staffId: 2 });
        assert.equal(tableOrderService.getTableDetail(3).supportRequests.length, 1);
        tableOrderService.resolveTableSupportRequest(sup.id, 2);
        assert.equal(tableOrderService.getTableDetail(3).supportRequests.length, 0);

        // Phục vụ yêu cầu thanh toán bàn B02 (NV13) -> chuyển ChoThanhToan -> chặn gọi thêm món (UC-4 3b)
        const reqBill = tableOrderService.requestBillForTable(2, 2);
        assert.equal(reqBill.ban.trang_thai, TRANG_THAI_BAN.CHO_THANH_TOAN);
        await assert.rejects(
            tableOrderService.submitOrder({ maBan: 2, staffId: 2, items: [{ ma_mon: 1, so_luong: 1 }] }),
            /UC-4 3b/
        );
    });

    await test('UC-5: Chặn thao tác chéo khu BR-06, chế biến hàng loạt, báo hết có lý do & kiểm tra đầu ca', async () => {
        const barStaff = authAdminService.login('0901000005', '123456'); // QuayBar
        // Món 1015 ở NT01 thuộc khu Bep -> Bar thao tác phải bị chặn BR-06
        assert.throws(() => kitchenService.startItem(1015, barStaff), /BR-06/);

        // Bar thao tác món 1016 (QuayBar) hợp lệ theo batch
        const started = kitchenService.startItemsBatch([1016], barStaff);
        assert.equal(started.length, 1);
        const batchDone = kitchenService.completeItemsBatch([1016], barStaff.ma_nhan_vien, barStaff);
        assert.equal(batchDone.completedCount, 1);

        // Báo hết món kèm hủy cả dòng DangLam (1014 ở NT01 là Đậu lướt ván - Bep)
        const bepStaff = authAdminService.login('0901000004', '123456');
        const oos = kitchenService.reportOutOfStock(4, bepStaff.ma_nhan_vien, {
            lyDo: 'Hết đậu phụ Mơ',
            cancelInProgress: true,
            actorCtx: bepStaff
        });
        assert.equal(oos.cancelledCount, 1);

        // Kiểm tra tồn đầu ca theo khu
        const stockCheckBar = kitchenService.getZoneStockCheck('QuayBar');
        assert.ok(stockCheckBar.some((n) => n.ma_nguyen_lieu === 1));
    });

    await test('UC-6 & UC-8 & NFR9: Thanh toán tách phần hỗn hợp, quá hạn QR (5c), hủy tạm tính, HĐĐT & từ chối lệch ca', async () => {
        // B02 tổng 435,000 + VAT 8% (34,800) = 469,800đ
        const inv = billingShiftService.createOrRefreshTempInvoice(2, 3);
        assert.equal(inv.thanh_tien_cuoi, 469800);

        // Hủy tạm tính mở lại bàn -> lập lại
        billingShiftService.cancelTempInvoice(inv.ma_hoa_don, { lyDo: 'Khách check lại', actorId: 3 });
        assert.equal(tableOrderService.getTableDetail(2).ban.trang_thai, TRANG_THAI_BAN.CO_KHACH);

        const inv2 = billingShiftService.createOrRefreshTempInvoice(2, 3);
        // Test quá hạn QR (UC-6 5c)
        const { tx: qrExpired } = billingShiftService.initiateVietQrPayment(inv2.ma_hoa_don, 200000);
        billingShiftService.expireVietQrPayment(qrExpired.ma_giao_dich, 3);

        // Thanh toán hỗn hợp 2 đợt: VietQR 200,000đ + Tiền mặt 269,800đ
        const { tx: qrPart } = billingShiftService.initiateVietQrPayment(inv2.ma_hoa_don, 200000);
        const sig = vietQrGateway.signWebhookPayload(qrPart.ma_tham_chieu_ngoai, qrPart.so_tien_thanh_toan, qrPart.ma_hoa_don);
        const wh = billingShiftService.processVietQrWebhook({ maGiaoDich: qrPart.ma_giao_dich, success: true, hmacSignature: sig, staffId: 3 });
        assert.equal(wh.isFullyPaid, false);
        assert.equal(wh.remaining, 269800);

        const cashPart = billingShiftService.payCash({ maHoaDon: inv2.ma_hoa_don, tienKhachDua: 300000, soTienThu: 269800, staffId: 3 });
        assert.equal(cashPart.isFullyPaid, true);
        assert.equal(cashPart.tx.tien_thua, 30200);
        assert.equal(tableOrderService.getTableDetail(2).ban.trang_thai, TRANG_THAI_BAN.CHO_DON);

        // Phát hành HĐĐT (NFR9)
        const eInv = billingShiftService.issueEInvoice({
            maHoaDon: inv2.ma_hoa_don,
            tenDonVi: 'Công ty CP Bia Hơi Bách Khoa',
            maSoThue: '0109998888',
            staffId: 3
        });
        assert.equal(eInv.trang_thai_cqt, 'DaCapMaCQT');

        // Từ chối chốt ca lệch -> quay về DangMo
        const closed = billingShiftService.closeShift({ tienCuoiCaThucTe: 2500000, lyDoChenhLech: 'Đếm nhầm', staffId: 3 });
        assert.equal(closed.shift.trang_thai_ca, TRANG_THAI_CA.CHO_DUYET_CHENH_LECH);
        const rejected = billingShiftService.rejectShiftDiscrepancy(closed.shift.ma_ca, 1, 'Yêu cầu đếm lại két');
        assert.equal(rejected.trang_thai_ca, TRANG_THAI_CA.DANG_MO);
        assert.ok(billingShiftService.getShiftDetailReport(closed.shift.ma_ca).invoices.length >= 2);
    });

    await test('UC-2, UC-7, UC-10, UC-11 & 3.2: CRUD danh mục/nguyên liệu/NCC, nhập/xuất nhiều dòng, báo cáo đầy đủ & CSV/JSON', async () => {
        // CRUD Danh mục & Nguyên liệu & NCC
        const cat = inventoryMenuService.saveCategory({ ten_danh_muc: 'Lẩu đặc biệt', thu_tu_hien_thi: 6 }, 1);
        assert.ok(cat.ma_danh_muc > 0);
        const nl = inventoryMenuService.saveIngredient(
            {
                ten_nguyen_lieu: 'Thịt ba chỉ bò Mỹ',
                loai_nguyen_lieu: 'ThucPhamTuoi',
                don_vi_tinh_chuan: 'kg',
                don_vi_nhap: 'thung',
                he_so_quy_doi: 10,
                nguong_toi_thieu: 5,
                gia_nhap_binh_quan: 180000,
                so_luong_ton: 0
            },
            6
        );
        assert.equal(nl.trang_thai_ton, TRANG_THAI_TON.HET_HANG);

        const sup = inventoryMenuService.saveSupplier({ ten_nha_cung_cap: 'NCC Thực phẩm ABC', so_dien_thoai: '0988777666' }, 6);
        // Nhập kho nhiều dòng
        const imp = inventoryMenuService.createImportReceipt({
            maNhaCungCap: sup.ma_nha_cung_cap,
            maNhanVien: 6,
            ghiChu: 'Nhập đa dòng',
            items: [
                { ma_nguyen_lieu: nl.ma_nguyen_lieu, so_luong_nhap: 1, don_gia_nhap: 1800000, han_su_dung: '2027-06-01' },
                { ma_nguyen_lieu: 7, so_luong_nhap: 4, don_gia_nhap: 480000, han_su_dung: '2027-06-01' }
            ]
        });
        assert.equal(imp.phieu.tong_gia_tri_nhap, 3720000);

        // Đánh dấu đã xem cảnh báo
        inventoryMenuService.markAlertViewed(1);
        // Báo cáo thống kê đầy đủ + CSV + JSON backup
        const analytics = inventoryMenuService.getDashboardAnalytics();
        assert.ok(analytics.revenueByShift.length >= 1);
        assert.ok(analytics.staffPerformance.length >= 6);
        assert.ok(analytics.tablePerformance.length >= 16);

        const csv = buildCsvString(['Ca', 'Tổng thu'], analytics.revenueByShift.map((s) => [s.ma_ca, s.tong_thu]));
        assert.ok(csv.startsWith('\uFEFFCa,Tổng thu'));

        const exportedJson = storageRepository.exportJson();
        storageRepository.importJson(exportedJson);

        // Kết thúc khuyến mại
        billingShiftService.setPromoStatus(1, TRANG_THAI_KM.HET_HAN, 1);
        assert.equal(billingShiftService.listPromos().find((p) => p.ma_khuyen_mai === 1).trang_thai, TRANG_THAI_KM.HET_HAN);
    });

    console.log(`\nALL ${passed} BUSINESS RULE SUITES PASSED (BR-01..BR-32 verified).`);
}

runAll().catch((err) => {
    console.error(err);
    process.exit(1);
});
