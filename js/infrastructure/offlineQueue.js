/**
 * Tầng 2 (Infrastructure): Hàng đợi ngoại tuyến lưu IndexedDB (fallback localStorage/Memory)
 * hỗ trợ chế độ mạng yếu PWA kèm Idempotency Key (UUID) chống trùng đơn khi đồng bộ lại.
 */
import { DOMAIN_EVENTS, eventBus } from '../domain/events.js';

const IDB_NAME = 'biahoi_pos_offline_db';
const IDB_VERSION = 1;
const STORE_NAME = 'order_queue';
const FALLBACK_KEY = 'biahoi_pos_offline_queue_v1';
const OFFLINE_FLAG_KEY = 'biahoi_pos_is_offline_v1';

export function generateUuid() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        const v = c === 'x' ? r : (r & 0x3) | 0x8;
        return v.toString(16);
    });
}

class OfflineQueue {
    constructor() {
        this._offline = false;
        this._memoryQueue = [];
        this._dbPromise = null;
        if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
            this._offline = window.localStorage.getItem(OFFLINE_FLAG_KEY) === 'true';
        }
    }

    isOffline() {
        return this._offline;
    }

    setOffline(flag) {
        this._offline = Boolean(flag);
        if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
            window.localStorage.setItem(OFFLINE_FLAG_KEY, String(this._offline));
        }
        eventBus.emit(DOMAIN_EVENTS.OFFLINE_QUEUE_CHANGED, { isOffline: this._offline });
    }

    _hasIndexedDb() {
        return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
    }

    _openDb() {
        if (!this._hasIndexedDb()) return Promise.resolve(null);
        if (this._dbPromise) return this._dbPromise;
        this._dbPromise = new Promise((resolve) => {
            const req = window.indexedDB.open(IDB_NAME, IDB_VERSION);
            req.onupgradeneeded = (e) => {
                const db = e.target.result;
                if (!db.objectStoreNames.contains(STORE_NAME)) {
                    db.createObjectStore(STORE_NAME, { keyPath: 'idempotencyKey' });
                }
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => resolve(null);
        });
        return this._dbPromise;
    }

    async _readAllFallback() {
        if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
            try {
                return JSON.parse(window.localStorage.getItem(FALLBACK_KEY) || '[]');
            } catch {
                return [];
            }
        }
        return [...this._memoryQueue];
    }

    async _writeAllFallback(items) {
        if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
            window.localStorage.setItem(FALLBACK_KEY, JSON.stringify(items));
        } else {
            this._memoryQueue = [...items];
        }
    }

    async getPending() {
        const db = await this._openDb();
        if (!db) {
            return this._readAllFallback();
        }
        return new Promise((resolve) => {
            const tx = db.transaction(STORE_NAME, 'readonly');
            const store = tx.objectStore(STORE_NAME);
            const req = store.getAll();
            req.onsuccess = () => {
                const rows = (req.result || []).sort(
                    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
                );
                resolve(rows);
            };
            req.onerror = async () => resolve(await this._readAllFallback());
        });
    }

    async count() {
        const list = await this.getPending();
        return list.length;
    }

    async enqueue(action, payload) {
        const entry = {
            idempotencyKey: payload.idempotencyKey || generateUuid(),
            action,
            payload: { ...payload, idempotencyKey: payload.idempotencyKey || generateUuid() },
            createdAt: new Date().toISOString()
        };
        entry.payload.idempotencyKey = entry.idempotencyKey;

        const db = await this._openDb();
        if (!db) {
            const list = await this._readAllFallback();
            if (!list.some((x) => x.idempotencyKey === entry.idempotencyKey)) {
                list.push(entry);
                await this._writeAllFallback(list);
            }
        } else {
            await new Promise((resolve) => {
                const tx = db.transaction(STORE_NAME, 'readwrite');
                tx.objectStore(STORE_NAME).put(entry);
                tx.oncomplete = () => resolve();
                tx.onerror = () => resolve();
            });
        }

        const pendingCount = await this.count();
        eventBus.emit(DOMAIN_EVENTS.OFFLINE_QUEUE_CHANGED, { isOffline: this._offline, count: pendingCount });
        return entry;
    }

    async remove(idempotencyKey) {
        const db = await this._openDb();
        if (!db) {
            const list = await this._readAllFallback();
            await this._writeAllFallback(list.filter((x) => x.idempotencyKey !== idempotencyKey));
        } else {
            await new Promise((resolve) => {
                const tx = db.transaction(STORE_NAME, 'readwrite');
                tx.objectStore(STORE_NAME).delete(idempotencyKey);
                tx.oncomplete = () => resolve();
                tx.onerror = () => resolve();
            });
        }
        const pendingCount = await this.count();
        eventBus.emit(DOMAIN_EVENTS.OFFLINE_QUEUE_CHANGED, { isOffline: this._offline, count: pendingCount });
    }

    async clear() {
        const db = await this._openDb();
        if (!db) {
            await this._writeAllFallback([]);
        } else {
            await new Promise((resolve) => {
                const tx = db.transaction(STORE_NAME, 'readwrite');
                tx.objectStore(STORE_NAME).clear();
                tx.oncomplete = () => resolve();
                tx.onerror = () => resolve();
            });
        }
        eventBus.emit(DOMAIN_EVENTS.OFFLINE_QUEUE_CHANGED, { isOffline: this._offline, count: 0 });
    }

    async flush(processorFn) {
        const pending = await this.getPending();
        const results = [];
        for (const item of pending) {
            const res = await processorFn(item);
            await this.remove(item.idempotencyKey);
            results.push({ idempotencyKey: item.idempotencyKey, res });
        }
        return results;
    }
}

export const offlineQueue = new OfflineQueue();
