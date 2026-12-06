/**
 * Tầng 2 (Infrastructure): Kênh đồng bộ thời gian thực đa tab qua BroadcastChannel('biahoi_pos_sync')
 * kết hợp fallback storage event để đảm bảo độ trễ < 2 giây (NFR3) khi demo đa màn hình.
 */

const CHANNEL_NAME = 'biahoi_pos_sync';

class SyncChannel {
    constructor() {
        this.listeners = new Set();
        this.tabId = `tab-${Math.random().toString(36).slice(2, 10)}`;
        this.channel = null;

        if (typeof window !== 'undefined') {
            if (typeof window.BroadcastChannel !== 'undefined') {
                this.channel = new window.BroadcastChannel(CHANNEL_NAME);
                this.channel.onmessage = (event) => {
                    const msg = event?.data;
                    if (!msg || msg.sender === this.tabId) return;
                    this._notify(msg);
                };
            }
            window.addEventListener('storage', (event) => {
                if (event.key === 'biahoi_pos_db_v1') {
                    this._notify({ type: 'DB_UPDATED', reason: 'storage_event', at: Date.now() });
                }
            });
        }
    }

    broadcast(payload) {
        if (!this.channel) return;
        try {
            this.channel.postMessage({ ...payload, sender: this.tabId });
        } catch {
            // Bỏ qua nếu môi trường không hỗ trợ structured clone
        }
    }

    subscribe(handler) {
        this.listeners.add(handler);
        return () => this.listeners.delete(handler);
    }

    _notify(msg) {
        for (const handler of this.listeners) {
            handler(msg);
        }
    }
}

export const syncChannel = new SyncChannel();
