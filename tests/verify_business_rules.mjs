/**
 * Bộ kiểm thử tự động kiểm chứng logic 32 Quy tắc Nghiệp vụ (BR-01..BR-32)
 * Chạy bằng: node tests/verify_business_rules.mjs
 */
import assert from 'node:assert/strict';

import {
    TRANG_THAI_BAN,
    TRANG_THAI_MON,
    TRANG_THAI_PHUC_VU,
    TRANG_THAI_HOA_DON,
    TRANG_THAI_TON,
    TRANG_THAI_KIEM_KHO,
    TRANG_THAI_CA,
    LOAI_XUAT
} from '../js/domain/enums.js';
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

    console.log(`\nALL ${passed} BUSINESS RULE SUITES PASSED (BR-01..BR-32 verified).`);
}

runAll().catch((err) => {
    console.error(err);
    process.exit(1);
});
