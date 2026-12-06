/**
 * Tầng 1 (Domain): Event Bus nội bộ giúp tách rời các phân hệ theo Clean Architecture
 * (vd: kitchenService phát MonAnDaXongEvent -> inventoryMenuService tự động trừ tồn kho).
 */

export const DOMAIN_EVENTS = Object.freeze({
    MON_AN_DA_XONG: 'MonAnDaXongEvent',
    BAN_TRANG_THAI_CHANGED: 'BanTrangThaiChangedEvent',
    DON_GOI_MON_CHANGED: 'DonGoiMonChangedEvent',
    MON_AN_TAM_HET: 'MonAnTamHetEvent',
    THANH_TOAN_COMPLETED: 'ThanhToanCompletedEvent',
    CANH_BAO_TON_KHO: 'CanhBaoTonKhoEvent',
    PHIEU_CHO_DUYET: 'PhieuChoDuyetEvent',
    DATA_MUTATED: 'DataMutatedEvent',
    OFFLINE_QUEUE_CHANGED: 'OfflineQueueChangedEvent'
});

class DomainEventBus {
    constructor() {
        this.listeners = new Map();
    }

    on(eventName, handler) {
        if (!this.listeners.has(eventName)) {
            this.listeners.set(eventName, new Set());
        }
        this.listeners.get(eventName).add(handler);
        return () => this.off(eventName, handler);
    }

    off(eventName, handler) {
        const set = this.listeners.get(eventName);
        if (set) {
            set.delete(handler);
        }
    }

    emit(eventName, payload) {
        const set = this.listeners.get(eventName);
        if (!set) return [];
        const results = [];
        for (const handler of set) {
            results.push(handler(payload));
        }
        return results;
    }
}

export const eventBus = new DomainEventBus();
